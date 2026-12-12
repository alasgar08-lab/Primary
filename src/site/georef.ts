import type { MapConversion } from '../ifc/types';
import type { CrsId, Georef, Vec2 } from './types';

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function toSurvey(g: Georef, p: Vec2): Vec2 {
  const t = rad(g.rotationDeg), c = Math.cos(t) * g.scale, s = Math.sin(t) * g.scale;
  return [g.e0 + c * p[0] - s * p[1], g.n0 + s * p[0] + c * p[1]];
}
export function toLocal(g: Georef, q: Vec2): Vec2 {
  const t = rad(g.rotationDeg), c = Math.cos(t) / g.scale, s = Math.sin(t) / g.scale;
  const dx = q[0] - g.e0, dy = q[1] - g.n0;
  return [c * dx + s * dy, -s * dx + c * dy];
}

/** Fit a similarity transform from two local↔survey point pairs. */
export function calibrateTwoPoint(a: Vec2, b: Vec2, A: Vec2, B: Vec2, crs: CrsId, keepScale1 = true): Georef & { fittedScale: number } {
  const dl = Math.hypot(b[0] - a[0], b[1] - a[1]), ds = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (dl < 1e-6 || ds < 1e-6) throw new Error('Points must be distinct');
  const theta = Math.atan2(B[1] - A[1], B[0] - A[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
  const fittedScale = ds / dl, s = keepScale1 ? 1 : fittedScale;
  const c = Math.cos(theta) * s, sn = Math.sin(theta) * s;
  // Anchor at the midpoint of the pairs so a scale of 1 splits any length mismatch evenly.
  const lm: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], sm: Vec2 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
  let rot = deg(theta) % 360; if (rot > 180) rot -= 360; if (rot <= -180) rot += 360;
  return { crs, rotationDeg: rot, scale: s, e0: sm[0] - (c * lm[0] - sn * lm[1]), n0: sm[1] - (sn * lm[0] + c * lm[1]), source: 'twoPoint', fittedScale };
}

/** Georef from IfcMapConversion, accounting for web-ifc's origin shift (local + offset = model coords). */
export function fromMapConversion(mc: MapConversion, offset: [number, number, number], crs: CrsId): Georef {
  const theta = Math.atan2(mc.xAxisOrdinate, mc.xAxisAbscissa), s = mc.scale || 1;
  const c = Math.cos(theta) * s, sn = Math.sin(theta) * s;
  return { crs, rotationDeg: deg(theta), scale: s, e0: mc.eastings + c * offset[0] - sn * offset[1], n0: mc.northings + sn * offset[0] + c * offset[1], source: 'ifc' };
}

export const CRS_LIST: { id: CrsId; zone: number | null; datum: 'WGS84' | 'Indian1975' | null }[] = [
  { id: 'UTM47N', zone: 47, datum: 'WGS84' },
  { id: 'UTM48N', zone: 48, datum: 'WGS84' },
  { id: 'IND75-47N', zone: 47, datum: 'Indian1975' },
  { id: 'IND75-48N', zone: 48, datum: 'Indian1975' },
  { id: 'LOCAL', zone: null, datum: null },
];

/** Inverse UTM (northern hemisphere) → geodetic lat/lon in degrees on the CRS's ellipsoid.
 *  Indian 1975 uses Everest 1830; lat/lon are on that datum (no datum shift applied). */
export function utmToLatLon(crs: CrsId, e: number, n: number): { lat: number; lon: number } | null {
  const def = CRS_LIST.find((c) => c.id === crs);
  if (!def?.zone) return null;
  const [a, f] = def.datum === 'Indian1975' ? [6377276.345, 1 / 300.8017] : [6378137, 1 / 298.257223563];
  const k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2);
  const x = e - 500000, m = n / k0;
  const mu = m / (a * (1 - e2 / 4 - (3 * e2 * e2) / 64 - (5 * e2 ** 3) / 256));
  const e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const p1 = mu + ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) + ((21 * e1 * e1) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu)
    + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu) + ((1097 * e1 ** 4) / 512) * Math.sin(8 * mu);
  const s1 = Math.sin(p1), c1 = Math.cos(p1), t1 = Math.tan(p1);
  const n1 = a / Math.sqrt(1 - e2 * s1 * s1), r1 = (a * (1 - e2)) / (1 - e2 * s1 * s1) ** 1.5;
  const c1e = ep2 * c1 * c1, d = x / (n1 * k0);
  const lat = p1 - ((n1 * t1) / r1) * (d * d / 2 - ((5 + 3 * t1 * t1 + 10 * c1e - 4 * c1e * c1e - 9 * ep2) * d ** 4) / 24
    + ((61 + 90 * t1 * t1 + 298 * c1e + 45 * t1 ** 4 - 252 * ep2 - 3 * c1e * c1e) * d ** 6) / 720);
  const lon = (d - ((1 + 2 * t1 * t1 + c1e) * d ** 3) / 6 + ((5 - 2 * c1e + 28 * t1 * t1 - 3 * c1e * c1e + 8 * ep2 + 24 * t1 ** 4) * d ** 5) / 120) / c1;
  return { lat: deg(lat), lon: (def.zone - 1) * 6 - 180 + 3 + deg(lon) };
}
