// Site plan data (spec §1.2, §1.4). Plan coordinates are the project's local frame in metres:
// IFC-native X/Y after web-ifc's origin shift, i.e. the same frame as ElementRecord.center.
export type Vec2 = [number, number];

export type LayerId = 'boundary' | 'craneZone' | 'yard' | 'forbidden' | 'obstacle' | 'gate' | 'road' | 'bay' | 'holding';
export type ShapeKind = 'polygon' | 'polyline' | 'point';

export interface LayerDef {
  id: LayerId;
  kind: ShapeKind;
  color: string;
  /** Default properties for new shapes on this layer. */
  defaults: ShapeProps;
}

export interface ShapeProps {
  name?: string;
  /** Obstacle height above ground (m). */
  height?: number;
  /** Yard capacity in elements (0 = by area only). */
  capacity?: number;
  /** Yard: how many flat pieces may be stacked on top of each other. */
  stackLayers?: number;
  /** Crane-zone candidate grid spacing (m). */
  gridSpacing?: number;
  /** Road width (m). */
  width?: number;
  /** Trailer bay length × width (m) and heading (deg) for bays/gates. */
  length?: number;
  bayWidth?: number;
  headingDeg?: number;
  /** Road: trucks drive only in the drawn direction (first point → last). */
  oneWay?: boolean;
  /** Gate: entry only, exit only, or both. */
  gateUse?: 'both' | 'in' | 'out';
}

export interface Shape {
  id: string;
  layer: LayerId;
  points: Vec2[];
  props: ShapeProps;
}

export type CrsId = 'UTM47N' | 'UTM48N' | 'IND75-47N' | 'IND75-48N' | 'LOCAL';

/** local → survey: E = e0 + s(x cosθ − y sinθ), N = n0 + s(x sinθ + y cosθ); θ CCW from grid east. */
export interface Georef {
  crs: CrsId;
  e0: number;
  n0: number;
  rotationDeg: number;
  scale: number;
  /** Where the values came from — shown to the user. */
  source: 'none' | 'ifc' | 'manual' | 'twoPoint';
}

export interface SiteSettings {
  /** Clearance kept between a crane base candidate and building/forbidden/obstacle edges (m). */
  craneClearance: number;
  /** Footprint of a crane base (square side, m) used when filtering candidates. */
  craneBaseSize: number;
  /** Snap grid (m); 0 = off. */
  snapGrid: number;
}

export interface SiteData {
  georef: Georef;
  shapes: Shape[];
  settings: SiteSettings;
  hiddenLayers: LayerId[];
}

export const LAYERS: LayerDef[] = [
  { id: 'boundary', kind: 'polygon', color: '#52525b', defaults: {} },
  { id: 'craneZone', kind: 'polygon', color: '#b91c1c', defaults: { gridSpacing: 2 } },
  { id: 'yard', kind: 'polygon', color: '#2563eb', defaults: { capacity: 0, stackLayers: 4 } },
  { id: 'forbidden', kind: 'polygon', color: '#d97706', defaults: {} },
  { id: 'obstacle', kind: 'polygon', color: '#7c3aed', defaults: { height: 6 } },
  { id: 'road', kind: 'polyline', color: '#0d9488', defaults: { width: 7 } },
  { id: 'gate', kind: 'point', color: '#16a34a', defaults: { headingDeg: 90 } },
  { id: 'holding', kind: 'polygon', color: '#ca8a04', defaults: { capacity: 0 } },
  { id: 'bay', kind: 'point', color: '#0891b2', defaults: { length: 15, bayWidth: 3.5, headingDeg: 0 } },
];
export const layerDef = (id: LayerId) => LAYERS.find((l) => l.id === id)!;

export const defaultSite = (): SiteData => ({
  georef: { crs: 'UTM47N', e0: 0, n0: 0, rotationDeg: 0, scale: 1, source: 'none' },
  shapes: [],
  settings: { craneClearance: 2, craneBaseSize: 6, snapGrid: 0.5 },
  hiddenLayers: [],
});
