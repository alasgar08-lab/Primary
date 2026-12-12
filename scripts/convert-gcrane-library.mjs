// Converts reference/gcrane-v3.3.5/data/Crane_Library_v3.3.5.json into src/data/crane-catalog.json:
// models → configurations (jib × reeving × mode) with load chart in tonnes, slew rad/min, trolley m/min
// and a hoist speed-vs-load curve. Costs are not in the source and are left null.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const src = JSON.parse(readFileSync('reference/gcrane-v3.3.5/data/Crane_Library_v3.3.5.json', 'utf8'));
const FT = 0.3048;
const round = (x, d = 3) => (x == null ? null : Math.round(x * 10 ** d) / 10 ** d);

const models = src.craneModels26.map((m) => {
  const configs = src.cranes.filter((c) => c.modelId26 === m.id).map((c) => {
    const reeving = c.geometry26?.reeving ?? c.supportedReeving310?.[0] ?? null;
    const opts = m.hoistReference311?.options ?? [];
    const opt = opts.find((o) => o.reeving === reeving) ?? opts[0];
    const hoist = opt
      ? opt.points.map((p) => [round((p.loadKg ?? p.load * 1000) / 1000), round(p.speedUnit === 'ft/min' ? p.speed * FT : p.speed, 2)]).sort((a, b) => a[0] - b[0])
      : [];
    return {
      id: c.id,
      label: c.configuration253 ?? c.name,
      jib: round(c.jib, 3),
      reeving,
      chart: c.chart.map(([r, kg]) => [round(r, 3), round(kg / 1000, 3)]).sort((a, b) => a[0] - b[0]),
      slewRadPerMin: c.slew == null ? null : round((c.slew * Math.PI) / 180, 4),
      trolleyMPerMin: round(c.trolley, 2),
      hoist,
      hoistNote: opt?.label ?? null,
      source: `${c.source254?.manufacturer ?? m.manufacturer} · ${c.pdf ?? ''} p.${c.source310?.page ?? c.source254?.page ?? '?'}`,
    };
  });
  // Only the longest jib of each model is kept (its reeving / mode variants stay).
  const maxJib = Math.max(...configs.map((c) => c.jib));
  return { id: m.id, name: m.name, manufacturer: m.manufacturer, minJib: maxJib, maxJib, configs: configs.filter((c) => c.jib === maxJib) };
});

mkdirSync('src/data', { recursive: true });
const out = {
  version: 2,
  source: 'Converted from III-GCrane v3.3.5 Crane_Library (manufacturer PDF transcriptions, unreviewed). Verify every value against the manufacturer data sheet before use.',
  models,
};
writeFileSync('src/data/crane-catalog.json', JSON.stringify(out));
const n = models.reduce((a, m) => a + m.configs.length, 0);
const missing = models.flatMap((m) => m.configs).filter((c) => c.slewRadPerMin == null || c.trolleyMPerMin == null || !c.hoist.length).length;
console.log(`wrote ${models.length} models, ${n} configurations (${missing} with a missing speed)`);
