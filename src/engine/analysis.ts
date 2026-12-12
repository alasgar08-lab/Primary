// Result analysis for the Results page (Phase 6): front quality, statistics, ranking.
// Figures follow the reporting used in MoCrane-6D (HV/IGD+ per seed, paired HV vs NSGA-II,
// pairwise trade-offs, Spearman correlations, TOPSIS ranking of the returned set).
import { dominates, type Vec } from './metrics';

/** IGD+ of a front against a reference set (both normalised, minimisation). Smaller is better. */
export function igdPlus(front: Vec[], ref: Vec[]): number {
  if (!ref.length) return NaN;
  if (!front.length) return Infinity;
  let sum = 0;
  for (const r of ref) {
    let best = Infinity;
    for (const a of front) {
      let d = 0;
      for (let j = 0; j < r.length; j++) { const x = Math.max(a[j] - r[j], 0); d += x * x; }
      best = Math.min(best, d);
    }
    sum += Math.sqrt(best);
  }
  return sum / ref.length;
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Percentile bootstrap 95% interval for the mean (deterministic seed). */
export function bootstrapCI(xs: number[], iters = 2000, seed = 12345): [number, number] {
  const n = xs.length;
  if (n === 0) return [NaN, NaN];
  if (n === 1) return [xs[0], xs[0]];
  const r = rng(seed), means = new Float64Array(iters);
  for (let i = 0; i < iters; i++) { let s = 0; for (let k = 0; k < n; k++) s += xs[Math.floor(r() * n)]; means[i] = s / n; }
  means.sort();
  return [means[Math.floor(0.025 * (iters - 1))], means[Math.ceil(0.975 * (iters - 1))]];
}

/** Exact two-sided sign test p-value (ties dropped). */
export function signTest(wins: number, losses: number): number {
  const n = wins + losses;
  if (!n) return 1;
  const k = Math.min(wins, losses);
  let logC = 0, tail = 0;
  for (let i = 0; i <= k; i++) { if (i > 0) logC += Math.log(n - i + 1) - Math.log(i); tail += Math.exp(logC - n * Math.LN2); }
  return Math.min(1, 2 * tail);
}

/** Holm step-down adjustment of p-values (same order as input). */
export function holm(ps: number[]): number[] {
  const idx = ps.map((p, i) => [p, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array(ps.length).fill(1);
  let run = 0;
  idx.forEach(([p, i], k) => { run = Math.max(run, Math.min(1, p * (ps.length - k))); out[i] = run; });
  return out;
}

const ranks = (xs: number[]): number[] => {
  const o = xs.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array(xs.length);
  for (let i = 0; i < o.length;) {
    let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++;
    for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return r;
};
/** Tie-aware Spearman rank correlation; NaN when undefined (n < 3 or a constant column). */
export function spearman(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 3) return NaN;
  const a = ranks(xs), b = ranks(ys);
  const ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : NaN;
}

/** TOPSIS closeness (minimisation) for each point with user weights; equal weights if all zero. */
export function topsis(points: Vec[], weights: number[]): number[] {
  if (!points.length) return [];
  const m = points[0].length;
  const wsum = weights.slice(0, m).reduce((a, b) => a + Math.max(0, b), 0);
  const w = Array.from({ length: m }, (_, j) => (wsum > 0 ? Math.max(0, weights[j] ?? 0) / wsum : 1 / m));
  const norm = Array.from({ length: m }, (_, j) => Math.sqrt(points.reduce((a, p) => a + p[j] * p[j], 0)) || 1);
  const v = points.map((p) => p.map((x, j) => (w[j] * x) / norm[j]));
  const best = Array.from({ length: m }, (_, j) => Math.min(...v.map((p) => p[j])));
  const worst = Array.from({ length: m }, (_, j) => Math.max(...v.map((p) => p[j])));
  return v.map((p) => {
    const dp = Math.sqrt(p.reduce((a, x, j) => a + (x - best[j]) ** 2, 0));
    const dm = Math.sqrt(p.reduce((a, x, j) => a + (x - worst[j]) ** 2, 0));
    return dp + dm > 0 ? dm / (dp + dm) : 1;
  });
}

/** Indices of points not dominated by any other point in the list. */
export function nondominatedIdx(points: Vec[]): Set<number> {
  const out = new Set<number>();
  points.forEach((p, i) => { if (!points.some((q, k) => k !== i && dominates(q, p))) out.add(i); });
  return out;
}

export const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = xs.slice().sort((a, b) => a - b), h = s.length >> 1;
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
