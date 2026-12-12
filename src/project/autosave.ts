import { useEffect } from 'react';
import { useApp } from '../store';
import { saveProject, writeSnapshot } from './fs';

const DEBOUNCE_MS = 3000;
const SNAPSHOT_MS = 5 * 60 * 1000;

/** Saves project.json 3 s after the last edit; writes a rotating snapshot at most every 5 min. */
export function useAutosave() {
  const revision = useApp((s) => s.revision);
  const dir = useApp((s) => s.dir);

  useEffect(() => {
    if (!dir || revision === 0) return;
    const timer = window.setTimeout(() => void flush(), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [revision, dir]);

  // Save immediately when the tab is hidden or closed.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') void flush(); };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (useApp.getState().saveStatus !== 'saved') { void flush(); e.preventDefault(); }
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, []);
}

let lastSnapshot = 0;
let inFlight: Promise<void> | null = null;

export async function flush(): Promise<void> {
  if (inFlight) await inFlight;
  const { project, dir, saveStatus, setSave, revision } = useApp.getState();
  if (!project || !dir || saveStatus === 'saved') return;
  setSave('saving');
  inFlight = (async () => {
    try {
      await saveProject(dir, project);
      if (Date.now() - lastSnapshot > SNAPSHOT_MS) {
        await writeSnapshot(dir, project);
        lastSnapshot = Date.now();
      }
      // Only mark saved if nothing changed while writing.
      if (useApp.getState().revision === revision) setSave('saved');
      else setSave('pending');
    } catch (err) {
      setSave('error', err instanceof Error ? err.message : String(err));
    } finally {
      inFlight = null;
    }
  })();
  await inFlight;
}
