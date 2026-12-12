import type { ElementRecord } from '../project/schema';

export interface IfcMeshData {
  expressId: number;
  /** three.js space (Y up), metres. */
  pos: Float32Array;
  nor: Float32Array;
  idx: Uint32Array;
  color: [number, number, number, number];
}

export type ParsedElement = Pick<ElementRecord, 'expressId' | 'guid' | 'name' | 'ifcType' | 'storey' | 'center' | 'min' | 'max' | 'volume' | 'plan'>;

/** IfcMapConversion (IFC4): model coords → projected survey coords. */
export interface MapConversion {
  eastings: number;
  northings: number;
  orthogonalHeight: number;
  xAxisAbscissa: number;
  xAxisOrdinate: number;
  scale: number;
}

export interface IfcParseResult {
  schema: string;
  coordinationMatrix: number[];
  /** Add to stored (origin-shifted) IFC-native coords to get the file's own model coords. */
  modelOffset: [number, number, number];
  mapConversion: MapConversion | null;
  elements: ParsedElement[];
  meshes: IfcMeshData[];
}

export type WorkerIn = { data: ArrayBuffer; wasmPath: string };
export type WorkerOut =
  | { type: 'progress'; stage: 'open' | 'geometry'; done: number; total: number }
  | { type: 'done'; result: IfcParseResult }
  | { type: 'error'; message: string };
