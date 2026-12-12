import { useMemo } from 'react';
import { useApp } from '../store';
import { groundZ, isTerrain, type Project } from '../project/schema';
import { craneCandidates, type CandidateResult } from './candidates';
import { rectFrom } from './geom';
import { layerDef, type SiteSettings } from './types';
import type { Region } from './outline';

/** Plan footprints of elements that stand above ground: the mesh outline (L, U, courtyards),
 *  or the bounding rectangle for projects imported before outlines existed. */
export function footprints(p: Project): Region[] {
  const g = groundZ(p);
  return p.elements.filter((e) => e.max[2] > g + 0.05 && !isTerrain(e))
    .map((e) => (e.plan?.length ? e.plan : [rectFrom([e.min[0], e.min[1]], [e.max[0], e.max[1]])]));
}

export function useFootprints(): Region[] {
  const project = useApp((s) => s.project);
  const elements = project?.elements, settings = project?.settings, model = project?.model;
  return useMemo(() => (project ? footprints(project) : []), [elements, settings, model]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Base size used for candidate positions: the site setting, raised to the largest base of any crane type the
 *  project's cranes may use — the 3D view draws the type's base, so it must fit inside the crane zone too. */
export function effectiveBaseSize(p: Pick<Project, 'site' | 'cranes'>): number {
  const lib = p.cranes.library;
  const usable = new Set<string>();
  for (const c of p.cranes.cranes) {
    if (c.typeMode === 'fixed') { if (c.typeId) usable.add(c.typeId); }
    else for (const t of (c.candidateTypeIds.length ? c.candidateTypeIds : lib.map((x) => x.id))) usable.add(t);
  }
  return Math.max(p.site.settings.craneBaseSize, ...lib.filter((t) => usable.has(t.id)).map((t) => t.baseSize || 0));
}

export const candidateSettings = (p: Pick<Project, 'site' | 'cranes'>): SiteSettings => ({ ...p.site.settings, craneBaseSize: effectiveBaseSize(p) });

/** Crane base candidates of a project (what the planner, optimizer and site page use). */
export const projectCandidates = (p: Project): CandidateResult => craneCandidates(p.site.shapes, footprints(p), candidateSettings(p));

export function useCandidates(): CandidateResult {
  const site = useApp((s) => s.project?.site);
  const cranes = useApp((s) => s.project?.cranes);
  const fps = useFootprints();
  return useMemo(() => (site && cranes ? craneCandidates(site.shapes, fps, candidateSettings({ site, cranes })) : { points: [], rejected: 0 }), [site?.shapes, site?.settings, cranes, fps]); // eslint-disable-line react-hooks/exhaustive-deps
}

export interface OverlayItem { points: [number, number][]; color: string; closed: boolean; fill: boolean; height?: number; line?: boolean; width?: number; opacity?: number; level?: number }

/** Ground finishes for the simulation view: solid surfaces instead of outlines. */
const SURFACE: Partial<Record<string, { color: string; opacity: number; level: number }>> = {
  boundary: { color: '#d6d3d1', opacity: 0.9, level: 0 },
  craneZone: { color: '#a3926f', opacity: 0.95, level: 1 },
  yard: { color: '#7cb3f2', opacity: 0.9, level: 2 },
  holding: { color: '#9ca3af', opacity: 0.95, level: 2 },
  forbidden: { color: '#f59e0b', opacity: 0.4, level: 1 },
  road: { color: '#4b5563', opacity: 1, level: 3 },
};

/** Site shapes ready for the 3D overlay: outlines (model / site pages) or ground surfaces (simulation). */
export function siteOverlay(p: Project, mode: 'lines' | 'surfaces' = 'lines'): OverlayItem[] {
  const hidden = new Set(p.site.hiddenLayers);
  return p.site.shapes.filter((s) => !hidden.has(s.layer)).flatMap((s): OverlayItem[] => {
    const def = layerDef(s.layer);
    const base: OverlayItem = { points: s.points, color: def.color, closed: def.kind === 'polygon', fill: def.kind === 'polygon', height: s.layer === 'obstacle' ? s.props.height ?? 0 : 0 };
    if (mode === 'lines') return [base];
    if (def.kind === 'point') return [];
    if (s.layer === 'obstacle') return [{ ...base, line: false }];
    const f = SURFACE[s.layer];
    if (!f) return [];
    if (s.layer === 'road') return s.points.length >= 2 ? [{ ...base, closed: false, fill: false, line: false, width: s.props.width ?? 7, color: f.color, opacity: f.opacity, level: f.level }] : [];
    return s.points.length >= 3 ? [{ ...base, line: false, color: f.color, opacity: f.opacity, level: f.level }] : [];
  });
}
