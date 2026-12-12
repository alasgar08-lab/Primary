// Route search on the demo project: npx vite-node scripts/try-routes.ts [objective]
import { readFileSync } from 'node:fs';
import { parseProject } from '../src/project/schema';
import { buildProblem } from '../src/engine/model';
import { optimizeRoutes } from '../src/engine/routes';
import { projectCandidates } from '../src/site/derived';
import type { ObjectiveId } from '../src/engine/settings';
const p = parseProject(JSON.parse(readFileSync('samples/Demo Project/project.json', 'utf8')));
const prob = buildProblem(p);
const cands = projectCandidates(p).points;
const obj = (process.argv[2] ?? 'time') as ObjectiveId;
const ps = { ...p.plan, routeByType: { IfcSlab: 'auto' as const, IfcBeam: 'auto' as const } };
const t0 = performance.now();
const r = await optimizeRoutes(prob, ps, cands, obj);
console.log(`${obj}: ${r.start.toFixed(1)} → ${r.best.toFixed(1)} · ${r.viaYard}/${r.autoCount} via yard · ${r.evals} evals · ${((performance.now() - t0) / 1000).toFixed(1)} s · violations ${r.result.violations.length}`);
console.log('objectives', Object.fromEntries(Object.entries(r.result.objectives).map(([k, v]) => [k, Math.round(v)])));
