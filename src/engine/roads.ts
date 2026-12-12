// Site road network for trailers: road polylines split at junctions into a directed graph.
// One-way roads run in the direction they were drawn; two-way roads give each direction its own lane
// (traffic keeps left, as in Thailand), so trucks meeting head-on pass side by side.
import type { Vec2 } from '../site/types';

export interface RoadInput { points: Vec2[]; oneWay: boolean; width: number }
/** Narrowest two-way road on which two trailers (2.5 m each, with clearance) can pass each other. */
export const TWO_LANE_MIN_WIDTH = 6;
interface Edge { to: number; len: number; /** Lane offset to the left of travel (m); 0 = centre line. */ lane: number }
export interface RoadNet { nodes: Vec2[]; adj: Edge[][] }
export interface DrivePath {
  /** Polyline the truck follows (lane-offset). */ points: Vec2[]; length: number; onRoad: boolean;
  /** Longest off-road leg (m): from the start, or to the end, to where it joins the road. */ gap?: number;
}
/** A gate or bay further than this from any road is not reachable by road. */
export const ROAD_JOIN_MAX = 15;
/** Trailers drive on roads only: a route counts when it follows the road network and joins it within ROAD_JOIN_MAX. */
export const routeOk = (d: DrivePath | undefined) => !!d && d.onRoad && (d.gap ?? 0) <= ROAD_JOIN_MAX;

const MERGE = 0.3;
const sub = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const len = (v: Vec2) => Math.hypot(v[0], v[1]);
const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function projectParam(p: Vec2, a: Vec2, b: Vec2): number {
  const d = sub(b, a), l2 = d[0] * d[0] + d[1] * d[1];
  return l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2)) : 0;
}
function segIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): [number, number] | null {
  const r = sub(b, a), s = sub(d, c), den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  const q = sub(c, a), t = (q[0] * s[1] - q[1] * s[0]) / den, u = (q[0] * r[1] - q[1] * r[0]) / den;
  return t >= -1e-9 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 ? [t, u] : null;
}

/** Build the graph. Roads cross or meet where they intersect, or where a road ends on (or within half
 *  a road width of) another road. */
export function buildRoadNet(roads: RoadInput[]): RoadNet {
  const segs: { a: Vec2; b: Vec2; road: number; cuts: number[] }[] = [];
  roads.forEach((r, ri) => { for (let i = 0; i + 1 < r.points.length; i++) if (len(sub(r.points[i + 1], r.points[i])) > 1e-6) segs.push({ a: r.points[i], b: r.points[i + 1], road: ri, cuts: [0, 1] }); });
  const links: [Vec2, Vec2][] = [];
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const x = segIntersect(segs[i].a, segs[i].b, segs[j].a, segs[j].b);
    if (x) { segs[i].cuts.push(x[0]); segs[j].cuts.push(x[1]); }
  }
  // Road ends that stop short of (or overshoot onto) another road: tie them in.
  roads.forEach((r, ri) => {
    if (r.points.length < 2) return;
    for (const end of [r.points[0], r.points[r.points.length - 1]]) {
      let best: { s: number; t: number; d: number } | null = null;
      segs.forEach((sg, si) => {
        if (sg.road === ri) return;
        const t = projectParam(end, sg.a, sg.b), d = len(sub(end, lerp(sg.a, sg.b, t)));
        if (d <= Math.max(1, roads[sg.road].width / 2 + 0.5) && (!best || d < best.d)) best = { s: si, t, d };
      });
      if (best) { const b = best as { s: number; t: number; d: number }; segs[b.s].cuts.push(b.t); if (b.d > MERGE) links.push([end, lerp(segs[b.s].a, segs[b.s].b, b.t)]); }
    }
  });
  const nodes: Vec2[] = [], adj: Edge[][] = [];
  const node = (p: Vec2) => {
    for (let i = 0; i < nodes.length; i++) if (Math.abs(nodes[i][0] - p[0]) < MERGE && Math.abs(nodes[i][1] - p[1]) < MERGE) return i;
    nodes.push([p[0], p[1]]); adj.push([]); return nodes.length - 1;
  };
  const addEdge = (u: number, v: number, lane: number) => { if (u !== v && !adj[u].some((e) => e.to === v)) adj[u].push({ to: v, len: len(sub(nodes[v], nodes[u])), lane }); };
  for (const sg of segs) {
    const r = roads[sg.road], lane = r.oneWay ? 0 : Math.min(r.width / 4, 1.75);
    const ts = [...new Set(sg.cuts.map((t) => Math.round(t * 1e6) / 1e6))].sort((x, y) => x - y);
    for (let k = 0; k + 1 < ts.length; k++) {
      const u = node(lerp(sg.a, sg.b, ts[k])), v = node(lerp(sg.a, sg.b, ts[k + 1]));
      addEdge(u, v, lane);
      if (!r.oneWay) addEdge(v, u, lane);
    }
  }
  for (const [p, q] of links) { const u = node(p), v = node(q); addEdge(u, v, 0); addEdge(v, u, 0); }
  return { nodes, adj };
}

/** Shortest drivable path from `from` to `to` (e.g. gate → bay). Off-road legs join the nearest road.
 *  Without a usable road: a straight line (onRoad = false). */
export function drivePath(net: RoadNet | null, from: Vec2, to: Vec2): DrivePath {
  const straight: DrivePath = { points: [from, to], length: len(sub(to, from)), onRoad: false };
  if (!net || !net.nodes.length) return straight;
  const n = net.nodes.length, S = n, T = n + 1;
  // Nearest point on any directed edge, for the start and the end.
  const nearest = (p: Vec2) => {
    let best: { u: number; v: number; t: number; d: number } | null = null;
    net.adj.forEach((es, u) => es.forEach((e) => {
      const t = projectParam(p, net.nodes[u], net.nodes[e.to]), d = len(sub(p, lerp(net.nodes[u], net.nodes[e.to], t)));
      if (!best || d < best.d - 1e-9) best = { u, v: e.to, t, d };
    }));
    return best as { u: number; v: number; t: number; d: number } | null;
  };
  const a = nearest(from), b = nearest(to);
  if (!a || !b) return straight;
  const pa = lerp(net.nodes[a.u], net.nodes[a.v], a.t), pb = lerp(net.nodes[b.u], net.nodes[b.v], b.t);
  const pts: Vec2[] = [...net.nodes, pa, pb];
  const out: Edge[][] = net.adj.map((es) => es.slice()); out.push([], []);
  const edge = (u: number, v: number) => net.adj[u]?.find((e) => e.to === v);
  // Start: drive on from the join point along every direction its edge allows.
  for (const [u, v] of [[a.u, a.v], [a.v, a.u]]) { const e = edge(u, v); if (e) out[S].push({ to: v, len: len(sub(net.nodes[v], pa)), lane: e.lane }); }
  for (const [u, v] of [[b.u, b.v], [b.v, b.u]]) { const e = edge(u, v); if (e) out[u].push({ to: T, len: len(sub(pb, net.nodes[u])), lane: e.lane }); }
  // Both join points on the same road piece: drive straight there if the direction allows.
  const same = (a.u === b.u && a.v === b.v) || (a.u === b.v && a.v === b.u);
  if (same) {
    const ta = a.u === b.u ? a.t : 1 - a.t, e = edge(b.u, b.v), back = edge(b.v, b.u);
    if (e && b.t >= ta) out[S].push({ to: T, len: len(sub(pb, pa)), lane: e.lane });
    else if (back && b.t < ta) out[S].push({ to: T, len: len(sub(pb, pa)), lane: back.lane });
  }
  // Dijkstra (networks are small).
  const dist = new Array(n + 2).fill(Infinity), prev = new Array<number>(n + 2).fill(-1), lanes = new Array<number>(n + 2).fill(0), done = new Array(n + 2).fill(false);
  dist[S] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n + 2; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || u === T) break;
    done[u] = true;
    for (const e of out[u]) if (dist[u] + e.len < dist[e.to]) { dist[e.to] = dist[u] + e.len; prev[e.to] = u; lanes[e.to] = e.lane; }
  }
  if (!Number.isFinite(dist[T])) return straight;
  const chain: number[] = [];
  for (let v = T; v >= 0; v = prev[v]) chain.unshift(v);
  // Offset each road piece into its lane, joining neighbours at the corner of their offset lines.
  const offs: [Vec2, Vec2][] = [];
  for (let k = 0; k + 1 < chain.length; k++) {
    const p = pts[chain[k]], q = pts[chain[k + 1]], lane = lanes[chain[k + 1]], d = sub(q, p), l = len(d) || 1;
    const nx = (-d[1] / l) * lane, ny = (d[0] / l) * lane; // left normal
    offs.push([[p[0] + nx, p[1] + ny], [q[0] + nx, q[1] + ny]]);
  }
  const line: Vec2[] = [from];
  offs.forEach(([p, q], k) => {
    if (k === 0) { line.push(p); return; }
    const [p0, q0] = offs[k - 1];
    const x = lineMeet(p0, q0, p, q);
    if (x && len(sub(x, q0)) < 6) line.push(x); else line.push(q0, p);
  });
  if (offs.length) line.push(offs[offs.length - 1][1]);
  line.push(to);
  const clean = line.filter((p, i) => i === 0 || len(sub(p, line[i - 1])) > 1e-3);
  let total = 0;
  for (let i = 1; i < clean.length; i++) total += len(sub(clean[i], clean[i - 1]));
  return { points: clean, length: total, onRoad: true, gap: Math.max(a.d, b.d) };
}

function lineMeet(a: Vec2, b: Vec2, c: Vec2, d: Vec2): Vec2 | null {
  const r = sub(b, a), s = sub(d, c), den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-9) return null;
  const q = sub(c, a), t = (q[0] * s[1] - q[1] * s[0]) / den;
  return [a[0] + r[0] * t, a[1] + r[1] * t];
}

/** Length of a polyline. */
export function pathLength(path: Vec2[]): number { let s = 0; for (let i = 1; i < path.length; i++) s += len(sub(path[i], path[i - 1])); return s; }
/** Point and heading (rad) at arc length s along a polyline (clamped). */
export function pointAlong(path: Vec2[], s: number): { p: Vec2; a: number } {
  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    const d = sub(path[i], path[i - 1]), l = len(d);
    if (acc + l >= s || i === path.length - 1) { const u = l ? Math.max(0, Math.min(1, (s - acc) / l)) : 0; return { p: lerp(path[i - 1], path[i], u), a: Math.atan2(d[1], d[0]) }; }
    acc += l;
  }
  return { p: path[0], a: 0 };
}
/** The part of a polyline between arc lengths s0 and s1. */
export function slicePath(path: Vec2[], s0: number, s1: number): Vec2[] {
  const out: Vec2[] = [pointAlong(path, s0).p];
  let acc = 0;
  for (let i = 1; i < path.length; i++) { acc += len(sub(path[i], path[i - 1])); if (acc > s0 + 1e-6 && acc < s1 - 1e-6) out.push(path[i]); }
  out.push(pointAlong(path, s1).p);
  return out;
}

// ---------- truck motion along a path ----------

export interface Motion { points: Vec2[]; cum: number[]; t0: number; t1: number }
export function motion(path: Vec2[], t0: number, minutes: number): Motion {
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + len(sub(path[i], path[i - 1])));
  return { points: path, cum, t0, t1: t0 + minutes };
}
/** Position and heading (rad) along a motion at time t (clamped to its ends). */
export function poseAt(m: Motion, t: number): { p: Vec2; a: number } {
  const total = m.cum[m.cum.length - 1];
  const s = m.t1 > m.t0 ? Math.max(0, Math.min(1, (t - m.t0) / (m.t1 - m.t0))) * total : t >= m.t1 ? total : 0;
  let i = 1;
  while (i < m.cum.length - 1 && m.cum[i] < s) i++;
  const a = m.points[i - 1], b = m.points[i] ?? a, segLen = m.cum[i] - m.cum[i - 1];
  const k = segLen > 0 ? (s - m.cum[i - 1]) / segLen : 0;
  return { p: lerp(a, b, Math.max(0, Math.min(1, k))), a: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

/** Heading (rad) a trailer stands at in a bay: along the bay's drawn axis, turned 180° when that axis points
 *  against the way the trailer came in (judged over the last ~15 m of its path, so a short stub from the road
 *  into the bay does not turn it across the road). */
export function parkHeading(bayHeadingDeg: number, path: Vec2[]): number {
  const h = (bayHeadingDeg * Math.PI) / 180;
  if (path.length < 2) return h;
  const end = path[path.length - 1];
  let back = 15, from = end;
  for (let i = path.length - 1; i > 0 && back > 0; i--) {
    const a = path[i - 1], b = path[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L >= back) { const k = back / (L || 1); from = [b[0] + (a[0] - b[0]) * k, b[1] + (a[1] - b[1]) * k]; back = 0; }
    else { from = a; back -= L; }
  }
  const dx = end[0] - from[0], dy = end[1] - from[1];
  if (Math.hypot(dx, dy) < 1e-6) return h;
  return dx * Math.cos(h) + dy * Math.sin(h) >= 0 ? h : h + Math.PI;
}

/** Point at distance s along a motion's path; beyond either end it carries on along the end segment. */
export function pointAtS(m: Motion, s: number): Vec2 {
  const n = m.points.length;
  if (n < 2) return m.points[0] ?? [0, 0];
  let i = 1;
  while (i < n - 1 && m.cum[i] < s) i++;
  const a = m.points[i - 1], b = m.points[i], segLen = m.cum[i] - m.cum[i - 1];
  const k = segLen > 0 ? (s - m.cum[i - 1]) / segLen : 0;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

/** Distance share covered at time share u for a trapezoid speed profile (speed up over r, cruise, slow down over r). */
export function trapezoid(u: number, r: number): number {
  const x = Math.max(0, Math.min(1, u)), q = Math.max(1e-6, Math.min(0.5, r)), v = 1 / (1 - q);
  if (x < q) return (0.5 * v * x * x) / q;
  if (x > 1 - q) return 1 - (0.5 * v * (1 - x) * (1 - x)) / q;
  return v * (x - q / 2);
}

/** Articulated truck pose for display: the trailer's middle follows the path with a gentle start and stop, the
 *  trailer points along the path behind the kingpin and the tractor along the path ahead of it, so it turns
 *  smoothly through corners. Same start, end and duration as poseAt. */
export function truckPoseAt(m: Motion, t: number, kingpin = 5, rampMin = 0.12): { p: Vec2; s: number; trailer: number; tractor: number } {
  const total = m.cum[m.cum.length - 1] ?? 0, dur = m.t1 - m.t0;
  const u = dur > 0 ? (t - m.t0) / dur : t >= m.t1 ? 1 : 0;
  const s = trapezoid(u, dur > 0 ? Math.min(0.4, rampMin / dur) : 0.5) * total;
  const head = (p: Vec2, q: Vec2) => Math.atan2(q[1] - p[1], q[0] - p[0]);
  const mid = pointAtS(m, s), pin = pointAtS(m, s + kingpin);
  return { p: mid, s, trailer: head(pointAtS(m, s - kingpin), pin), tractor: head(pin, pointAtS(m, s + kingpin + 4)) };
}
