import type { Vec2 } from './types';

export const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
export const add = (a: Vec2, b: Vec2): Vec2 => [a[0] + b[0], a[1] + b[1]];
export const scale = (a: Vec2, k: number): Vec2 => [a[0] * k, a[1] * k];
export const len = (a: Vec2) => Math.hypot(a[0], a[1]);
export const dist = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mid = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const dot = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1];
/** Angle of a→b in degrees, CCW from +X. */
export const angleDeg = (a: Vec2, b: Vec2) => (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
export const polar = (o: Vec2, length: number, deg: number): Vec2 => [o[0] + length * Math.cos((deg * Math.PI) / 180), o[1] + length * Math.sin((deg * Math.PI) / 180)];

export function polygonArea(pts: Vec2[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  return Math.abs(a) / 2;
}
export function polylineLength(pts: Vec2[], closed = false): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
  if (closed && pts.length > 2) s += dist(pts[pts.length - 1], pts[0]);
  return s;
}

export function pointInPolygon(p: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Closest point on segment ab to p, and parameter t in [0,1]. */
export function closestOnSegment(p: Vec2, a: Vec2, b: Vec2): { point: Vec2; t: number; d: number } {
  const ab = sub(b, a), l2 = dot(ab, ab);
  const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
  const point = add(a, scale(ab, t));
  return { point, t, d: dist(p, point) };
}

export function distanceToPolyline(p: Vec2, pts: Vec2[], closed: boolean): number {
  let d = Infinity;
  const n = pts.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) d = Math.min(d, closestOnSegment(p, pts[i], pts[(i + 1) % n]).d);
  return d;
}

/** Signed clearance: negative inside the polygon, positive outside. */
export function signedDistanceToPolygon(p: Vec2, poly: Vec2[]): number {
  const d = distanceToPolyline(p, poly, true);
  return pointInPolygon(p, poly) ? -d : d;
}

export function bounds(pts: Vec2[]): { min: Vec2; max: Vec2 } {
  const min: Vec2 = [Infinity, Infinity], max: Vec2 = [-Infinity, -Infinity];
  for (const [x, y] of pts) { min[0] = Math.min(min[0], x); min[1] = Math.min(min[1], y); max[0] = Math.max(max[0], x); max[1] = Math.max(max[1], y); }
  return { min, max };
}

/** Rectangle corners from two opposite corners. */
export const rectFrom = (a: Vec2, b: Vec2): Vec2[] => [a, [b[0], a[1]], b, [a[0], b[1]]];

/** Oriented rectangle (trailer bay) centred on c. */
export function orientedRect(c: Vec2, length: number, width: number, headingDeg: number): Vec2[] {
  const h = (headingDeg * Math.PI) / 180, ux: Vec2 = [Math.cos(h), Math.sin(h)], uy: Vec2 = [-Math.sin(h), Math.cos(h)];
  const L = length / 2, W = width / 2;
  return [[-L, -W], [L, -W], [L, W], [-L, W]].map(([a, b]) => [c[0] + ux[0] * a + uy[0] * b, c[1] + ux[1] * a + uy[1] * b] as Vec2);
}

/** Parse a SketchUp-style typed value. Returns null when the text is not understood.
 *  "12.5"      → length along current direction
 *  "12.5<30"   → length at absolute angle (deg, CCW from +X)
 *  "@3,4"      → relative offset dx,dy from last point
 *  "3,4"       → rectangle width,height (rect tool) or relative offset
 *  "=E,N"      → absolute survey coordinate (needs georef)  */
export type Typed =
  | { kind: 'length'; length: number }
  | { kind: 'polar'; length: number; angle: number }
  | { kind: 'offset'; dx: number; dy: number }
  | { kind: 'pair'; a: number; b: number }
  | { kind: 'survey'; e: number; n: number };

export function parseTyped(raw: string): Typed | null {
  const s = raw.trim().replace(/\s+/g, '');
  if (!s) return null;
  const n = (x: string) => (x !== '' && Number.isFinite(Number(x)) ? Number(x) : NaN);
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^=([^,;]+)[,;]([^,;]+)$/))) { const e = n(m[1]), no = n(m[2]); return Number.isNaN(e + no) ? null : { kind: 'survey', e, n: no }; }
  if ((m = s.match(/^@([^,;]+)[,;]([^,;]+)$/))) { const dx = n(m[1]), dy = n(m[2]); return Number.isNaN(dx + dy) ? null : { kind: 'offset', dx, dy }; }
  if ((m = s.match(/^([^<]+)<([^<]+)$/))) { const l = n(m[1]), a = n(m[2]); return Number.isNaN(l + a) || l <= 0 ? null : { kind: 'polar', length: l, angle: a }; }
  if ((m = s.match(/^([^,;]+)[,;]([^,;]+)$/))) { const a = n(m[1]), b = n(m[2]); return Number.isNaN(a + b) ? null : { kind: 'pair', a, b }; }
  const l = n(s);
  return Number.isNaN(l) || l <= 0 ? null : { kind: 'length', length: l };
}
