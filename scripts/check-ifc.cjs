// Usage: node scripts/check-ifc.cjs <file.ifc>  — prints schema and element counts by IFC type.
const W = require('web-ifc');
const fs = require('fs');
(async () => {
  const api = new W.IfcAPI();
  await api.Init();
  const id = api.OpenModel(new Uint8Array(fs.readFileSync(process.argv[2])), { COORDINATE_TO_ORIGIN: true });
  const counts = {};
  api.StreamAllMeshes(id, (m) => {
    const t = api.GetNameFromTypeCode(api.GetLineType(id, m.expressID));
    counts[t] = (counts[t] || 0) + 1;
  });
  console.log(api.GetModelSchema(id), counts, 'offset', api.GetCoordinationMatrix(id).slice(12, 15));
  api.CloseModel(id);
})();
