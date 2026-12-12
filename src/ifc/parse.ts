// IFC → elements + meshes with web-ifc. Shared by the browser worker and Node scripts/tests.
import { IFCRELCONTAINEDINSPATIALSTRUCTURE, IFCRELAGGREGATES, IFCMAPCONVERSION, IFCPRODUCT, IFCSPATIALELEMENT, type IfcAPI } from 'web-ifc';
import type { IfcMeshData, IfcParseResult, MapConversion } from './types';
import { planOutline } from '../site/outline';

const SKIP = new Set(['IFCSPACE', 'IFCOPENINGELEMENT', 'IFCSITE', 'IFCANNOTATION', 'IFCVIRTUALELEMENT', 'IFCBUILDING', 'IFCBUILDINGSTOREY']);

const ref = (v: unknown): number | null => (v && typeof v === 'object' && 'value' in v ? Number((v as { value: unknown }).value) : typeof v === 'number' ? v : null);
const num = (v: unknown, d: number): number => {
  const x = v && typeof v === 'object' && 'value' in v ? Number((v as { value: unknown }).value) : Number(v);
  return Number.isFinite(x) ? x : d;
};

function readMapConversion(api: IfcAPI, modelID: number): MapConversion | null {
  try {
    const ids = api.GetLineIDsWithType(modelID, IFCMAPCONVERSION);
    if (!ids.size()) return null;
    const m = api.GetLine(modelID, ids.get(0));
    return {
      eastings: num(m.Eastings, 0), northings: num(m.Northings, 0), orthogonalHeight: num(m.OrthogonalHeight, 0),
      xAxisAbscissa: num(m.XAxisAbscissa, 1), xAxisOrdinate: num(m.XAxisOrdinate, 0), scale: num(m.Scale, 1),
    };
  } catch { return null; } // IFC2x3 has no IfcMapConversion
}

const str = (v: unknown): string => (v && typeof v === 'object' && 'value' in v ? String((v as { value: unknown }).value ?? '') : '');

/** `api` must already be initialised. */
export function parseModel(api: IfcAPI, data: Uint8Array, onProgress?: (done: number, total: number) => void): IfcParseResult {
    const modelID = api.OpenModel(data, { COORDINATE_TO_ORIGIN: true });
    const schema = api.GetModelSchema(modelID);

    // Storey containment, including parts of aggregates (e.g. IfcElementAssembly).
    const storeyOf = new Map<number, string>();
    const storeyName = new Map<number, string>();
    const nameOfStorey = (id: number) => {
      if (!storeyName.has(id)) { const l = api.GetLine(modelID, id); storeyName.set(id, str(l?.Name) || str(l?.LongName) || `#${id}`); }
      return storeyName.get(id)!;
    };
    const rels = api.GetLineIDsWithType(modelID, IFCRELCONTAINEDINSPATIALSTRUCTURE);
    for (let i = 0; i < rels.size(); i++) {
      const r = api.GetLine(modelID, rels.get(i));
      const s = ref(r.RelatingStructure);
      if (s == null) continue;
      for (const e of r.RelatedElements ?? []) { const id = ref(e); if (id != null) storeyOf.set(id, nameOfStorey(s)); }
    }
    const aggs = api.GetLineIDsWithType(modelID, IFCRELAGGREGATES);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < aggs.size(); i++) {
      const r = api.GetLine(modelID, aggs.get(i));
      const parent = ref(r.RelatingObject);
      if (parent == null || !storeyOf.has(parent)) continue;
      for (const e of r.RelatedObjects ?? []) { const id = ref(e); if (id != null && !storeyOf.has(id)) storeyOf.set(id, storeyOf.get(parent)!); }
    }

    const meshes: IfcMeshData[] = [];
    const elements: IfcParseResult['elements'] = [];
    // web-ifc restarts (index, total) for every IFC type it streams, so count meshes ourselves
    // against the number of products: one steadily rising figure for the progress bar.
    const totalProducts = Math.max(1, api.GetLineIDsWithType(modelID, IFCPRODUCT, true).size() - api.GetLineIDsWithType(modelID, IFCSPATIALELEMENT, true).size());
    let seen = 0, lastPct = 0;
    onProgress?.(0, totalProducts);
    api.StreamAllMeshes(modelID, (mesh) => {
      const id = mesh.expressID;
      const typeName = api.GetNameFromTypeCode(api.GetLineType(modelID, id));
      const pct = Math.floor((100 * Math.min(++seen, totalProducts)) / totalProducts);
      if (pct > lastPct) { lastPct = pct; onProgress?.(Math.min(seen, totalProducts), totalProducts); }
      if (SKIP.has(typeName.toUpperCase())) return;

      let vCount = 0, iCount = 0;
      const parts: { v: Float32Array; ix: Uint32Array; m: number[] }[] = [];
      let color: [number, number, number, number] = [0.8, 0.8, 0.8, 1];
      for (let g = 0; g < mesh.geometries.size(); g++) {
        const pg = mesh.geometries.get(g);
        const geom = api.GetGeometry(modelID, pg.geometryExpressID);
        const v = api.GetVertexArray(geom.GetVertexData(), geom.GetVertexDataSize()).slice();
        const ix = api.GetIndexArray(geom.GetIndexData(), geom.GetIndexDataSize()).slice();
        geom.delete();
        parts.push({ v, ix, m: pg.flatTransformation });
        vCount += v.length / 6; iCount += ix.length;
        if (g === 0) color = [pg.color.x, pg.color.y, pg.color.z, pg.color.w];
      }
      if (!vCount) return;

      const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), idx = new Uint32Array(iCount);
      let vo = 0, io = 0;
      for (const { v, ix, m } of parts) {
        const n = v.length / 6;
        for (let k = 0; k < n; k++) {
          const x = v[k * 6], y = v[k * 6 + 1], z = v[k * 6 + 2];
          const nx = v[k * 6 + 3], ny = v[k * 6 + 4], nz = v[k * 6 + 5];
          const o = (vo + k) * 3;
          pos[o] = m[0] * x + m[4] * y + m[8] * z + m[12];
          pos[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
          pos[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
          nor[o] = m[0] * nx + m[4] * ny + m[8] * nz;
          nor[o + 1] = m[1] * nx + m[5] * ny + m[9] * nz;
          nor[o + 2] = m[2] * nx + m[6] * ny + m[10] * nz;
        }
        for (let k = 0; k < ix.length; k++) idx[io + k] = ix[k] + vo;
        vo += n; io += ix.length;
      }

      // Volume by signed tetrahedra (valid for closed meshes); bounds in three.js (Y-up) space.
      let vol = 0;
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
        vol += (pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1])
          - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c])
          + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])) / 6;
      }
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      for (let k = 0; k < pos.length; k += 3) for (let d = 0; d < 3; d++) { mn[d] = Math.min(mn[d], pos[k + d]); mx[d] = Math.max(mx[d], pos[k + d]); }
      // three.js (x, up, -north) → IFC native Z-up (x, north, up)
      const toIfc = (p: number[]): [number, number, number] => [p[0], -p[2], p[1]];
      const a = toIfc(mn), b = toIfc(mx);
      const min: [number, number, number] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2])];
      const max: [number, number, number] = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.max(a[2], b[2])];

      // Plan outline (IFC x, y): three.js (x, up, −north) → (x, −z)
      const xy = new Float64Array((pos.length / 3) * 2);
      for (let k = 0, o = 0; k < pos.length; k += 3, o += 2) { xy[o] = pos[k]; xy[o + 1] = -pos[k + 2]; }
      const plan = planOutline(xy, idx);

      const line = api.GetLine(modelID, id);
      elements.push({
        expressId: id,
        guid: str(line?.GlobalId),
        name: str(line?.Name) || `${typeName} #${id}`,
        ifcType: typeName,
        storey: storeyOf.get(id) ?? '',
        center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
        min, max,
        volume: Math.abs(vol),
        plan,
      });
      meshes.push({ expressId: id, pos, nor, idx, color });
    });

    const coordinationMatrix = Array.from(api.GetCoordinationMatrix(modelID));
    // COORDINATE_TO_ORIGIN adds translation t (three.js space): original = shifted − t.
    const t = [coordinationMatrix[12], coordinationMatrix[13], coordinationMatrix[14]];
    const modelOffset: [number, number, number] = [-t[0], t[2], -t[1]];
    const mapConversion = readMapConversion(api, modelID);
    api.CloseModel(modelID);
    return { schema, coordinationMatrix, modelOffset, mapConversion, elements, meshes };
}
