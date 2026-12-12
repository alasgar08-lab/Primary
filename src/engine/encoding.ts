// Random-key genome ↔ Plan (spec §2), in the style of GCrane's createOptimizationProblem decoder.
// Every gene is in [0,1]. Choices index into the *feasible* options for each element, so a decoded
// plan never assigns an element to a crane, bay or yard that cannot lift it (implicit repair).
import { canLift, radiusTo, type CraneInst, type Problem } from './model';
import { capacityAt } from '../cranes/types';
import type { RadiusTable } from './optimize';
import { packTrips, routeChoice, sequence, type Assign, type Plan } from './plan';
import type { Direction, ObjectiveId, PlanSettings, Route } from './settings';
import type { CraneType } from '../cranes/types';
import type { Vec2 } from '../site/types';

export const GENES_PER_LIFT = 6; // crane, bay, route, priority, arrival lead, queue on site

export interface OptOptions {
  /** 'user' = sequence from plan settings; 'direction' = one gene picks the sweep direction;
   *  'optimize' = priorities from genes (supports still respected). */
  sequenceMode: 'user' | 'direction' | 'optimize';
  /** Max minutes a trip may arrive ahead of just-in-time (logistics max arrival shift). */
  maxLeadMin: number;
}

export interface SlotGenes { typeGene: number | null; posGene: number | null; types: CraneType[]; positions: Vec2[] }

export interface Encoding {
  dims: number;
  /** Gene that picks the sweep direction ('direction' mode), else null. */
  dirGene: number | null;
  slots: SlotGenes[];
  liftIndex: Map<number, number>;
  decode(v: number[]): Plan;
  /** Genome reproducing a given plan's cranes/assignments as closely as the encoding allows. */
  encode(plan: Plan): number[];
}

const pick = <T,>(xs: T[], g: number): T => xs[Math.min(xs.length - 1, Math.floor(Math.max(0, Math.min(1, g)) * xs.length))];
const keyOf = (i: number, n: number) => (i + 0.5) / n;

export function makeEncoding(p: Problem, ps: PlanSettings, candidates: Vec2[], opt: OptOptions, table?: RadiusTable): Encoding {
  const nL = p.lifts.length, nB = p.bays.length;
  const liftPos = new Map(p.lifts.map((l, i) => [l.id, i]));
  /** Capacity check through the radius table when the crane sits on a candidate position. */
  const lifts = (c: CraneInst & { cand?: number }, point: number, xy: Vec2, load: number) => {
    if (table && c.cand != null) { const cap = capacityAt(c.type, table.data[c.cand * table.points + point], p.crane.capacityFactor); return cap != null && cap + 1e-9 >= load; }
    return canLift(c, p.crane, xy, load);
  };
  let k = 0;
  const slots: SlotGenes[] = p.slots.map((s) => {
    const types = s.typeMode === 'fixed' ? p.library.filter((t) => t.id === s.typeId) : (s.candidateTypeIds.length ? p.library.filter((t) => s.candidateTypeIds.includes(t.id)) : p.library);
    const positions = s.positionMode === 'fixed' && s.position ? [s.position] : candidates;
    return { typeGene: s.typeMode === 'optimize' && types.length > 1 ? k++ : null, posGene: s.positionMode === 'optimize' && positions.length > 1 ? k++ : null, types, positions };
  });
  const dirGene = opt.sequenceMode === 'direction' ? k++ : null;
  const base = k;
  const liftIndex = new Map(p.lifts.map((l, i) => [l.id, i]));
  const dims = base + GENES_PER_LIFT * p.lifts.length;
  const g = (v: number[], liftId: number, j: number) => v[base + GENES_PER_LIFT * liftIndex.get(liftId)! + j];

  function cranesFor(v: number[]): CraneInst[] {
    const out: CraneInst[] = [];
    p.slots.forEach((s, i) => {
      const sg = slots[i];
      if (!sg.types.length || !sg.positions.length) return;
      const type = sg.typeGene == null ? sg.types[0] : pick(sg.types, v[sg.typeGene]);
      const pos = sg.posGene == null ? sg.positions[0] : pick(sg.positions, v[sg.posGene]);
      const cand = sg.positions === candidates ? (sg.posGene == null ? 0 : Math.min(candidates.length - 1, Math.floor(Math.max(0, Math.min(1, v[sg.posGene])) * candidates.length))) : undefined;
      out.push({ slotId: s.id, name: s.name, type, pos, hookTopZ: p.groundZ + s.hookHeight, jibZ: p.groundZ + s.hookHeight + 3, ...(cand != null ? { cand } : {}) } as CraneInst);
    });
    return out;
  }

  function decode(v: number[]): Plan {
    const cranes = cranesFor(v);
    let order: number[], reordered = 0;
    if (opt.sequenceMode === 'optimize') {
      const s = { ...ps.sequence, mode: 'manual' as const, manualOrder: Object.fromEntries(p.lifts.map((l) => [String(l.id), g(v, l.id, 3)])) };
      ({ order } = sequence(p, s));
    } else if (dirGene != null) {
      ({ order } = sequence(p, { ...ps.sequence, mode: 'direction', direction: pick(DIRECTIONS, v[dirGene]) }));
    } else ({ order, reordered } = sequence(p, ps.sequence));

    const assign = new Map<number, Assign>();
    const unliftable: number[] = [];
    for (const id of order) {
      const l = p.byId.get(id)!;
      const li = liftPos.get(id)!;
      const options = cranes.map((c, ci) => ({ c, ci })).filter(({ c }) => lifts(c, li, l.center, l.load) && p.bays.some((b, bi) => lifts(c, nL + bi, b.pos, l.load)));
      if (!options.length) { unliftable.push(id); continue; }
      const { c, ci } = pick(options, g(v, id, 0));
      const bays = p.bays.map((b, bi) => ({ b, bi })).filter(({ b, bi }) => lifts(c, nL + bi, b.pos, l.load));
      const bay = pick(bays, g(v, id, 1)).bi;
      const choice = routeChoice(ps, id, l.ifcType);
      const want: Route = choice === 'auto' ? (g(v, id, 2) >= 0.5 ? 'yard' : 'direct') : choice;
      let route: Route = 'direct', yard = -1;
      if (want === 'yard') {
        const y = p.yards.map((yy, yi) => ({ yi, r: radiusTo(c.pos, yy.pos), ok: lifts(c, nL + nB + yi, yy.pos, l.load) })).filter((x) => x.ok).sort((a, b) => a.r - b.r)[0];
        if (y) { route = 'yard'; yard = y.yi; }
      }
      assign.set(id, { crane: ci, bay, route, yard });
    }
    // Gene 4 of a trip's first element: arrival shift for direct trips; how far forward a stock trip is delivered.
    // Gene 5: may the truck queue on site before its bay is free (else it is held off site).
    const trips = packTrips(p, order, assign, ps.yardLeadMin, (id) => g(v, id, 4))
      .map((t) => (t.route === 'yard' ? t : { ...t, leadMin: t.leadMin + g(v, t.liftIds[0], 4) * opt.maxLeadMin }))
      .map((t) => ({ ...t, queue: g(v, t.liftIds[0], 5) >= 0.5 }));
    return { cranes, order, assign, trips, craneSource: p.slots.map((s) => (s.typeMode === 'fixed' && s.positionMode === 'fixed' ? 'user' : 'baseline')), unliftable, reordered, ...(dirGene != null ? { direction: pick(DIRECTIONS, v[dirGene]) } : {}) };
  }

  function encode(plan: Plan): number[] {
    const v = Array(dims).fill(0.5);
    // Seed with lead 0 and the plan's own sequence/cranes/assignments.
    for (const l of p.lifts) { v[base + GENES_PER_LIFT * liftIndex.get(l.id)! + 4] = 0; v[base + GENES_PER_LIFT * liftIndex.get(l.id)! + 5] = 0.25; }
    if (dirGene != null) v[dirGene] = keyOf(Math.max(0, DIRECTIONS.indexOf(ps.sequence.direction)), DIRECTIONS.length);
    p.slots.forEach((s, i) => {
      const sg = slots[i], c = plan.cranes.find((x) => x.slotId === s.id);
      if (!c) return;
      if (sg.typeGene != null) v[sg.typeGene] = keyOf(Math.max(0, sg.types.findIndex((t) => t.id === c.type.id)), sg.types.length);
      if (sg.posGene != null) {
        let best = 0;
        sg.positions.forEach((q, j) => { if (radiusTo(q, c.pos) < radiusTo(sg.positions[best], c.pos)) best = j; });
        v[sg.posGene] = keyOf(best, sg.positions.length);
      }
    });
    const cranes = cranesFor(v);
    plan.order.forEach((id, rank) => { v[base + GENES_PER_LIFT * liftIndex.get(id)! + 3] = (rank + 0.5) / plan.order.length; });
    for (const [id, a] of plan.assign) {
      const l = p.byId.get(id)!, o = base + GENES_PER_LIFT * liftIndex.get(id)!;
      const li = liftPos.get(id)!;
      const options = cranes.map((c, ci) => ({ c, ci })).filter(({ c }) => lifts(c, li, l.center, l.load) && p.bays.some((b, bi) => lifts(c, nL + bi, b.pos, l.load)));
      const target = plan.cranes[a.crane];
      const j = options.findIndex(({ c }) => c.slotId === target.slotId);
      if (j < 0) continue;
      v[o] = keyOf(j, options.length);
      const c = options[j].c;
      const bays = p.bays.map((b, bi) => ({ b, bi })).filter(({ b, bi }) => lifts(c, nL + bi, b.pos, l.load));
      const bj = bays.findIndex((b) => b.bi === a.bay);
      if (bj >= 0) v[o + 1] = keyOf(bj, bays.length);
      v[o + 2] = a.route === 'yard' ? 0.75 : 0.25;
    }
    return v;
  }

  return { dims, dirGene, slots, liftIndex, decode, encode };
}

export const OBJECTIVE_IDS: ObjectiveId[] = ['time', 'cost', 'carbon', 'congestion'];
export const DIRECTIONS: Direction[] = ['xAsc', 'xDesc', 'yAsc', 'yDesc'];
/** Sweep direction a decoded genome uses (null when the mode does not pick one). */
export const directionOf = (enc: Encoding, v: number[]): Direction | null => (enc.dirGene == null ? null : pick(DIRECTIONS, v[enc.dirGene]));
