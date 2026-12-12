// Discrete-time simulation of a plan (spec §3–5). Model time = working minutes from the first workday start.
import type { CraneSettings } from '../cranes/types';
import { angleDelta, capacityAtPoint, counterJibOf, craneApex, heading, moveTime, radiusTo, type CraneInst, type Lift, type Problem, type Vec3 } from './model';
import type { Plan, Route, Trip } from './plan';
import { bounds, dist, distanceToPolyline, pointInPolygon } from '../site/geom';
import { motion, parkHeading, pathLength, pointAlong, poseAt, routeOk, slicePath, TWO_LANE_MIN_WIDTH, type DrivePath, type Motion } from './roads';
import type { Vec2 } from '../site/types';

export interface Op {
  id: string;
  /** park = an idle crane slewing its jib out of another crane's way (liftId −1). */
  kind: 'install' | 'unload' | 'park';
  liftId: number;
  crane: number;
  tripId: string;
  start: number;
  end: number;
  /** Phase durations (min): empty hook to pick-up, rigging, loaded move, install / set-down. */
  empty: number; rig: number; loaded: number; place: number;
  /** When the load is clear of the trailer (for unload/direct). */
  clearAt: number;
  from: Vec3; pick: Vec3; to: Vec3;
  travelZ: number;
  /** Hook level the move needs (absolute z); above the crane hook height = violation. */
  needZ: number;
  /** Heading sweep of the jib during the op (radians, absolute start + signed deltas). */
  sweep: { a0: number; d1: number; d2: number };
  pickRadius: number; dropRadius: number;
  conflictWait: number;
  /** Plan radius (half bbox diagonal) and height of the hanging element, and sling length (m). */
  loadR: number; loadH: number; sling: number;
}

export interface TripResult {
  id: string;
  route: Route;
  truck: number;
  liftIds: number[];
  bay: number;
  /** Times (model minutes). */
  wantGate: number; gateIn: number; atBay: number; firstLift: number; lastClear: number; gateOut: number;
  gateWait: number; bayWait: number; liftWait: number;
  /** Entry and exit gate (index into Problem.gates, −1 = none), the drive paths and when the truck leaves the bay. */
  gateInIdx: number; gateOutIdx: number; inPath: Vec2[]; outPath: Vec2[]; driveInMin: number; driveOutMin: number; departBay: number;
  /** Queued on the site road before its bay was free: stopped `s` m along inPath at t0, set off for the bay at t1. */
  /** Waited on site before the bay: on the road behind it (slot k), or in holding area `hold` (parking spot `slot`). */
  queue?: { s: number; slot: number; t0: number; t1: number; hold?: number };
  /** Minutes queued on site (engine running). */
  queueWait: number;
  driveMin: number; idleMin: number;
  litres: number; kgCO2e: number; costTHB: number;
}

export interface Violation { code: string; liftId?: number; tripId?: string; value?: number; limit?: number }

export interface CraneResult { name: string; typeName: string; pos: Vec2; ops: number; busyMin: number; utilisation: number; fixedTHB: number; variableTHB: number; conflictWaitMin: number }

export interface SimResult {
  ops: Op[];
  trips: TripResult[];
  cranes: CraneResult[];
  yardPeak: number[];
  violations: Violation[];
  objectives: { time: number; cost: number; carbon: number; congestion: number };
  costBreakdown: { craneFixed: number; craneVariable: number; truckTrips: number; truckHours: number; fuel: number; yardHandling: number };
  makespan: number;
  feasible: boolean;
  /** Most trucks queueing on site roads at the same time. */
  queueMax: number;
}

/** Time step while a crane is moving (min): 0.01 min ≈ 2° of slew at 3.77 rad/min. */
const SAMPLE_MIN = 0.01;
const PULL_OUT_MIN = 1;
const LIFT_OFF_MIN = 0.5;
/** Trailer body behind / ahead of its reference point (m) and the side gap kept between two trucks (m). */
const TRUCK_GAP = 2.8;
/** Truck reference point = middle of the trailer deck; the deck is the overall length less ~4.7 m of tractor ahead of it. */
export const truckBody = (lengthM: number) => { const back = Math.max(3, (lengthM - 4.7) / 2); return { back, front: Math.max(3, lengthM - back) }; };

export function simulate(p: Problem, plan: Plan): SimResult {
  const s = p.crane, L = p.log;
  const ops: Op[] = [];
  const byCrane: Op[][] = plan.cranes.map(() => []);
  const violations: Violation[] = plan.unliftable.map((id) => ({ code: 'UNLIFTABLE', liftId: id }));
  // Two cranes cannot stand on overlapping foundations (+1 m working gap).
  for (let i = 0; i < plan.cranes.length; i++) for (let j = i + 1; j < plan.cranes.length; j++) {
    const need = (plan.cranes[i].type.baseSize + plan.cranes[j].type.baseSize) / 2 + 1, d = dist(plan.cranes[i].pos, plan.cranes[j].pos);
    if (d < need) violations.push({ code: 'CRANE_SEPARATION', value: d, limit: need });
  }
  // Upper jib able to slew over a lower hammerhead's tower top (apex + ties): only more height fixes that.
  for (let i = 0; i < plan.cranes.length; i++) for (let j = 0; j < plan.cranes.length; j++) {
    const up = plan.cranes[i], lo = plan.cranes[j];
    if (i === j || up.jibZ < lo.jibZ || (up.jibZ === lo.jibZ && i > j)) continue;
    const need = craneApex(lo.type) + JIB_DEPTH + 1, dz = up.jibZ - lo.jibZ;
    const d = dist(up.pos, lo.pos);
    // Same height band with one tower inside the other's swing: the jib would hit that tower.
    if (dz < s.verticalSeparation && d < sameBandReach(up, lo, s)) violations.push({ code: 'CRANE_HEIGHT', value: dz, limit: Math.max(s.verticalSeparation, need), tripId: `${up.name} / ${lo.name}` });
    else if (dz >= s.verticalSeparation && dz < need && d < up.type.jib + s.jibBuffer) violations.push({ code: 'CRANE_HEIGHT', value: dz, limit: need, tripId: `${up.name} / ${lo.name}` });
  }
  const installEnd = new Map<number, number>();
  const yardReady = new Map<number, number>();
  const tripOf = new Map<number, Trip>();
  for (const t of plan.trips) for (const id of t.liftIds) tripOf.set(id, t);
  const tripRes = new Map<string, TripResult>();
  const truckFree = Array.from({ length: Math.max(1, L.fleetSize) }, () => 0);
  const bayFree = p.bays.map(() => 0);
  const speed = Math.max(0.5, L.speedOnSiteKmh) * 1000 / 60; // m/min
  const yardStock: { yard: number; t: number; d: number }[] = [];

  // ---------- gates (each with its own headway) and drive paths ----------
  const gates = p.gates ?? [];
  const gateEvents: number[][] = gates.map(() => []);
  const noGateEvents: number[] = [];
  // Off-road (straight) legs are stretched by 1.2 for the turns a real truck makes.
  const minutes = (d: DrivePath) => (d.length * (d.onRoad ? 1 : 1.2)) / speed;
  // Trailers drive on roads only: a gate whose route to (or from) the bay is not on the road network is never
  // used while another gate can be reached, and a trip with no road route at all makes the plan infeasible.
  const hasRoutes = !!p.pathIn;
  const inPath = (g: number, b: number): { path: Vec2[]; min: number; ok: boolean } => {
    if (g < 0) return { path: [p.bays[b].pos, p.bays[b].pos], min: 2, ok: true };
    const d = p.pathIn?.[g]?.[b] ?? { points: [gates[g].pos, p.bays[b].pos], length: dist(gates[g].pos, p.bays[b].pos), onRoad: false };
    return { path: d.points, min: minutes(d), ok: !hasRoutes || routeOk(d) };
  };
  const outPath = (b: number, g: number): { path: Vec2[]; min: number; ok: boolean } => {
    if (g < 0) return { path: [p.bays[b].pos, p.bays[b].pos], min: 2, ok: true };
    const d = p.pathOut?.[b]?.[g] ?? { points: [p.bays[b].pos, gates[g].pos], length: dist(gates[g].pos, p.bays[b].pos), onRoad: false };
    return { path: d.points, min: minutes(d), ok: !hasRoutes || routeOk(d) };
  };
  const noRoute = new Set<string>();
  /** Gates the trailer can reach by road (all of them, flagged once per bay, when none can). */
  const reachable = (list: number[], ok: (g: number) => boolean, bay: number, dir: 'in' | 'out') => {
    const r = list.filter(ok);
    if (r.length) return r;
    const key = `${dir}:${bay}`;
    if (!noRoute.has(key)) { noRoute.add(key); violations.push({ code: dir === 'in' ? 'NO_ROUTE_IN' : 'NO_ROUTE_OUT', tripId: p.bays[bay]?.name ?? String(bay) }); }
    return list;
  };
  /** First time ≥ t the gate is free (headway); `take` books it. */
  const gateSlot = (g: number, t: number, take: boolean) => {
    const ev = g < 0 ? noGateEvents : gateEvents[g];
    let x = Math.max(0, t);
    for (let guard = 0; guard < 1000; guard++) {
      const hit = ev.find((e) => Math.abs(e - x) < L.gateHeadwayMin - 1e-9);
      if (hit == null) break;
      x = hit + L.gateHeadwayMin;
    }
    if (take) ev.push(x);
    return x;
  };
  const inGates = gates.map((g, i) => (g.canIn ? i : -1)).filter((i) => i >= 0);
  const outGates = gates.map((g, i) => (g.canOut ? i : -1)).filter((i) => i >= 0);
  if (!inGates.length) inGates.push(-1);
  if (!outGates.length) outGates.push(-1);

  // ---------- trailer spacing: moving and parked trucks must not overlap ----------
  const moves: { m: Motion; trip: string }[] = [];
  const parked: { pos: Vec2; a: number; t0: number; t1: number; trip: string }[] = [];
  const { back: TRUCK_BACK, front: TRUCK_FRONT } = truckBody(L.truckLengthM ?? 16.5);
  // Front to front while queueing; the gap never goes below the spacing kept between any two trucks.
  const pitch = (L.truckLengthM ?? 16.5) + Math.max(L.queueGapM ?? 17, TRUCK_GAP + 0.2);
  const body = (pos: Vec2, a: number): [Vec2, Vec2] => [[pos[0] - Math.cos(a) * TRUCK_BACK, pos[1] - Math.sin(a) * TRUCK_BACK], [pos[0] + Math.cos(a) * TRUCK_FRONT, pos[1] + Math.sin(a) * TRUCK_FRONT]];
  /** Would driving `path` from t0 for `min` minutes touch another truck? */
  /** Would driving `path` from t0 for `min` minutes touch another truck? Returns how much later to start
   *  (enough to reach the meeting point after the other truck has gone), or 0 when clear.
   *  A truck still parked with no departure time yet cannot be waited for; it is not treated as blocking. */
  const blocked = (path: Vec2[], t0: number, min: number, trip: string): number => {
    const m = motion(path, t0, min);
    const others = moves.filter((x) => x.trip !== trip && x.m.t0 < m.t1 && x.m.t1 > m.t0);
    const stands = parked.filter((x) => x.trip !== trip && Number.isFinite(x.t1) && x.t0 < m.t1 && x.t1 > m.t0);
    if (!others.length && !stands.length) return 0;
    const n = Math.max(2, Math.ceil(m.cum[m.cum.length - 1] / 3));
    for (let k = 0; k <= n; k++) {
      const t = m.t0 + ((m.t1 - m.t0) * k) / n, q = poseAt(m, t), me = body(q.p, q.a);
      for (const o of others) { if (t < o.m.t0 || t > o.m.t1) continue; const r = poseAt(o.m, t); if (segDist(me, body(r.p, r.a)) < TRUCK_GAP) return Math.max(0.1, o.m.t1 - t + 0.1); }
      for (const s of stands) { if (t < s.t0 || t > s.t1) continue; if (segDist(me, body(s.pos, s.a)) < TRUCK_GAP) return Math.max(0.1, s.t1 - t + 0.1); }
    }
    return 0;
  };
  const twoWayAt = (pt: Vec2) => (p.roadLines ?? []).some((r) => !r.oneWay && r.width >= TWO_LANE_MIN_WIDTH && distanceToPolyline(pt, r.points, false) <= r.width / 2 + 0.5);
  /** A truck parked with no departure time yet that `path` (driven by `trip`) would have to pass through:
   *  its trip id, or null. Trucks already beside the start or end of the path (neighbouring bays) do not count. */
  const standInWay = (path: Vec2[], t0: number, min: number, trip: string): string | null => {
    const m = motion(path, t0, min);
    const open = parked.filter((x) => x.trip !== trip && !Number.isFinite(x.t1) && x.t0 <= m.t1);
    if (!open.length) return null;
    const q0 = poseAt(m, m.t0), q1 = poseAt(m, m.t1), b0 = body(q0.p, q0.a), b1 = body(q1.p, q1.a);
    const cand = open.filter((s) => { const sb = body(s.pos, s.a); return segDist(b0, sb) >= TRUCK_GAP && segDist(b1, sb) >= TRUCK_GAP; });
    if (!cand.length) return null;
    const n = Math.max(2, Math.ceil(m.cum[m.cum.length - 1] / 2));
    for (let k = 1; k < n; k++) {
      const q = poseAt(m, m.t0 + ((m.t1 - m.t0) * k) / n), me = body(q.p, q.a);
      // On a two-way road there is a second lane to pass on; one-way roads and off-road legs have one.
      if (twoWayAt(q.p)) continue;
      for (const s of cand) if (segDist(me, body(s.pos, s.a)) < TRUCK_GAP) return s.trip;
    }
    return null;
  };
  /** Trips whose way out is blocked by a truck still parked ahead: they wait at their bay until it leaves. */
  const waitingOut = new Map<string, { trip: Trip; r: TripResult; behind: string }>();

  // ---------- crane slot search with jib conflict checks ----------
  const hookAtBay = (b: number, l: Lift): Vec3 => [p.bays[b].pos[0], p.bays[b].pos[1], p.groundZ + p.bedHeight + l.height + p.riggingHeight];
  const hookAtYard = (y: number, l: Lift): Vec3 => [p.yards[y].pos[0], p.yards[y].pos[1], p.groundZ + l.height + p.riggingHeight + 0.3];
  const hookAtSet = (l: Lift): Vec3 => [l.center[0], l.center[1], l.topZ + p.riggingHeight];
  let builtTop = p.groundZ;

  function prevOf(ci: number, t: number): Op | null {
    let prev: Op | null = null;
    for (const o of byCrane[ci]) if (o.end <= t + 1e-9 && (!prev || o.end > prev.end)) prev = o;
    return prev;
  }

  function draft(ci: number, l: Lift, kind: Op['kind'], tripId: string, pick: Vec3, to: Vec3, place: number, start: number): Op {
    const c = plan.cranes[ci];
    const prev = prevOf(ci, start);
    const from: Vec3 = prev ? prev.to : [c.pos[0] + 5, c.pos[1], c.hookTopZ];
    const needZ = Math.max(pick[2], to[2], builtTop + l.height + p.riggingHeight + p.clearance);
    const travelZ = Math.min(c.hookTopZ, needZ);
    const empty = moveTime(c, s, from, pick, 0);
    const loaded = moveTime(c, s, pick, to, l.load, travelZ);
    const rig = l.rigMin + s.liftSetupMin;
    const a0 = heading(c.pos, [from[0], from[1]]), a1 = heading(c.pos, [pick[0], pick[1]]), a2 = heading(c.pos, [to[0], to[1]]);
    return {
      id: `${kind[0]}${l.id}`, kind, liftId: l.id, crane: ci, tripId, start, end: start + empty + rig + loaded + place,
      empty, rig, loaded, place, clearAt: start + empty + rig + LIFT_OFF_MIN, from, pick, to, travelZ, needZ,
      sweep: { a0, d1: angleDelta(a0, a1), d2: angleDelta(a1, a2) },
      pickRadius: radiusTo(c.pos, [pick[0], pick[1]]), dropRadius: radiusTo(c.pos, [to[0], to[1]]), conflictWait: 0,
      loadR: Math.hypot(l.max[0] - l.min[0], l.max[1] - l.min[1]) / 2, loadH: l.height, sling: p.riggingHeight,
    };
  }

  const clash = (x: Op, y: Op) => opsClash(plan.cranes, s, x, y);
  const buf = s.timeBufferMin;
  const lastEnd = (ci: number) => byCrane[ci].reduce((a, o) => Math.max(a, o.end), 0);

  /** Pose of crane ci while it stands idle at time t: where its last op left it (hook free), or its start pose. */
  function idlePose(ci: number, t: number): Pose {
    const prev = prevOf(ci, t), c = plan.cranes[ci];
    if (!prev) return { a: 0, r: 5, hookZ: c.hookTopZ, bottomZ: c.hookTopZ - HOOK_BLOCK, hangR: HOOK_BLOCK };
    const q = opPose(plan.cranes, prev, prev.end);
    return { ...q, bottomZ: q.hookZ - HOOK_BLOCK, hangR: HOOK_BLOCK };
  }
  /** Idle windows of crane ci within [t0, t1]: between its ops, and open-ended after the last one. */
  function idleWindows(ci: number, t0: number, t1: number): { g0: number; g1: number; open: boolean }[] {
    const mine = byCrane[ci].slice().sort((a, b) => a.start - b.start), out: { g0: number; g1: number; open: boolean }[] = [];
    let from = -Infinity;
    for (const o of mine) { if (o.start > from && o.start > t0 && from < t1) out.push({ g0: from, g1: o.start, open: false }); from = Math.max(from, o.end); }
    if (from < t1) out.push({ g0: from, g1: Infinity, open: true });
    return out;
  }

  type Block = { wait: number } | { park: number } | null;
  /** Why op o cannot go where it is (null = clear): a time to wait for, or an idle crane that has to park its jib. */
  function blockerOf(o: Op): Block {
    const ci = o.crane;
    // 1. Another crane working at the same time.
    const busy = ops.filter((x) => x.crane !== ci && x.start < o.end + buf && x.end + buf > o.start && clash(o, x));
    if (busy.length) return { wait: Math.max(...busy.map((x) => x.end)) + buf };
    // 2. Another crane standing idle in the way (its jib, counter-jib or hook where it stopped).
    for (let cj = 0; cj < plan.cranes.length; cj++) {
      if (cj === ci) continue;
      for (const w of idleWindows(cj, o.start - buf, o.end + buf)) {
        if (!opVsPose(plan.cranes, s, o, cj, idlePose(cj, Math.max(w.g0, o.start - buf)), Math.max(w.g0, o.start - buf), Math.min(w.g1, o.end + buf))) continue;
        return w.open ? { park: cj } : { wait: w.g1 };
      }
    }
    // 3. Work another crane already does later, which would swing into where this op leaves the crane.
    const q = opPose(plan.cranes, o, o.end), after: Pose = { a: q.a, r: q.r, hookZ: q.hookZ, bottomZ: q.hookZ - HOOK_BLOCK, hangR: HOOK_BLOCK };
    const later = ops.filter((x) => x.crane !== ci && x.end + buf > o.end && opVsPose(plan.cranes, s, x, ci, after, Math.max(o.end, x.start - buf), x.end + buf));
    if (later.length) return { wait: Math.max(...later.map((x) => x.end)) + buf };
    return null;
  }

  /** Slew an idle crane's jib out of the way of op o (hook raised), as its own short op. */
  function park(cj: number, o: Op): boolean {
    const c = plan.cranes[cj], other = plan.cranes[o.crane];
    const prev = byCrane[cj].reduce<Op | null>((a, x) => (!a || x.end > a.end ? x : a), null);
    const from: Vec3 = prev ? prev.to : [c.pos[0] + 5, c.pos[1], c.hookTopZ];
    const away = heading(other.pos, c.pos), r = Math.max(c.type.minRadius, 3);
    const tries = [0, 1, -1, 2, -2, 3, -3, 4].map((k) => away + (k * Math.PI) / 4);
    for (const a of tries) {
      const to: Vec3 = [c.pos[0] + Math.cos(a) * r, c.pos[1] + Math.sin(a) * r, c.hookTopZ];
      const start = Math.max(lastEnd(cj), 0), a0 = heading(c.pos, [from[0], from[1]]);
      const empty = moveTime(c, s, from, to, 0);
      const q: Op = {
        id: `p${cj}-${ops.length}`, kind: 'park', liftId: -1, crane: cj, tripId: '', start, end: start + empty, empty, rig: 0, loaded: 0, place: 0, clearAt: start,
        from, pick: to, to, travelZ: c.hookTopZ, needZ: 0, sweep: { a0, d1: angleDelta(a0, a), d2: 0 },
        pickRadius: r, dropRadius: r, conflictWait: 0, loadR: HOOK_BLOCK, loadH: 0, sling: 0,
      };
      // The parked pose must clear op o, and the park move itself must clear everything else.
      if (opVsPose(plan.cranes, s, o, cj, { a, r, hookZ: c.hookTopZ, bottomZ: c.hookTopZ - HOOK_BLOCK, hangR: HOOK_BLOCK }, Math.max(q.end, o.start - buf), o.end + buf)) continue;
      if (blockerOf(q)) continue;
      ops.push(q); byCrane[cj].push(q);
      return true;
    }
    return false;
  }

  function placeOp(ci: number, l: Lift, kind: Op['kind'], tripId: string, pick: Vec3, to: Vec3, place: number, earliest: number): Op {
    // A crane works its ops one after another (its idle pose between them is then well defined).
    let t = Math.max(earliest, lastEnd(ci)), waited = 0;
    const parks = new Map<number, number>();
    for (let guard = 0; guard < 600; guard++) {
      const o = draft(ci, l, kind, tripId, pick, to, place, t);
      const b = blockerOf(o);
      if (!b) { o.conflictWait = waited; ops.push(o); byCrane[ci].push(o); return o; }
      if ('park' in b) {
        const n = parks.get(b.park) ?? 0;
        parks.set(b.park, n + 1);
        if (n < 2 && park(b.park, o)) continue;
        // Could not move it aside now: try again a little later.
        waited += 1; t += 1;
        // Nothing else is scheduled from here on and that crane cannot be moved aside: every remaining try would
        // find the same blocker, so take them all at once (same end time and wait as trying one by one).
        if (n >= 2 && ops.every((x) => x.end + buf <= t - 1)) { for (let k = guard + 1; k < 600; k++) { waited += 1; t += 1; } break; }
        continue;
      }
      const nt = Math.max(t + 0.05, b.wait);
      waited += nt - t; t = nt;
    }
    // No clear slot found: keep the op and report the clash instead of failing the whole plan.
    const o = draft(ci, l, kind, tripId, pick, to, place, t);
    o.conflictWait = waited; ops.push(o); byCrane[ci].push(o);
    violations.push({ code: 'CRANE_CLASH', liftId: l.id });
    return o;
  }

  // ---------- yard slots: pieces set down at their real footprint inside the drawn yard ----------
  const YARD_GAP = 0.6, DUNNAGE = 0.3, FLAT = 1.2;
  const orderIdx = new Map(plan.order.map((id, i) => [id, i]));
  interface Stack { yard: number; x: number; y: number; w: number; d: number; pieces: { id: number; z: number; h: number; pickT: number }[] }
  const stacks: Stack[] = [];
  const slotOf = new Map<number, { stack: Stack; hook: Vec3 }>();
  const gridCache = new Map<string, Vec2[]>();
  /** 1 m grid points of yard y, nearest to crane ci first. */
  const yardGrid = (y: number, ci: number): Vec2[] => {
    const key = `${y}|${ci}`;
    let g = gridCache.get(key);
    if (!g) {
      const poly = p.yards[y].poly, { min, max } = bounds(poly), c = plan.cranes[ci].pos;
      g = [];
      for (let x = Math.ceil(min[0]); x <= max[0]; x += 1) for (let yy = Math.ceil(min[1]); yy <= max[1]; yy += 1) if (pointInPolygon([x, yy], poly)) g.push([x, yy]);
      g.sort((a, b) => dist(a, c) - dist(b, c));
      gridCache.set(key, g);
    }
    return g;
  };
  /** Pieces still lying on a stack at time t (picked ones have gone). */
  const present = (s: Stack, t: number) => s.pieces.filter((q) => !(q.pickT <= t));
  /** Where piece l (crane ci) goes down in yard y at about time t: on a matching stack whose top piece is needed
   *  later (so nothing is buried), else on free ground inside the polygon that the crane can lift at. */
  function yardSlot(y: number, l: Lift, ci: number, t: number): { stack: Stack; hook: Vec3 } | null {
    const yd = p.yards[y], c = plan.cranes[ci];
    const w = l.max[0] - l.min[0], d = l.max[1] - l.min[1], me = orderIdx.get(l.id) ?? 0;
    const hookAt = (s: Stack, z: number): Vec3 => [s.x, s.y, p.groundZ + z + l.height + p.riggingHeight];
    if (l.height <= FLAT) {
      for (const s of stacks) {
        if (s.yard !== y || Math.abs(s.w - w) > 0.3 || Math.abs(s.d - d) > 0.3) continue;
        const on = present(s, t);
        if (!on.length || on.length >= yd.stackLayers) continue;
        const top = on[on.length - 1];
        if (top.h > FLAT || (orderIdx.get(top.id) ?? 0) < me) continue;
        if (!canLift(c, s.x, s.y, l.load)) continue;
        const z = top.z + top.h + 0.1;
        return { stack: s, hook: hookAt(s, z) };
      }
    }
    const hw = w / 2 + YARD_GAP / 2, hd = d / 2 + YARD_GAP / 2;
    const busy = stacks.filter((s) => s.yard === y && present(s, t).length);
    for (const [x, yy] of yardGrid(y, ci)) {
      const corners: Vec2[] = [[x - hw, yy - hd], [x + hw, yy - hd], [x + hw, yy + hd], [x - hw, yy + hd]];
      if (!corners.every((q) => pointInPolygon(q, yd.poly))) continue;
      if (busy.some((s) => Math.abs(s.x - x) < hw + s.w / 2 + YARD_GAP / 2 && Math.abs(s.y - yy) < hd + s.d / 2 + YARD_GAP / 2)) continue;
      if (!canLift(c, x, yy, l.load)) continue;
      const s: Stack = { yard: y, x, y: yy, w, d, pieces: [] };
      stacks.push(s);
      return { stack: s, hook: hookAt(s, DUNNAGE) };
    }
    return null;
  }
  const canLift = (c: CraneInst, x: number, y: number, load: number) => { const cap = capacityAtPoint(c, s, [x, y]); return cap != null && cap + 1e-9 >= load; };

  /** Deliver a stock trip and set its pieces down in the yard (crane by crane, after their current work). */
  function deliverStock(trip: Trip) {
    const a0 = plan.assign.get(trip.liftIds[0]);
    if (!a0) return;
    const tr = startTrip(trip, craneFree(a0.crane));
    // Unload the piece needed last first, so the ones needed sooner end up on top (nothing gets buried).
    const unloadOrder = trip.liftIds.slice().sort((a, b) => (orderIdx.get(b) ?? 0) - (orderIdx.get(a) ?? 0));
    for (const yid of unloadOrder) {
      const yl = p.byId.get(yid)!, ya = plan.assign.get(yid)!;
      if (ya.route !== 'yard') continue;
      const slot = yardSlot(ya.yard, yl, ya.crane, Math.max(tr.atBay, craneFree(ya.crane)));
      if (!slot) violations.push({ code: 'YARD_FULL', liftId: yid, tripId: p.yards[ya.yard]?.name });
      const to = slot ? slot.hook : hookAtYard(ya.yard, yl);
      const o = placeOp(ya.crane, yl, 'unload', trip.id, hookAtBay(trip.bay, yl), to, L.yardHandlingMin, tr.atBay);
      if (slot) { slot.stack.pieces.push({ id: yid, z: to[2] - p.groundZ - yl.height - p.riggingHeight, h: yl.height, pickT: Infinity }); slotOf.set(yid, slot); }
      yardReady.set(yid, o.end);
      tr.firstLift = Math.min(tr.firstLift, o.start + o.empty);
      tr.lastClear = Math.max(tr.lastClear, o.clearAt);
      yardStock.push({ yard: ya.yard, t: o.end, d: 1 });
      checkCapacity(o, yl);
    }
    endTrip(trip, tr);
  }

  // ---------- trips ----------
  // ---------- queueing on site (trips allowed to): slots behind the bay along the way in ----------
  /** Queue slots usable behind bay b on the route from gate g: slot k stands k·pitch back from the bay. A slot is
   *  usable while it is still inside the site (not past the gate) and does not stand on a single-lane stretch the
   *  truck leaving the bay must drive back over. Counted from the bay; the first unusable slot ends the queue. */
  const slotCache = new Map<string, number>();
  const queueSlots = (b: number, g: number, path: Vec2[]): number => {
    const key = `${b}:${g}`;
    const hit = slotCache.get(key);
    if (hit != null) return hit;
    const total = pathLength(path);
    const outs = outGates.map((og) => outPath(b, og)).filter((o) => o.ok);
    const out = (outs.length ? outs : outGates.map((og) => outPath(b, og))).sort((x, y) => x.min - y.min)[0];
    let n = 0;
    for (let k = 1; k < 200; k++) {
      const s = total - k * pitch;
      if (s < TRUCK_BACK) break;
      const q = pointAlong(path, s), me = body(q.p, q.a);
      let blocks = false;
      if (out && out.path.length > 1) {
        const m = motion(out.path, 0, 1), steps = Math.max(2, Math.ceil(pathLength(out.path) / 2));
        for (let i = 1; i < steps && !blocks; i++) { const r = poseAt(m, i / steps); if (!twoWayAt(r.p) && segDist(me, body(r.p, r.a)) < TRUCK_GAP) blocks = true; }
      }
      if (blocks) break;
      n = k;
    }
    slotCache.set(key, n);
    return n;
  };
  /** Trucks queued for each bay: [t0, t1) while standing in the queue. */
  const queued: { t0: number; t1: number }[][] = p.bays.map(() => []);
  const waitingAt = (b: number, t: number) => queued[b].filter((q) => q.t0 <= t + 1e-9 && q.t1 > t + 1e-9).length;

  /** Holding areas: spot bookings, and the area (with a free spot) a truck from gate g can wait in for bay b. */
  const holds = p.holds ?? [];
  const holdUse: { spot: number; t0: number; t1: number }[][] = holds.map(() => []);
  type HoldPick = { h: number; spot: number; t0: number; m1: number; m2: number; leg1: Vec2[]; leg2: Vec2[] };
  const pickHold = (g: number, b: number, gateIn: number, bf0: number): HoldPick | null => {
    let best: HoldPick | null = null;
    if (g < 0) return best;
    for (let hi = 0; hi < holds.length; hi++) {
      const h = holds[hi];
      const d1 = p.pathHoldIn?.[g]?.[hi], d2 = p.pathHoldOut?.[hi]?.[b];
      if (!routeOk(d1) || !routeOk(d2) || !h.spots.length || !h.capacity) continue;
      const t0 = gateIn + minutes(d1!), m2 = minutes(d2!);
      if (t0 + m2 >= bf0 - 1e-6) continue; // would not wait: no reason to stop
      const t1 = bf0 - m2, busy = holdUse[hi].filter((u) => u.t0 < t1 && u.t1 > t0);
      if (busy.length >= h.capacity) continue;
      const taken = new Set(busy.map((u) => u.spot));
      let spot = 0;
      while (taken.has(spot)) spot++;
      const sp = h.spots[spot % h.spots.length].p;
      const leg1 = [...d1!.points, sp], leg2 = [sp, ...d2!.points];
      const m1 = minutes(d1!) + dist(h.entry, sp) / speed, m2b = m2 + dist(h.entry, sp) / speed;
      if (gateIn + m1 + m2b >= bf0 - 0.5) continue; // the detour to the spot eats the wait
      if (!best || m1 + m2b < best.m1 + best.m2) best = { h: hi, spot, t0: gateIn + m1, m1, m2: m2b, leg1, leg2 };
    }
    return best;
  };

  function startTrip(trip: Trip, jit: number): TripResult {
    // Entry gate: the one that gets the truck to its bay first (gate queue + drive).
    const gIn = reachable(inGates, (g) => inPath(g, trip.bay).ok, trip.bay, 'in');
    const typical = Math.min(...gIn.map((g) => inPath(g, trip.bay).min));
    const want = Math.max(0, jit - typical - trip.leadMin);
    let truck = 0;
    truckFree.forEach((f, i) => { if (f < truckFree[truck]) truck = i; });
    let ready = truckFree[truck];
    if (!Number.isFinite(ready)) {
      // Every truck is still on site with an unfinished trip: the fleet is too small for this plan.
      violations.push({ code: 'FLEET_SHORT', tripId: trip.id, limit: L.fleetSize });
      const open = [...tripRes.values()].filter((x) => !x.gateOut).sort((a, b) => a.atBay - b.atBay)[0];
      truck = open ? open.truck : 0;
      ready = (open ? open.lastClear + outPath(open.bay, outGates[0]).min : 0) + 2 * L.travelMin;
    }
    truckFree[truck] = Infinity; // busy until this trip leaves and returns
    const atGateReady = Math.max(want, ready);
    const bf0 = Number.isFinite(bayFree[trip.bay]) ? bayFree[trip.bay] : 0;
    const bay = p.bays[trip.bay];
    // Held off site (default): enter so as to reach the bay when it is free. A trip allowed to queue enters as
    // soon as it is there and waits on the site road behind its bay if the bay is still taken.
    let best: { g: number; gateIn: number; arrive: number } | null = null;
    for (const g of gIn) {
      const d = inPath(g, trip.bay).min;
      const gi = gateSlot(g, trip.queue ? atGateReady : Math.max(atGateReady, bf0 - d), false);
      const arr = gi + d;
      if (!best || Math.max(arr, bf0) < Math.max(best.arrive, bf0) - 1e-9) best = { g, gateIn: gi, arrive: arr };
    }
    const g = best!.g, ip = inPath(g, trip.bay), total = pathLength(ip.path);
    let gateIn = best!.gateIn;
    let q: { slot: number; s: number } | null = null;
    let hq: HoldPick | null = null;
    if (trip.queue && gateIn + ip.min < bf0 - 1e-6) {
      const slots = queueSlots(trip.bay, g, ip.path);
      // Road queue behind the bay full (or none possible): wait in a holding area if one is reached by road.
      if (waitingAt(trip.bay, gateIn + ip.min) >= slots) hq = pickHold(g, trip.bay, gateIn, bf0);
    }
    const held = hq && holdTrip(trip, hq, g, gateIn, atGateReady, truck, bf0);
    if (held) return held;
    if (trip.queue && gateIn + ip.min < bf0 - 1e-6) {
      const slots = queueSlots(trip.bay, g, ip.path);
      // A full queue (or none possible here): wait off site until a slot frees, or until the bay is free.
      for (let guard = 0; guard < 50; guard++) {
        const arr = gateIn + ip.min;
        if (arr >= bf0 - 1e-6) { q = null; break; }
        const ahead = waitingAt(trip.bay, arr);
        if (ahead < slots) { q = { slot: ahead + 1, s: total - (ahead + 1) * pitch }; break; }
        const free = queued[trip.bay].filter((x) => x.t0 <= arr + 1e-9 && x.t1 > arr + 1e-9).map((x) => x.t1).sort((x, y) => x - y)[0];
        gateIn = gateSlot(g, Math.min(free ?? bf0, bf0) - ip.min + 1e-3, false);
      }
      if (!q && slots === 0) gateIn = gateSlot(g, Math.max(gateIn, bf0 - ip.min), false);
    }
    const toSlot = q ? (q.s / total) * ip.min : ip.min;
    const firstPath = q ? slicePath(ip.path, 0, q.s) : ip.path;
    for (let guard = 0, w = blocked(firstPath, gateIn, toSlot, trip.id); w > 0 && guard < 60; guard++, w = blocked(firstPath, gateIn, toSlot, trip.id)) gateIn = gateSlot(g, gateIn + w, false);
    gateSlot(g, gateIn, true);
    let arrive: number, atBay: number, driveIn: number, queueWait = 0, queueRec: TripResult['queue'];
    if (q) {
      const t0 = gateIn + toSlot, t1 = Math.max(t0, bf0), last = Math.min(total, pitch) / total * ip.min;
      queueRec = { s: q.s, slot: q.slot, t0, t1 };
      queued[trip.bay].push({ t0, t1 });
      queueWait = t1 - t0;
      moves.push({ m: motion(firstPath, gateIn, toSlot), trip: trip.id });
      const pa = pointAlong(ip.path, q.s);
      parked.push({ pos: pa.p, a: pa.a, t0, t1, trip: trip.id });
      const lastPath = slicePath(ip.path, total - Math.min(total, pitch), total);
      moves.push({ m: motion(lastPath, t1, last), trip: trip.id });
      arrive = t1 + last; atBay = Math.max(arrive, bf0); driveIn = toSlot + last;
    } else {
      arrive = gateIn + ip.min;
      atBay = Math.max(arrive, Number.isFinite(bayFree[trip.bay]) ? bayFree[trip.bay] : arrive);
      driveIn = ip.min;
      moves.push({ m: motion(ip.path, gateIn, ip.min), trip: trip.id });
    }
    // A single lane cannot be passed while a truck stands on it with no departure time yet: report it.
    const inWay = standInWay(firstPath, gateIn, toSlot, trip.id);
    if (inWay) violations.push({ code: 'ROAD_BLOCKED', tripId: `${trip.id} / ${inWay}` });
    // Parked along the bay axis, facing the way it came in (as drawn in the 3D view).
    parked.push({ pos: bay.pos, a: parkHeading(bay.headingDeg, ip.path), t0: arrive, t1: Infinity, trip: trip.id });
    const r: TripResult = {
      id: trip.id, route: trip.route, truck, liftIds: trip.liftIds, bay: trip.bay, wantGate: atGateReady, gateIn, atBay,
      firstLift: Infinity, lastClear: atBay, gateOut: 0, gateWait: gateIn - atGateReady, bayWait: atBay - arrive, liftWait: 0,
      gateInIdx: g, gateOutIdx: -1, inPath: ip.path, outPath: [], driveInMin: driveIn, driveOutMin: 0, departBay: 0,
      queue: queueRec, queueWait,
      driveMin: 0, idleMin: 0, litres: 0, kgCO2e: 0, costTHB: 0,
    };
    bayFree[trip.bay] = Infinity; // occupied until it leaves
    tripRes.set(trip.id, r);
    return r;
  }
  /** A truck that waits in a holding area: gate → area (parks in its spot) → bay when the bay is about to be free. */
  function holdTrip(trip: Trip, hq: HoldPick, g: number, gateIn0: number, atGateReady: number, truck: number, bf0: number): TripResult | null {
    let gateIn = gateIn0;
    for (let guard = 0, w = blocked(hq.leg1, gateIn, hq.m1, trip.id); w > 0 && guard < 60; guard++, w = blocked(hq.leg1, gateIn, hq.m1, trip.id)) gateIn = gateSlot(g, gateIn + w, false);
    // Held up on the way in until there is no wait left: drive straight to the bay instead.
    if (gateIn + hq.m1 + hq.m2 >= bf0 - 0.5) return null;
    gateSlot(g, gateIn, true);
    const t0 = gateIn + hq.m1;
    let t1 = Math.max(t0, bf0 - hq.m2);
    for (let guard = 0, w = blocked(hq.leg2, t1, hq.m2, trip.id); w > 0 && guard < 60; guard++, w = blocked(hq.leg2, t1, hq.m2, trip.id)) t1 += w;
    holdUse[hq.h].push({ spot: hq.spot, t0, t1 });
    moves.push({ m: motion(hq.leg1, gateIn, hq.m1), trip: trip.id });
    moves.push({ m: motion(hq.leg2, t1, hq.m2), trip: trip.id });
    const arrive = t1 + hq.m2, atBay = Math.max(arrive, bf0), path = [...hq.leg1, ...hq.leg2.slice(1)];
    const inWay = standInWay(hq.leg2, t1, hq.m2, trip.id);
    if (inWay) violations.push({ code: 'ROAD_BLOCKED', tripId: `${trip.id} / ${inWay}` });
    parked.push({ pos: p.bays[trip.bay].pos, a: parkHeading(p.bays[trip.bay].headingDeg, path), t0: arrive, t1: Infinity, trip: trip.id });
    const r: TripResult = {
      id: trip.id, route: trip.route, truck, liftIds: trip.liftIds, bay: trip.bay, wantGate: atGateReady, gateIn, atBay,
      firstLift: Infinity, lastClear: atBay, gateOut: 0, gateWait: gateIn - atGateReady, bayWait: atBay - arrive, liftWait: 0,
      gateInIdx: g, gateOutIdx: -1, inPath: path, outPath: [], driveInMin: hq.m1 + hq.m2, departBay: 0, driveOutMin: 0,
      queue: { s: pathLength(hq.leg1), slot: hq.spot, t0, t1, hold: hq.h }, queueWait: t1 - t0,
      driveMin: 0, idleMin: 0, litres: 0, kgCO2e: 0, costTHB: 0,
    };
    bayFree[trip.bay] = Infinity;
    tripRes.set(trip.id, r);
    return r;
  }
  function endTrip(trip: Trip, r: TripResult, notBefore = 0) {
    // Exit gate: the one the truck can pass through first. The truck waits at the bay, not on the road.
    const ready = Math.max(r.lastClear + PULL_OUT_MIN, notBefore);
    let best: { g: number; out: number } | null = null;
    for (const g of reachable(outGates, (g) => outPath(trip.bay, g).ok, trip.bay, 'out')) {
      const d = outPath(trip.bay, g).min, out = gateSlot(g, ready + d, false);
      if (!best || out < best.out - 1e-9) best = { g, out };
    }
    const g = best!.g, op = outPath(trip.bay, g);
    // A truck parked ahead on the way out whose departure is not known yet: wait at the bay until it has gone.
    const ahead = standInWay(op.path, best!.out - op.min, op.min, trip.id);
    if (ahead) {
      if (waitingOut.get(ahead)?.behind === trip.id) violations.push({ code: 'ROAD_BLOCKED', tripId: `${trip.id} / ${ahead}` }); // each blocks the other
      else { waitingOut.set(trip.id, { trip, r, behind: ahead }); return; }
    }
    let depart = best!.out - op.min;
    for (let guard = 0, w = blocked(op.path, depart, op.min, trip.id); w > 0 && guard < 60; guard++, w = blocked(op.path, depart, op.min, trip.id)) depart = gateSlot(g, depart + w + op.min, false) - op.min;
    r.gateOut = gateSlot(g, depart + op.min, true);
    r.departBay = depart; r.gateOutIdx = g; r.outPath = op.path; r.driveOutMin = op.min;
    moves.push({ m: motion(op.path, depart, op.min), trip: trip.id });
    const stand = parked.find((x) => x.trip === trip.id);
    if (stand) stand.t1 = depart;
    // Trucks that were waiting behind this one can leave now (a little after it pulls away).
    for (const [id, w] of [...waitingOut]) if (w.behind === trip.id) { waitingOut.delete(id); endTrip(w.trip, w.r, depart + 0.5); }
    bayFree[trip.bay] = depart + 0.2;
    truckFree[r.truck] = r.gateOut + 2 * L.travelMin;
    r.driveMin = r.driveInMin + r.driveOutMin;
    r.idleMin = Math.max(0, r.gateOut - r.gateIn - r.driveMin);
    r.liftWait = Math.max(0, r.firstLift - r.atBay);
    r.litres = (r.driveMin * L.fuelDriveLph + r.idleMin * L.fuelIdleLph) / 60;
    r.kgCO2e = r.litres * L.emissionKgPerL;
    r.costTHB = L.tripCostTHB + ((r.gateOut - r.gateIn) / 60) * L.trailerHourlyTHB + r.litres * L.dieselTHBPerL;
  }
  const predsDone = (l: Lift) => Math.max(0, ...l.preds.map((q) => installEnd.get(q) ?? (plan.assign.has(q) ? Infinity : 0)));
  const craneFree = (ci: number) => Math.max(0, ...byCrane[ci].map((o) => o.end));

  const pending = new Map<string, number>(); // trip id → remaining direct lifts
  for (const t of plan.trips) pending.set(t.id, t.liftIds.filter((id) => plan.assign.get(id)?.route !== 'yard').length);

  // Stock trips come in at their place in the sequence, not when their first element is needed.
  const stockAt = new Map<number, Trip[]>();
  for (const t of plan.trips) if (t.unloadBefore != null) { const k = Math.min(t.unloadBefore, Math.max(0, plan.order.length - 1)); stockAt.set(k, [...(stockAt.get(k) ?? []), t]); }
  for (let oi = 0; oi < plan.order.length; oi++) {
    for (const st of stockAt.get(oi) ?? []) deliverStock(st);
    const id = plan.order[oi];
    const a = plan.assign.get(id);
    const l = p.byId.get(id)!;
    if (!a) continue;
    const trip = tripOf.get(id)!;
    const c = plan.cranes[a.crane];
    const ready = predsDone(l);
    if (!Number.isFinite(ready)) violations.push({ code: 'SUPPORT_ORDER', liftId: id });

    let tr = tripRes.get(trip.id);
    if (!tr) {
      tr = startTrip(trip, Math.max(craneFree(a.crane), Number.isFinite(ready) ? ready : 0));
      // Yard-bound items come off first, straight after arrival.
      {
        for (const yid of trip.liftIds.filter((x) => plan.assign.get(x)?.route === 'yard')) {
          const yl = p.byId.get(yid)!, ya = plan.assign.get(yid)!;
          const o = placeOp(ya.crane, yl, 'unload', trip.id, hookAtBay(trip.bay, yl), hookAtYard(ya.yard, yl), L.yardHandlingMin, tr.atBay);
          yardReady.set(yid, o.end);
          tr.firstLift = Math.min(tr.firstLift, o.start + o.empty);
          tr.lastClear = Math.max(tr.lastClear, o.clearAt);
          yardStock.push({ yard: ya.yard, t: o.end, d: 1 });
          checkCapacity(o, yl);
        }
        if (pending.get(trip.id) === 0) endTrip(trip, tr);
      }
    }

    const yslot = a.route === 'yard' ? slotOf.get(id) : undefined;
    const pick = a.route === 'yard' ? yslot?.hook ?? hookAtYard(a.yard, l) : hookAtBay(a.bay, l);
    const earliest = Math.max(Number.isFinite(ready) ? ready : 0, a.route === 'yard' ? yardReady.get(id) ?? 0 : tr.atBay);
    const o = placeOp(a.crane, l, 'install', trip.id, pick, hookAtSet(l), l.installMin, earliest);
    if (a.route === 'yard') {
      yardStock.push({ yard: a.yard, t: o.start + o.empty + o.rig, d: -1 });
      const q = yslot?.stack.pieces.find((x) => x.id === id);
      if (q) q.pickT = o.start + o.empty + o.rig;
    }
    installEnd.set(id, o.end);
    builtTop = Math.max(builtTop, l.topZ);
    checkCapacity(o, l);
    if (o.needZ > c.hookTopZ + 1e-9) violations.push({ code: 'HOOK_HEIGHT', liftId: id, value: o.needZ - p.groundZ, limit: c.hookTopZ - p.groundZ });

    if (a.route === 'direct') {
      tr.firstLift = Math.min(tr.firstLift, o.start + o.empty);
      tr.lastClear = Math.max(tr.lastClear, o.clearAt);
      const left = (pending.get(trip.id) ?? 1) - 1;
      pending.set(trip.id, left);
      if (left === 0) endTrip(trip, tr);
    }
  }

  // Anything still waiting (its blocker never left: should not happen) leaves now and is reported.
  for (const [id, w] of [...waitingOut]) { waitingOut.delete(id); violations.push({ code: 'ROAD_BLOCKED', tripId: `${id} / ${w.behind}` }); endTrip(w.trip, w.r); }

  function checkCapacity(o: Op, l: Lift) {
    const c = plan.cranes[o.crane];
    for (const pt of [o.pick, o.to]) {
      const cap = capacityAtPoint(c, s, [pt[0], pt[1]]);
      if (cap == null) violations.push({ code: 'REACH', liftId: l.id, value: radiusTo(c.pos, [pt[0], pt[1]]), limit: c.type.jib });
      else if (cap + 1e-9 < l.load) violations.push({ code: 'CAPACITY', liftId: l.id, value: l.load, limit: cap });
    }
  }

  // ---------- yard occupancy ----------
  const yardPeak = p.yards.map((y, yi) => {
    let n = 0, peak = 0;
    for (const e of yardStock.filter((x) => x.yard === yi).sort((a, b) => a.t - b.t || a.d - b.d)) { n += e.d; peak = Math.max(peak, n); }
    if (y.capacity > 0 && peak > y.capacity) violations.push({ code: 'YARD_CAPACITY', value: peak, limit: y.capacity });
    return peak;
  });

  // ---------- objectives ----------
  const trips = [...tripRes.values()].sort((a, b) => a.gateIn - b.gateIn);
  const makespan = Math.max(0, ...ops.map((o) => o.end));
  const cranes: CraneResult[] = plan.cranes.map((c, ci) => {
    const mine = byCrane[ci];
    const busy = mine.reduce((a, o) => a + o.end - o.start, 0);
    return {
      name: c.name, typeName: c.type.name, pos: c.pos, ops: mine.filter((o) => o.kind !== 'park').length, busyMin: busy, utilisation: makespan ? busy / makespan : 0,
      fixedTHB: c.type.fixedCost ?? 0, variableTHB: ((c.type.variableCostPerHour ?? 0) * makespan) / 60,
      conflictWaitMin: mine.reduce((a, o) => a + o.conflictWait, 0),
    };
  });
  const yardLifts = ops.filter((o) => o.kind === 'unload').length;
  const cb = {
    craneFixed: cranes.reduce((a, c) => a + c.fixedTHB, 0),
    craneVariable: cranes.reduce((a, c) => a + c.variableTHB, 0),
    truckTrips: trips.length * L.tripCostTHB,
    truckHours: trips.reduce((a, t) => a + ((t.gateOut - t.gateIn) / 60) * L.trailerHourlyTHB, 0),
    fuel: trips.reduce((a, t) => a + t.litres * L.dieselTHBPerL, 0),
    yardHandling: yardLifts * L.yardHandlingTHB,
  };
  const objectives = {
    time: makespan,
    cost: Object.values(cb).reduce((a, b) => a + b, 0),
    carbon: trips.reduce((a, t) => a + t.kgCO2e, 0),
    // Congestion: minutes trucks spend waiting on site (queued, at the bay, for the crane); waiting off site is travel.
    congestion: trips.reduce((a, t) => a + t.queueWait + t.bayWait + t.liftWait, 0),
  };
  const qe = trips.flatMap((t) => (t.queue && t.queue.t1 > t.queue.t0 ? [[t.queue.t0, 1], [t.queue.t1, -1]] : [])).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let qn = 0, queueMax = 0;
  for (const [, d] of qe) { qn += d; queueMax = Math.max(queueMax, qn); }
  return { ops, trips, cranes, yardPeak, violations, objectives, costBreakdown: cb, makespan, feasible: violations.length === 0, queueMax };
}

// ---------- crane geometry over time (exported for tests) ----------

const HOOK_BLOCK = 0.5;

export interface Pose {
  /** Jib heading (rad), trolley radius (m), hook level (abs z). */
  a: number; r: number; hookZ: number;
  /** What hangs below the hook: lowest point (abs z) and plan radius around the hook line. */
  bottomZ: number; hangR: number;
}

/** Crane pose during an op at time t (outside the op: its end pose).
 *  Hook level: empty move goes straight to the pick level; the loaded move rises to the travel
 *  height in its first half and lowers in the second. Rope + hook block + slings + element hang below. */
/** Smooth start and stop (0 → 1, zero speed at both ends). Values outside [0, 1] are clamped. */
const ease = (u: number) => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k); };
/** Share of a loaded move spent lifting off (and the same share lowering at the end). */
const LIFT_SHARE = 0.3;

export function opPose(cranes: CraneInst[], o: Op, t: number): Pose {
  const c = cranes[o.crane];
  const fromR = radiusTo(c.pos, [o.from[0], o.from[1]]);
  const x = Math.max(o.start, Math.min(o.end, t)) - o.start;
  const t1 = o.empty, t2 = t1 + o.rig, t3 = t2 + o.loaded;
  const hung = (hookZ: number, loaded: boolean) => (loaded ? { bottomZ: hookZ - o.sling - o.loadH, hangR: o.loadR } : { bottomZ: hookZ - HOOK_BLOCK, hangR: HOOK_BLOCK });
  if (x <= t1) {
    // Empty hook: slew, trolley and hoist together, each speeding up and slowing down smoothly.
    const k = ease(t1 ? x / t1 : 1), hookZ = o.from[2] + (o.pick[2] - o.from[2]) * k;
    return { a: o.sweep.a0 + o.sweep.d1 * k, r: fromR + (o.pickRadius - fromR) * k, hookZ, ...hung(hookZ, false) };
  }
  if (x <= t2) return { a: o.sweep.a0 + o.sweep.d1, r: o.pickRadius, hookZ: o.pick[2], ...hung(o.pick[2], true) };
  if (x <= t3) {
    // Loaded: lift off first, swing and trolley once clear (overlapping the end of the lift and the start of the
    // lowering), then set down slowly. Every motion eases in and out.
    const k = o.loaded ? (x - t2) / o.loaded : 1;
    const h = ease((k - LIFT_SHARE * 0.5) / (1 - LIFT_SHARE));
    const hookZ = k < LIFT_SHARE ? o.pick[2] + (o.travelZ - o.pick[2]) * ease(k / LIFT_SHARE)
      : k > 1 - LIFT_SHARE ? o.travelZ + (o.to[2] - o.travelZ) * ease((k - (1 - LIFT_SHARE)) / LIFT_SHARE) : o.travelZ;
    return { a: o.sweep.a0 + o.sweep.d1 + o.sweep.d2 * h, r: o.pickRadius + (o.dropRadius - o.pickRadius) * h, hookZ, ...hung(hookZ, true) };
  }
  return { a: o.sweep.a0 + o.sweep.d1 + o.sweep.d2, r: o.dropRadius, hookZ: o.to[2], ...hung(o.to[2], true) };
}

export const jibSegment = (c: CraneInst, a: number): [Vec2, Vec2] => {
  const u: Vec2 = [Math.cos(a), Math.sin(a)], back = counterJibOf(c.type);
  return [[c.pos[0] - u[0] * back, c.pos[1] - u[1] * back], [c.pos[0] + u[0] * c.type.jib, c.pos[1] + u[1] * c.type.jib]];
};
/** Hook point and jib line of a crane in a pose, from one cos/sin (same values as computing each on its own). */
interface PoseLines { hook: Vec2; jib: [Vec2, Vec2] }
function poseLines(c: CraneInst, q: Pose): PoseLines {
  const ca = Math.cos(q.a), sa = Math.sin(q.a), back = counterJibOf(c.type);
  return { hook: [c.pos[0] + ca * q.r, c.pos[1] + sa * q.r], jib: [[c.pos[0] - ca * back, c.pos[1] - sa * back], [c.pos[0] + ca * c.type.jib, c.pos[1] + sa * c.type.jib]] };
}

/** Plan clearance violated at one instant?
 *  Same height band: jib vs jib, and hanging loads vs each other where their heights overlap.
 *  Different heights: the upper crane's rope + hook + slings + element vs the lower jib and mast
 *  (only where the hanging part reaches down past the lower jib), and vs the lower hanging load. */
export function clashAt(up: CraneInst, pu: Pose, lo: CraneInst, pl: Pose, s: CraneSettings): boolean {
  return clashLines(up, pu, poseLines(up, pu), lo, pl, poseLines(lo, pl), s);
}
function clashLines(up: CraneInst, pu: Pose, U: PoseLines, lo: CraneInst, pl: Pose, Lo: PoseLines, s: CraneSettings): boolean {
  const hu = U.hook, hl = Lo.hook;
  const loadsOverlapZ = pu.bottomZ < lo.jibZ && pl.bottomZ < up.jibZ;
  if (loadsOverlapZ && dist(hu, hl) < s.jibBuffer + pu.hangR + pl.hangR) return true;
  if (Math.abs(up.jibZ - lo.jibZ) < s.verticalSeparation) {
    // A tower inside the other's swing is reported once (CRANE_HEIGHT); waiting cannot fix it.
    if (dist(up.pos, lo.pos) < sameBandReach(up, lo, s)) return false;
    return segDist(U.jib, Lo.jib) < s.jibBuffer;
  }
  // Upper jib over a hammerhead's tower top: the apex and its tie bars rise above the lower jib.
  // (When the upper jib can reach over the lower mast itself, simulate() reports CRANE_HEIGHT once instead.)
  const apex = craneApex(lo.type), clearUnder = up.jibZ - lo.jibZ - JIB_DEPTH - 1;
  if (apex > clearUnder && dist(up.pos, lo.pos) >= up.type.jib + s.jibBuffer) {
    const f = Math.max(0, Math.min(1, 1 - clearUnder / apex)), u: Vec2 = [Math.cos(pl.a), Math.sin(pl.a)];
    const back = counterJibOf(lo.type) * f, fwd = lo.type.jib * 0.66 * f;
    const top: [Vec2, Vec2] = [[lo.pos[0] - u[0] * back, lo.pos[1] - u[1] * back], [lo.pos[0] + u[0] * fwd, lo.pos[1] + u[1] * fwd]];
    if (segDist(U.jib, top) < s.jibBuffer) return true;
  }
  if (pu.bottomZ >= lo.jibZ + JIB_DEPTH) return false; // everything hanging passes above the lower jib
  return dist(hu, lo.pos) < s.jibBuffer + lo.type.baseSize / 2 + pu.hangR || pointSegDist(hu, Lo.jib) < s.jibBuffer + pu.hangR;
}
/** Two cranes at the same height clash for sure when a tower stands within the other's jib reach. */
const sameBandReach = (a: CraneInst, b: CraneInst, s: CraneSettings) => Math.max(a.type.jib, b.type.jib) + s.jibBuffer;
/** Depth of the lower jib structure above its reference level (m). */
const JIB_DEPTH = 1.5;

/** Does op o (any phase) come too close to crane cj standing still in `pose`, during [t0, t1]? */
export function opVsPose(cranes: CraneInst[], s: CraneSettings, o: Op, cj: number, pose: Pose, t0: number, t1: number): boolean {
  t0 = Math.max(t0, o.start - s.timeBufferMin); t1 = Math.min(t1, o.end + s.timeBufferMin);
  if (!(t1 >= t0)) return false;
  const a = cranes[o.crane], b = cranes[cj], aUp = a.jibZ >= b.jibZ;
  const at = (t: number) => { const q = opPose(cranes, o, t); return aUp ? gap(a, q, b, pose, s) : gap(b, pose, a, q, s); };
  return sweep(phaseCuts([o], t0, t1), (m) => isMoving(o, m), at, craneSpeed(a));
}

/** Time-sampled check over the shared window (incl. time buffer). */
export function opsClash(cranes: CraneInst[], s: CraneSettings, a: Op, b: Op): boolean {
  const t0 = Math.max(a.start, b.start) - s.timeBufferMin, t1 = Math.min(a.end, b.end) + s.timeBufferMin;
  if (t1 < t0) return false;
  const [ou, ol] = cranes[a.crane].jibZ >= cranes[b.crane].jibZ ? [a, b] : [b, a];
  const up = cranes[ou.crane], lo = cranes[ol.crane];
  const at = (t: number) => gap(up, opPose(cranes, ou, t), lo, opPose(cranes, ol, t), s);
  return sweep(phaseCuts([a, b], t0, t1), (m) => isMoving(a, m) || isMoving(b, m), at, craneSpeed(up) + craneSpeed(lo));
}

const isMoving = (o: Op, t: number) => { const x = t - o.start; return x > 0 && x < o.end - o.start && (x < o.empty || (x > o.empty + o.rig && x < o.empty + o.rig + o.loaded)); };
function phaseCuts(os: Op[], t0: number, t1: number): number[] {
  const cuts = [t0, t1];
  for (const o of os) for (const x of [o.start, o.start + o.empty, o.start + o.empty + o.rig, o.start + o.empty + o.rig + o.loaded, o.end]) if (x > t0 && x < t1) cuts.push(x);
  return cuts.sort((x, y) => x - y);
}
/** Fastest a point on the crane moves sideways (m/min): jib/counter-jib tip slewing plus trolley travel. */
const craneSpeed = (c: CraneInst) => (c.type.slewRadPerMin || 1) * Math.max(c.type.jib, counterJibOf(c.type)) + (c.type.trolleyMPerMin || 1);
/** Walk each phase window. Still phases need one look; moving ones step ahead by the time the cranes need
 *  to close the current gap at full speed (never less than SAMPLE_MIN), so no contact is skipped. */
function sweep(cuts: number[], moving: (t: number) => boolean, at: (t: number) => number, speed: number): boolean {
  for (let i = 0; i + 1 < cuts.length; i++) {
    const c0 = cuts[i], c1 = cuts[i + 1];
    if (c1 - c0 < 1e-9) continue;
    if (!moving((c0 + c1) / 2)) { if (at((c0 + c1) / 2) < 0) return true; continue; }
    for (let t = c0, guard = 0; guard < 20000; guard++) {
      const g = at(t);
      if (g < 0) return true;
      if (t >= c1) break;
      t = Math.min(c1, t + Math.max(SAMPLE_MIN, g / speed));
    }
  }
  return false;
}

/** clashAt as a number: < 0 = clash, otherwise the smallest plan gap (m) to any limit that could apply
 *  (height conditions ignored, so the gap is never overestimated). */
export function gap(up: CraneInst, pu: Pose, lo: CraneInst, pl: Pose, s: CraneSettings): number {
  const U = poseLines(up, pu), Lo = poseLines(lo, pl);
  if (clashLines(up, pu, U, lo, pl, Lo, s)) return -1;
  const hu = U.hook, hl = Lo.hook;
  let g = dist(hu, hl) - (s.jibBuffer + pu.hangR + pl.hangR);
  if (Math.abs(up.jibZ - lo.jibZ) < s.verticalSeparation) return Math.max(0, dist(up.pos, lo.pos) < sameBandReach(up, lo, s) ? g : Math.min(g, segDist(U.jib, Lo.jib) - s.jibBuffer));
  const apex = craneApex(lo.type), clearUnder = up.jibZ - lo.jibZ - JIB_DEPTH - 1;
  if (apex > clearUnder) g = Math.min(g, segDist(U.jib, [lo.pos, lo.pos]) - Math.max(lo.type.jib * 0.66, counterJibOf(lo.type)) - s.jibBuffer);
  g = Math.min(g, dist(hu, lo.pos) - (s.jibBuffer + lo.type.baseSize / 2 + pu.hangR), pointSegDist(hu, Lo.jib) - (s.jibBuffer + pu.hangR));
  return Math.max(0, g);
}

// ---------- 2D segment distance ----------
function pointSegDist(p: Vec2, [a, b]: [Vec2, Vec2]): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
export function segDist(A: [Vec2, Vec2], B: [Vec2, Vec2]): number {
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const d1 = cross(A[0], A[1], B[0]), d2 = cross(A[0], A[1], B[1]), d3 = cross(B[0], B[1], A[0]), d4 = cross(B[0], B[1], A[1]);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
  return Math.min(pointSegDist(A[0], B), pointSegDist(A[1], B), pointSegDist(B[0], A), pointSegDist(B[1], A));
}
