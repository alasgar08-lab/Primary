// Presentation file (.pco): one file with everything needed to show a finished optimization again without
// re-running it — the project, its IFC model, the optimization run (for the Results page) and the exact
// simulated solution being shown (plan + simulation result), so playback looks the same every time, even
// after the engine changes. Opening it unpacks a working copy into the browser's private storage.
import { parseProject, type Project } from './schema';
import { readModelFile } from './fs';
import { unzip, zip } from '../export/csv';
import { buildProblem } from '../engine/model';
import { runFileJson, type Decoded, type Session } from '../results/session';
import type { Plan } from '../engine/plan';
import type { SimResult } from '../engine/simulate';

export const PRESENTATION_FORMAT = 'pco-presentation';

/** JSON that keeps Maps, Sets and ±Infinity (plans hold Maps; open trips hold Infinity). */
const replacer = (_k: string, v: unknown) =>
  v instanceof Map ? { __map: [...v] } : v instanceof Set ? { __set: [...v] } : typeof v === 'number' && !Number.isFinite(v) ? { __num: String(v) } : v;
const reviver = (_k: string, v: unknown) => {
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.__map)) return new Map(o.__map as [unknown, unknown][]);
    if (Array.isArray(o.__set)) return new Set(o.__set as unknown[]);
    if (typeof o.__num === 'string') return Number(o.__num);
  }
  return v;
};
export const snapshotJson = (x: unknown) => JSON.stringify(x, replacer);
export const parseSnapshot = <T>(text: string) => JSON.parse(text, reviver) as T;

interface Snapshot { format: string; version: 1; createdAt: string; label: string; plan: Plan; res: SimResult }

export async function buildPresentation(project: Project, dir: FileSystemDirectoryHandle | null, d: Decoded, session: Session | null): Promise<Uint8Array> {
  const files: { name: string; data: string | Uint8Array }[] = [];
  const snap: Snapshot = { format: PRESENTATION_FORMAT, version: 1, createdAt: new Date().toISOString(), label: d.label, plan: d.plan, res: d.res };
  files.push({ name: 'presentation.json', data: snapshotJson(snap) });
  files.push({ name: 'project.json', data: JSON.stringify(project) });
  const model = dir ? await readModelFile(dir) : null;
  if (model) files.push({ name: 'model.ifc', data: new Uint8Array(model) });
  if (session?.outputs.length) files.push({ name: 'run.json', data: runFileJson(session) });
  return zip(files);
}

export interface OpenedPresentation { project: Project; dir: FileSystemDirectoryHandle; sim: Decoded; runFile: string | null }

/** Unpack a .pco into private browser storage (OPFS) and return a project ready to open there. */
export async function openPresentation(bytes: Uint8Array): Promise<OpenedPresentation> {
  let parts: Map<string, Uint8Array>;
  try { parts = unzip(bytes); } catch { throw new Error('NOT_A_PRESENTATION'); }
  const text = (n: string) => { const b = parts.get(n); return b ? new TextDecoder().decode(b) : null; };
  const snapText = text('presentation.json'), projText = text('project.json');
  if (!snapText || !projText) throw new Error('NOT_A_PRESENTATION');
  const snap = parseSnapshot<Snapshot>(snapText);
  if (snap.format !== PRESENTATION_FORMAT) throw new Error('NOT_A_PRESENTATION');
  const project = parseProject(JSON.parse(projText));
  const root = await navigator.storage.getDirectory();
  const all = await root.getDirectoryHandle('presentations', { create: true });
  try { await all.removeEntry(project.id, { recursive: true }); } catch { /* first time */ }
  const dir = await all.getDirectoryHandle(project.id, { create: true });
  const put = async (d: FileSystemDirectoryHandle, name: string, data: Uint8Array | string) => {
    const w = await (await d.getFileHandle(name, { create: true })).createWritable();
    await w.write(typeof data === 'string' ? data : new Blob([data])); await w.close();
  };
  await put(dir, 'project.json', projText);
  const model = parts.get('model.ifc');
  if (model) await put(dir, 'model.ifc', model);
  let runFile: string | null = null;
  const run = parts.get('run.json');
  if (run) { const runs = await dir.getDirectoryHandle('runs', { create: true }); runFile = 'opt-presentation.json'; await put(runs, runFile, run); }
  const prob = buildProblem(project);
  return { project, dir, sim: { prob, plan: snap.plan, res: snap.res, ms: 0, label: snap.label }, runFile };
}
