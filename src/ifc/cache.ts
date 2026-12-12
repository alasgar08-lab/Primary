import { create } from 'zustand';
import type { IfcMeshData } from './types';

/** Geometry is not stored in project.json; it is re-parsed from model.ifc on open. */
interface ModelCache {
  meshes: IfcMeshData[] | null;
  projectId: string | null;
  progress: number | null; // 0..1 while parsing
  error: string | null;
  set(p: Partial<Omit<ModelCache, 'set'>>): void;
}
export const useModelCache = create<ModelCache>((set) => ({
  meshes: null, projectId: null, progress: null, error: null,
  set: (p) => set(p),
}));
