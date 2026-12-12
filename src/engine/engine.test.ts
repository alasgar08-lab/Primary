import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseProject } from '../project/schema';
import { buildProblem, clock, computeSupports, moveTime, type CraneInst, type Lift } from './model';
import { baselinePlan, sequence, defaultPlanSettings } from './plan';
import { clashAt, opPose, segDist, simulate, type Pose } from './simulate';
import { distanceToPolyline } from '../site/geom';
import { projectCandidates } from '../site/derived';
import { defaultCraneSettings, newCraneType } from '../cranes/types';
import { pointInPolygon } from '../site/geom';

const demo = parseProject(JSON.parse(readFileSync('samples/Demo Project/project.json', 'utf8')));
const prob = buildProblem(demo);
const cands = projectCandidates(demo).points;

describe('motion time (Zhang et al.)', () => {
  const s = { ...defaultCraneSettings(), alpha: 0.25, beta: 0.75 };
  const c: CraneInst = { slotId: 'c', name: 'c', pos: [0, 0], hookTopZ: 40, jibZ: 43,
    type: { ...newCraneType('t'), trolleyMPerMin: 60, slewRadPerMin: Math.PI, hoistCurve: [[0, 60], [10, 30]] } };
  it('combines trolley/slew with α and horizontal/vertical with β', () => {
    // trolley 10→40 m = 0.5 min; slew 90° = 0.5 min → th = 0.5 + 0.25·0.5 = 0.625
    // vertical 0→30 m empty = 0.5 min → t = 0.625 + 0.75·0.5 = 1.0
    expect(moveTime(c, s, [10, 0, 0], [0, 40, 30], 0)).toBeCloseTo(1.0, 9);
    // loaded 10 t: hoist 30 m/min → tv = 1.0 → t = max(0.625,1) + 0.75·0.625
    expect(moveTime(c, s, [10, 0, 0], [0, 40, 30], 10)).toBeCloseTo(1 + 0.75 * 0.625, 9);
    // via a travel height: up 50, down 20 → 70 m / 60 = 1.1667
    expect(moveTime(c, s, [10, 0, 0], [10, 0, 30], 0, 50)).toBeCloseTo(70 / 60, 9);
  });
});

describe('supports and sequence', () => {
  it('finds structural supports from geometry', () => {
    const byName = new Map(prob.lifts.map((l) => [l.name, l]));
    const name = (id: number) => prob.byId.get(id)!.name;
    expect(byName.get('C-1-A1')!.preds).toEqual([]);
    expect(byName.get('B-1-XA1')!.preds.map(name).sort()).toEqual(['C-1-A1', 'C-1-A2']);
    expect(byName.get('HC-1-1A-1')!.preds.map(name).every((n) => n.startsWith('B-1-'))).toBe(true);
    expect(byName.get('C-2-A1')!.preds.length).toBeGreaterThan(0);
  });
  it('never lets two elements of the same assembly step depend on each other', () => {
    const key = (l: Lift) => l.floor * 10 + l.stage;
    for (const l of prob.lifts) for (const q of l.preds) expect(key(prob.byId.get(q)!)).toBeLessThan(key(l));
  });
  it('orders supports first, sweeps in the chosen direction, and follows a manual order where possible', () => {
    for (const dir of ['xAsc', 'xDesc', 'yAsc', 'yDesc'] as const) {
      const { order } = sequence(prob, { ...defaultPlanSettings().sequence, direction: dir });
      const pos = new Map(order.map((id, i) => [id, i]));
      for (const l of prob.lifts) for (const q of l.preds) expect(pos.get(q)!).toBeLessThan(pos.get(l.id)!);
      const firstCols = order.slice(0, 3).map((id) => prob.byId.get(id)!.center);
      const lastOfFloor1 = order.filter((id) => prob.byId.get(id)!.floor === 0).map((id) => prob.byId.get(id)!.center);
      const along = (c: [number, number]) => (dir === 'xAsc' ? c[0] : dir === 'xDesc' ? -c[0] : dir === 'yAsc' ? c[1] : -c[1]);
      expect(along(firstCols[0])).toBeLessThanOrEqual(along(lastOfFloor1[lastOfFloor1.length - 1]));
    }
    // Manual: ask for a slab first — it must still wait for its beams.
    const slab = prob.lifts.find((l) => l.ifcType === 'IfcSlab' && l.floor === 0)!;
    const col = prob.lifts.find((l) => l.name === 'C-1-C5')!;
    const r = sequence(prob, { ...defaultPlanSettings().sequence, mode: 'manual', manualOrder: { [slab.id]: 0, [col.id]: 1 } });
    expect(r.order[0]).toBe(col.id);
    expect(r.order.indexOf(slab.id)).toBeGreaterThan(r.order.indexOf(slab.preds[0]));
    expect(r.reordered).toBeGreaterThan(0);
  });
});

describe('simulation on the demo project', () => {
  const plan = baselinePlan(prob, demo.plan, cands);
  const r = simulate(prob, plan);
  const L = demo.logistics, S = demo.cranes.settings;

  it('uses the user-set crane and fills the optimize slot', () => {
    expect(plan.cranes[0].pos).toEqual([0, 24]);
    expect(plan.craneSource).toEqual(['user', 'baseline']);
    expect(plan.unliftable).toEqual([]);
  });
  it('installs every precast element once, with no violations', () => {
    const installs = r.ops.filter((o) => o.kind === 'install').map((o) => o.liftId).sort((a, b) => a - b);
    expect(installs).toEqual(prob.lifts.map((l) => l.id).sort((a, b) => a - b));
    expect(r.violations).toEqual([]);
    expect(r.feasible).toBe(true);
  });
  it('never overlaps two ops on one crane and installs supports first', () => {
    for (let c = 0; c < plan.cranes.length; c++) {
      const mine = r.ops.filter((o) => o.crane === c).sort((a, b) => a.start - b.start);
      for (let i = 1; i < mine.length; i++) expect(mine[i].start).toBeGreaterThanOrEqual(mine[i - 1].end - 1e-9);
    }
    const end = new Map(r.ops.filter((o) => o.kind === 'install').map((o) => [o.liftId, o.end]));
    for (const o of r.ops.filter((x) => x.kind === 'install')) for (const q of prob.byId.get(o.liftId)!.preds) expect(o.start).toBeGreaterThanOrEqual(end.get(q)! - 1e-9);
  });
  it('lifts only after the trailer is at the bay; one trailer per bay; gate headway kept', () => {
    const trip = new Map(r.trips.map((t) => [t.id, t]));
    for (const o of r.ops.filter((x) => x.kind === 'install')) expect(o.start).toBeGreaterThanOrEqual(trip.get(o.tripId)!.atBay - 1e-9);
    for (let b = 0; b < prob.bays.length; b++) {
      const at = r.trips.filter((t) => t.bay === b).sort((x, y) => x.atBay - y.atBay);
      for (let i = 1; i < at.length; i++) expect(at[i].atBay).toBeGreaterThanOrEqual(at[i - 1].lastClear - 1e-9);
    }
    const gate = r.trips.flatMap((t) => [t.gateIn, t.gateOut]).sort((a, b) => a - b);
    for (let i = 1; i < gate.length; i++) expect(gate[i] - gate[i - 1]).toBeGreaterThanOrEqual(L.gateHeadwayMin - 1e-6);
    // a truck is not on two trips at once (gate out + return travel before next gate in)
    for (let k = 0; k < L.fleetSize; k++) {
      const mine = r.trips.filter((t) => t.truck === k).sort((a, b) => a.gateIn - b.gateIn);
      for (let i = 1; i < mine.length; i++) expect(mine[i].gateIn).toBeGreaterThanOrEqual(mine[i - 1].gateOut + 2 * L.travelMin - 1e-6);
    }
  });
  it('computes carbon and cost from the same litres (spec item 14)', () => {
    for (const t of r.trips) {
      expect(t.driveMin + t.idleMin).toBeCloseTo(t.gateOut - t.gateIn, 6);
      expect(t.litres).toBeCloseTo((t.driveMin * L.fuelDriveLph + t.idleMin * L.fuelIdleLph) / 60, 9);
      expect(t.kgCO2e).toBeCloseTo(t.litres * L.emissionKgPerL, 9);
    }
    expect(r.objectives.carbon).toBeCloseTo(r.trips.reduce((a, t) => a + t.kgCO2e, 0), 6);
    expect(r.objectives.cost).toBeCloseTo(Object.values(r.costBreakdown).reduce((a, b) => a + b, 0), 6);
    expect(r.objectives.congestion).toBeCloseTo(r.trips.reduce((a, t) => a + t.queueWait + t.bayWait + t.liftWait, 0), 6);
    expect(r.costBreakdown.craneFixed).toBe(2 * 1_800_000);
  });
  it('keeps the upper hanging load clear of the lower jib, mast and load (independent check, 0.25 min samples)', () => {
    const [c0, c1] = plan.cranes;
    const upper = c0.jibZ > c1.jibZ ? 0 : 1;
    const cu = plan.cranes[upper], cl = plan.cranes[1 - upper];
    let checked = 0, below = 0;
    for (const a of r.ops.filter((o) => o.crane === upper)) for (const b of r.ops.filter((o) => o.crane !== upper)) {
      for (let t = Math.max(a.start, b.start); t <= Math.min(a.end, b.end); t += 0.25) {
        const pa = opPose(plan.cranes, a, t), pb = opPose(plan.cranes, b, t);
        const hu: [number, number] = [cu.pos[0] + Math.cos(pa.a) * pa.r, cu.pos[1] + Math.sin(pa.a) * pa.r];
        const hl: [number, number] = [cl.pos[0] + Math.cos(pb.a) * pb.r, cl.pos[1] + Math.sin(pb.a) * pb.r];
        checked++;
        if (pa.bottomZ < cl.jibZ && pb.bottomZ < cu.jibZ) expect(Math.hypot(hu[0] - hl[0], hu[1] - hl[1])).toBeGreaterThanOrEqual(S.jibBuffer + pa.hangR + pb.hangR - 0.3);
        if (pa.bottomZ >= cl.jibZ + 1.5) continue;
        below++;
        const jib: [[number, number], [number, number]] = [cl.pos, [cl.pos[0] + Math.cos(pb.a) * cl.type.jib, cl.pos[1] + Math.sin(pb.a) * cl.type.jib]];
        expect(segDist([hu, hu], jib)).toBeGreaterThanOrEqual(S.jibBuffer + pa.hangR - 0.3);
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(below).toBeGreaterThan(0);
  });
  it('is fast enough to run inside an optimizer', () => {
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) simulate(prob, baselinePlan(prob, demo.plan, cands));
    expect((performance.now() - t0) / 5).toBeLessThan(500);
  });
  it('formats model minutes as working-day clock time', () => {
    expect(clock(0, L)).toEqual({ day: 1, hhmm: '08:00' });
    expect(clock(540 + 30, L)).toEqual({ day: 2, hhmm: '08:30' });
  });
});

describe('yard routing (spec item 8)', () => {
  it('unloads to the yard first, then installs from the yard; respects yard capacity check', () => {
    const settings = { ...demo.plan, routeByType: { IfcSlab: 'yard' as const }, yardLeadMin: 60 };
    const plan = baselinePlan(prob, settings, cands);
    const r = simulate(prob, plan);
    const slabs = new Set(prob.lifts.filter((l) => l.ifcType === 'IfcSlab').map((l) => l.id));
    const yardAssigned = [...plan.assign.entries()].filter(([, a]) => a.route === 'yard').map(([id]) => id);
    expect(yardAssigned.length).toBeGreaterThan(0);
    expect(yardAssigned.every((id) => slabs.has(id))).toBe(true);
    for (const id of yardAssigned) {
      const un = r.ops.find((o) => o.kind === 'unload' && o.liftId === id)!;
      const ins = r.ops.find((o) => o.kind === 'install' && o.liftId === id)!;
      expect(ins.start).toBeGreaterThanOrEqual(un.end - 1e-9);
    }
    expect(r.costBreakdown.yardHandling).toBe(yardAssigned.length * demo.logistics.yardHandlingTHB);
    expect(r.yardPeak[0]).toBeGreaterThan(0);
    // Regression: stock trips must not deadlock a bay held by an open direct trip.
    for (const tr of r.trips) for (const k of ['gateIn', 'atBay', 'firstLift', 'gateOut'] as const) expect(Number.isFinite(tr[k])).toBe(true);
    expect(Number.isFinite(r.makespan)).toBe(true);
    expect(r.violations.filter((v) => v.code !== 'YARD_CAPACITY')).toEqual([]);
    const cap = r.violations.filter((v) => v.code === 'YARD_CAPACITY');
    expect(cap.length > 0).toBe(r.yardPeak[0] > prob.yards[0].capacity);
    // Pieces lie inside the drawn yard, spread over many spots and stacked, never with one needed sooner buried.
    const put = yardAssigned.map((id) => ({ id, to: r.ops.find((o) => o.kind === 'unload' && o.liftId === id)!.to, un: r.ops.find((o) => o.kind === 'unload' && o.liftId === id)!.end, ins: r.ops.find((o) => o.kind === 'install' && o.liftId === id)!.start }));
    for (const q of put) expect(pointInPolygon([q.to[0], q.to[1]], prob.yards[0].poly)).toBe(true);
    expect(new Set(put.map((q) => `${q.to[0]},${q.to[1]}`)).size).toBeGreaterThan(1);
    expect(put.some((q) => put.some((o) => o !== q && o.to[0] === q.to[0] && o.to[1] === q.to[1] && o.to[2] > q.to[2] + 0.1 && o.un < q.ins))).toBe(true);
    for (const lo of put) for (const hi of put) {
      if (hi.to[0] !== lo.to[0] || hi.to[1] !== lo.to[1] || hi.to[2] <= lo.to[2] + 0.1) continue;
      if (hi.un < lo.ins && lo.un < hi.ins) expect(hi.ins).toBeLessThanOrEqual(lo.ins);
    }
  });
});

describe('supports on a hand-made stack', () => {
  it('links slab → beams → columns', () => {
    const mk = (id: number, x0: number, x1: number, z0: number, z1: number, stage: 0 | 1 | 2): Lift => ({
      id, name: String(id), ifcType: '', center: [(x0 + x1) / 2, 0], bottomZ: z0, topZ: z1, height: z1 - z0, min: [x0, -0.2], max: [x1, 0.2], load: 1, stage, floor: 0, preds: [], rigMin: 1, installMin: 1,
    });
    const ls = [mk(1, -0.2, 0.2, 0, 3, 0), mk(2, 5.8, 6.2, 0, 3, 0), mk(3, -0.2, 6.2, 3, 3.6, 1), mk(4, 0, 6, 3.6, 3.9, 2), mk(5, 6, 12, 3.6, 3.9, 2)];
    computeSupports(ls);
    expect(ls.map((l) => l.preds.sort())).toEqual([[], [], [1, 2], [3], [3]]);
  });
});

describe('hanging load vs the other crane (different heights)', () => {
  const S = { ...defaultCraneSettings(), jibBuffer: 3, verticalSeparation: 4 };
  const mk = (pos: [number, number], jibZ: number): CraneInst => ({ slotId: 'x', name: 'x', pos, hookTopZ: jibZ - 3, jibZ, type: { ...newCraneType('t'), jib: 50, counterJib: 0, baseSize: 6 } });
  const lower = mk([0, 0], 33), upper = mk([20, -30], 43);
  const lowerPose: Pose = { a: 0, r: 10, hookZ: 30, bottomZ: 29.5, hangR: 0.5 }; // jib along +x, empty hook at (10,0)
  // Upper hook above (25, d) on the lower jib line.
  const upPose = (d: number, bottomZ: number, hangR: number): Pose => { const dx = 25 - 20, dy = d + 30; return { a: Math.atan2(dy, dx), r: Math.hypot(dx, dy), hookZ: bottomZ + 2 + 1, bottomZ, hangR }; };
  it('ignores a load that hangs entirely above the lower jib', () => {
    expect(clashAt(upper, upPose(1, 36, 1.5), lower, lowerPose, S)).toBe(false);
  });
  it('flags rope/slings/element that reach down past the lower jib', () => {
    expect(clashAt(upper, upPose(1, 20, 1.5), lower, lowerPose, S)).toBe(true);
  });
  it('widens the clearance by the size of the hanging element', () => {
    expect(clashAt(upper, upPose(4.5, 20, 0.5), lower, lowerPose, S)).toBe(false); // empty hook: 4.5 ≥ 3 + 0.5
    expect(clashAt(upper, upPose(4.5, 20, 2), lower, lowerPose, S)).toBe(true);   // 4 m wide panel: 4.5 < 3 + 2
  });
  it('keeps two hanging loads apart where their heights overlap', () => {
    const lo: Pose = { a: 0, r: 25, hookZ: 12, bottomZ: 8, hangR: 1 };   // lower hook at (25, 0)
    expect(clashAt(upper, upPose(4.5, 8, 1), lower, lo, S)).toBe(true);  // hooks 4.5 m apart < 3 + 1 + 1
    expect(clashAt(upper, upPose(9, 8, 1), lower, lo, S)).toBe(false);
  });
});

describe('route search for auto elements (spec item 8)', async () => {
  const { optimizeRoutes } = await import('./routes');
  const { routeChoice } = await import('./plan');
  it('only changes auto elements, never ends worse than all-direct, and stays feasible', async () => {
    const ps = { ...demo.plan, routeByType: { IfcSlab: 'auto' as const }, routeByElement: { [String(prob.lifts.find((l) => l.ifcType === 'IfcSlab')!.id)]: 'direct' as const } };
    const r = await optimizeRoutes(prob, ps, cands, 'congestion', { passes: 1 });
    expect(r.best).toBeLessThanOrEqual(r.start + 1e-9);
    expect(r.result.violations).toEqual([]);
    for (const [id] of r.routes) expect(routeChoice(ps, id, prob.byId.get(id)!.ifcType)).toBe('auto');
    expect(r.autoCount).toBe(prob.lifts.filter((l) => l.ifcType === 'IfcSlab').length - 1);
    for (const [id, a] of r.plan.assign) if (!r.routes.has(id)) expect(a.route).toBe('direct');
  }, 60_000);
  it('respects user-fixed yard elements', () => {
    const slab = prob.lifts.find((l) => l.ifcType === 'IfcSlab')!;
    const plan = baselinePlan(prob, { ...demo.plan, routeByElement: { [String(slab.id)]: 'yard' } }, cands);
    expect(plan.assign.get(slab.id)!.route).toBe('yard');
  });
});

describe('site roads, gates and trailer spacing', async () => {
  const { buildRoadNet, drivePath, motion, parkHeading, poseAt } = await import('./roads');
  it('follows the roads around a corner and respects one-way direction', () => {
    const L: [number, number][] = [[0, 0], [50, 0], [50, 40]];
    const two = buildRoadNet([{ points: L, oneWay: false, width: 7 }]);
    const p = drivePath(two, [0, 0], [50, 40]);
    expect(p.onRoad).toBe(true);
    expect(p.length).toBeGreaterThan(85); // around the corner, not the 64 m straight line
    // Two-way: back along the other lane, offset to the left of travel (keep left).
    const back = drivePath(two, [50, 40], [0, 0]);
    expect(back.onRoad).toBe(true);
    expect(back.points[back.points.length - 2][1]).toBeLessThan(0); // westbound on y = 0 keeps to the south side
    // One-way drawn 0,0 → 50,40: no legal way back, so the result is not a road path.
    const one = buildRoadNet([{ points: L, oneWay: true, width: 7 }]);
    expect(drivePath(one, [0, 0], [50, 40]).onRoad).toBe(true);
    expect(drivePath(one, [50, 40], [0, 0]).onRoad).toBe(false);
  });
  it('joins a road that ends on another road (T junction)', () => {
    const net = buildRoadNet([{ points: [[0, 0], [100, 0]], oneWay: false, width: 7 }, { points: [[50, 0], [50, 60]], oneWay: false, width: 7 }]);
    const p = drivePath(net, [0, 0], [50, 60]);
    expect(p.onRoad).toBe(true);
    expect(p.length).toBeGreaterThan(105);
    expect(p.length).toBeLessThan(115);
  });
  it('uses entry-only and exit-only gates, and trailers never overlap', () => {
    const shapes = demo.site.shapes.map((s) => (s.layer === 'gate' ? { ...s, props: { ...s.props, gateUse: 'in' as const } } : s));
    const exitGate = { id: 'g-out', layer: 'gate' as const, points: [[60, -12]] as [number, number][], props: { name: 'Exit', gateUse: 'out' as const } };
    const p2 = buildProblem({ ...demo, site: { ...demo.site, shapes: [...shapes, exitGate] } });
    expect(p2.gates.map((g) => [g.canIn, g.canOut])).toEqual([[true, false], [false, true]]);
    const r2 = simulate(p2, baselinePlan(p2, demo.plan, cands));
    expect(r2.violations).toEqual([]);
    for (const t of r2.trips) { expect(t.gateInIdx).toBe(0); expect(t.gateOutIdx).toBe(1); }
    // Independent check: every pair of trailers on site, every 0.1 min, bodies at least ~2.5 m apart.
    const at = (t: number) => r2.trips.filter((x) => x.gateIn <= t && t <= x.gateOut).map((x) => {
      const arrive = x.gateIn + x.driveInMin, bay = p2.bays[x.bay];
      const q = t < arrive ? poseAt(motion(x.inPath, x.gateIn, x.driveInMin), t) : t < x.departBay ? { p: bay.pos, a: parkHeading(bay.headingDeg, x.inPath) } : poseAt(motion(x.outPath, x.departBay, x.driveOutMin), t);
      return [[q.p[0] - Math.cos(q.a) * 6.2, q.p[1] - Math.sin(q.a) * 6.2], [q.p[0] + Math.cos(q.a) * 8.8, q.p[1] + Math.sin(q.a) * 8.8]] as [[number, number], [number, number]];
    });
    const end = Math.max(...r2.trips.map((x) => x.gateOut));
    let pairs = 0;
    for (let t = 0; t <= end; t += 0.1) {
      const b = at(t);
      for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) { pairs++; expect(segDist(b[i], b[j])).toBeGreaterThanOrEqual(2.5); }
    }
    expect(pairs).toBeGreaterThan(0);
  });
  it('never drives through a trailer parked on a single-lane road (reports it); a two-way road can be passed', () => {
    // Both bays on the haul road itself; trucks for B2 must pass B1.
    const onRoad = (oneWay: boolean) => demo.site.shapes.map((s) => s.layer === 'road' ? { ...s, props: { ...s.props, oneWay } } : s.layer === 'bay' ? { ...s, points: [[s.points[0][0], -12]] as [number, number][] } : s);
    const one = buildProblem({ ...demo, site: { ...demo.site, shapes: onRoad(true) } });
    const r1 = simulate(one, baselinePlan(one, demo.plan, cands));
    expect(r1.violations.some((v) => v.code === 'ROAD_BLOCKED')).toBe(true);
    const two = buildProblem({ ...demo, site: { ...demo.site, shapes: onRoad(false) } });
    const r2 = simulate(two, baselinePlan(two, demo.plan, cands));
    expect(r2.violations.filter((v) => v.code === 'ROAD_BLOCKED')).toEqual([]);
  });
});

describe('trailers drive on roads only', () => {
  type Shape = (typeof demo.site.shapes)[number];
  const withShapes = (f: (sh: Shape[]) => Shape[]) => buildProblem({ ...demo, site: { ...demo.site, shapes: f(demo.site.shapes) } });
  const road = (id: string, points: [number, number][], oneWay: boolean): Shape => ({ ...demo.site.shapes.find((x) => x.layer === 'road')!, id, points, props: { name: id, width: 7, oneWay } });
  const gate = (id: string, pos: [number, number], gateUse: 'in' | 'out' | 'both'): Shape => ({ ...demo.site.shapes.find((x) => x.layer === 'gate')!, id, points: [pos], props: { name: id, gateUse } });
  const oneWay = (sh: Shape[]) => sh.map((x) => (x.layer === 'road' ? { ...x, props: { ...x.props, oneWay: true } } : x));
  /** Every point of a route lies on a drawn road (within half its width plus the off-road join legs at the ends). */
  const onRoads = (prob: ReturnType<typeof buildProblem>, pts: [number, number][]) =>
    pts.slice(1, -1).every((q) => (prob.roadLines ?? []).some((r) => distanceToPolyline(q, r.points, false) <= r.width / 2 + 0.5));

  it('a one-way dead end with one gate has no way out: reported, never a straight line through the site', () => {
    const prob = withShapes(oneWay);
    const r = simulate(prob, baselinePlan(prob, demo.plan, cands));
    expect(r.violations.some((v) => v.code === 'NO_ROUTE_OUT')).toBe(true);
    expect(r.feasible).toBe(false);
  });
  it('a one-way loop to a separate exit gate is used, and every drive follows the roads', () => {
    const prob = withShapes((sh) => [...oneWay(sh), road('loop', [[50, -12], [50, 30], [-20, 30]], true), gate('Exit', [-20, 30], 'out')]);
    const r = simulate(prob, baselinePlan(prob, demo.plan, cands));
    expect(r.violations.filter((v) => v.code.startsWith('NO_ROUTE'))).toEqual([]);
    for (const t of r.trips) {
      expect(prob.gates[t.gateOutIdx].name).toBe('Exit');
      expect(onRoads(prob, t.inPath)).toBe(true);
      expect(onRoads(prob, t.outPath)).toBe(true);
    }
  });
  it('two-way roads: in and out along the road through the same gate', () => {
    const r = simulate(prob, baselinePlan(prob, demo.plan, cands));
    expect(r.violations.filter((v) => v.code.startsWith('NO_ROUTE'))).toEqual([]);
    for (const t of r.trips) { expect(onRoads(prob, t.inPath)).toBe(true); expect(onRoads(prob, t.outPath)).toBe(true); }
  });
  it('a gate far from every road cannot be used; with no other gate the plan is reported', () => {
    const far = withShapes((sh) => sh.map((x) => (x.layer === 'gate' ? { ...x, points: [[-20, 25]] as [number, number][] } : x)));
    const r = simulate(far, baselinePlan(far, demo.plan, cands));
    expect(r.violations.some((v) => v.code === 'NO_ROUTE_IN')).toBe(true);
    const both = withShapes((sh) => [...sh, gate('Far', [-20, 25], 'both')]);
    const r2 = simulate(both, baselinePlan(both, demo.plan, cands));
    expect(r2.violations.filter((v) => v.code.startsWith('NO_ROUTE'))).toEqual([]);
    expect(r2.trips.every((t) => both.gates[t.gateInIdx].name !== 'Far' && both.gates[t.gateOutIdx].name !== 'Far')).toBe(true);
  });
});

describe('trucks queueing on site', () => {
  // A long two-way approach (gate 200 m west) so several trucks fit behind a bay.
  const long = parseProject({ ...JSON.parse(readFileSync('samples/Demo Project/project.json', 'utf8')) });
  long.site.shapes = long.site.shapes.map((x) => (x.layer === 'road' ? { ...x, points: [[-200, -12], [50, -12]] as [number, number][] } : x.layer === 'gate' ? { ...x, points: [[-200, -12]] as [number, number][] } : x));
  long.logistics = { ...long.logistics, fleetSize: 8, maxArrivalShiftMin: 400 };
  const lp = buildProblem(long);
  const lc = projectCandidates(long).points;
  const base = baselinePlan(lp, long.plan, lc);
  const run = (queue: boolean) => simulate(lp, { ...base, trips: base.trips.map((t) => ({ ...t, queue, leadMin: 300 })) });
  const hold = run(false), q = run(true);
  const pitch = long.logistics.truckLengthM + long.logistics.queueGapM;

  it('held trucks never queue on site and off-site waiting is not congestion', () => {
    expect(hold.queueMax).toBe(0);
    expect(hold.trips.every((t) => !t.queue && t.queueWait === 0)).toBe(true);
    expect(hold.trips.some((t) => t.gateWait > 0)).toBe(true);
    expect(hold.objectives.congestion).toBeCloseTo(hold.trips.reduce((a, t) => a + t.bayWait + t.liftWait, 0), 6);
  });
  it('queued trucks wait behind the bay one truck length + gap apart, engines running', () => {
    expect(q.feasible).toBe(true);
    expect(q.queueMax).toBeGreaterThanOrEqual(2);
    const qs = q.trips.filter((t) => t.queue);
    for (const a of qs) for (const b of qs) {
      if (a === b || a.bay !== b.bay || a.gateInIdx !== b.gateInIdx) continue;
      const overlap = Math.min(a.queue!.t1, b.queue!.t1) - Math.max(a.queue!.t0, b.queue!.t0);
      if (overlap > 1e-6) expect(Math.abs(a.queue!.s - b.queue!.s)).toBeGreaterThanOrEqual(pitch - 1e-6);
    }
    // Waiting on site burns fuel and counts as congestion: more carbon and congestion than holding them off site.
    expect(q.objectives.carbon).toBeGreaterThan(hold.objectives.carbon);
    expect(q.objectives.congestion).toBeGreaterThan(hold.objectives.congestion);
    expect(q.objectives.congestion).toBeCloseTo(q.trips.reduce((a, t) => a + t.queueWait + t.bayWait + t.liftWait, 0), 6);
  });
  it('a longer gap leaves room for fewer trucks', () => {
    const tight = simulate(buildProblem({ ...long, logistics: { ...long.logistics, queueGapM: 5 } }), { ...base, trips: base.trips.map((t) => ({ ...t, queue: true, leadMin: 300 })) });
    const wide = simulate(buildProblem({ ...long, logistics: { ...long.logistics, queueGapM: 60 } }), { ...base, trips: base.trips.map((t) => ({ ...t, queue: true, leadMin: 300 })) });
    expect(tight.queueMax).toBeGreaterThan(wide.queueMax);
  });
});

describe('truck holding areas', () => {
  // Same long approach, but no room to queue on the road (gap 400 m): queued trucks must use a holding area.
  const src = parseProject({ ...JSON.parse(readFileSync('samples/Demo Project/project.json', 'utf8')) });
  src.site.shapes = src.site.shapes.map((x) => (x.layer === 'road' ? { ...x, points: [[-200, -12], [50, -12]] as [number, number][] } : x.layer === 'gate' ? { ...x, points: [[-200, -12]] as [number, number][] } : x));
  src.logistics = { ...src.logistics, fleetSize: 8, maxArrivalShiftMin: 400, queueGapM: 400 };
  const withHold = (y0: number, y1: number) => ({ ...src, site: { ...src.site, shapes: [...src.site.shapes, { id: 'hold1', layer: 'holding' as const, points: [[-170, y0], [-100, y0], [-100, y1], [-170, y1]] as [number, number][], props: {} }] } });
  const near = withHold(-15, -60), far = withHold(-100, -150);
  const pn = buildProblem(near), pf = buildProblem(far);
  const base = baselinePlan(pn, near.plan, projectCandidates(near).points);
  const trips = base.trips.map((t) => ({ ...t, queue: true, leadMin: 300 }));
  const rn = simulate(pn, { ...base, trips }), rf = simulate(pf, { ...base, trips });

  it('fills the area with spots and finds its road entry', () => {
    expect(pn.holds![0].spots.length).toBeGreaterThanOrEqual(10);
    expect(pn.holds![0].capacity).toBe(pn.holds![0].spots.length);
    expect(pn.holds![0].entry[1]).toBeCloseTo(-15, 3);
  });
  it('queued trucks wait in a road-connected holding area, one per spot', () => {
    expect(rn.feasible).toBe(true);
    const held = rn.trips.filter((t) => t.queue?.hold === 0);
    expect(held.length).toBeGreaterThan(0);
    for (const a of held) for (const b of held) if (a !== b && Math.min(a.queue!.t1, b.queue!.t1) > Math.max(a.queue!.t0, b.queue!.t0) + 1e-6) expect(a.queue!.slot).not.toBe(b.queue!.slot);
    expect(rn.objectives.congestion).toBeCloseTo(rn.trips.reduce((a, t) => a + t.queueWait + t.bayWait + t.liftWait, 0), 6);
  });
  it('an area with no road to it is never used', () => {
    expect(rf.trips.some((t) => t.queue?.hold != null)).toBe(false);
    expect(rf.feasible).toBe(true);
  });
});

describe('idle cranes count as obstacles', () => {
  it('keeps jibs of two same-height cranes apart at all times, working or standing still', () => {
    // Same height, towers outside each other's swing (64.5 m), jibs overlapping: they must take turns.
    const pos: [number, number][] = [[0, 24], [62, -8]];
    const same = { ...demo, cranes: { ...demo.cranes, cranes: demo.cranes.cranes.map((c, i) => ({ ...c, hookHeight: 30, typeMode: 'fixed' as const, typeId: demo.cranes.cranes[0].typeId, positionMode: 'fixed' as const, position: pos[i] })) } };
    const p2 = buildProblem(same);
    const plan2 = baselinePlan(p2, same.plan, cands);
    const r2 = simulate(p2, plan2);
    expect(r2.violations.filter((v) => v.code === 'CRANE_CLASH' || v.code === 'CRANE_HEIGHT')).toEqual([]);
    expect(r2.cranes.every((c) => c.ops > 0)).toBe(true);
    const byCrane = plan2.cranes.map((_, ci) => r2.ops.filter((o) => o.crane === ci).sort((a, b) => a.start - b.start));
    // Crane pose at time t: inside an op its pose, otherwise where the last op left it.
    const pose = (ci: number, t: number) => {
      const cur = byCrane[ci].find((o) => o.start <= t && t <= o.end);
      if (cur) return opPose(plan2.cranes, cur, t);
      const prev = byCrane[ci].filter((o) => o.end <= t).pop();
      return prev ? opPose(plan2.cranes, prev, prev.end) : { a: 0, r: 5, hookZ: 0, bottomZ: 0, hangR: 0 };
    };
    const jib = (ci: number, a: number): [[number, number], [number, number]] => {
      const c = plan2.cranes[ci], back = c.type.counterJib ?? Math.max(8, c.type.jib * 0.25);
      return [[c.pos[0] - Math.cos(a) * back, c.pos[1] - Math.sin(a) * back], [c.pos[0] + Math.cos(a) * c.type.jib, c.pos[1] + Math.sin(a) * c.type.jib]];
    };
    let n = 0;
    for (let t = 0; t <= r2.makespan; t += 0.1) { n++; expect(segDist(jib(0, pose(0, t).a), jib(1, pose(1, t).a))).toBeGreaterThanOrEqual(demo.cranes.settings.jibBuffer - 0.5); }
    expect(n).toBeGreaterThan(100);
  });
});
