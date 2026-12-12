// Project data model (Phase 0 spec §1). Units: m, t, min, THB, kgCO2e.
import { defaultSite, type SiteData } from '../site/types';
import type { MapConversion } from '../ifc/types';
import { defaultOptimizeSettings, defaultPlanSettings, type OptimizeSettings, type PlanSettings } from '../engine/settings';
import { defaultCraneData, migrateCraneType, defaultCraneSettings, defaultLogistics, type CraneData, type LogisticsSettings } from '../cranes/types';

export const SCHEMA_VERSION = 6;

export type Stage = 0 | 1 | 2; // 0 = column/wall, 1 = beam, 2 = slab/other horizontal

export interface ElementRecord {
  expressId: number;
  guid: string;
  name: string;
  ifcType: string;
  storey: string;
  /** IFC-native coordinates (Z up), metres, after COORDINATE_TO_ORIGIN offset. */
  center: [number, number, number];
  min: [number, number, number];
  max: [number, number, number];
  volume: number; // m³ from closed mesh
  /** Plan outline from the mesh (IFC x, y), even-odd rings; missing in projects imported before it existed. */
  plan?: [number, number][][];
  isPrecast: boolean;
  /** User override in tonnes; null = volume × density. */
  weightOverride: number | null;
  stage: Stage;
  rigMinutes: number | null; // null = type default
  installMinutes: number | null;
}

export interface ModelInfo {
  fileName: string;
  schema: string;
  importedAt: string;
  /** web-ifc coordination matrix (column-major 4x4) mapping origin-shifted coords back to IFC coords. */
  coordinationMatrix: number[];
  /** Add to local coords to get the IFC file's own model coords (undoes web-ifc's origin shift). */
  modelOffset: [number, number, number];
  mapConversion: MapConversion | null;
}

export interface ProjectSettings {
  densityTPerM3: number;
  defaultRigMinutes: Record<Stage, number>;
  defaultInstallMinutes: Record<Stage, number>;
  /** Ground level as IFC elevation (m); null = automatic (lowest non-foundation element). */
  groundElevation: number | null;
  hiddenTypes: string[];
  hiddenStoreys: string[];
  /** Show elements that are entirely below ground (piles, footings). */
  showBelowGround: boolean;
}

export interface Project {
  schemaVersion: number;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  model: ModelInfo | null;
  elements: ElementRecord[];
  settings: ProjectSettings;
  site: SiteData;
  cranes: CraneData;
  logistics: LogisticsSettings;
  plan: PlanSettings;
  optimize: OptimizeSettings;
}

export const defaultSettings = (): ProjectSettings => ({
  densityTPerM3: 2.4,
  defaultRigMinutes: { 0: 6, 1: 5, 2: 5 },
  defaultInstallMinutes: { 0: 15, 1: 12, 2: 10 },
  groundElevation: null,
  hiddenTypes: [],
  hiddenStoreys: [],
  showBelowGround: true,
});

// Revit often exports piles and pile caps as IfcSlab/IfcColumn, so the element name counts too
// (e.g. "M_Pile-Steel Pipe:500mm", "M_Pile Cap-2 Pile", "DPT_เสาเข็มเจาะ:D-0.50 ม.").
// "Foundation" alone is left out on purpose: "Foundation Slab" is a slab on ground, which sits on the ground.
const FOUNDATION = /PILE|FOOTING|CAISSON|เสาเข็ม|ฐานราก|ตอม่อ/i;
// Whole storeys at foundation level (e.g. "ระดับฐานราก": lift pit, stub columns) are below ground as well.
const FOUNDATION_STOREY = /FOUNDATION|FOOTING|PILE|ฐานราก|เสาเข็ม/i;
export const isFoundation = (e: Pick<ElementRecord, 'ifcType' | 'name'>) => FOUNDATION.test(e.ifcType) || FOUNDATION.test(e.name);
/** Terrain surfaces exported with the building (Revit Toposolid/Topography): not a building, not the ground slab. */
export const isTerrain = (e: Pick<ElementRecord, 'ifcType' | 'name'>) => /TOPOSOLID|TOPOGRAPHY|TOPOSURFACE/i.test(e.name) || /IFCGEOGRAPHICELEMENT/i.test(e.ifcType);
const isBelowGround = (e: ElementRecord) => isFoundation(e) || isTerrain(e) || FOUNDATION_STOREY.test(e.storey);
// Building parts. Buried services (septic tanks, drain pipes, manholes: IfcFlow*, IfcDistribution*) and
// furniture/proxies are not, so they never pull the ground down.
const STRUCTURE = /SLAB|BEAM|COLUMN|WALL|MEMBER|PLATE|STAIR|RAMP|ROOF|CURTAIN|RAILING/i;

/** Ground level in local Z. Auto = bottom of the lowest slab on ground (foundation elements and foundation
 *  storeys excluded), so piles and pile caps end up underground and the ground slab sits on the ground.
 *  Without a slab near the bottom, the lowest bottom of the remaining building parts. */
export function groundZ(p: Pick<Project, 'elements' | 'settings' | 'model'>): number {
  const offZ = p.model?.modelOffset?.[2] ?? 0;
  if (p.settings.groundElevation != null) return p.settings.groundElevation - offZ;
  if (!p.elements.length) return 0;
  let above = p.elements.filter((e) => !isBelowGround(e));
  if (!above.length) return Math.min(...p.elements.map((e) => e.min[2]));
  if (above.some((e) => STRUCTURE.test(e.ifcType))) above = above.filter((e) => STRUCTURE.test(e.ifcType));
  const low = Math.min(...above.map((e) => e.min[2]));
  const slabs = above.filter((e) => /SLAB/i.test(e.ifcType));
  const slab = slabs.length ? Math.min(...slabs.map((e) => e.min[2])) : Infinity;
  return slab - low <= 1.5 ? slab : low; // a slab far above the rest is a suspended floor, not the ground slab
}
export const toElevation = (p: Pick<Project, 'model'>, localZ: number) => localZ + (p.model?.modelOffset?.[2] ?? 0);

export function newProject(name: string): Project {
  const now = new Date().toISOString();
  return {
    schemaVersion: SCHEMA_VERSION,
    id: crypto.randomUUID(),
    name,
    createdAt: now,
    updatedAt: now,
    model: null,
    elements: [],
    settings: defaultSettings(),
    site: defaultSite(),
    cranes: defaultCraneData(),
    logistics: defaultLogistics(),
    plan: defaultPlanSettings(),
    optimize: defaultOptimizeSettings(),
  };
}

export function elementWeight(e: ElementRecord, s: ProjectSettings): number {
  return e.weightOverride ?? e.volume * s.densityTPerM3;
}

/** Guess assembly stage from IFC type (editable later). */
export function guessStage(ifcType: string): Stage {
  const t = ifcType.toUpperCase();
  if (t.includes('COLUMN') || t.includes('WALL') || t.includes('PILE') || t.includes('FOOTING')) return 0;
  if (t.includes('BEAM') || t.includes('MEMBER')) return 1;
  return 2;
}

/** Validate and migrate a parsed project.json. Throws with a readable message. */
export function parseProject(json: unknown): Project {
  if (!json || typeof json !== 'object') throw new Error('project.json is not an object');
  const p = json as Partial<Project>;
  if (typeof p.schemaVersion !== 'number') throw new Error('project.json has no schemaVersion');
  if (p.schemaVersion > SCHEMA_VERSION) throw new Error(`project.json schema ${p.schemaVersion} is newer than this app (${SCHEMA_VERSION})`);
  if (typeof p.name !== 'string' || !Array.isArray(p.elements)) throw new Error('project.json is missing name or elements');
  const site = defaultSite();
  // v1 → v2: site plan, model offset, layer settings. v2 → v3: cranes and logistics. v3 → v4: plan settings. v4 → v5: optimizer settings.
  // v5 → v6: crane slew speed in rad/min instead of °/min.
  return {
    ...newProject(p.name),
    ...p,
    schemaVersion: SCHEMA_VERSION,
    model: p.model ? { ...p.model, modelOffset: p.model.modelOffset ?? [0, 0, 0], mapConversion: p.model.mapConversion ?? null } : null,
    settings: { ...defaultSettings(), ...(p.settings ?? {}) },
    site: p.site ? { ...site, ...p.site, georef: { ...site.georef, ...p.site.georef }, settings: { ...site.settings, ...p.site.settings } } : site,
    cranes: { ...defaultCraneData(), ...(p.cranes ?? {}), library: (p.cranes?.library ?? []).map(migrateCraneType), settings: { ...defaultCraneSettings(), ...(p.cranes?.settings ?? {}) } },
    logistics: { ...defaultLogistics(), ...(p.logistics ?? {}) },
    optimize: { ...defaultOptimizeSettings(), ...(p.optimize ?? {}) },
    plan: { ...defaultPlanSettings(), ...(p.plan ?? {}), sequence: { ...defaultPlanSettings().sequence, ...(p.plan?.sequence ?? {}) } },
  } as Project;
}
