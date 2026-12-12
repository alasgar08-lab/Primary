// Set-out list (item 13): coordinates to mark on the real site — crane bases, trailer bays, gates, yards.
import type { Problem } from '../engine/model';
import type { Plan } from '../engine/plan';
import type { SimResult } from '../engine/simulate';
import { toSurvey } from '../site/georef';
import type { Georef } from '../site/types';
import { toCsv } from '../export/csv';
import { parkHeading } from '../engine/roads';

export type SetoutKind = 'crane' | 'bay' | 'gate' | 'yard';
export interface SetoutRow {
  kind: SetoutKind;
  name: string;
  x: number;
  y: number;
  e: number | null;
  n: number | null;
  /** Crane: type · hook height · base; bay: parking heading and trips; gate: in/out; yard: area. */
  note: string;
  /** Trips (bays), lifts (cranes), 0 when unused. */
  uses: number;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

export function setoutRows(prob: Problem, plan: Plan, res: SimResult, geo: Georef): SetoutRow[] {
  const sv = (p: [number, number]) => (geo.source !== 'none' ? toSurvey(geo, p) : null);
  const row = (kind: SetoutKind, name: string, p: [number, number], note: string, uses: number): SetoutRow => {
    const q = sv(p);
    return { kind, name, x: r3(p[0]), y: r3(p[1]), e: q ? r3(q[0]) : null, n: q ? r3(q[1]) : null, note, uses };
  };
  const out: SetoutRow[] = [];
  plan.cranes.forEach((c, i) => out.push(row('crane', c.name, c.pos, `${c.type.name} · H ${(c.hookTopZ - prob.groundZ).toFixed(1)} m · ${c.type.baseSize} m`, res.cranes[i]?.ops ?? 0)));
  prob.bays.forEach((b, i) => {
    const trips = res.trips.filter((t) => t.bay === i);
    // Heading the trailers actually park at (they face the way they drove in).
    const h = trips[0] ? (parkHeading(b.headingDeg, trips[0].inPath) * 180) / Math.PI : b.headingDeg;
    out.push(row('bay', b.name, b.pos, `${(((h % 360) + 360) % 360).toFixed(0)}°`, trips.length));
  });
  for (const g of prob.gates) out.push(row('gate', g.name, g.pos, g.canIn && g.canOut ? 'IN/OUT' : g.canIn ? 'IN' : 'OUT', res.trips.filter((t) => prob.gates[t.gateInIdx]?.id === g.id).length));
  for (const y of prob.yards) out.push(row('yard', y.name, y.pos, `${y.areaM2.toFixed(0)} m²`, 0));
  return out;
}

export const setoutCsv = (rows: SetoutRow[]) =>
  toCsv(['kind', 'name', 'x_local_m', 'y_local_m', 'easting', 'northing', 'note', 'uses'], rows.map((r) => [r.kind, r.name, r.x, r.y, r.e, r.n, r.note, r.uses]));
