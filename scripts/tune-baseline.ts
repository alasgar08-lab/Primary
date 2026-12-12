// Compare baseline radius weights on the demo project: npx vite-node scripts/tune-baseline.ts
import { readFileSync } from 'node:fs';
import { parseProject } from '../src/project/schema';
import { buildProblem } from '../src/engine/model';
import { baselinePlan, baselineTuning } from '../src/engine/plan';
import { simulate } from '../src/engine/simulate';
import { projectCandidates } from '../src/site/derived';
const p = parseProject(JSON.parse(readFileSync('samples/Demo Project/project.json', 'utf8')));
const prob = buildProblem(p);
const cands = projectCandidates(p).points;
for (const w of [0, 0.5, 1, 2, 3, 5, 10, 30]) {
  baselineTuning.radiusWeight = w;
  const plan = baselinePlan(prob, p.plan, cands);
  const r = simulate(prob, plan);
  console.log(`w=${w}\tmakespan ${r.makespan.toFixed(0)}\tconflictWait ${r.cranes.map((c) => c.conflictWaitMin.toFixed(0)).join('/')}\tops ${r.cranes.map((c) => c.ops).join('/')}\tviol ${r.violations.length}`);
}
