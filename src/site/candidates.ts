import { bounds, pointInPolygon, signedDistanceToPolygon } from './geom';
import { signedDistanceToRegion, type Region } from './outline';
import type { Shape, SiteSettings, Vec2 } from './types';

/** Buildings (real plan outlines) plus forbidden areas and obstacles, as regions. */
const blockersOf = (shapes: Shape[], footprints: Region[]): Region[] => [
  ...footprints,
  ...shapes.filter((x) => (x.layer === 'forbidden' || x.layer === 'obstacle') && x.points.length >= 3).map((x) => [x.points]),
];

/** The crane base is drawn as an axis-aligned square of side 2·half: it lies inside the polygon when its corners do
 *  and no polygon vertex pokes into it (with the centre already ≥ half from every edge). */
export function squareInside(p: Vec2, half: number, poly: Vec2[]): boolean {
  const c: Vec2[] = [[p[0] - half, p[1] - half], [p[0] + half, p[1] - half], [p[0] + half, p[1] + half], [p[0] - half, p[1] + half]];
  if (!c.every((q) => pointInPolygon(q, poly) || signedDistanceToPolygon(q, poly) <= 1e-6)) return false;
  return !poly.some((v) => v[0] > p[0] - half + 1e-6 && v[0] < p[0] + half - 1e-6 && v[1] > p[1] - half + 1e-6 && v[1] < p[1] + half - 1e-6);
}

/** Why a user-fixed crane position is not allowed (null = OK). Same rules as the candidate grid. */
export function positionProblem(p: Vec2, shapes: Shape[], footprints: Region[], s: SiteSettings, baseSize = s.craneBaseSize): 'outsideZone' | 'outsideSite' | 'blocked' | null {
  const half = baseSize / 2, outer = half + s.craneClearance;
  if (blockersOf(shapes, footprints).some((b) => signedDistanceToRegion(p, b) < outer)) return 'blocked';
  const zones = shapes.filter((x) => x.layer === 'craneZone' && x.points.length >= 3);
  if (zones.length && !zones.some((z) => signedDistanceToPolygon(p, z.points) <= -half && squareInside(p, half, z.points))) return 'outsideZone';
  const boundary = shapes.filter((x) => x.layer === 'boundary' && x.points.length >= 3);
  if (boundary.some((b) => signedDistanceToPolygon(p, b.points) > -half || !squareInside(p, half, b.points))) return 'outsideSite';
  return null;
}

export interface CandidateResult {
  points: Vec2[];
  rejected: number;
}

/** Crane base candidates: a grid inside crane zones, keeping the whole base (plus clearance)
 *  inside the zone and the site boundary, and clear of buildings (offset along their real outline,
 *  so U/L courtyards stay usable), forbidden areas and obstacles. */
export function craneCandidates(shapes: Shape[], footprints: Region[], s: SiteSettings, maxPoints = 5000): CandidateResult {
  const zones = shapes.filter((x) => x.layer === 'craneZone' && x.points.length >= 3);
  const boundary = shapes.filter((x) => x.layer === 'boundary' && x.points.length >= 3);
  const blockers = blockersOf(shapes, footprints);
  // The base (side b, set square to the nearest edge) fits if its centre is ≥ b/2 from every edge.
  // Buildings, forbidden areas and obstacles also keep the clearance; zone and site edges do not.
  const half = s.craneBaseSize / 2;
  const inner = half, outer = half + s.craneClearance;
  const boxes = blockers.map((b) => bounds(b.flat()));
  const near = (p: Vec2, i: number) => {
    const { min, max } = boxes[i];
    return p[0] > min[0] - outer && p[0] < max[0] + outer && p[1] > min[1] - outer && p[1] < max[1] + outer;
  };
  const points: Vec2[] = [];
  let rejected = 0;
  for (const z of zones) {
    const step = Math.max(0.5, z.props.gridSpacing ?? 2);
    const { min, max } = bounds(z.points);
    for (let x = Math.ceil(min[0] / step) * step; x <= max[0]; x += step) {
      for (let y = Math.ceil(min[1] / step) * step; y <= max[1]; y += step) {
        const p: Vec2 = [x, y];
        if (!pointInPolygon(p, z.points)) continue;
        const ok = signedDistanceToPolygon(p, z.points) <= -inner && squareInside(p, inner, z.points)
          && boundary.every((b) => signedDistanceToPolygon(p, b.points) <= -inner && squareInside(p, inner, b.points))
          && blockers.every((b, i) => !near(p, i) || signedDistanceToRegion(p, b) >= outer);
        if (ok) { points.push(p); if (points.length >= maxPoints) return { points, rejected }; }
        else rejected++;
      }
    }
  }
  return { points, rejected };
}
