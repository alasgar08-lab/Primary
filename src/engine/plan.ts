// A plan = every decision the optimizer (Phase 5) will make. Here: manual settings + baseline heuristics.
import { canLift, capacityAtPoint, moveTime, radiusTo, type CraneInst, type Lift, type Problem } from './model';
import { maxCapacity, maxRadius, type CraneType } from '../cranes/types';
import { dist } from '../site/geom';
import type { Vec2 } from '../site/types';

import type { Route, RouteChoice, SequenceSettings, PlanSettings, Direction } from './settings';
export type { Route, RouteChoice, SequenceSettings, PlanSettings, Direction } from './settings';

/** The user's choice for one element: element setting, else type setting, else direct. */
export const routeChoice = (ps: PlanSettings, id: number, ifcType: string): RouteChoice => ps.routeByElement[String(id)] ?? ps.routeByType[ifcType] ?? 'direct';
export { defaultPlanSettings } from './settings';

export interface Assign { crane: number; bay: number; route: Route; yard: number }
export interface Trip {
  id: string; liftIds: number[]; bay: number; route: Route;
  /** Minutes the trip arrives ahead of just-in-time. */
  leadMin: number;
  /** Stock trips: delivered and set down in the yard before the install at this index of plan.order
   *  (so delivery order is free of install order: stock can build up while the cranes do other work). */
  unloadBefore?: number;
  /** May enter the site before its bay is free and queue on the site road (engine running, counts as
   *  congestion); otherwise it is held off site until the bay will be free on arrival. */
  queue?: boolean;
}

export interface Plan {
  cranes: CraneInst[];
  order: number[];
  assign: Map<number, Assign>;
  trips: Trip[];
  /** How each crane slot was resolved (shown to the user). */
  craneSource: ('user' | 'baseline')[];
  /** Lifts that no crane can handle with the chosen cranes. */
  unliftable: number[];
  /** Manual order entries moved to respect supports. */
  reordered: number;
  /** Sweep direction the optimizer (or the quick run) picked, when it was left open. */
  direction?: Direction;
}

// ---------------- sequence ----------------

const coord = (l: Lift, d: Direction) => (d === 'xAsc' ? l.center[0] : d === 'xDesc' ? -l.center[0] : d === 'yAsc' ? l.center[1] : -l.center[1]);

/** Ready-list ordering: always pick, among lifts whose supports are placed, the one with the lowest key. */
export function sequence(p: Problem, s: SequenceSettings): { order: number[]; reordered: number } {
  const lifts = p.lifts;
  if (!lifts.length) return { order: [], reordered: 0 };
  const lo = Math.min(...lifts.map((l) => coord(l, s.direction)));
  const band = (l: Lift) => Math.floor((coord(l, s.direction) - lo) / Math.max(0.5, s.bandWidth) + 1e-9);
  const key = (l: Lift): number[] => {
    const m = s.mode === 'manual' ? s.manualOrder[String(l.id)] : undefined;
    if (m != null) return [l.floor, -1, m, 0, 0];
    return s.stageFirst ? [l.floor, l.stage, band(l), coord(l, s.direction), l.id] : [l.floor, 0, band(l), l.stage, coord(l, s.direction), l.id];
  };
  const cmp = (a: number[], b: number[]) => { for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (d) return d; } return 0; };
  const keys = new Map(lifts.map((l) => [l.id, key(l)]));
  const byKey = lifts.slice().sort((a, b) => cmp(keys.get(a.id)!, keys.get(b.id)!));
  const placed = new Set<number>();
  const ids = new Set(lifts.map((l) => l.id));
  const order: number[] = [];
  let reordered = 0;
  while (order.length < lifts.length) {
    let pick = byKey.find((l) => !placed.has(l.id) && l.preds.every((q) => placed.has(q) || !ids.has(q)));
    if (!pick) pick = byKey.find((l) => !placed.has(l.id))!; // support cycle: fall back to key order
    if (s.mode === 'manual' && byKey.find((l) => !placed.has(l.id)) !== pick) reordered++;
    placed.add(pick.id); order.push(pick.id);
  }
  return { order, reordered };
}

// ---------------- baseline decisions ----------------

/** Weight (min per metre of radius) that keeps lifts with the nearer crane. Tuned on the demo project. */
export const baselineTuning = { radiusWeight: 30 };

function resolveCranes(p: Problem, candidates: Vec2[]): { cranes: CraneInst[]; source: ('user' | 'baseline')[] } {
  const cranes: CraneInst[] = [], source: ('user' | 'baseline')[] = [];
  const covered = new Set<number>();
  const center: Vec2 = p.lifts.length ? [p.lifts.reduce((a, l) => a + l.center[0], 0) / p.lifts.length, p.lifts.reduce((a, l) => a + l.center[1], 0) / p.lifts.length] : [0, 0];
  const sample = candidates.length > 300 ? candidates.filter((_, i) => i % Math.ceil(candidates.length / 300) === 0) : candidates;
  for (const slot of p.slots) {
    const types = slot.typeMode === 'fixed' ? p.library.filter((t) => t.id === slot.typeId)
      : (slot.candidateTypeIds.length ? p.library.filter((t) => slot.candidateTypeIds.includes(t.id)) : p.library);
    const positions = slot.positionMode === 'fixed' && slot.position ? [slot.position] : sample;
    if (!types.length || !positions.length) continue;
    const mk = (type: CraneType, pos: Vec2): CraneInst => ({ slotId: slot.id, name: slot.name, type, pos, hookTopZ: p.groundZ + slot.hookHeight, jibZ: p.groundZ + slot.hookHeight + 3 });
    let best: { c: CraneInst; score: number } | null = null;
    for (const type of types) for (const pos of positions) {
      if (cranes.some((o) => dist(o.pos, pos) < (o.type.baseSize + type.baseSize) / 2 + 2)) continue;
      const c = mk(type, pos);
      let gain = 0;
      for (const l of p.lifts) if (!covered.has(l.id) && canLift(c, p.crane, l.center, l.load)) gain++;
      // More new coverage first, then spread away from other cranes (fewer jib conflicts), then cheaper and closer.
      const spread = cranes.length ? Math.min(...cranes.map((o) => dist(o.pos, pos))) : 0;
      const score = gain * 1e6 + spread * 20 - (type.fixedCost ?? 0) / 1e4 - dist(pos, center);
      if (!best || score > best.score) best = { c, score };
    }
    if (!best) continue;
    for (const l of p.lifts) if (canLift(best.c, p.crane, l.center, l.load)) covered.add(l.id);
    cranes.push(best.c);
    source.push(slot.typeMode === 'fixed' && slot.positionMode === 'fixed' ? 'user' : 'baseline');
  }
  return { cranes, source };
}

/** Manual-mode plan: user-set cranes, sequence and routes; remaining decisions by simple heuristics. */
export function baselinePlan(p: Problem, ps: PlanSettings, candidates: Vec2[], routeOverride?: Map<number, Route>): Plan {
  const { cranes, source } = resolveCranes(p, candidates);
  const { order, reordered } = sequence(p, ps.sequence);
  const assign = new Map<number, Assign>();
  const unliftable: number[] = [];
  const workload = cranes.map(() => 0);

  for (const id of order) {
    const l = p.byId.get(id)!;
    let best: { a: Assign; score: number } | null = null;
    cranes.forEach((c, ci) => {
      if (!canLift(c, p.crane, l.center, l.load)) return;
      const bays = p.bays.map((b, bi) => ({ bi, ok: canLift(c, p.crane, b.pos, l.load), r: radiusTo(c.pos, b.pos) })).filter((b) => b.ok).sort((a, b) => a.r - b.r);
      if (!bays.length) return;
      const bay = bays[0].bi;
      const est = moveTime(c, p.crane, [p.bays[bay].pos[0], p.bays[bay].pos[1], p.groundZ + 4], [l.center[0], l.center[1], l.topZ + 3], l.load) * 2 + l.rigMin + l.installMin;
      const choice = routeChoice(ps, id, l.ifcType);
      const wanted: Route = routeOverride?.get(id) ?? (choice === 'auto' ? ps.autoRoutes[String(id)] ?? 'direct' : choice);
      let route: Route = 'direct', yard = -1;
      if (wanted === 'yard') {
        const yi = p.yards.map((y, k) => ({ k, ok: canLift(c, p.crane, y.pos, l.load), r: radiusTo(c.pos, y.pos) })).filter((y) => y.ok).sort((a, b) => a.r - b.r)[0];
        if (yi) { route = 'yard'; yard = yi.k; }
      }
      // Balance workload, but prefer the nearer crane so cranes keep to their own part of the building.
      const score = workload[ci] + est + baselineTuning.radiusWeight * radiusTo(c.pos, l.center);
      if (!best || score < best.score) best = { a: { crane: ci, bay, route, yard }, score };
    });
    if (!best) { unliftable.push(id); continue; }
    const b = best as { a: Assign; score: number };
    assign.set(id, b.a);
    workload[b.a.crane] += b.score - workload[b.a.crane] - baselineTuning.radiusWeight * radiusTo(cranes[b.a.crane].pos, l.center);
  }

  return { cranes, order, assign, trips: packTrips(p, order, assign, ps.yardLeadMin), craneSource: source, unliftable, reordered };
}

/** Pack lifts into trailer trips in install order, per bay, within piece and payload limits.
 *  Direct and yard-bound elements travel on separate trips. A stock (yard) trip is delivered before the
 *  install at `unloadBefore`: by default about `yardLeadMin` of install work ahead of its first element;
 *  `stockEarly(firstLiftId)` (0–1, from the optimizer) moves it further forward, up to the start. */
export function packTrips(p: Problem, order: number[], assign: Map<number, Assign>, yardLeadMin: number, stockEarly?: (firstLiftId: number) => number): Trip[] {
  const trips: (Trip & { load: number })[] = [];
  const open = new Map<string, Trip & { load: number }>();
  for (const id of order) {
    const a = assign.get(id);
    if (!a) continue;
    const l = p.byId.get(id)!;
    const key = `${a.bay}|${a.route}`;
    let t = open.get(key);
    if (!t || t.liftIds.length >= p.log.maxPiecesPerTrip || t.load + l.load - p.crane.riggingMass > p.log.payloadT + 1e-9) {
      t = { id: `T${trips.length + 1}`, liftIds: [], bay: a.bay, route: 'yard', leadMin: 0, load: 0 };
      trips.push(t); open.set(key, t);
    }
    t.liftIds.push(id); t.load += l.load - p.crane.riggingMass;
  }
  const idx = new Map(order.map((id, i) => [id, i]));
  const nCranes = Math.max(1, p.slots.length);
  return trips.map((t): Trip => {
    const stock = t.liftIds.every((id) => assign.get(id)!.route === 'yard');
    if (!stock) return { id: t.id, liftIds: t.liftIds, bay: t.bay, route: 'direct', leadMin: 0 };
    const first = Math.min(...t.liftIds.map((id) => idx.get(id) ?? 0));
    let k = first, acc = 0;
    while (k > 0 && acc < yardLeadMin) { k--; const l = p.byId.get(order[k]); acc += l ? (l.rigMin + l.installMin + 4) / nCranes : 0; }
    const early = Math.max(0, Math.min(1, stockEarly?.(t.liftIds[0]) ?? 0));
    return { id: t.id, liftIds: t.liftIds, bay: t.bay, route: 'yard', leadMin: 0, unloadBefore: Math.max(0, Math.round(k * (1 - early))) };
  });
}

export const craneSummary = (c: CraneInst) => ({ reach: maxRadius(c.type), max: maxCapacity(c.type) });
export { capacityAtPoint };
