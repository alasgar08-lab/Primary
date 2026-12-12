// Front quality metrics for comparing algorithms (spec §6): hypervolume on a common normalisation.
export type Vec = number[];

export function dominates(a: Vec, b: Vec): boolean {
  let strict = false;
  for (let i = 0; i < a.length; i++) { if (a[i] > b[i] + 1e-9) return false; if (a[i] < b[i] - 1e-9) strict = true; }
  return strict;
}

export function nondominated<T>(items: T[], f: (x: T) => Vec): T[] {
  const out: T[] = [];
  for (const x of items) {
    const fx = f(x);
    if (items.some((y) => y !== x && dominates(f(y), fx))) continue;
    if (out.some((y) => f(y).every((v, i) => Math.abs(v - fx[i]) < 1e-9))) continue; // drop duplicates
    out.push(x);
  }
  return out;
}

/** Ideal/nadir over every front (and extra points such as the baseline). */
export function bounds(fronts: Vec[][]): { lo: Vec; hi: Vec } {
  const all = fronts.flat();
  const m = all[0]?.length ?? 0;
  const lo = Array.from({ length: m }, (_, j) => Math.min(...all.map((p) => p[j])));
  const hi = Array.from({ length: m }, (_, j) => Math.max(...all.map((p) => p[j])));
  return { lo, hi };
}
export const normalize = (p: Vec, b: { lo: Vec; hi: Vec }) => p.map((v, j) => (v - b.lo[j]) / Math.max(1e-12, b.hi[j] - b.lo[j]));

/** Hypervolume of normalised points w.r.t. reference 1.1 in every objective.
 *  Exact for 1–2 objectives; seeded Monte Carlo (deterministic) for 3–4. */
export function hypervolume(points: Vec[], ref = 1.1, samples = 40000): number {
  const pts = points.filter((p) => p.every((v) => v < ref));
  if (!pts.length) return 0;
  const m = pts[0].length;
  if (m === 1) return ref - Math.min(...pts.map((p) => p[0]));
  if (m === 2) {
    const s = pts.slice().sort((a, b) => a[0] - b[0]);
    let hv = 0, yPrev = ref;
    for (const [x, y] of s) if (y < yPrev) { hv += (ref - x) * (yPrev - y); yPrev = y; }
    return hv;
  }
  let a = 0x9e3779b9;
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const lo = Array.from({ length: m }, (_, j) => Math.min(...pts.map((p) => p[j])));
  let hit = 0;
  const q = new Array(m);
  for (let s = 0; s < samples; s++) {
    for (let j = 0; j < m; j++) q[j] = lo[j] + rnd() * (ref - lo[j]);
    if (pts.some((p) => p.every((v, j) => v <= q[j]))) hit++;
  }
  const box = lo.reduce((acc, l) => acc * (ref - l), 1);
  return (hit / samples) * box;
}

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
export const sd = (xs: number[]) => { if (xs.length < 2) return 0; const m = mean(xs); return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1)); };
