// One optimizer run on the demo project: npx vite-node scripts/try-optimize.ts [algorithm] [pop] [gens]
import { readFileSync } from 'node:fs';
import { parseProject } from '../src/project/schema';
import { buildProblem } from '../src/engine/model';
import { cpuRadiusTable, defaultOptimizeSettings, pointsOf, runOne, type AlgoId } from '../src/engine/optimize';
import { projectCandidates } from '../src/site/derived';
const p = parseProject(JSON.parse(readFileSync('samples/Demo Project/project.json', 'utf8')));
const prob = buildProblem(p);
const cands = projectCandidates(p).points;
const s = { ...defaultOptimizeSettings(), populationSize: Number(process.argv[3] ?? 20), generations: Number(process.argv[4] ?? 5) };
const table = cpuRadiusTable(cands, pointsOf(prob));
let last = 0;
const out = await runOne(prob, p.plan, cands, s, (process.argv[2] ?? 'nsga2') as AlgoId, 1, {
  maxLeadMin: p.logistics.maxArrivalShiftMin, table,
  onProgress: (x) => { if (x.evals - last >= 40) { last = x.evals; console.log(`  ${x.evals}/${x.budget} gen ${x.generation} best ${x.best.map((b) => b.toFixed(0)).join(' / ')} feasible ${x.feasible}`); } },
});
console.log(`${out.algorithm}: ${out.evals} evals in ${(out.ms / 1000).toFixed(1)} s, front ${out.archive.length} (feasible ${out.archive.filter((a) => a.feasible).length})`);
console.log('baseline', out.baseline.objectives.map((v) => v.toFixed(0)), 'violations', out.baseline.violation);
const best = s.objectives.map((_, k) => Math.min(...out.archive.map((a) => a.objectives[k])));
console.log('best per objective', s.objectives.map((o, k) => `${o} ${best[k].toFixed(0)}`).join(' · '));
