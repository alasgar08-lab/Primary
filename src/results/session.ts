// Optimization session shared by the Optimizer, Results and Simulation pages, plus saved run files.
import { create } from 'zustand';
import { parseProject, type Project } from '../project/schema';
import { buildProblem, type Problem } from '../engine/model';
import { makeEncoding } from '../engine/encoding';
import { baselinePlan, type Plan } from '../engine/plan';
import { simulate, type SimResult } from '../engine/simulate';
import { cpuRadiusTable, pointsOf, type OptimizeSettings, type Progress, type RadiusTable, type RunOutput } from '../engine/optimize';
import type { PoolHandle } from '../engine/pool';
import type { Vec2 } from '../site/types';

export interface Session {
  settings: OptimizeSettings;
  project: Project;
  cands: Vec2[];
  table: RadiusTable;
  tableInfo: RunOutput['table'];
  threads: number;
  started: number;
  finished: number | null;
  status: Record<string, Progress | 'queued' | 'done' | 'error'>;
  errors: Record<string, string>;
  outputs: RunOutput[];
  savedAs: string | null;
  /** Set when the session was opened from a runs/ file. */
  loadedFrom?: string;
  /** Loaded from an old file without a project snapshot: decoded with the current project. */
  projectFromCurrent?: boolean;
}

/** A solution picked for inspection: a run's archive point, or the baseline plan. */
export type Pick = { run: number; idx: number } | 'baseline';

/** A decoded, simulated plan (also used by the manual plan page). */
export interface Decoded { prob: Problem; plan: Plan; res: SimResult; ms: number; label: string }

interface OptStore {
  session: Session | null;
  handle: PoolHandle | null;
  pick: Pick | null;
  /** Plan shown in the 3D simulation. */
  sim: Decoded | null;
  set(p: Partial<Omit<OptStore, 'set' | 'patch'>>): void;
  patch(f: (s: Session) => Session): void;
}
/** Survives page switches; one optimization session at a time. */
export const useOpt = create<OptStore>((set, get) => ({
  session: null, handle: null, pick: null, sim: null,
  set: (p) => set(p),
  patch: (f) => { const s = get().session; if (s) set({ session: f(s) }); },
}));

export const RUN_FORMAT = 'pco-optimization';

export function runFileJson(s: Session): string {
  return JSON.stringify({
    format: RUN_FORMAT, version: 2, createdAt: new Date().toISOString(),
    settings: s.settings, tableInfo: s.tableInfo, outputs: s.outputs,
    project: s.project, cands: s.cands,
  });
}

export async function saveRunFile(dir: FileSystemDirectoryHandle, s: Session): Promise<string> {
  const name = `opt-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  const runs = await dir.getDirectoryHandle('runs', { create: true });
  const w = await (await runs.getFileHandle(name, { create: true })).createWritable();
  await w.write(runFileJson(s));
  await w.close();
  return `runs/${name}`;
}

export async function listRunFiles(dir: FileSystemDirectoryHandle): Promise<{ name: string; size: number; modified: number }[]> {
  let runs: FileSystemDirectoryHandle;
  try { runs = await dir.getDirectoryHandle('runs'); } catch { return []; }
  const out: { name: string; size: number; modified: number }[] = [];
  for await (const [name, h] of (runs as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
    if (h.kind !== 'file' || !/^opt-.*\.json$/.test(name)) continue;
    const f = await (h as FileSystemFileHandle).getFile();
    out.push({ name, size: f.size, modified: f.lastModified });
  }
  return out.sort((a, b) => b.modified - a.modified);
}

/** Rebuild a session from a saved file (v1 files have no project snapshot: use the current project). */
export function sessionFromJson(text: string, current: Project, currentCands: Vec2[], fileName: string): Session {
  const j = JSON.parse(text);
  if (j?.format !== RUN_FORMAT || !Array.isArray(j.outputs)) throw new Error('Not an optimization run file');
  const project = j.project ? parseProject(j.project) : current;
  const cands: Vec2[] = Array.isArray(j.cands) ? j.cands : currentCands;
  const table = cpuRadiusTable(cands, pointsOf(buildProblem(project)));
  return {
    settings: j.settings, project, cands, table, tableInfo: j.tableInfo ?? { used: 'cpu', ms: 0, size: 0 }, threads: 0,
    started: 0, finished: 0, status: {}, errors: {}, outputs: j.outputs, savedAs: null,
    loadedFrom: `runs/${fileName}`, projectFromCurrent: !j.project,
  };
}

export async function readRunFile(dir: FileSystemDirectoryHandle, name: string, current: Project, currentCands: Vec2[]): Promise<Session> {
  const runs = await dir.getDirectoryHandle('runs');
  const f = await (await runs.getFileHandle(name)).getFile();
  return sessionFromJson(await f.text(), current, currentCands, name);
}

/** Decode and simulate a picked solution of a session. */
export function decodePick(s: Session, pick: Pick, prob = buildProblem(s.project)): Decoded | null {
  const t0 = performance.now();
  if (pick === 'baseline') {
    const plan = baselinePlan(prob, s.project.plan, s.cands);
    return { prob, plan, res: simulate(prob, plan), ms: performance.now() - t0, label: 'baseline' };
  }
  const r = s.outputs[pick.run], a = r?.archive[pick.idx];
  if (!a) return null;
  const enc = makeEncoding(prob, s.project.plan, s.cands, { sequenceMode: s.settings.sequenceMode, maxLeadMin: s.project.logistics.maxArrivalShiftMin }, s.table);
  const plan = enc.decode(a.genes);
  return { prob, plan, res: simulate(prob, plan), ms: performance.now() - t0, label: `${r.algorithm} #${r.seed} · ${pick.idx + 1}` };
}
