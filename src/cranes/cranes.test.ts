import { describe, expect, it } from 'vitest';
import { capacityAt, defaultLogistics, hoistSpeed, newCraneType, parseTable, tripCarbon, validateCraneType } from './types';
import { exportLibrary, fromCatalog, importLibrary, type Catalog } from './catalog';
import catalogJson from '../data/crane-catalog.json';

const t = { ...newCraneType('x'), jib: 50, minRadius: 2.5, loadChart: [[20, 20], [30, 12], [50, 4]] as [number, number][] };

describe('load chart', () => {
  it('uses the next row at or beyond the radius (conservative step)', () => {
    expect(capacityAt(t, 20)).toBe(20);
    expect(capacityAt(t, 20.01)).toBe(12);
    expect(capacityAt(t, 30)).toBe(12);
    expect(capacityAt(t, 49)).toBe(4);
  });
  it('applies the first row down to the minimum radius, nothing outside', () => {
    expect(capacityAt(t, 5)).toBe(20);
    expect(capacityAt(t, 2)).toBeNull();
    expect(capacityAt(t, 50.5)).toBeNull();
    expect(capacityAt({ ...t, jib: 40 }, 45)).toBeNull();
  });
  it('applies the capacity factor', () => {
    expect(capacityAt(t, 25, 0.9)).toBeCloseTo(10.8);
  });
});

describe('hoist speed', () => {
  const c = { hoistCurve: [[2, 140], [10, 40], [20, 27]] as [number, number][] };
  it('interpolates and clamps', () => {
    expect(hoistSpeed(c, 0)).toBe(140);
    expect(hoistSpeed(c, 6)).toBeCloseTo(90);
    expect(hoistSpeed(c, 30)).toBe(27);
    expect(hoistSpeed({ hoistCurve: [] }, 1)).toBeNull();
  });
});

describe('validation and parsing', () => {
  it('flags bad charts and missing speeds', () => {
    const bad = { ...t, loadChart: [[20, 10], [15, 12]] as [number, number][], slewRadPerMin: null };
    const codes = validateCraneType(bad).map((i) => i.code);
    expect(codes).toContain('radiusOrder');
    expect(codes).toContain('required');
    expect(validateCraneType({ ...t, fixedCost: 1, variableCostPerHour: 1 }).filter((i) => i.severity === 'error')).toEqual([]);
  });
  it('parses pasted tables with tabs, thousands separators and unsorted rows', () => {
    expect(parseTable('30\t12,000\n19.8\t20,000\nfoo\n')).toEqual([[19.8, 20000], [30, 12000]]);
  });
});

describe('catalog and library files', () => {
  const cat = catalogJson as unknown as Catalog;
  it('keeps the longest jib of every GCrane model, charts in tonnes, slew in rad/min', () => {
    expect(cat.models).toHaveLength(11);
    expect(cat.models.reduce((a, m) => a + m.configs.length, 0)).toBe(27);
    for (const md of cat.models) expect(md.configs.every((x) => x.jib === md.maxJib)).toBe(true);
    const m = cat.models.find((x) => x.name === '550 EC-H 20 Litronic')!;
    const c = m.configs.find((x) => x.jib === 81.5 && x.label.includes('LM1'))!;
    expect(c.chart[0]).toEqual([19.8, 20]);
    const type = fromCatalog(m, c);
    expect(capacityAt(type, 81.5)).toBe(3.5);
    expect(hoistSpeed(type, 20)).toBe(27);
    expect(c.slewRadPerMin).toBeCloseTo((216 * Math.PI) / 180, 3);
  });
  it('converts an old °/min slew speed when a library or project is read', () => {
    const { types } = importLibrary(JSON.stringify([{ id: 'a', name: 'A', loadChart: [[10, 5]], slewDegPerMin: 180 }]));
    expect(types[0].slewRadPerMin).toBeCloseTo(Math.PI, 3);
    expect('slewDegPerMin' in types[0]).toBe(false);
  });
  it('round-trips a library export', () => {
    const lib = [{ ...t, id: 'a', name: 'A', fixedCost: 1e6 }];
    const back = importLibrary(exportLibrary(lib));
    expect(back.types).toEqual(lib);
    expect(back.skipped).toBe(0);
    expect(() => importLibrary('{"foo":1}')).toThrow('NOT_LIBRARY');
    expect(importLibrary('[{"id":"z"}]').skipped).toBe(1);
  });
});

describe('trailer carbon', () => {
  it('is minutes on site × L/h × EF with equal driving and idling rates', () => {
    const l = { ...defaultLogistics(), fuelDriveLph: 12, fuelIdleLph: 12, emissionKgPerL: 2.68, dieselTHBPerL: 32 };
    const r = tripCarbon(l, 10, 50); // one hour on site
    expect(r.litres).toBeCloseTo(12);
    expect(r.kgCO2e).toBeCloseTo(32.16);
    expect(r.fuelTHB).toBeCloseTo(384);
  });
});

describe('position check and readiness', async () => {
  const { positionProblem } = await import('../site/candidates');
  const { readiness, coverage } = await import('./readiness');
  const { newProject } = await import('../project/schema');
  const { defaultSite } = await import('../site/types');
  const R = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const s = defaultSite().settings;
  const zone = { id: 'z', layer: 'craneZone' as const, points: R(0, 20, 30, 40), props: {} };
  const building = R(0, 0, 30, 10);

  it('reports the most specific position problem', () => {
    expect(positionProblem([15, 5], [zone], [[building]], s)).toBe('blocked');
    expect(positionProblem([15, 60], [zone], [[building]], s)).toBe('outsideZone');
    expect(positionProblem([15, 30], [zone], [[building]], s)).toBeNull();
  });

  it('flags missing data and checks the heaviest lift against crane capacity', () => {
    const p = newProject('t');
    const codes = (pr: typeof p) => readiness(pr, 0).filter((c) => !c.ok).map((c) => c.code);
    expect(codes(p)).toEqual(expect.arrayContaining(['precast', 'library', 'cranes', 'bays', 'gate']));
    const el = { expressId: 1, guid: 'g', name: 'S', ifcType: 'IfcSlab', storey: '', center: [10, 0, 4] as [number, number, number], min: [0, 0, 0] as [number, number, number], max: [1, 1, 1] as [number, number, number], volume: 5, isPrecast: true, weightOverride: null, stage: 2 as const, rigMinutes: null, installMinutes: null };
    const type = { ...newCraneType('T'), fixedCost: 1, variableCostPerHour: 1, loadChart: [[20, 10], [50, 2]] as [number, number][] };
    const crane = { id: 'c', name: 'TC1', typeMode: 'fixed' as const, typeId: 'T', candidateTypeIds: [], positionMode: 'fixed' as const, position: [0, 0] as [number, number], hookHeight: 40 };
    const ready = { ...p, elements: [el], cranes: { ...p.cranes, library: [type], cranes: [crane] } };
    const heavy = readiness(ready, 0).find((c) => c.code === 'heaviest')!;
    expect(heavy.ok).toBe(false); // 5 m³ × 2.4 + 0.5 = 12.5 t > 10 t
    expect(coverage(ready, crane)).toEqual({ reach: 1, lift: 0, total: 1 });
    const light = { ...ready, elements: [{ ...el, volume: 3 }] }; // 7.7 t
    expect(readiness(light, 0).find((c) => c.code === 'heaviest')!.ok).toBe(true);
    expect(coverage(light, crane)).toEqual({ reach: 1, lift: 1, total: 1 });
  });
});
