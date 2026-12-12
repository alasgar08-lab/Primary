// Engine input model (spec §2–4). Built once from a Project; plans and simulations read it.
// Ported concepts from III-GCrane v3.3.5 engine17: Zhang et al. motion time, conservative load chart,
// floor/stage precedence — here as per-element structural supports instead of whole-floor barriers.
import { elementWeight, groundZ, type Project, type Stage } from '../project/schema';
import { capacityAt, hoistSpeed, type CraneSettings, type CraneType, type LogisticsSettings, type ProjectCrane } from '../cranes/types';
import { closestOnSegment, dist, pointInPolygon, polygonArea } from '../site/geom';
import { buildRoadNet, drivePath, type DrivePath, type RoadInput, type RoadNet } from './roads';
import type { Vec2 } from '../site/types';

export type Vec3 = [number, number, number];

export interface Lift {
  id: number;
  name: string;
  ifcType: string;
  /** Plan centre and set-down level of the element. */
  center: Vec2;
  bottomZ: number;
  topZ: number;
  height: number;
  /** Plan bounding box. */
  min: Vec2;
  max: Vec2;
  /** Element weight + rigging (t). */
  load: number;
  stage: Stage;
  floor: number;
  /** Elements that must be installed first (direct structural supports). */
  preds: number[];
  rigMin: number;
  installMin: number;
}

export interface Bay { id: string; name: string; pos: Vec2; headingDeg: number }
/** Storage yard: drawn polygon; pieces are set down inside it by footprint, flat pieces stacked up to `stackLayers`. */
export interface Yard { id: string; name: string; pos: Vec2; capacity: number; areaM2: number; poly: Vec2[]; stackLayers: number }
/** Truck holding area: a drawn polygon where trucks allowed to queue wait (engine running) before going on to a
 *  bay. `entry` is where it meets the road; it is usable only if roads lead gate → entry → bay. */
export interface Hold { id: string; name: string; poly: Vec2[]; areaM2: number; capacity: number; entry: Vec2; spots: { p: Vec2; a: number }[] }
export interface Gate { id: string; name: string; pos: Vec2; canIn: boolean; canOut: boolean }

export interface Problem {
  lifts: Lift[];
  byId: Map<number, Lift>;
  slots: ProjectCrane[];
  library: CraneType[];
  bays: Bay[];
  yards: Yard[];
  /** First gate (kept for display code); all gates are in `gates`. */
  gate: Vec2 | null;
  gates: Gate[];
  roads: RoadNet | null;
  /** The drawn roads (centre line, width, one-way) — e.g. to tell whether a parked truck can be passed. */
  roadLines: RoadInput[];
  /** Drive paths gate → bay ([gate][bay]) and bay → gate ([bay][gate]) along the roads. */
  pathIn: DrivePath[][];
  pathOut: DrivePath[][];
  holds?: Hold[];
  /** Drive paths gate → holding entry ([gate][hold]) and holding entry → bay ([hold][bay]). */
  pathHoldIn?: DrivePath[][];
  pathHoldOut?: DrivePath[][];
  groundZ: number;
  /** Trailer bed height above ground (m). */
  bedHeight: number;
  /** Hook block + slings above the load (m), and clearance kept over installed work (m). */
  riggingHeight: number;
  clearance: number;
  crane: CraneSettings;
  log: LogisticsSettings;
  /** Working minutes per day (model time runs in working minutes). */
  dayMin: number;
}

/** Build the engine problem from the project (precast elements only). */
export function buildProblem(p: Project): Problem {
  const g = groundZ(p);
  const pre = p.elements.filter((e) => e.isPrecast);
  // Floors: storeys ranked by their lowest element; unnamed storeys fall back to 0.5 m level bands.
  const storeyZ = new Map<string, number>();
  for (const e of pre) storeyZ.set(e.storey, Math.min(storeyZ.get(e.storey) ?? Infinity, e.min[2]));
  const ranked = [...storeyZ.entries()].filter(([s]) => s).sort((a, b) => a[1] - b[1]).map(([s]) => s);
  const floorOf = (storey: string, z: number) => (storey && ranked.includes(storey) ? ranked.indexOf(storey) : Math.round((z - g) / 3));

  const s = p.cranes.settings;
  const lifts: Lift[] = pre.map((e) => ({
    id: e.expressId, name: e.name, ifcType: e.ifcType,
    center: [e.center[0], e.center[1]], bottomZ: e.min[2], topZ: e.max[2], height: e.max[2] - e.min[2],
    min: [e.min[0], e.min[1]], max: [e.max[0], e.max[1]],
    load: elementWeight(e, p.settings) + s.riggingMass,
    stage: e.stage, floor: floorOf(e.storey, e.min[2]), preds: [],
    rigMin: e.rigMinutes ?? p.settings.defaultRigMinutes[e.stage],
    installMin: e.installMinutes ?? p.settings.defaultInstallMinutes[e.stage],
  }));
  computeSupports(lifts);

  const shapes = p.site.shapes;
  const { bays, gates } = siteGatesBays(p);
  const { roads, roadLines, pathIn, pathOut } = siteRoutes(p, gates, bays);
  const { holds, pathHoldIn, pathHoldOut } = siteHolds(p, gates, bays, roads, roadLines, p.logistics.truckLengthM ?? 16.5);
  return {
    lifts, byId: new Map(lifts.map((l) => [l.id, l])),
    slots: p.cranes.cranes, library: p.cranes.library,
    bays,
    yards: shapes.filter((x) => x.layer === 'yard' && x.points.length >= 3).map((x, i) => ({ id: x.id, name: x.props.name ?? `Y${i + 1}`, pos: centroid(x.points), capacity: x.props.capacity ?? 0, areaM2: polygonArea(x.points), poly: x.points, stackLayers: Math.max(1, Math.round(x.props.stackLayers ?? 4)) })),
    gate: gates[0]?.pos ?? null, gates, roads, roadLines,
    pathIn, pathOut, holds, pathHoldIn, pathHoldOut,
    groundZ: g, bedHeight: 1.5, riggingHeight: s.slingHeight ?? 2, clearance: 1,
    crane: s, log: p.logistics, dayMin: Math.max(60, p.logistics.workEnd - p.logistics.workStart),
  };
}

/** An element depends on elements that hold it up: lower in assembly order, overlapping in plan,
 *  with their top at (or just below) its bottom. Columns on the ground have no predecessors. */
export function computeSupports(lifts: Lift[], tolXY = 0.05, tolZ = 0.3): void {
  const key = (l: Lift) => l.floor * 10 + l.stage;
  const sorted = lifts.slice().sort((a, b) => a.topZ - b.topZ);
  for (const e of lifts) {
    e.preds = [];
    for (const f of sorted) {
      if (f.topZ > e.bottomZ + tolZ) break;
      // Strictly earlier assembly step: neighbours of the same step (adjacent planks) never support each other.
      if (f === e || key(f) >= key(e) || f.topZ < e.bottomZ - tolZ) continue;
      if (f.max[0] + tolXY < e.min[0] || e.max[0] + tolXY < f.min[0] || f.max[1] + tolXY < e.min[1] || e.max[1] + tolXY < f.min[1]) continue;
      e.preds.push(f.id);
    }
  }
}

function centroid(pts: Vec2[]): Vec2 {
  let x = 0, y = 0;
  for (const p of pts) { x += p[0]; y += p[1]; }
  return [x / pts.length, y / pts.length];
}

// ---------------- crane motion (Zhang et al., as in GCrane movementTime) ----------------

export interface CraneInst {
  slotId: string;
  name: string;
  type: CraneType;
  pos: Vec2;
  /** Highest hook level (absolute z) and jib level (absolute z). */
  hookTopZ: number;
  jibZ: number;
}

const TAU = Math.PI * 2;
export const heading = (c: Vec2, p: Vec2) => Math.atan2(p[1] - c[1], p[0] - c[0]);
export const angleDelta = (a: number, b: number) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const radius = (c: Vec2, p: Vec2) => Math.hypot(p[0] - c[0], p[1] - c[1]);

/** Minutes to move the hook from a to b (3D, absolute z) carrying `load` t. */
export function moveTime(c: CraneInst, s: CraneSettings, a: Vec3, b: Vec3, load: number, viaZ?: number): number {
  const r1 = radius(c.pos, [a[0], a[1]]), r2 = radius(c.pos, [b[0], b[1]]);
  const dTheta = r1 > 1e-6 && r2 > 1e-6 ? Math.abs(angleDelta(heading(c.pos, [a[0], a[1]]), heading(c.pos, [b[0], b[1]]))) : 0;
  const tTrolley = Math.abs(r2 - r1) / (c.type.trolleyMPerMin || 1);
  const tSlew = dTheta / (c.type.slewRadPerMin || 1);
  const th = Math.max(tTrolley, tSlew) + s.alpha * Math.min(tTrolley, tSlew);
  const dz = viaZ != null ? Math.max(0, viaZ - a[2]) + Math.max(0, viaZ - b[2]) : Math.abs(b[2] - a[2]);
  const tv = dz / (hoistSpeed(c.type, load) || 1);
  return Math.max(th, tv) + s.beta * Math.min(th, tv);
}

/** Trailer bays and site gates from the site plan. */
export function siteGatesBays(p: Pick<Project, 'site'>): { bays: Bay[]; gates: Gate[] } {
  const shapes = p.site.shapes;
  const bays: Bay[] = shapes.filter((x) => x.layer === 'bay').map((x, i) => ({ id: x.id, name: x.props.name ?? `B${i + 1}`, pos: x.points[0], headingDeg: x.props.headingDeg ?? 0 }));
  let gates: Gate[] = shapes.filter((x) => x.layer === 'gate' && x.points.length)
    .map((x, i) => ({ id: x.id, name: x.props.name ?? `G${i + 1}`, pos: x.points[0], canIn: x.props.gateUse !== 'out', canOut: x.props.gateUse !== 'in' }));
  // All gates exit-only (or all entry-only): use them both ways rather than lock the site.
  if (gates.length && (!gates.some((g) => g.canIn) || !gates.some((g) => g.canOut))) gates = gates.map((g) => ({ ...g, canIn: true, canOut: true }));
  return { bays, gates };
}

/** Road network and every gate → bay / bay → gate route (shared by the simulator and the readiness check). */
export function siteRoutes(p: Pick<Project, 'site'>, gates: Gate[], bays: Bay[]) {
  const roadShapes = p.site.shapes.filter((x) => x.layer === 'road' && x.points.length >= 2);
  const roadLines: RoadInput[] = roadShapes.map((x) => ({ points: x.points, oneWay: !!x.props.oneWay, width: x.props.width ?? 7 }));
  const roads: RoadNet | null = roadLines.length ? buildRoadNet(roadLines) : null;
  return {
    roads, roadLines,
    pathIn: gates.map((g) => bays.map((b) => drivePath(roads, g.pos, b.pos))),
    pathOut: bays.map((b) => gates.map((g) => drivePath(roads, b.pos, g.pos))),
  };
}

/** Holding areas with their road entry, parking spots (truck length + 2 m by 4.5 m, along the longest edge, nearest
 *  the entry first) and routes. Capacity: the drawn value, else the number of spots that fit. */
export function siteHolds(p: Pick<Project, 'site'>, gates: Gate[], bays: Bay[], roads: RoadNet | null, roadLines: RoadInput[], truckLen = 16.5) {
  const holds: Hold[] = p.site.shapes.filter((x) => x.layer === 'holding' && x.points.length >= 3).map((x, i) => {
    const poly = x.points;
    // Entry: the point of the area nearest the road (a road running through it counts as touching it).
    let entry = centroid(poly), best = Infinity;
    for (const r of roadLines) for (let k = 0; k + 1 < r.points.length; k++) {
      const a = r.points[k], b = r.points[k + 1], n = Math.max(1, Math.ceil(dist(a, b) / 2));
      for (let j = 0; j <= n; j++) {
        const q: Vec2 = [a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n];
        if (pointInPolygon(q, poly)) { if (best > 0) { best = 0; entry = q; } continue; }
        for (let e = 0; e < poly.length; e++) { const c = closestOnSegment(q, poly[e], poly[(e + 1) % poly.length]); if (c.d < best) { best = c.d; entry = c.point; } }
      }
    }
    // Parking spots on a grid along the longest edge, fully inside the area.
    let ang = 0, le = -1;
    for (let e = 0; e < poly.length; e++) { const a = poly[e], b = poly[(e + 1) % poly.length], l = dist(a, b); if (l > le) { le = l; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
    const ux: Vec2 = [Math.cos(ang), Math.sin(ang)], uy: Vec2 = [-ux[1], ux[0]], L = truckLen + 2, W = 4.5;
    const loc = poly.map((q) => [q[0] * ux[0] + q[1] * ux[1], q[0] * uy[0] + q[1] * uy[1]]);
    const x0 = Math.min(...loc.map((q) => q[0])), x1 = Math.max(...loc.map((q) => q[0])), y0 = Math.min(...loc.map((q) => q[1])), y1 = Math.max(...loc.map((q) => q[1]));
    const at = (u: number, v: number): Vec2 => [u * ux[0] + v * uy[0], u * ux[1] + v * uy[1]];
    const spots: { p: Vec2; a: number }[] = [];
    for (let u = x0 + L / 2; u <= x1 - L / 2 + 1e-6; u += L) for (let v = y0 + W / 2; v <= y1 - W / 2 + 1e-6; v += W) {
      const c = at(u, v), hl = L / 2 - 0.02, hw = W / 2 - 0.02; // corners just inside, so spots against the edge count
      const corners = [at(u - hl, v - hw), at(u + hl, v - hw), at(u + hl, v + hw), at(u - hl, v + hw)];
      if (pointInPolygon(c, poly) && corners.every((q) => pointInPolygon(q, poly))) spots.push({ p: c, a: ang });
    }
    spots.sort((s1, s2) => dist(s1.p, entry) - dist(s2.p, entry));
    const capacity = Math.max(0, Math.round(x.props.capacity ?? 0)) || spots.length;
    return { id: x.id, name: x.props.name ?? `H${i + 1}`, poly, areaM2: polygonArea(poly), capacity, entry, spots };
  });
  return {
    holds,
    pathHoldIn: gates.map((g) => holds.map((h) => drivePath(roads, g.pos, h.entry))),
    pathHoldOut: holds.map((h) => bays.map((b) => drivePath(roads, h.entry, b.pos))),
  };
}

/** Counter-jib length (m); the library value, else a typical quarter of the jib. Used by clash checks and the 3D view alike. */
export const counterJibOf = (t: CraneType) => t.counterJib ?? Math.max(8, t.jib * 0.25);
/** Height of a hammerhead's tower top (apex + tie bars) above the jib (m); 0 for flat-top cranes. */
const apexCache = new WeakMap<CraneType, number>();
export const craneApex = (t: CraneType) => {
  let h = apexCache.get(t);
  if (h == null) { h = /flat|EC-B|CTT|MDT/i.test(t.name) ? 0 : Math.max(6, t.jib * 0.12); apexCache.set(t, h); }
  return h;
};

export const capacityAtPoint = (c: CraneInst, s: CraneSettings, p: Vec2) => capacityAt(c.type, radius(c.pos, p), s.capacityFactor);
export const canLift = (c: CraneInst, s: CraneSettings, p: Vec2, load: number) => { const cap = capacityAtPoint(c, s, p); return cap != null && cap + 1e-9 >= load; };
export const radiusTo = radius;

/** Model minutes → "D{n} HH:MM" using the working day window. */
export function clock(min: number, log: Pick<LogisticsSettings, 'workStart' | 'workEnd'>): { day: number; hhmm: string } {
  const day = Math.max(0, Math.floor(min / Math.max(60, log.workEnd - log.workStart)));
  const t = log.workStart + (min - day * (log.workEnd - log.workStart));
  const h = Math.floor(t / 60), m = Math.floor(t % 60);
  return { day: day + 1, hhmm: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` };
}
