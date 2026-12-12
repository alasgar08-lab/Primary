// One optimizer run (one algorithm × one seed) for the batch runner (scripts/pco-run.ts), in its own process.
//   node node_modules/vite-node/vite-node.mjs scripts/pco-run-one.ts <job.json>
// job.json: { folder, settings, algorithm, seed, out }. Writes the RunOutput to `out` (via a temp file, so a part file is
// either complete or absent) and prints progress as JSON lines on stdout.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseProject } from '../src/project/schema';
import { buildProblem } from '../src/engine/model';
import { cpuRadiusTable, pointsOf, runOne, type AlgoId, type OptimizeSettings } from '../src/engine/optimize';
import { projectCandidates } from '../src/site/derived';

const job = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { folder: string; settings: OptimizeSettings; algorithm: AlgoId; seed: number; out: string };
const project = parseProject(JSON.parse(readFileSync(join(job.folder, 'project.json'), 'utf8')));
const prob = buildProblem(project);
const cands = projectCandidates(project).points;
const t0 = performance.now();
const table = cpuRadiusTable(cands, pointsOf(prob));
const tableInfo = { used: 'cpu' as const, ms: performance.now() - t0, size: table.data.length };
let last = 0;
const out = await runOne(prob, project.plan, cands, job.settings, job.algorithm, job.seed, {
  maxLeadMin: project.logistics.maxArrivalShiftMin, table, tableInfo,
  onProgress: (p) => {
    const now = performance.now();
    if (now - last < 5000 && p.evals < p.budget) return;
    last = now;
    process.stdout.write(JSON.stringify({ evals: p.evals, budget: p.budget, generation: p.generation, feasible: p.feasible }) + '\n');
  },
});
writeFileSync(job.out + '.tmp', JSON.stringify(out));
renameSync(job.out + '.tmp', job.out);
process.stdout.write(JSON.stringify({ done: true, ms: out.ms, archive: out.archive.length }) + '\n');
