import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseProject } from '../project/schema';
import { buildProblem } from './model';
import { baselinePlan } from './plan';
import { simulate } from './simulate';
import { makeEncoding } from './encoding';
import { cpuRadiusTable, defaultOptimizeSettings, neighbourSeeds, pointsOf, runOne } from './optimize';
import { bounds, dominates, hypervolume, nondominated, normalize } from './metrics';
import { runSpecs } from './pool';
import { projectCandidates } from '../site/derived';

const demo = parseProject(JSON.parse(readFileSync('samples/Demo Project/project.json', 'utf8')));
const prob = buildProblem(demo);
const cands = projectCandidates(demo).points;
const table = cpuRadiusTable(cands, pointsOf(prob));

describe('metrics', () => {
  it('computes exact 2-objective hypervolume', () => {
    // Points (0,1) (0.5,0.5) (1,0), ref 1.1 → 1.1·0.1 + 0.6·0.5 + 0.1·0.5 = 0.46… computed by strips
    const hv = hypervolume([[0, 1], [0.5, 0.5], [1, 0]]);
    expect(hv).toBeCloseTo(1.1 * 0.1 + 0.6 * 0.5 + 0.1 * 0.5, 9);
    expect(hypervolume([[0.2]])).toBeCloseTo(0.9, 9);
    expect(hypervolume([[2, 2]])).toBe(0);
  });
  it('estimates 3-objective hypervolume (Monte Carlo) close to the exact box', () => {
    // One point at the origin dominates the whole [0,1.1]^3 box: 1.331
    expect(hypervolume([[0, 0, 0]])).toBeCloseTo(1.331, 2);
    // Point (0.1,0.1,0.1): (1.0)^3 = 1
    expect(hypervolume([[0.1, 0.1, 0.1]])).toBeCloseTo(1.0, 2);
  });
  it('filters dominated and duplicate points', () => {
    const pts = [[1, 2], [2, 1], [2, 2], [1, 2]];
    expect(nondominated(pts, (p) => p)).toEqual([[1, 2], [2, 1]]);
    expect(dominates([1, 1], [1, 2])).toBe(true);
    expect(normalize([5, 10], bounds([[[0, 0], [10, 20]]]))).toEqual([0.5, 0.5]);
  });
});

describe('encoding', () => {
  const opt = { sequenceMode: 'user' as const, maxLeadMin: demo.logistics.maxArrivalShiftMin };
  it('re-encodes the baseline plan so decoding gives the same objectives', () => {
    const enc = makeEncoding(prob, demo.plan, cands, opt, table);
    const base = baselinePlan(prob, demo.plan, cands);
    const a = simulate(prob, base).objectives, b = simulate(prob, enc.decode(enc.encode(base))).objectives;
    for (const k of ['time', 'cost', 'carbon', 'congestion'] as const) expect(b[k]).toBeCloseTo(a[k], 6);
  });
  it('decodes any genome into a plan that only uses capable cranes and bays', () => {
    const enc = makeEncoding(prob, demo.plan, cands, { ...opt, sequenceMode: 'optimize' }, table);
    let a = 7;
    const rnd = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
    for (let k = 0; k < 5; k++) {
      const plan = enc.decode(Array.from({ length: enc.dims }, rnd));
      const r = simulate(prob, plan);
      expect(r.violations.filter((v) => ['CAPACITY', 'REACH', 'SUPPORT_ORDER'].includes(v.code))).toEqual([]);
      expect(plan.order).toHaveLength(prob.lifts.length);
    }
  });
  it('gives the same decision with or without the radius table', () => {
    const v = Array.from({ length: makeEncoding(prob, demo.plan, cands, opt).dims }, (_, i) => ((i * 0.618) % 1));
    const p1 = makeEncoding(prob, demo.plan, cands, opt).decode(v), p2 = makeEncoding(prob, demo.plan, cands, opt, table).decode(v);
    expect([...p2.assign.entries()]).toEqual([...p1.assign.entries()]);
  });
});

describe('optimizer run', () => {
  it('returns a feasible non-dominated front that is not worse than the baseline', async () => {
    const s = { ...defaultOptimizeSettings(), objectives: ['time', 'carbon'] as const, populationSize: 12, generations: 3 };
    const out = await runOne(prob, demo.plan, cands, { ...s, objectives: [...s.objectives] }, 'nsga2', 3, { maxLeadMin: demo.logistics.maxArrivalShiftMin, table });
    expect(out.evals).toBe(12 * 4);
    expect(out.archive.length).toBeGreaterThan(0);
    expect(out.archive.every((a) => a.feasible)).toBe(true);
    for (const a of out.archive) for (const b of out.archive) if (a !== b) expect(dominates(a.objectives, b.objectives)).toBe(false);
    // The baseline genome is in the initial population, so it is dominated or matched by the front.
    expect(out.archive.some((a) => a.objectives.every((v, k) => v <= out.baseline.objectives[k] + 1e-6))).toBe(true);
    // Every archived genome reproduces its objectives.
    const enc = makeEncoding(prob, demo.plan, cands, { sequenceMode: 'user', maxLeadMin: demo.logistics.maxArrivalShiftMin }, table);
    const r = simulate(prob, enc.decode(out.archive[0].genes));
    expect(r.objectives.time).toBeCloseTo(out.archive[0].all.time, 6);
  });
  it('uses the single-objective GA when one objective is selected and expands seeds × algorithms', () => {
    expect(runSpecs({ ...defaultOptimizeSettings(), objectives: ['time'], algorithms: ['nsga2', 'nsga3'], seeds: [1, 2] }).map((x) => x.key)).toEqual(['single-ga#1', 'single-ga#2']);
    expect(runSpecs({ ...defaultOptimizeSettings(), algorithms: ['nsga2', 'moead'], seeds: [1, 2] }).map((x) => x.key)).toEqual(['nsga2#1', 'nsga2#2', 'moead#1', 'moead#2']);
  });
});

describe('optimizer-chosen direction and the results cloud', () => {
  it('decodes the direction gene into the sweep direction of the plan', async () => {
    const { DIRECTIONS } = await import('./encoding');
    const enc = makeEncoding(prob, demo.plan, cands, { sequenceMode: 'direction', maxLeadMin: 0 }, table);
    expect(enc.dirGene).not.toBeNull();
    const v = enc.encode(baselinePlan(prob, demo.plan, cands));
    for (let k = 0; k < 4; k++) {
      v[enc.dirGene!] = (k + 0.5) / 4;
      const plan = enc.decode(v);
      expect(plan.direction).toBe(DIRECTIONS[k]);
      expect(plan.order.length).toBe(prob.lifts.length);
    }
    // The seed keeps the user's own direction.
    expect(enc.decode(enc.encode(baselinePlan(prob, demo.plan, cands))).direction).toBe(demo.plan.sequence.direction);
  });
  it('records feasible evaluations for the "all results" chart', async () => {
    const s = { ...defaultOptimizeSettings(), objectives: ['time', 'cost'] as ('time' | 'cost')[], populationSize: 8, generations: 2 };
    const out = await runOne(prob, demo.plan, cands, s, 'nsga2', 1, { maxLeadMin: 0, table });
    expect(out.cloud!.length).toBe(out.feasibleEvals);
    // Four objectives, then x, y of every crane base.
    for (const row of out.cloud!) expect(row).toHaveLength(4 + 2 * demo.cranes.cranes.length);
    for (const a of out.archive) expect(a.cranes).toHaveLength(demo.cranes.cranes.length);
  }, 30_000);
});

describe('initial population around the baseline', () => {
  it('keeps the baseline cranes in most seeds, moves one crane to a nearby candidate in every third, and decodes feasibly', () => {
    const enc = makeEncoding(prob, demo.plan, cands, { sequenceMode: 'user', maxLeadMin: demo.logistics.maxArrivalShiftMin }, table);
    const base = enc.encode(baselinePlan(prob, demo.plan, cands));
    let s = 7;
    const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const seeds = neighbourSeeds(enc, base, 9, rand);
    expect(seeds).toHaveLength(9);
    const posGenes = enc.slots.map((x) => x.posGene).filter((g): g is number => g != null);
    for (const [i, v] of seeds.entries()) {
      expect(v.every((x) => x >= 0 && x <= 1)).toBe(true);
      const moved = posGenes.filter((g) => v[g] !== base[g]).length;
      expect(moved).toBe(i % 3 === 2 && posGenes.length ? 1 : 0);
    }
    const feasible = seeds.filter((v) => simulate(prob, enc.decode(v)).feasible).length;
    expect(feasible).toBeGreaterThanOrEqual(5);
  });
});
