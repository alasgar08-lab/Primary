import { elementWeight, type Project } from '../project/schema';
import { capacityAt, maxCapacity, validateCraneType, type CraneType, type ProjectCrane } from './types';
import { dist } from '../site/geom';
import { bayRoutes, holdRoutes } from '../site/routes';

export type Check = { code: string; ok: boolean; severity: 'error' | 'warn'; params?: Record<string, string | number> };

/** Types a crane slot may use (fixed type, or its candidate list, or the whole library). */
export function typesFor(c: ProjectCrane, lib: CraneType[]): CraneType[] {
  if (c.typeMode === 'fixed') return lib.filter((t) => t.id === c.typeId);
  return c.candidateTypeIds.length ? lib.filter((t) => c.candidateTypeIds.includes(t.id)) : lib;
}

/** Share of precast elements a fixed crane (type + position) can lift directly at their set point. */
export function coverage(p: Project, c: ProjectCrane): { reach: number; lift: number; total: number } | null {
  const t = c.typeMode === 'fixed' ? p.cranes.library.find((x) => x.id === c.typeId) : null;
  if (!t || c.positionMode !== 'fixed' || !c.position) return null;
  const s = p.cranes.settings;
  let reach = 0, lift = 0, total = 0;
  for (const e of p.elements) {
    if (!e.isPrecast) continue;
    total++;
    const cap = capacityAt(t, dist(c.position, [e.center[0], e.center[1]]), s.capacityFactor);
    if (cap != null) { reach++; if (cap + 1e-9 >= elementWeight(e, p.settings) + s.riggingMass) lift++; }
  }
  return { reach, lift, total };
}

export function readiness(p: Project, candidateCount: number): Check[] {
  const out: Check[] = [];
  const add = (code: string, ok: boolean, severity: Check['severity'] = 'error', params?: Check['params']) => out.push({ code, ok, severity, params });
  const precast = p.elements.filter((e) => e.isPrecast);
  add('precast', precast.length > 0, 'error', { n: precast.length });

  const lib = p.cranes.library;
  const used = new Set(p.cranes.cranes.flatMap((c) => typesFor(c, lib).map((t) => t.id)));
  const broken = lib.filter((t) => used.has(t.id) && validateCraneType(t).some((i) => i.severity === 'error'));
  add('library', lib.length > 0 && broken.length === 0, 'error', { n: lib.length, broken: broken.map((t) => t.name).join(', ') });
  const noCost = lib.filter((t) => used.has(t.id) && (t.fixedCost == null || t.variableCostPerHour == null));
  add('costs', noCost.length === 0, 'warn', { n: noCost.length });

  const cranes = p.cranes.cranes;
  add('cranes', cranes.length > 0, 'error', { n: cranes.length });
  const unsetType = cranes.filter((c) => c.typeMode === 'fixed' && !c.typeId).length;
  const unsetPos = cranes.filter((c) => c.positionMode === 'fixed' && !c.position).length;
  add('fixedSet', unsetType + unsetPos === 0, 'error', { n: unsetType + unsetPos });
  if (cranes.some((c) => c.positionMode === 'optimize')) add('candidates', candidateCount > 0, 'error', { n: candidateCount });

  const heaviest = precast.reduce((m, e) => Math.max(m, elementWeight(e, p.settings)), 0) + p.cranes.settings.riggingMass;
  const strongest = Math.max(0, ...[...used].map((id) => lib.find((t) => t.id === id)).filter(Boolean).map((t) => maxCapacity(t!) * p.cranes.settings.capacityFactor));
  if (precast.length && used.size) add('heaviest', strongest + 1e-9 >= heaviest, 'error', { w: heaviest.toFixed(2), c: strongest.toFixed(2) });

  const shapes = p.site.shapes;
  add('bays', shapes.some((s) => s.layer === 'bay'), 'error', { n: shapes.filter((s) => s.layer === 'bay').length });
  add('gate', shapes.some((s) => s.layer === 'gate'), 'error');
  const routes = bayRoutes(p);
  if (routes.length) {
    const bad = routes.filter((r) => !r.in || !r.out).map((r) => `${r.bay}${!r.in ? ' ↘' : ''}${!r.out ? ' ↗' : ''}`);
    add('routes', bad.length === 0, 'error', { n: routes.length, bad: bad.join(', ') });
  }
  const holds = holdRoutes(p);
  if (holds.length) {
    const bad = holds.filter((h) => !h.in || !h.bays || !h.capacity).map((h) => h.name);
    add('holds', bad.length === 0, 'warn', { n: holds.length, bad: bad.join(', ') });
  }
  add('yard', shapes.some((s) => s.layer === 'yard'), 'warn');
  add('fleet', p.logistics.fleetSize >= 1 && p.logistics.maxPiecesPerTrip >= 1, 'error');
  return out;
}
