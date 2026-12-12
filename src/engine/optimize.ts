// One optimization run (algorithm × seed): GCrane solver + our decoder + simulator. Runs in a worker or in Node.
import { runAlgorithm } from './solvers';
import { baselinePlan } from './plan';
import { simulate } from './simulate';
import { makeEncoding, type Encoding, type OptOptions } from './encoding';
import type { Problem } from './model';
import type { ObjectiveId, PlanSettings } from './settings';
import type { Vec2 } from '../site/types';

import type { AlgoId, OptimizeSettings } from './settings';
export type { AlgoId, OptimizeSettings } from './settings';
export { MULTI_ALGOS, defaultOptimizeSettings } from './settings';

export interface ArchivePoint { genes: number[]; objectives: number[]; all: Record<ObjectiveId, number>; violation: number; feasible: boolean; /** Crane base positions of the decoded plan (crane 1, 2, …). */ cranes?: Vec2[]; /** Most trucks queueing on site at once. */ queueMax?: number }
export interface Checkpoint { evals: number; generation: number; ms: number; front: number[][] }
export interface RunOutput {
  algorithm: AlgoId; seed: number; evals: number; generations: number; ms: number; cancelled: boolean;
  /** Evaluations whose plan had no violation (counts every call, incl. duplicates). */
  feasibleEvals?: number; totalEvals?: number;
  /** Violation code -> number of evaluations it appeared in (what keeps plans infeasible). */
  blockers?: Record<string, number>;
  objectives: ObjectiveId[];
  archive: ArchivePoint[];
  history: Checkpoint[];
  /** Every feasible evaluation: [time, cost, carbon, congestion, x1, y1, x2, y2, …] with the crane base positions
   *  after the objectives (deterministic sample, at most CLOUD_MAX). */
  cloud?: number[][];
  /** Most trucks queueing on site at once, for each cloud row (same order). */
  cloudQueue?: number[];
  baseline: { objectives: number[]; all: Record<ObjectiveId, number>; violation: number };
  /** Radius-table precompute: where it ran and how long it took. */
  table: { used: 'gpu' | 'cpu'; ms: number; size: number; note?: string };
}
/** Cap on recorded feasible evaluations per run (keeps run files small). */
export const CLOUD_MAX = 3000;

/** Neighbours of the baseline genome for the initial population. Purely random genomes are rarely feasible on
 *  real sites (crane positions that leave elements unreachable or put jibs in each other's way), and crossing them
 *  with the baseline breaks it too, so the search would never leave the baseline. Each neighbour keeps the baseline
 *  cranes and re-draws a share of the per-element genes (crane, bay, route, priority, lead); every third one also
 *  moves one crane to one of its nearest candidate positions. */
export function neighbourSeeds(enc: Encoding, base: number[], count: number, rand: () => number): number[][] {
  const slotGenes = new Set<number>();
  for (const s of enc.slots) { if (s.typeGene != null) slotGenes.add(s.typeGene); if (s.posGene != null) slotGenes.add(s.posGene); }
  const movable = enc.slots.filter((s) => s.posGene != null && s.positions.length > 1);
  const out: number[][] = [];
  for (let i = 0; i < count; i++) {
    const v = base.slice();
    const share = 0.05 + 0.35 * (i / Math.max(1, count - 1));
    for (let k = 0; k < v.length; k++) if (!slotGenes.has(k) && k !== enc.dirGene && rand() < share) v[k] = rand();
    if (enc.dirGene != null && rand() < 0.3) v[enc.dirGene] = rand();
    if (i % 3 === 2 && movable.length) {
      const s = movable[Math.floor(rand() * movable.length)], g = s.posGene!, n = s.positions.length;
      const cur = s.positions[Math.min(n - 1, Math.floor(v[g] * n))];
      const near = s.positions.map((q, j) => ({ j, d: Math.hypot(q[0] - cur[0], q[1] - cur[1]) })).sort((a, b) => a.d - b.d).slice(1, 9);
      v[g] = (near[Math.floor(rand() * near.length)].j + 0.5) / n;
    }
    out.push(v);
  }
  return out;
}

export interface Progress { evals: number; budget: number; generation: number; best: number[]; feasible: number }

/** A radius table (candidate positions × lifts, bays, yards). The decoder reads it instead of computing hypot. */
export interface RadiusTable { data: Float32Array | Float64Array; points: number }

export function pointsOf(p: Problem): Vec2[] {
  return [...p.lifts.map((l) => l.center), ...p.bays.map((b) => b.pos), ...p.yards.map((y) => y.pos)];
}

export function cpuRadiusTable(cands: Vec2[], pts: Vec2[]): RadiusTable {
  const data = new Float64Array(cands.length * pts.length);
  for (let i = 0; i < cands.length; i++) for (let j = 0; j < pts.length; j++) data[i * pts.length + j] = Math.hypot(cands[i][0] - pts[j][0], cands[i][1] - pts[j][1]);
  return { data, points: pts.length };
}

export async function runOne(
  p: Problem, ps: PlanSettings, cands: Vec2[], s: OptimizeSettings, algorithm: AlgoId, seed: number,
  opts: { maxLeadMin: number; table?: RadiusTable; tableInfo?: RunOutput['table']; onProgress?: (x: Progress) => void; shouldCancel?: () => boolean },
): Promise<RunOutput> {
  const t0 = performance.now();
  const optOpts: OptOptions = { sequenceMode: s.sequenceMode, maxLeadMin: opts.maxLeadMin };
  const enc = makeEncoding(p, ps, cands, optOpts, opts.table);
  const m = s.objectives.length;
  let nEval = 0, nFeas = 0;
  const blockers: Record<string, number> = {};
  // Reservoir sample of feasible evaluations (seeded, so a run file is reproducible).
  const cloud: number[][] = [], cloudQueue: number[] = [];
  let rs = (seed * 2654435761) >>> 0 || 1;
  const rand = () => { rs ^= rs << 13; rs >>>= 0; rs ^= rs >>> 17; rs ^= rs << 5; rs >>>= 0; return rs / 4294967296; };
  const evaluate = (plan: ReturnType<typeof enc.decode>) => {
    const r = simulate(p, plan);
    const violation = r.violations.length;
    nEval++;
    for (const c of new Set(r.violations.map((v) => v.code))) blockers[c] = (blockers[c] ?? 0) + 1;
    if (!violation) {
      nFeas++;
      const row = [r.objectives.time, r.objectives.cost, r.objectives.carbon, r.objectives.congestion, ...plan.cranes.flatMap((c) => [Math.round(c.pos[0] * 1000) / 1000, Math.round(c.pos[1] * 1000) / 1000])];
      if (cloud.length < CLOUD_MAX) { cloud.push(row); cloudQueue.push(r.queueMax); } else { const j = Math.floor(rand() * nFeas); if (j < CLOUD_MAX) { cloud[j] = row; cloudQueue[j] = r.queueMax; } }
    }
    return { objectives: s.objectives.map((o) => r.objectives[o]), violation, feasible: violation === 0, all: r.objectives, queueMax: r.queueMax };
  };
  const base = evaluate(baselinePlan(p, ps, cands));
  nEval = 0; nFeas = 0; cloud.length = 0; cloudQueue.length = 0;
  for (const k of Object.keys(blockers)) delete blockers[k];
  const budget = Math.max(s.populationSize * (s.generations + 1), s.populationSize);
  const seed0 = enc.encode(baselinePlan(p, ps, cands));
  const history: Checkpoint[] = [];
  const res = await runAlgorithm({
    algorithm: m === 1 ? 'single-ga' : algorithm, seed, budget, populationSize: s.populationSize, maxGenerations: s.generations,
    problem: {
      dimensions: enc.dims, objectiveCount: m, decode: enc.decode, evaluate,
      seedVector: seed0,
      seedVectors: neighbourSeeds(enc, seed0, Math.floor(s.populationSize / 2), rand),
    },
    recordVectors: false, historyEvery: Math.max(1, Math.floor(budget / 60)), yieldEvery: 8,
    onArchiveCheckpoint: (c: { evaluations: number; generation: number; front: number[][] }) => history.push({ evals: c.evaluations, generation: c.generation, ms: performance.now() - t0, front: c.front }),
    onProgress: (x: { evaluations: number; generation: number; ideal: number[] | null; feasibleArchiveSize: number }) => opts.onProgress?.({ evals: x.evaluations, budget, generation: x.generation, best: x.ideal ?? [], feasible: x.feasibleArchiveSize }),
    shouldCancel: opts.shouldCancel,
  });
  type Pt = { vector: number[]; objectives: number[]; violation: number; feasible: boolean; result: { all: Record<ObjectiveId, number>; queueMax?: number } };
  const pts = (res.archive as Pt[]);
  const feasible = pts.filter((x) => x.feasible);
  // Keep the feasible front; if nothing feasible was found, keep the least-violating points.
  const keep = feasible.length ? feasible : pts.slice().sort((a, b) => a.violation - b.violation).slice(0, 10);
  return {
    algorithm: (m === 1 ? 'single-ga' : algorithm), seed, evals: res.evaluations, generations: res.generations, ms: performance.now() - t0, cancelled: res.cancelled,
    feasibleEvals: nFeas, totalEvals: nEval, blockers,
    objectives: s.objectives,
    archive: keep.map((x) => ({ genes: x.vector, objectives: x.objectives, all: x.result.all, violation: x.violation, feasible: x.feasible, cranes: enc.decode(x.vector).cranes.map((c) => c.pos), queueMax: x.result.queueMax })),
    history, cloud, cloudQueue, baseline: { objectives: base.objectives, all: base.all, violation: base.violation },
    table: opts.tableInfo ?? { used: 'cpu', ms: 0, size: 0 },
  };
}
