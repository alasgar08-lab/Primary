/// <reference lib="webworker" />
// Runs one optimization (algorithm × seed) off the main thread.
import { parseProject, type Project } from '../project/schema';
import { buildProblem } from './model';
import { runOne, type AlgoId, type OptimizeSettings, type Progress, type RunOutput } from './optimize';
import type { Vec2 } from '../site/types';

export type OptWorkerIn =
  | { type: 'run'; project: Project; cands: Vec2[]; settings: OptimizeSettings; algorithm: AlgoId; seed: number; table: { data: Float32Array | Float64Array; points: number }; tableInfo: RunOutput['table'] }
  | { type: 'cancel' };
export type OptWorkerOut =
  | { type: 'progress'; progress: Progress }
  | { type: 'done'; output: RunOutput }
  | { type: 'error'; message: string };

let cancelled = false;
const post = (m: OptWorkerOut) => (self as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = async (ev: MessageEvent<OptWorkerIn>) => {
  const m = ev.data;
  if (m.type === 'cancel') { cancelled = true; return; }
  cancelled = false;
  try {
    const project = parseProject(m.project);
    const prob = buildProblem(project);
    let lastPost = 0;
    const output = await runOne(prob, project.plan, m.cands, m.settings, m.algorithm, m.seed, {
      maxLeadMin: project.logistics.maxArrivalShiftMin, table: m.table, tableInfo: m.tableInfo,
      shouldCancel: () => cancelled,
      onProgress: (progress) => { const now = performance.now(); if (now - lastPost > 150 || progress.evals >= progress.budget) { lastPost = now; post({ type: 'progress', progress }); } },
    });
    post({ type: 'done', output });
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
