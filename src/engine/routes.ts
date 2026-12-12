// Route search for elements set to 'auto' (spec item 8): which elements go via the yard.
// Greedy first-improvement, feasibility first, over one combined score of the project's objectives: each
// objective relative to the all-direct start (100 = start), averaged — so no separate route objective is needed.
// The multi-objective optimizer treats the same route genes together with everything else.
import { baselinePlan, routeChoice, type Plan } from './plan';
import type { ObjectiveId, PlanSettings, Route } from './settings';
import { simulate, type SimResult } from './simulate';
import type { Problem } from './model';
import type { Vec2 } from '../site/types';

export interface RouteSearch {
  routes: Map<number, Route>;
  plan: Plan;
  result: SimResult;
  evals: number;
  /** Combined score index: 100 at the all-direct start; lower is better. */
  start: number;
  best: number;
  /** Auto elements that ended up via the yard. */
  viaYard: number;
  autoCount: number;
  cancelled: boolean;
}

/** [violations, mean of objective / reference × 100]. A zero reference (e.g. no congestion at all) counts that objective in absolute terms. */
export const combinedScore = (r: SimResult, objs: ObjectiveId[], ref: Record<ObjectiveId, number>): [number, number] =>
  [r.violations.length, (100 * objs.reduce((s, o) => s + (ref[o] > 1e-9 ? r.objectives[o] / ref[o] : 1 + r.objectives[o]), 0)) / Math.max(1, objs.length)];
const better = (a: [number, number], b: [number, number]) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1] - 1e-6);

export async function optimizeRoutes(
  p: Problem, ps: PlanSettings, candidates: Vec2[], objectives: ObjectiveId | ObjectiveId[],
  opts: { onProgress?: (done: number, total: number, best: number) => void; shouldStop?: () => boolean; passes?: number } = {},
): Promise<RouteSearch> {
  const auto = p.lifts.filter((l) => routeChoice(ps, l.id, l.ifcType) === 'auto').map((l) => l.id);
  const routes = new Map<number, Route>(auto.map((id) => [id, 'direct']));
  const run = () => { const plan = baselinePlan(p, ps, candidates, routes); return { plan, result: simulate(p, plan) }; };
  const objs = Array.isArray(objectives) ? objectives : [objectives];
  let cur = run();
  const ref = { ...cur.result.objectives };
  const score = (r: SimResult) => combinedScore(r, objs, ref);
  let curScore = score(cur.result);
  const start = curScore[1];
  let evals = 1, cancelled = false;
  // Visit in installation order so early decisions shape the yard stock the later ones see.
  const order = cur.plan.order.filter((id) => routes.has(id));
  const passes = opts.passes ?? 2;
  const total = order.length * passes;
  let done = 0;

  for (let pass = 0; pass < passes && !cancelled; pass++) {
    let improved = false;
    for (const id of order) {
      if (opts.shouldStop?.()) { cancelled = true; break; }
      const was = routes.get(id)!;
      routes.set(id, was === 'direct' ? 'yard' : 'direct');
      const trial = run(); evals++;
      // Elements whose crane cannot reach a yard stay direct; skip those without re-scoring twice.
      const effective = trial.plan.assign.get(id)?.route;
      const s = score(trial.result);
      if (effective === routes.get(id) && better(s, curScore)) { cur = trial; curScore = s; improved = true; }
      else routes.set(id, was);
      done++;
      opts.onProgress?.(done, total, curScore[1]);
      if (done % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    if (!improved) break;
  }
  const viaYard = [...routes.values()].filter((r) => r === 'yard').length;
  return { routes, plan: cur.plan, result: cur.result, evals, start, best: curScore[1], viaYard, autoCount: auto.length, cancelled };
}
