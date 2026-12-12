import { describe, expect, it } from 'vitest';
import { orientedRect, parseTyped, pointInPolygon, polygonArea, rectFrom, signedDistanceToPolygon } from './geom';
import { calibrateTwoPoint, fromMapConversion, toLocal, toSurvey, utmToLatLon } from './georef';
import { craneCandidates } from './candidates';
import { snapPoint } from './snap';
import { defaultSite, type Georef, type Shape, type Vec2 } from './types';

const sq = (x0: number, y0: number, x1: number, y1: number): Vec2[] => rectFrom([x0, y0], [x1, y1]);

describe('geom', () => {
  it('area, containment and signed distance', () => {
    const p = sq(0, 0, 10, 5);
    expect(polygonArea(p)).toBe(50);
    expect(pointInPolygon([5, 2], p)).toBe(true);
    expect(pointInPolygon([11, 2], p)).toBe(false);
    expect(signedDistanceToPolygon([5, 2], p)).toBeCloseTo(-2);
    expect(signedDistanceToPolygon([13, 2], p)).toBeCloseTo(3);
  });
  it('oriented rect keeps size', () => {
    expect(polygonArea(orientedRect([0, 0], 15, 3.5, 37))).toBeCloseTo(52.5);
  });
  it('parses typed input', () => {
    expect(parseTyped('12.5')).toEqual({ kind: 'length', length: 12.5 });
    expect(parseTyped('10<90')).toEqual({ kind: 'polar', length: 10, angle: 90 });
    expect(parseTyped('@3,-4')).toEqual({ kind: 'offset', dx: 3, dy: -4 });
    expect(parseTyped('6, 3')).toEqual({ kind: 'pair', a: 6, b: 3 });
    expect(parseTyped('=662345.1,1520033.9')).toEqual({ kind: 'survey', e: 662345.1, n: 1520033.9 });
    expect(parseTyped('abc')).toBeNull();
    expect(parseTyped('-3')).toBeNull();
  });
});

describe('georef', () => {
  const g: Georef = { crs: 'UTM47N', e0: 660000, n0: 1520000, rotationDeg: 30, scale: 1, source: 'manual' };
  it('round-trips local ↔ survey', () => {
    const q = toSurvey(g, [12, -7]);
    const back = toLocal(g, q);
    expect(back[0]).toBeCloseTo(12, 9);
    expect(back[1]).toBeCloseTo(-7, 9);
  });
  it('recovers a transform from two points', () => {
    const a: Vec2 = [0, 0], b: Vec2 = [40, 10];
    const fit = calibrateTwoPoint(a, b, toSurvey(g, a), toSurvey(g, b), 'UTM47N');
    expect(fit.rotationDeg).toBeCloseTo(30, 9);
    expect(fit.fittedScale).toBeCloseTo(1, 9);
    const p = toSurvey(fit, [5, 5]), q = toSurvey(g, [5, 5]);
    expect(p[0]).toBeCloseTo(q[0], 6);
    expect(p[1]).toBeCloseTo(q[1], 6);
  });
  it('applies IfcMapConversion with the web-ifc offset', () => {
    const mc = { eastings: 660000, northings: 1520000, orthogonalHeight: 0, xAxisAbscissa: Math.cos(Math.PI / 6), xAxisOrdinate: Math.sin(Math.PI / 6), scale: 1 };
    const off: [number, number, number] = [3, 4, 0];
    const geo = fromMapConversion(mc, off, 'UTM47N');
    // local (0,0) is model (3,4)
    const expected = toSurvey({ ...g, rotationDeg: 30 }, [3, 4]);
    const got = toSurvey(geo, [0, 0]);
    expect(got[0]).toBeCloseTo(expected[0], 6);
    expect(got[1]).toBeCloseTo(expected[1], 6);
  });
  it('maps the zone origin exactly', () => {
    const ll = utmToLatLon('UTM47N', 500000, 0)!;
    expect(ll.lat).toBeCloseTo(0, 9);
    expect(ll.lon).toBeCloseTo(99, 9); // zone 47 central meridian
    expect(utmToLatLon('UTM48N', 500000, 0)!.lon).toBeCloseTo(105, 9);
    expect(utmToLatLon('LOCAL', 0, 0)).toBeNull();
  });
  it('inverts an independent forward UTM projection (Snyder) to < 1e-6°', () => {
    // Forward transverse Mercator, WGS84, zone 47 (Snyder 1987, eq. 8-9..8-10).
    const fwd = (latD: number, lonD: number): [number, number] => {
      const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), ep2 = e2 / (1 - e2), k0 = 0.9996;
      const phi = (latD * Math.PI) / 180, lam = ((lonD - 99) * Math.PI) / 180;
      const N = a / Math.sqrt(1 - e2 * Math.sin(phi) ** 2), T = Math.tan(phi) ** 2, C = ep2 * Math.cos(phi) ** 2, A = lam * Math.cos(phi);
      const M = a * ((1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256) * phi - ((3 * e2) / 8 + (3 * e2 ** 2) / 32 + (45 * e2 ** 3) / 1024) * Math.sin(2 * phi)
        + ((15 * e2 ** 2) / 256 + (45 * e2 ** 3) / 1024) * Math.sin(4 * phi) - ((35 * e2 ** 3) / 3072) * Math.sin(6 * phi));
      const x = k0 * N * (A + ((1 - T + C) * A ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5) / 120);
      const y = k0 * (M + N * Math.tan(phi) * (A * A / 2 + ((5 - T + 9 * C + 4 * C * C) * A ** 4) / 24 + ((61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6) / 720));
      return [500000 + x, y];
    };
    for (const [lat, lon] of [[13.7563, 100.5018], [7.88, 98.39], [20.4, 99.9]]) {
      const [e, n] = fwd(lat, lon);
      const ll = utmToLatLon('UTM47N', e, n)!;
      expect(ll.lat).toBeCloseTo(lat, 6);
      expect(ll.lon).toBeCloseTo(lon, 6);
    }
  });
});

describe('snap', () => {
  const src = { lines: [{ pts: sq(0, 0, 10, 10), closed: true }], vertices: [] as Vec2[] };
  const o = { tol: 0.5, grid: 1 };
  it('prefers endpoints, then midpoints, then edges, then grid', () => {
    expect(snapPoint([10.2, 9.9], src, o)).toMatchObject({ kind: 'endpoint', point: [10, 10] });
    expect(snapPoint([5.1, 0.2], src, o)).toMatchObject({ kind: 'midpoint', point: [5, 0] });
    expect(snapPoint([3.3, 0.3], src, o)).toMatchObject({ kind: 'edge' });
    expect(snapPoint([3.3, 4.6], src, o)).toMatchObject({ kind: 'grid', point: [3, 5] });
  });
  it('locks to the X axis from the last point', () => {
    const s = snapPoint([20, 30.3], { lines: [], vertices: [] }, { tol: 0.1, grid: 0, from: [0, 30] });
    expect(s.kind).toBe('axisX');
    expect(s.point).toEqual([20, 30]);
  });
});

describe('crane candidates', () => {
  const shape = (layer: Shape['layer'], points: Vec2[], props = {}): Shape => ({ id: layer + Math.random(), layer, points, props });
  it('keeps the base inside the zone and away from buildings', () => {
    const s = { ...defaultSite().settings, craneBaseSize: 4, craneClearance: 1 };
    const zone = shape('craneZone', sq(0, 0, 20, 20), { gridSpacing: 2 });
    const building = sq(14, 0, 30, 20);
    const r = craneCandidates([zone], [[building]], s);
    expect(r.points.length).toBeGreaterThan(0);
    const half = 4 / 2;
    for (const p of r.points) {
      expect(signedDistanceToPolygon(p, zone.points)).toBeLessThanOrEqual(-half + 1e-9);
      expect(signedDistanceToPolygon(p, building)).toBeGreaterThanOrEqual(half + 1 - 1e-9);
    }
  });
  it('drops points inside forbidden areas', () => {
    const s = defaultSite().settings;
    const zone = shape('craneZone', sq(0, 0, 40, 40), { gridSpacing: 4 });
    const forbid = shape('forbidden', sq(0, 0, 40, 40));
    expect(craneCandidates([zone, forbid], [], s).points).toHaveLength(0);
  });
});
