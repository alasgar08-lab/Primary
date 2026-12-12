// Runs every (algorithm × seed) in parallel Web Workers — the CPU side of the CPU/GPU switch.
import type { Project } from '../project/schema';
import type { OptWorkerIn, OptWorkerOut } from './opt.worker';
import type { AlgoId, OptimizeSettings, Progress, RadiusTable, RunOutput } from './optimize';
import type { Vec2 } from '../site/types';

export interface RunSpec { key: string; algorithm: AlgoId; seed: number }
export interface PoolHandle { done: Promise<RunOutput[]>; cancel(): void; threads: number }

export function runSpecs(s: OptimizeSettings): RunSpec[] {
  const algos: AlgoId[] = s.objectives.length === 1 ? ['single-ga'] : s.algorithms.filter((a) => a !== 'single-ga');
  return algos.flatMap((algorithm) => s.seeds.map((seed) => ({ key: `${algorithm}#${seed}`, algorithm, seed })));
}

export function defaultThreads(): number {
  const n = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  return Math.max(1, n - 1);
}

export function runPool(project: Project, cands: Vec2[], s: OptimizeSettings, table: RadiusTable, tableInfo: RunOutput['table'],
  onProgress: (key: string, p: Progress | 'done' | 'queued' | 'error', msg?: string) => void): PoolHandle {
  const specs = runSpecs(s);
  const threads = Math.max(1, Math.min(specs.length, s.threads || defaultThreads()));
  const queue = specs.slice();
  const outputs: RunOutput[] = [];
  const workers: Worker[] = [];
  let cancelled = false;
  specs.forEach((sp) => onProgress(sp.key, 'queued'));
  const done = new Promise<RunOutput[]>((resolve) => {
    let active = 0;
    const next = (w: Worker) => {
      const sp = queue.shift();
      if (!sp || cancelled) { w.terminate(); active--; if (active === 0) resolve(outputs); return; }
      w.onmessage = (ev: MessageEvent<OptWorkerOut>) => {
        const m = ev.data;
        if (m.type === 'progress') onProgress(sp.key, m.progress);
        else if (m.type === 'done') { outputs.push(m.output); onProgress(sp.key, 'done'); next(w); }
        else { onProgress(sp.key, 'error', m.message); next(w); }
      };
      w.onerror = (e) => { onProgress(sp.key, 'error', e.message); next(w); };
      const msg: OptWorkerIn = { type: 'run', project, cands, settings: s, algorithm: sp.algorithm, seed: sp.seed, table: { data: table.data.slice(), points: table.points }, tableInfo };
      w.postMessage(msg);
    };
    for (let i = 0; i < threads; i++) {
      const w = new Worker(new URL('./opt.worker.ts', import.meta.url), { type: 'module' });
      workers.push(w); active++; next(w);
    }
  });
  return {
    done, threads,
    cancel() { cancelled = true; queue.length = 0; for (const w of workers) w.postMessage({ type: 'cancel' } satisfies OptWorkerIn); },
  };
}
