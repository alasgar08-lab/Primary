// Truck routes on the site plan: for every bay, the road route in from the nearest entry gate and out to the
// nearest exit gate. Shared by the readiness check and the plan preview so both say the same thing.
import type { Project } from '../project/schema';
import { siteGatesBays, siteHolds, siteRoutes } from '../engine/model';
import { routeOk, type DrivePath } from '../engine/roads';

export interface BayRoute { bay: string; pos: [number, number]; in: DrivePath | null; out: DrivePath | null }

export interface HoldRoute { name: string; entry: [number, number]; capacity: number; in: DrivePath | null; bays: number; bayCount: number }

/** Holding areas: the road route in from the nearest entry gate, and how many bays can be reached from it by road. */
export function holdRoutes(p: Pick<Project, 'site'> & { logistics?: { truckLengthM?: number } }): HoldRoute[] {
  const { bays, gates } = siteGatesBays(p);
  const { roads, roadLines } = siteRoutes(p, gates, bays);
  const { holds, pathHoldIn, pathHoldOut } = siteHolds(p, gates, bays, roads, roadLines, p.logistics?.truckLengthM ?? 16.5);
  return holds.map((h, hi) => ({
    name: h.name, entry: h.entry, capacity: h.capacity,
    in: gates.map((g, gi) => (g.canIn ? pathHoldIn[gi][hi] : null)).filter((d): d is DrivePath => !!d && routeOk(d)).sort((a, b) => a.length - b.length)[0] ?? null,
    bays: pathHoldOut[hi].filter(routeOk).length, bayCount: bays.length,
  }));
}

export function bayRoutes(p: Pick<Project, 'site'>): BayRoute[] {
  const { bays, gates } = siteGatesBays(p);
  if (!bays.length || !gates.length) return [];
  const { pathIn, pathOut } = siteRoutes(p, gates, bays);
  const best = (list: DrivePath[]) => list.filter(routeOk).sort((a, b) => a.length - b.length)[0] ?? null;
  return bays.map((b, bi) => ({
    bay: b.name, pos: b.pos,
    in: best(gates.map((g, gi) => (g.canIn ? pathIn[gi][bi] : null)).filter((d): d is DrivePath => !!d)),
    out: best(gates.map((g, gi) => (g.canOut ? pathOut[bi][gi] : null)).filter((d): d is DrivePath => !!d)),
  }));
}
