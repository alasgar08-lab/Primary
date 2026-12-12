// Plan outline of a mesh: the real shape seen from above (L, U, courtyards), not its bounding box.
// Triangles are projected to plan and rasterised conservatively onto a grid aligned with the element's
// bounds; the filled cells are traced into rings and simplified.
// Rings follow the even-odd rule; outer rings are counter-clockwise, holes clockwise (so many outlines
// drawn in one SVG path with the default nonzero rule still show holes only where nothing else covers them).
import type { Vec2 } from './types';
import { pointInPolygon, distanceToPolyline } from './geom';

/** One footprint: rings, even-odd. */
export type Region = Vec2[][];

const MAX_CELLS = 256;  // per side
const MIN_HOLE = 4;     // m², smaller holes (pipe openings, raster noise) are filled
const MIN_SPAN = 3;     // m, smaller elements keep their bounding rectangle

/** `xy` holds plan points as x, y pairs; `idx` triangle indices into them. */
export function planOutline(xy: ArrayLike<number>, idx: ArrayLike<number>): Region {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let k = 0; k < xy.length; k += 2) {
    x0 = Math.min(x0, xy[k]); x1 = Math.max(x1, xy[k]); y0 = Math.min(y0, xy[k + 1]); y1 = Math.max(y1, xy[k + 1]);
  }
  if (!(x1 > x0) || !(y1 > y0)) return [];
  const rect: Region = [ring([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])];
  const span = Math.max(x1 - x0, y1 - y0);
  // Small parts (columns, fittings, furniture): the box is within a metre or so of the shape anyway.
  if (span < MIN_SPAN) return rect;
  const h = Math.min(0.25, Math.max(0.05, span / MAX_CELLS));
  const nx = Math.max(1, Math.ceil((x1 - x0) / h)), ny = Math.max(1, Math.ceil((y1 - y0) / h));
  if (nx * ny <= 4) return rect;
  const hx = (x1 - x0) / nx, hy = (y1 - y0) / ny;
  const grid = new Uint8Array(nx * ny);
  const eps = 1e-6 * h;

  for (let t = 0; t + 2 < idx.length; t += 3) {
    const ax = xy[idx[t] * 2], ay = xy[idx[t] * 2 + 1], bx = xy[idx[t + 1] * 2], by = xy[idx[t + 1] * 2 + 1], cx = xy[idx[t + 2] * 2], cy = xy[idx[t + 2] * 2 + 1];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue; // vertical faces project to lines; their top/bottom faces cover them
    // Scanline: per grid row, the x range of the triangle clipped to that row's strip. Cells it overlaps
    // by more than eps are filled (touching an edge does not count, so outlines don't grow by a cell).
    const j0 = clamp(Math.floor((Math.min(ay, by, cy) - y0) / hy), ny), j1 = clamp(Math.ceil((Math.max(ay, by, cy) - y0) / hy) - 1, ny);
    for (let j = j0; j <= j1; j++) {
      const lo = y0 + j * hy + eps, hi = y0 + (j + 1) * hy - eps;
      let xmin = Infinity, xmax = -Infinity;
      const take = (x: number) => { if (x < xmin) xmin = x; if (x > xmax) xmax = x; };
      for (const [px, py, qx, qy] of [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]]) {
        if (py >= lo && py <= hi) take(px);
        if (py !== qy) for (const yy of [lo, hi]) { const t = (yy - py) / (qy - py); if (t > 0 && t < 1) take(px + t * (qx - px)); }
      }
      if (!(xmax >= xmin)) continue;
      const i0 = clamp(Math.floor((xmin + eps - x0) / hx), nx), i1 = clamp(Math.ceil((xmax - eps - x0) / hx) - 1, nx);
      grid.fill(1, j * nx + i0, j * nx + Math.max(i0, i1) + 1);
    }
  }

  let filled = 0;
  for (let k = 0; k < grid.length; k++) filled += grid[k];
  if (!filled || filled === grid.length) return rect;

  const rings = trace(grid, nx, ny).map((r) => r.map(([i, j]): Vec2 => [x0 + i * hx, y0 + j * hy]));
  const out: Region = [];
  for (const r of rings) {
    const a = signedArea(r);
    if (a < 0 && -a < MIN_HOLE) continue;
    const simple = simplify(r, Math.max(hx, hy) * 0.75);
    if (simple.length >= 3) out.push(simple.map(([x, y]) => [round(x), round(y)]));
  }
  return out.length ? out : rect;
}

const clamp = (v: number, n: number) => Math.max(0, Math.min(n - 1, v));
const round = (v: number) => Math.round(v * 1000) / 1000;
const ring = (pts: Vec2[]) => pts;

export function signedArea(pts: Vec2[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]);
  return a / 2;
}

/** Boundary of filled cells as closed rings of grid corners; filled cells lie on the left of each edge. */
function trace(grid: Uint8Array, nx: number, ny: number): Vec2[][] {
  const at = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < ny && grid[j * nx + i] === 1;
  const W = nx + 1, key = (i: number, j: number) => j * W + i;
  const next = new Map<number, number[]>(); // start corner → end corners
  const add = (a: number, b: number) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (!at(i, j)) continue;
    if (!at(i, j - 1)) add(key(i, j), key(i + 1, j));
    if (!at(i + 1, j)) add(key(i + 1, j), key(i + 1, j + 1));
    if (!at(i, j + 1)) add(key(i + 1, j + 1), key(i, j + 1));
    if (!at(i - 1, j)) add(key(i, j + 1), key(i, j));
  }
  const rings: Vec2[][] = [];
  for (const [start] of next) {
    while (next.get(start)?.length) {
      const pts: Vec2[] = [];
      let cur = start;
      do {
        pts.push([cur % W, Math.floor(cur / W)]);
        const l = next.get(cur)!;
        const nxt = l.pop()!;
        if (!l.length) next.delete(cur);
        cur = nxt;
      } while (cur !== start && next.has(cur));
      rings.push(dropCollinear(pts));
    }
  }
  return rings.filter((r) => r.length >= 3);
}

function dropCollinear(pts: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  const n = pts.length;
  for (let k = 0; k < n; k++) {
    const a = pts[(k + n - 1) % n], b = pts[k], c = pts[(k + 1) % n];
    if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) !== 0) out.push(b);
  }
  return out;
}

/** Douglas–Peucker on a closed ring (smooths raster steps on slanted or curved edges). */
function simplify(pts: Vec2[], tol: number): Vec2[] {
  if (pts.length <= 4) return pts;
  // Split at the vertex farthest from the first one, then simplify both open halves.
  let far = 0, fd = -1;
  for (let k = 1; k < pts.length; k++) { const d = Math.hypot(pts[k][0] - pts[0][0], pts[k][1] - pts[0][1]); if (d > fd) { fd = d; far = k; } }
  const a = dp(pts.slice(0, far + 1), tol), b = dp([...pts.slice(far), pts[0]], tol);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}
function dp(pts: Vec2[], tol: number): Vec2[] {
  if (pts.length <= 2) return pts;
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1];
  const L = Math.hypot(bx - ax, by - ay) || 1;
  let k = 0, dmax = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L;
    if (d > dmax) { dmax = d; k = i; }
  }
  if (dmax <= tol) return [pts[0], pts[pts.length - 1]];
  return [...dp(pts.slice(0, k + 1), tol).slice(0, -1), ...dp(pts.slice(k), tol)];
}

// ---- regions (even-odd rings) ----

export function pointInRegion(p: Vec2, r: Region): boolean {
  let inside = false;
  for (const ring of r) if (pointInPolygon(p, ring)) inside = !inside;
  return inside;
}

/** Signed clearance to a region: negative inside, positive outside. */
export function signedDistanceToRegion(p: Vec2, r: Region): number {
  let d = Infinity;
  for (const ring of r) d = Math.min(d, distanceToPolyline(p, ring, true));
  return pointInRegion(p, r) ? -d : d;
}
