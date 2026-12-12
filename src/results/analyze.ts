// Everything the Results page shows about a set of optimization runs, computed once per session.
import { bootstrapCI, holm, igdPlus, median, nondominatedIdx, signTest, spearman } from '../engine/analysis';
import { bounds, hypervolume, mean, normalize, sd } from '../engine/metrics';
import type { RunOutput } from '../engine/optimize';
import type { AlgoId, ObjectiveId } from '../engine/settings';

export const ALL_OBJ: ObjectiveId[] = ['time', 'cost', 'carbon', 'congestion'];

export interface PoolPoint { key: string; ri: number; ai: number; algo: AlgoId; seed: number; objectives: number[]; all: Record<ObjectiveId, number>; nd: boolean; cranes?: [number, number][]; queueMax?: number }
export interface RunStat { ri: number; algo: AlgoId; seed: number; hv: number; igd: number; front: number; feasPct: number | null; ms: number; evals: number }
export interface AlgoStat { algo: AlgoId; n: number; hvMean: number; hvSd: number; hvCI: [number, number]; igdMean: number; feasPct: number | null; front: number; ms: number }
export interface Paired { algo: AlgoId; n: number; mean: number; lo: number; hi: number; w: number; l: number; t: number; p: number; holm: number }
export interface Analysis {
  objectives: ObjectiveId[];
  baseline: number[] | null;
  /** The baseline plan met every constraint (only then is it drawn among the feasible results). */
  baselineFeasible: boolean;
  /** Violation codes over all evaluations, most frequent first (share of evaluations that hit each). */
  blockers: { code: string; n: number; pct: number }[];
  /** Evaluations over all runs, and how many of them met every constraint. */
  totalEvals: number; feasibleEvals: number;
  pool: PoolPoint[];
  nd: PoolPoint[];
  /** All recorded feasible evaluations, values in ALL_OBJ order (older run files have none). */
  cloud: number[][];
  /** Most trucks queueing on site at once per cloud row (NaN for runs saved before it was recorded). */
  cloudQueue: number[];
  runs: RunStat[];
  algos: AlgoStat[];
  paired: Paired[] | null;
  convergence: { algo: AlgoId; pts: { x: number; y: number }[]; band: { x: number; lo: number; hi: number }[] }[];
  /** Median within-archive Spearman correlations over all four objectives (count = defined runs). */
  corr: { m: (number | null)[][]; count: number[][]; runs: number };
}

export function analyze(outs: RunOutput[], objectives: ObjectiveId[]): Analysis {
  const baseline = outs[0]?.baseline.objectives ?? null;
  const fronts = outs.map((r) => r.archive.filter((a) => a.feasible));
  const pool: PoolPoint[] = outs.flatMap((r, ri) => r.archive.map((a, ai) => ({ a, ai })).filter((x) => x.a.feasible)
    .map(({ a, ai }) => ({ key: `${ri}:${ai}`, ri, ai, algo: r.algorithm, seed: r.seed, objectives: a.objectives, all: a.all, nd: false, cranes: a.cranes, queueMax: a.queueMax })));
  const ndIdx = nondominatedIdx(pool.map((p) => p.objectives));
  // drop exact duplicates from the pooled front
  const seen = new Set<string>();
  pool.forEach((p, i) => { if (!ndIdx.has(i)) return; const k = p.objectives.map((v) => v.toFixed(6)).join('|'); if (!seen.has(k)) { seen.add(k); p.nd = true; } });
  const nd = pool.filter((p) => p.nd).sort((a, b) => a.objectives[0] - b.objectives[0]);

  const b = bounds([...fronts.map((f) => f.map((a) => a.objectives)), baseline ? [baseline] : []].filter((f) => f.length));
  const ref = nd.map((p) => normalize(p.objectives, b));
  const runs: RunStat[] = outs.map((r, ri) => {
    const f = fronts[ri].map((a) => normalize(a.objectives, b));
    return {
      ri, algo: r.algorithm, seed: r.seed, hv: f.length ? hypervolume(f) : 0, igd: igdPlus(f, ref), front: f.length,
      feasPct: r.totalEvals ? (100 * (r.feasibleEvals ?? 0)) / r.totalEvals : null, ms: r.ms, evals: r.evals,
    };
  });
  const algoIds = [...new Set(outs.map((r) => r.algorithm))];
  const algos: AlgoStat[] = algoIds.map((algo) => {
    const rs = runs.filter((x) => x.algo === algo), hv = rs.map((x) => x.hv);
    const fp = rs.map((x) => x.feasPct).filter((x): x is number => x != null);
    return { algo, n: rs.length, hvMean: mean(hv), hvSd: sd(hv), hvCI: bootstrapCI(hv), igdMean: mean(rs.map((x) => x.igd).filter(Number.isFinite)), feasPct: fp.length ? mean(fp) : null, front: mean(rs.map((x) => x.front)), ms: mean(rs.map((x) => x.ms)) };
  }).sort((x, y) => y.hvMean - x.hvMean);

  // Paired HV differences against NSGA-II on shared seeds (MoCrane-6D Fig. 13 / Table 11).
  let paired: Paired[] | null = null;
  const ref2 = runs.filter((x) => x.algo === 'nsga2');
  if (ref2.length >= 2) {
    const bySeed = new Map(ref2.map((x) => [x.seed, x.hv]));
    const rows = algoIds.filter((a) => a !== 'nsga2').map((algo) => {
      const d = runs.filter((x) => x.algo === algo && bySeed.has(x.seed)).map((x) => x.hv - bySeed.get(x.seed)!);
      const w = d.filter((x) => x > 1e-12).length, l = d.filter((x) => x < -1e-12).length;
      const [lo, hi] = bootstrapCI(d);
      return { algo, n: d.length, mean: mean(d), lo, hi, w, l, t: d.length - w - l, p: signTest(w, l), holm: 1 };
    }).filter((r) => r.n >= 2);
    const adj = holm(rows.map((r) => r.p));
    rows.forEach((r, i) => (r.holm = adj[i]));
    paired = rows.length ? rows : null;
  }

  // Mean HV trajectory per algorithm on a common evaluation grid, with min–max band.
  const maxEval = Math.max(1, ...outs.flatMap((r) => r.history.map((h) => h.evals)));
  const grid = Array.from({ length: 41 }, (_, i) => (maxEval * i) / 40);
  const hvAt = (r: RunOutput, x: number) => { let f: number[][] | null = null; for (const h of r.history) if (h.evals <= x) f = h.front; return f && f.length ? hypervolume(f.map((p) => normalize(p, b))) : 0; };
  const convergence = algoIds.map((algo) => {
    const rs = outs.filter((r) => r.algorithm === algo);
    const vals = grid.map((x) => rs.map((r) => hvAt(r, x)));
    return { algo, pts: grid.map((x, i) => ({ x, y: mean(vals[i]) })), band: grid.map((x, i) => ({ x, lo: Math.min(...vals[i]), hi: Math.max(...vals[i]) })) };
  });

  const k = ALL_OBJ.length;
  const acc: number[][][] = Array.from({ length: k }, () => Array.from({ length: k }, () => []));
  for (const f of fronts) for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) {
    const r = i === j ? 1 : spearman(f.map((a) => a.all[ALL_OBJ[i]]), f.map((a) => a.all[ALL_OBJ[j]]));
    if (Number.isFinite(r) && f.length >= 3) acc[i][j].push(r);
  }
  const corr = { m: acc.map((row) => row.map((xs) => (xs.length ? median(xs) : null))), count: acc.map((row) => row.map((xs) => xs.length)), runs: fronts.length };

  const cloud = outs.flatMap((r) => r.cloud ?? []);
  const cloudQueue = outs.flatMap((r) => (r.cloud ?? []).map((_, i) => r.cloudQueue?.[i] ?? NaN));
  const tot = outs.reduce((s, r) => s + (r.totalEvals ?? 0), 0), bl = new Map<string, number>();
  for (const r of outs) for (const [c, n] of Object.entries(r.blockers ?? {})) bl.set(c, (bl.get(c) ?? 0) + n);
  const blockers = [...bl].map(([code, n]) => ({ code, n, pct: tot ? (100 * n) / tot : 0 })).sort((x, y) => y.n - x.n);
  return { objectives, baseline, baselineFeasible: (outs[0]?.baseline.violation ?? 1) === 0, blockers, totalEvals: tot, feasibleEvals: outs.reduce((s, r) => s + (r.feasibleEvals ?? 0), 0), pool, nd, cloud, cloudQueue, runs, algos, paired, convergence, corr };
}

/** One distinct feasible result: a kept solution (pp, can be opened) or a recorded evaluation whose plan was not kept. */
export interface FeasibleRow {
  key: string; obj: number[]; all: Record<ObjectiveId, number>; nd: boolean;
  /** Crane base positions (crane 1, 2, …); empty when the run file predates them. */
  cranes: [number, number][];
  /** Most trucks queueing on site at once (undefined for older run files). */
  queueMax?: number;
  pp?: PoolPoint;
}

/** Every distinct feasible result of the analysis (kept solutions first), Pareto ones flagged. */
export function feasibleRows(a: Analysis): FeasibleRow[] {
  const out: FeasibleRow[] = [], seen = new Set<string>();
  const keyOf = (o: number[]) => o.map((v) => v.toFixed(6)).join('|');
  const ndKeys = new Set(a.nd.map((p) => keyOf(p.objectives)));
  const add = (obj: number[], all: Record<ObjectiveId, number>, cranes: [number, number][], queueMax: number | undefined, pp?: PoolPoint) => {
    const k = keyOf(obj);
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ key: pp?.key ?? `c${out.length}`, obj, all, nd: ndKeys.has(k), cranes, queueMax, pp });
  };
  for (const p of a.pool.slice().sort((x, y) => Number(y.nd) - Number(x.nd))) add(p.objectives, p.all, p.cranes ?? [], p.queueMax, p);
  for (const [ci, v] of a.cloud.entries()) {
    const all = Object.fromEntries(ALL_OBJ.map((k, i) => [k, v[i]])) as Record<ObjectiveId, number>;
    const cranes: [number, number][] = [];
    for (let i = ALL_OBJ.length; i + 1 < v.length; i += 2) cranes.push([v[i], v[i + 1]]);
    const qm = a.cloudQueue?.[ci];
    add(a.objectives.map((k) => all[k]), all, cranes, qm != null && Number.isFinite(qm) ? qm : undefined);
  }
  return out;
}
