import { create } from 'zustand';
import type { ElementRecord, Project } from './project/schema';
import type { SiteData } from './site/types';

const HISTORY_LIMIT = 100;

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error';
export type PageId = 'model' | 'site' | 'cranes' | 'logistics' | 'optimize' | 'results' | 'simulation';

interface AppState {
  project: Project | null;
  dir: FileSystemDirectoryHandle | null;
  /** Monotonic counter bumped on every project edit; autosave watches it. */
  revision: number;
  saveStatus: SaveStatus;
  saveError: string | null;
  lastSavedAt: string | null;
  page: PageId;
  selectedIds: Set<number>;
  /** Elements hidden in the model viewer for this session (not saved). */
  hiddenIds: Set<number>;
  /** Set while a presentation file (.pco) is open: its file name (the project is a private working copy). */
  presentation: string | null;
  sitePast: SiteData[];
  siteFuture: SiteData[];

  /** Edit the site plan. `history=false` for live drags (call with true once on release). */
  updateSite(mut: (s: SiteData) => SiteData, history?: boolean): void;
  /** Push the current site to history before a live drag starts. */
  checkpointSite(): void;
  undoSite(): void;
  redoSite(): void;
  openProject(project: Project, dir: FileSystemDirectoryHandle): void;
  closeProject(): void;
  setPresentation(name: string | null): void;
  update(mut: (p: Project) => Project): void;
  patchElements(ids: Iterable<number>, patch: Partial<ElementRecord>): void;
  setSave(status: SaveStatus, error?: string | null): void;
  setPage(page: PageId): void;
  select(ids: number[], mode?: 'replace' | 'toggle' | 'add'): void;
  setHidden(ids: Set<number>): void;
}

export const useApp = create<AppState>((set, get) => ({
  project: null,
  dir: null,
  revision: 0,
  saveStatus: 'saved',
  saveError: null,
  lastSavedAt: null,
  page: 'model',
  selectedIds: new Set(),
  hiddenIds: new Set(),
  presentation: null,
  sitePast: [],
  siteFuture: [],

  updateSite: (mut, history = true) => {
    const p = get().project;
    if (!p) return;
    if (history) get().checkpointSite();
    get().update((pr) => ({ ...pr, site: mut(pr.site) }));
  },
  checkpointSite: () => {
    const p = get().project;
    if (!p) return;
    set({ sitePast: [...get().sitePast.slice(-HISTORY_LIMIT + 1), p.site], siteFuture: [] });
  },
  undoSite: () => {
    const { sitePast, siteFuture, project } = get();
    if (!project || !sitePast.length) return;
    const prev = sitePast[sitePast.length - 1];
    set({ sitePast: sitePast.slice(0, -1), siteFuture: [project.site, ...siteFuture] });
    get().update((pr) => ({ ...pr, site: prev }));
  },
  redoSite: () => {
    const { sitePast, siteFuture, project } = get();
    if (!project || !siteFuture.length) return;
    const next = siteFuture[0];
    set({ sitePast: [...sitePast, project.site], siteFuture: siteFuture.slice(1) });
    get().update((pr) => ({ ...pr, site: next }));
  },

  openProject: (project, dir) => set({ project, dir, presentation: null, revision: 0, saveStatus: 'saved', saveError: null, page: 'model', selectedIds: new Set(), hiddenIds: new Set(), sitePast: [], siteFuture: [] }),
  closeProject: () => set({ project: null, dir: null, selectedIds: new Set(), hiddenIds: new Set(), presentation: null }),
  setPresentation: (presentation) => set({ presentation }),
  update: (mut) => {
    const p = get().project;
    if (!p) return;
    set({ project: { ...mut(p), updatedAt: new Date().toISOString() }, revision: get().revision + 1, saveStatus: 'pending' });
  },
  patchElements: (ids, patch) => {
    const set_ = new Set(ids);
    get().update((p) => ({ ...p, elements: p.elements.map((e) => (set_.has(e.expressId) ? { ...e, ...patch } : e)) }));
  },
  setSave: (status, error = null) =>
    set({ saveStatus: status, saveError: error, ...(status === 'saved' ? { lastSavedAt: new Date().toISOString() } : {}) }),
  setPage: (page) => set({ page }),
  select: (ids, mode = 'replace') => {
    const next = mode === 'replace' ? new Set<number>() : new Set(get().selectedIds);
    for (const id of ids) {
      if (mode === 'toggle' && next.has(id)) next.delete(id);
      else next.add(id);
    }
    set({ selectedIds: next });
  },
  setHidden: (ids) => set({ hiddenIds: ids }),
}));
