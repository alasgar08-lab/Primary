import { migrateCraneType, type CraneType } from './types';

export interface CatalogConfig {
  id: string; label: string; jib: number; reeving: number | null;
  chart: [number, number][]; slewRadPerMin: number | null; trolleyMPerMin: number | null;
  hoist: [number, number][]; hoistNote: string | null; source: string;
}
export interface CatalogModel { id: string; name: string; manufacturer: string; minJib: number; maxJib: number; configs: CatalogConfig[] }
export interface Catalog { version: number; source: string; models: CatalogModel[] }

/** Built-in catalog, loaded on demand to keep it out of the main bundle. */
export const loadCatalog = (): Promise<Catalog> => import('../data/crane-catalog.json').then((m) => m.default as unknown as Catalog);

export function fromCatalog(m: CatalogModel, c: CatalogConfig): CraneType {
  return {
    id: c.id, name: `${m.name} · ${c.label}`, manufacturer: m.manufacturer,
    jib: c.jib, minJib: m.minJib, maxJib: m.maxJib, reeving: c.reeving, minRadius: 2.5,
    loadChart: c.chart.map(([r, t]) => [r, t]), hoistCurve: c.hoist.map(([l, v]) => [l, v]),
    slewRadPerMin: c.slewRadPerMin, trolleyMPerMin: c.trolleyMPerMin, counterJib: null,
    defaultHookHeight: 40, baseSize: 6, fixedCost: null, variableCostPerHour: null,
    source: c.source, notes: c.hoistNote ? `Hoist: ${c.hoistNote}` : undefined,
  };
}

// ---- Library file (export/import between projects, spec item 18) ----
export const LIBRARY_FORMAT = 'pco-crane-library';

export function exportLibrary(types: CraneType[]): string {
  return JSON.stringify({ format: LIBRARY_FORMAT, version: 1, exportedAt: new Date().toISOString(), cranes: types }, null, 2);
}

/** Accepts a PCO library file or a bare array of crane types. Returns types and per-entry problems. */
export function importLibrary(text: string): { types: CraneType[]; skipped: number } {
  const j = JSON.parse(text);
  const list: unknown[] = Array.isArray(j) ? j : j?.format === LIBRARY_FORMAT && Array.isArray(j.cranes) ? j.cranes : null!;
  if (!list) throw new Error('NOT_LIBRARY');
  const types: CraneType[] = [];
  let skipped = 0;
  for (const x of list) {
    const t = migrateCraneType(x as Partial<CraneType>);
    if (!t || typeof t.id !== 'string' || typeof t.name !== 'string' || !Array.isArray(t.loadChart)) { skipped++; continue; }
    types.push({
      manufacturer: '', jib: 0, minJib: 0, maxJib: 0, reeving: null, minRadius: 2.5, hoistCurve: [], slewRadPerMin: null, trolleyMPerMin: null,
      counterJib: null, defaultHookHeight: 40, baseSize: 6, fixedCost: null, variableCostPerHour: null, source: 'Imported',
      ...t,
    } as CraneType);
  }
  return { types, skipped };
}
