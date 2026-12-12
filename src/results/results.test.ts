import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { bootstrapCI, holm, igdPlus, signTest, spearman, topsis } from '../engine/analysis';
import { parseProject } from '../project/schema';
import { buildProblem } from '../engine/model';
import { baselinePlan } from '../engine/plan';
import { simulate } from '../engine/simulate';
import { makeTimeline, phaseAt } from '../engine/timeline';
import { cpuRadiusTable, defaultOptimizeSettings, pointsOf, runOne } from '../engine/optimize';
import { projectCandidates } from '../site/derived';
import { crc32, toCsv, zip } from '../export/csv';
import { analyze, feasibleRows } from './analyze';
import { optimizationCsvs, solutionCsvs } from './exportCsv';
import { decodePick, runFileJson, sessionFromJson, type Session } from './session';

const demo = parseProject(JSON.parse(readFileSync('samples/Demo Project/project.json', 'utf8')));
const prob = buildProblem(demo);
const cands = projectCandidates(demo).points;

describe('analysis statistics', () => {
  it('IGD+ is zero on the reference set and grows with distance', () => {
    const ref = [[0, 1], [1, 0]];
    expect(igdPlus(ref, ref)).toBe(0);
    expect(igdPlus([[0.5, 1.5]], [[0.5, 1]])).toBeCloseTo(0.5, 9);
    expect(igdPlus([[0, 0]], ref)).toBe(0); // dominating points have no IGD+ penalty
  });
  it('sign test, Holm and bootstrap behave as expected', () => {
    expect(signTest(15, 15)).toBeCloseTo(1, 9);
    expect(signTest(27, 3)).toBeCloseTo(8.43033e-6, 9); // MoCrane-6D Table 11, C18 MOEA/D
    expect(holm([0.01, 0.04, 0.03])).toEqual([0.03, 0.06, 0.06]);
    const [lo, hi] = bootstrapCI([1, 2, 3, 4, 5]);
    expect(lo).toBeLessThan(3); expect(hi).toBeGreaterThan(3); expect(lo).toBeGreaterThanOrEqual(1); expect(hi).toBeLessThanOrEqual(5);
  });
  it('Spearman handles ties, perfect order and constant columns', () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1, 12);
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1, 12);
    expect(spearman([1, 1, 2, 3], [1, 2, 3, 4])).toBeCloseTo(0.9486833, 6);
    expect(spearman([1, 1, 1], [1, 2, 3])).toBeNaN();
  });
  it('TOPSIS prefers the point closest to ideal and follows the weights', () => {
    const pts = [[1, 10], [5, 5], [10, 1]];
    const eq = topsis(pts, [1, 1]);
    expect(eq[1]).toBeGreaterThan(Math.min(eq[0], eq[2]));
    const timeHeavy = topsis(pts, [1, 0]);
    expect(timeHeavy.indexOf(Math.max(...timeHeavy))).toBe(0);
    expect(topsis(pts, [0, 0])).toEqual(eq); // all-zero weights → equal weights
  });
});

describe('timeline', () => {
  const plan = baselinePlan(prob, demo.plan, cands);
  const res = simulate(prob, plan);
  const tl = makeTimeline(prob, res);
  it('accrues to the plan objectives at the end', () => {
    const s = tl.at(tl.end);
    expect(s.cost).toBeCloseTo(res.objectives.cost, 3);
    expect(s.carbon).toBeCloseTo(res.objectives.carbon, 6);
    expect(s.congestion).toBeCloseTo(res.objectives.congestion, 6);
    expect(s.installed).toBe(prob.lifts.length);
    expect(s.trucksOnSite).toBe(0);
  });
  it('starts with only fixed costs and grows monotonically', () => {
    const s0 = tl.at(0);
    expect(s0.cost).toBeCloseTo(res.costBreakdown.craneFixed, 6);
    expect(s0.installed).toBe(0);
    const ser = tl.series(100);
    for (let i = 1; i < ser.length; i++) { expect(ser[i].cost).toBeGreaterThanOrEqual(ser[i - 1].cost - 1e-6); expect(ser[i].installed).toBeGreaterThanOrEqual(ser[i - 1].installed); }
  });
  it('reports the crane phase of the op running at t', () => {
    const o = res.ops[0];
    expect(phaseAt(o, o.start + o.empty / 2)).toBe(o.empty > 0 ? 'empty' : 'rig');
    expect(phaseAt(o, o.start + o.empty + o.rig + o.loaded / 2)).toBe('loaded');
    expect(tl.at(o.start + o.empty + o.rig + o.loaded / 2).cranes[o.crane].phase).toBe('loaded');
  });
});

describe('csv and zip', () => {
  it('writes a BOM, quotes and Thai text', () => {
    const s = toCsv(['ชื่อ', 'v'], [['a,b', 1.23456789], ['"q"', null]]);
    expect(s.startsWith('﻿')).toBe(true);
    expect(s).toContain('"a,b",1.234568');
    expect(s).toContain('"""q""",');
  });
  it('produces a valid stored zip', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    const z = zip([{ name: 'a.csv', data: 'x' }, { name: 'dir/b.csv', data: 'yy' }]);
    const dv = new DataView(z.buffer);
    expect(dv.getUint32(0, true)).toBe(0x04034b50);
    const eocd = z.length - 22;
    expect(dv.getUint32(eocd, true)).toBe(0x06054b50);
    expect(dv.getUint16(eocd + 10, true)).toBe(2);
    const cdOff = dv.getUint32(eocd + 16, true);
    expect(dv.getUint32(cdOff, true)).toBe(0x02014b50);
  });
});

describe('results session', () => {
  it('analyzes runs, exports CSVs and round-trips through a run file', async () => {
    const table = cpuRadiusTable(cands, pointsOf(prob));
    const s0 = { ...defaultOptimizeSettings(), objectives: ['time', 'cost', 'carbon'] as ('time' | 'cost' | 'carbon')[], populationSize: 8, generations: 2 };
    const outs = [];
    for (const [algo, seed] of [['nsga2', 1], ['nsga2', 2], ['nsga3', 1], ['nsga3', 2]] as const) {
      outs.push(await runOne(prob, demo.plan, cands, s0, algo, seed, { maxLeadMin: demo.logistics.maxArrivalShiftMin, table }));
    }
    expect(outs[0].totalEvals).toBeGreaterThan(0);
    const a = analyze(outs, s0.objectives);
    expect(a.nd.length).toBeGreaterThan(0);
    expect(a.algos.map((x) => x.algo).sort()).toEqual(['nsga2', 'nsga3']);
    expect(a.paired?.[0].algo).toBe('nsga3');
    expect(a.paired?.[0].n).toBe(2);
    for (const r of a.runs) { expect(r.hv).toBeGreaterThanOrEqual(0); expect(r.igd).toBeGreaterThanOrEqual(0); }
    expect(a.corr.m[0][0]).toBe(1);

    const sess: Session = { settings: s0, project: demo, cands, table, tableInfo: { used: 'cpu', ms: 0, size: 0 }, threads: 1, started: 0, finished: 1, status: {}, errors: {}, outputs: outs, savedAs: null };
    const back = sessionFromJson(runFileJson(sess), demo, cands, 'x.json');
    expect(back.projectFromCurrent).toBe(false);
    const p = { run: a.nd[0].ri, idx: a.nd[0].ai };
    const d1 = decodePick(sess, p)!, d2 = decodePick(back, p)!;
    expect(d2.res.objectives.time).toBeCloseTo(d1.res.objectives.time, 6);
    expect(d1.res.objectives.time).toBeCloseTo(a.nd[0].all.time, 6);

    const files = [...optimizationCsvs(a, new Map()), ...solutionCsvs(d1, demo)];
    expect(files.map((f) => f.name)).toEqual(expect.arrayContaining(['runs.csv', 'pareto_front.csv', 'paired_vs_nsga2.csv', 'trips.csv', 'timeline_15min.csv']));
    const front = files.find((f) => f.name === 'pareto_front.csv')!.data.trim().split('\r\n');
    expect(front.length).toBe(a.nd.length + 1);
    // Every distinct feasible result, also those whose plan was not kept, with crane base coordinates.
    const all = files.find((f) => f.name === 'feasible_all.csv')!.data.trim().split(String.fromCharCode(13, 10));
    expect(all.length).toBe(feasibleRows(a).length + 1);
    expect(all[0]).toContain('crane1_x');
    expect(all.slice(1).some((r) => r.startsWith('false,false'))).toBe(true);
  }, 60000);
});
