// Builds "samples/Demo Project" (project.json + model.ifc) from the sample IFC with a site plan, cranes and logistics.
// Run: npx vite-node scripts/make-demo-project.ts
// Crane costs below are DEMO VALUES for testing, not market prices.
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { IfcAPI } from 'web-ifc';
import { parseModel } from '../src/ifc/parse';
import { guessStage, newProject, type ElementRecord } from '../src/project/schema';
import { fromCatalog, type Catalog } from '../src/cranes/catalog';
import catalogJson from '../src/data/crane-catalog.json';
import type { Shape, Vec2 } from '../src/site/types';

const IFC = 'samples/sample-precast-frame.ifc';
const OUT = 'samples/Demo Project';

const api = new IfcAPI();
await api.Init();
const r = parseModel(api, new Uint8Array(readFileSync(IFC)));

const p = newProject('Demo Project');
p.model = { fileName: 'sample-precast-frame.ifc', schema: r.schema, importedAt: new Date().toISOString(), coordinationMatrix: r.coordinationMatrix, modelOffset: r.modelOffset, mapConversion: r.mapConversion };
p.elements = r.elements.map((e): ElementRecord => ({
  ...e, isPrecast: /Column|Beam|Slab/i.test(e.ifcType), weightOverride: null, stage: guessStage(e.ifcType), rigMinutes: null, installMinutes: null,
}));

const R = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const shape = (id: string, layer: Shape['layer'], points: Vec2[], props: Shape['props'] = {}): Shape => ({ id, layer, points, props });
p.site.shapes = [
  shape('boundary', 'boundary', R(-20, -25, 60, 35), { name: 'Site' }),
  shape('zoneN', 'craneZone', R(-15, 19, 15, 29), { name: 'Crane zone N', gridSpacing: 2 }),
  shape('zoneE', 'craneZone', R(37, -6, 47, 10), { name: 'Crane zone E', gridSpacing: 2 }),
  shape('yard', 'yard', R(40, 14, 55, 24), { name: 'Yard', capacity: 12 }),
  shape('fence', 'obstacle', R(-18, -22, -12, -16), { name: 'Site office', height: 6 }),
  shape('road', 'road', [[-20, -12], [50, -12]], { name: 'Haul road', width: 7 }),
  shape('gate', 'gate', [[-20, -12]], { name: 'Gate', headingDeg: 0 }),
  shape('bay1', 'bay', [[12, -14]], { name: 'B1', length: 15, bayWidth: 3.5, headingDeg: 0 }),
  shape('bay2', 'bay', [[45, -14]], { name: 'B2', length: 15, bayWidth: 3.5, headingDeg: 0 }),
];
p.site.georef = { crs: 'UTM47N', e0: 662000, n0: 1521000, rotationDeg: 0, scale: 1, source: 'manual' };

const cat = catalogJson as unknown as Catalog;
const m = cat.models.find((x) => x.name === '550 EC-H 20 Litronic')!;
const pick = (jib: number) => ({ ...fromCatalog(m, m.configs.find((c) => c.jib === jib && c.label.includes('LM1'))!), fixedCost: 1_800_000, variableCostPerHour: 2_800, defaultHookHeight: 30 });
p.cranes.library = [pick(61.5), pick(51.5)];
p.cranes.cranes = [
  { id: 'tc1', name: 'TC1', typeMode: 'fixed', typeId: p.cranes.library[0].id, candidateTypeIds: [], positionMode: 'fixed', position: [0, 24], hookHeight: 30 },
  { id: 'tc2', name: 'TC2', typeMode: 'optimize', typeId: null, candidateTypeIds: [], positionMode: 'optimize', position: null, hookHeight: 36 },
];

mkdirSync(OUT, { recursive: true });
for (const d of ['runs', 'exports', '.autosave']) mkdirSync(`${OUT}/${d}`, { recursive: true });
copyFileSync(IFC, `${OUT}/model.ifc`);
writeFileSync(`${OUT}/project.json`, JSON.stringify(p, null, 2));
console.log(`wrote ${OUT}: ${p.elements.length} elements (${p.elements.filter((e) => e.isPrecast).length} precast)`);
