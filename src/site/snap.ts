import { angleDeg, closestOnSegment, dist, mid } from './geom';
import type { Vec2 } from './types';

export type SnapKind = 'endpoint' | 'midpoint' | 'edge' | 'axisX' | 'axisY' | 'align' | 'grid' | 'none';

export interface Snap {
  point: Vec2;
  kind: SnapKind;
  /** Guide line(s) to draw, in world coords. */
  guides: [Vec2, Vec2][];
}

export interface SnapSource {
  /** Polylines to snap to (closed flag adds the closing edge). */
  lines: { pts: Vec2[]; closed: boolean }[];
  /** Extra vertex-only points (e.g. building footprint corners). */
  vertices: Vec2[];
}

export interface SnapOptions {
  /** Tolerance in world units (pixel tolerance ÷ zoom). */
  tol: number;
  grid: number;
  /** Last placed point: enables axis inference and alignment. */
  from?: Vec2 | null;
  /** Points to align with (x or y), typically the shape being drawn. */
  alignTo?: Vec2[];
  disabled?: boolean;
}

const AXIS_TOL_DEG = 2.5;

/** SketchUp-style inference. Priority: endpoint > midpoint > on-edge > axis lock / alignment > grid. */
export function snapPoint(raw: Vec2, src: SnapSource, o: SnapOptions): Snap {
  if (o.disabled) return { point: raw, kind: 'none', guides: [] };
  let best: { p: Vec2; d: number } | null = null;
  const consider = (p: Vec2) => { const d = dist(p, raw); if (d <= o.tol && (!best || d < best.d)) best = { p, d }; };

  // Endpoints
  for (const l of src.lines) for (const p of l.pts) consider(p);
  for (const p of src.vertices) consider(p);
  for (const p of o.alignTo ?? []) consider(p);
  if (best) return { point: (best as { p: Vec2 }).p, kind: 'endpoint', guides: [] };

  // Midpoints
  for (const l of src.lines) {
    const n = l.pts.length;
    for (let i = 0; i < (l.closed ? n : n - 1); i++) consider(mid(l.pts[i], l.pts[(i + 1) % n]));
  }
  if (best) return { point: (best as { p: Vec2 }).p, kind: 'midpoint', guides: [] };

  // Nearest point on an edge
  for (const l of src.lines) {
    const n = l.pts.length;
    for (let i = 0; i < (l.closed ? n : n - 1); i++) {
      const c = closestOnSegment(raw, l.pts[i], l.pts[(i + 1) % n]);
      if (c.d <= o.tol && (!best || c.d < (best as { d: number }).d)) best = { p: c.point, d: c.d };
    }
  }
  if (best) return { point: (best as { p: Vec2 }).p, kind: 'edge', guides: [] };

  // Axis inference from the last point, alignment with other points
  let p: Vec2 = [raw[0], raw[1]];
  let kind: SnapKind = 'none';
  const guides: [Vec2, Vec2][] = [];
  if (o.from) {
    const a = ((angleDeg(o.from, raw) % 180) + 180) % 180;
    if (Math.min(a, 180 - a) < AXIS_TOL_DEG) { p = [raw[0], o.from[1]]; kind = 'axisX'; guides.push([o.from, p]); }
    else if (Math.abs(a - 90) < AXIS_TOL_DEG) { p = [o.from[0], raw[1]]; kind = 'axisY'; guides.push([o.from, p]); }
  }
  const alignPts = [...(o.alignTo ?? []), ...src.lines.flatMap((l) => l.pts), ...src.vertices];
  let ax: Vec2 | null = null, ay: Vec2 | null = null;
  for (const q of alignPts) {
    if (o.from && q === o.from) continue;
    if (kind !== 'axisY' && Math.abs(q[0] - p[0]) < o.tol && (!ax || Math.abs(q[0] - p[0]) < Math.abs(ax[0] - p[0]))) ax = q;
    if (kind !== 'axisX' && Math.abs(q[1] - p[1]) < o.tol && (!ay || Math.abs(q[1] - p[1]) < Math.abs(ay[1] - p[1]))) ay = q;
  }
  if (ax) { p = [ax[0], p[1]]; guides.push([ax, p]); if (kind === 'none') kind = 'align'; }
  if (ay) { p = [p[0], ay[1]]; guides.push([ay, p]); if (kind === 'none') kind = 'align'; }
  if (kind !== 'none') return { point: p, kind, guides };

  if (o.grid > 0) return { point: [Math.round(raw[0] / o.grid) * o.grid, Math.round(raw[1] / o.grid) * o.grid], kind: 'grid', guides: [] };
  return { point: raw, kind: 'none', guides: [] };
}
