// Project folder access via the File System Access API (Chrome/Edge).
// Layout (spec §1.1): project.json, model.ifc, runs/, exports/, .autosave/
import { parseProject, type Project } from './schema';

export const PROJECT_FILE = 'project.json';
export const MODEL_FILE = 'model.ifc';
const AUTOSAVE_DIR = '.autosave';
const SNAPSHOT_KEEP = 10;

export const fsSupported = (): boolean => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

async function ensurePermission(dir: FileSystemDirectoryHandle): Promise<boolean> {
  const opts = { mode: 'readwrite' } as const;
  if ((await dir.queryPermission(opts)) === 'granted') return true;
  return (await dir.requestPermission(opts)) === 'granted';
}

async function writeText(dir: FileSystemDirectoryHandle, name: string, text: string | Blob | ArrayBuffer) {
  const fh = await dir.getFileHandle(name, { create: true });
  // createWritable writes to a swap file and atomically replaces on close().
  const w = await fh.createWritable();
  await w.write(text);
  await w.close();
}

const safeName = (s: string) => s.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 80) || 'Project';

/** Ask the user for a parent folder, create <parent>/<name>/ and write an empty project. */
export async function createProjectFolder(project: Project): Promise<FileSystemDirectoryHandle> {
  const parent = await window.showDirectoryPicker({ id: 'pco-parent', mode: 'readwrite', startIn: 'documents' });
  const folderName = safeName(project.name);
  let exists = true;
  try { await parent.getDirectoryHandle(folderName); } catch { exists = false; }
  if (exists) throw new Error(`FOLDER_EXISTS:${folderName}`);
  const dir = await parent.getDirectoryHandle(folderName, { create: true });
  for (const sub of ['runs', 'exports', AUTOSAVE_DIR]) await dir.getDirectoryHandle(sub, { create: true });
  await saveProject(dir, project);
  return dir;
}

export async function pickExistingProject(): Promise<{ dir: FileSystemDirectoryHandle; project: Project }> {
  const dir = await window.showDirectoryPicker({ id: 'pco-project', mode: 'readwrite' });
  return { dir, project: await loadProject(dir) };
}

export async function loadProject(dir: FileSystemDirectoryHandle): Promise<Project> {
  if (!(await ensurePermission(dir))) throw new Error('PERMISSION_DENIED');
  let file: File;
  try { file = await (await dir.getFileHandle(PROJECT_FILE)).getFile(); }
  catch { throw new Error('NOT_A_PROJECT'); }
  return parseProject(JSON.parse(await file.text()));
}

export async function saveProject(dir: FileSystemDirectoryHandle, project: Project): Promise<void> {
  await writeText(dir, PROJECT_FILE, JSON.stringify(project, null, 2));
}

/** Rotating snapshot in .autosave/ — keeps the newest SNAPSHOT_KEEP files. */
export async function writeSnapshot(dir: FileSystemDirectoryHandle, project: Project): Promise<void> {
  const snap = await dir.getDirectoryHandle(AUTOSAVE_DIR, { create: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await writeText(snap, `project-${stamp}.json`, JSON.stringify(project));
  const names: string[] = [];
  for await (const [name, h] of snap.entries()) if (h.kind === 'file' && name.startsWith('project-')) names.push(name);
  names.sort();
  for (const n of names.slice(0, Math.max(0, names.length - SNAPSHOT_KEEP))) await snap.removeEntry(n);
}

export async function saveModelFile(dir: FileSystemDirectoryHandle, data: ArrayBuffer): Promise<void> {
  await writeText(dir, MODEL_FILE, data);
}

export async function readModelFile(dir: FileSystemDirectoryHandle): Promise<ArrayBuffer | null> {
  try { return await (await (await dir.getFileHandle(MODEL_FILE)).getFile()).arrayBuffer(); }
  catch { return null; }
}

// ---- Recent projects: directory handles persisted in IndexedDB ----
const DB = 'pco', STORE = 'recent';
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export interface RecentEntry { id: string; name: string; openedAt: string; dir: FileSystemDirectoryHandle }

export async function rememberRecent(id: string, name: string, dir: FileSystemDirectoryHandle) {
  try {
    const d = await db();
    d.transaction(STORE, 'readwrite').objectStore(STORE).put({ id, name, openedAt: new Date().toISOString(), dir });
  } catch { /* recent list is a convenience only */ }
}
export async function listRecent(): Promise<RecentEntry[]> {
  try {
    const d = await db();
    return await new Promise((res) => {
      const r = d.transaction(STORE).objectStore(STORE).getAll();
      r.onsuccess = () => res((r.result as RecentEntry[]).sort((a, b) => b.openedAt.localeCompare(a.openedAt)).slice(0, 8));
      r.onerror = () => res([]);
    });
  } catch { return []; }
}
export async function forgetRecent(id: string) {
  try { const d = await db(); d.transaction(STORE, 'readwrite').objectStore(STORE).delete(id); } catch { /* ignore */ }
}
