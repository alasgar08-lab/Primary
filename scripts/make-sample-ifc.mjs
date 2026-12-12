// Generates samples/sample-precast-frame.ifc: a 2-storey precast frame (columns, beams, hollow-core slabs)
// built from IfcExtrudedAreaSolid rectangles. Used for manual and automated testing.
import { writeFileSync, mkdirSync } from 'node:fs';

const BAYS_X = 4, BAYS_Y = 2, SPAN_X = 8, SPAN_Y = 7.2, STOREY_H = 4, STOREYS = 2;
const COL = 0.5, BEAM_B = 0.4, BEAM_H = 0.6, SLAB_T = 0.25;

let n = 0;
const lines = [];
const add = (s) => { n += 1; lines.push(`#${n}=${s};`); return n; };
const guid = () => {
  const c = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
  let s = ''; for (let i = 0; i < 22; i++) s += c[Math.floor(Math.random() * 64)]; return `'${s}'`;
};
const f = (x) => (Number.isInteger(x) ? `${x}.` : String(x));
const pt = (x, y, z) => add(`IFCCARTESIANPOINT((${f(x)},${f(y)},${f(z)}))`);
const pt2 = (x, y) => add(`IFCCARTESIANPOINT((${f(x)},${f(y)}))`);
const dir = (x, y, z) => add(`IFCDIRECTION((${f(x)},${f(y)},${f(z)}))`);

const owner = add(`IFCOWNERHISTORY($,$,$,.NOCHANGE.,$,$,$,0)`);
const origin = pt(0, 0, 0), zAxis = dir(0, 0, 1), xAxis = dir(1, 0, 0), yAxis = dir(0, 1, 0);
const world = add(`IFCAXIS2PLACEMENT3D(#${origin},#${zAxis},#${xAxis})`);
const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${world},$)`);
const body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#${ctx},$,.MODEL_VIEW.,$)`);
const uLen = add(`IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)`);
const uArea = add(`IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)`);
const uVol = add(`IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)`);
const units = add(`IFCUNITASSIGNMENT((#${uLen},#${uArea},#${uVol}))`);
const project = add(`IFCPROJECT(${guid()},#${owner},'Sample Precast Frame',$,$,$,$,(#${ctx}),#${units})`);
const sitePl = add(`IFCLOCALPLACEMENT($,#${world})`);
const site = add(`IFCSITE(${guid()},#${owner},'Site',$,$,#${sitePl},$,$,.ELEMENT.,$,$,$,$,$)`);
const bldPl = add(`IFCLOCALPLACEMENT(#${sitePl},#${world})`);
const building = add(`IFCBUILDING(${guid()},#${owner},'Building A',$,$,#${bldPl},$,$,.ELEMENT.,$,$,$)`);
add(`IFCRELAGGREGATES(${guid()},#${owner},$,$,#${project},(#${site}))`);
add(`IFCRELAGGREGATES(${guid()},#${owner},$,$,#${site},(#${building}))`);

const storeys = [];
for (let s = 0; s < STOREYS; s++) {
  const p = add(`IFCAXIS2PLACEMENT3D(#${pt(0, 0, s * STOREY_H)},#${zAxis},#${xAxis})`);
  const pl = add(`IFCLOCALPLACEMENT(#${bldPl},#${p})`);
  storeys.push({ id: add(`IFCBUILDINGSTOREY(${guid()},#${owner},'Level ${s + 1}',$,$,#${pl},$,$,.ELEMENT.,${f(s * STOREY_H)})`), pl, items: [] });
}
add(`IFCRELAGGREGATES(${guid()},#${owner},$,$,#${building},(${storeys.map((s) => '#' + s.id).join(',')}))`);

/** Box element: placement at (x,y,z) with local X axis `ax`, rectangle w×d extruded `h` along local Z or along X. */
function box(entity, name, storey, x, y, z, w, d, h, { alongX = false, alongY = false, tail = '$,$' } = {}) {
  let place;
  if (alongX) place = add(`IFCAXIS2PLACEMENT3D(#${pt(x, y, z)},#${xAxis},#${yAxis})`);
  else if (alongY) place = add(`IFCAXIS2PLACEMENT3D(#${pt(x, y, z)},#${yAxis},#${dir(-1, 0, 0)})`);
  else place = add(`IFCAXIS2PLACEMENT3D(#${pt(x, y, z)},#${zAxis},#${xAxis})`);
  const lp = add(`IFCLOCALPLACEMENT(#${storey.pl},#${place})`);
  const prof = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,#${add(`IFCAXIS2PLACEMENT2D(#${pt2(0, 0)},$)`)},${f(w)},${f(d)})`);
  const solid = add(`IFCEXTRUDEDAREASOLID(#${prof},#${add(`IFCAXIS2PLACEMENT3D(#${origin},$,$)`)},#${zAxis},${f(h)})`);
  const rep = add(`IFCSHAPEREPRESENTATION(#${body},'Body','SweptSolid',(#${solid}))`);
  const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${rep}))`);
  const el = add(`${entity}(${guid()},#${owner},'${name}',$,$,#${lp},#${shape},${tail})`);
  storey.items.push(el);
}

// Foundations (cast in place, below ±0.00): pile caps and 12 m piles under every column line.
{
  const p = add(`IFCAXIS2PLACEMENT3D(#${pt(0, 0, 0)},#${zAxis},#${xAxis})`);
  const pl = add(`IFCLOCALPLACEMENT(#${bldPl},#${p})`);
  const fdn = { id: add(`IFCBUILDINGSTOREY(${guid()},#${owner},'Foundation',$,$,#${pl},$,$,.ELEMENT.,-1.)`), pl, items: [] };
  add(`IFCRELAGGREGATES(${guid()},#${owner},$,$,#${building},(#${fdn.id}))`);
  for (let i = 0; i <= BAYS_X; i++) for (let j = 0; j <= BAYS_Y; j++) {
    const tag = `${String.fromCharCode(65 + j)}${i + 1}`;
    box('IFCFOOTING', `PC-${tag}`, fdn, i * SPAN_X, j * SPAN_Y, -1, 1.6, 1.6, 1, { tail: '$,.PILE_CAP.' });
    box('IFCPILE', `P-${tag}`, fdn, i * SPAN_X, j * SPAN_Y, -13, 0.4, 0.4, 12, { tail: '$,.BORED.,$' });
  }
  add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid()},#${owner},$,$,(${fdn.items.map((e) => '#' + e).join(',')}),#${fdn.id})`);
  storeys.push(fdn);
}

for (let s = 0; s < STOREYS; s++) {
  const st = storeys[s];
  const top = STOREY_H;
  for (let i = 0; i <= BAYS_X; i++) for (let j = 0; j <= BAYS_Y; j++)
    box('IFCCOLUMN', `C-${s + 1}-${String.fromCharCode(65 + j)}${i + 1}`, st, i * SPAN_X, j * SPAN_Y, 0, COL, COL, top - BEAM_H);
  for (let j = 0; j <= BAYS_Y; j++) for (let i = 0; i < BAYS_X; i++)
    box('IFCBEAM', `B-${s + 1}-X${String.fromCharCode(65 + j)}${i + 1}`, st, i * SPAN_X + COL / 2, j * SPAN_Y, top - BEAM_H / 2, BEAM_B, BEAM_H, SPAN_X - COL, { alongX: true });
  for (let i = 0; i <= BAYS_X; i++) for (let j = 0; j < BAYS_Y; j++)
    box('IFCBEAM', `B-${s + 1}-Y${i + 1}${String.fromCharCode(65 + j)}`, st, i * SPAN_X, j * SPAN_Y + COL / 2, top - BEAM_H / 2, BEAM_H, BEAM_B, SPAN_Y - COL, { alongY: true });
  const PLANK = 1.2;
  for (let i = 0; i < BAYS_X; i++) for (let j = 0; j < BAYS_Y; j++) {
    const len = SPAN_Y - BEAM_B, planks = Math.floor((SPAN_X - BEAM_B) / PLANK);
    for (let k = 0; k < planks; k++)
      box('IFCSLAB', `HC-${s + 1}-${i + 1}${String.fromCharCode(65 + j)}-${k + 1}`, st,
        i * SPAN_X + BEAM_B / 2 + PLANK * (k + 0.5), j * SPAN_Y + BEAM_B / 2 + len / 2, top, PLANK - 0.01, len, SLAB_T);
  }
  add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${guid()},#${owner},$,$,(${st.items.map((e) => '#' + e).join(',')}),#${st.id})`);
}

const head = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');
FILE_NAME('sample-precast-frame.ifc','2026-11-30T00:00:00',(''),(''),'PCO sample generator','PCO','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
`;
mkdirSync('samples', { recursive: true });
writeFileSync('samples/sample-precast-frame.ifc', head + lines.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n');
const count = storeys.reduce((a, s) => a + s.items.length, 0);
console.log(`wrote samples/sample-precast-frame.ifc with ${count} elements`);
