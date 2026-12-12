import { describe, expect, it } from 'vitest';
import { planOutline, pointInRegion, signedArea, signedDistanceToRegion } from './outline';
import { craneCandidates } from './candidates';
import { defaultSite, type Shape } from './types';

/** Flat mesh (plan xy + triangles) made of axis-aligned rectangles, like a slab seen from above. */
function mesh(rects: [number, number, number, number][]) {
  const xy: number[] = [], idx: number[] = [];
  for (const [x0, y0, x1, y1] of rects) {
    const b = xy.length / 2;
    xy.push(x0, y0, x1, y0, x1, y1, x0, y1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  return planOutline(xy, idx);
}
const area = (r: [number, number][][]) => r.reduce((s, ring) => s + signedArea(ring), 0);

describe('plan outline', () => {
  it('keeps a plain rectangle as its 4 corners', () => {
    const r = mesh([[0, 0, 30, 10]]);
    expect(r).toHaveLength(1);
    expect(r[0]).toHaveLength(4);
    expect(area(r)).toBeCloseTo(300);
  });

  it('follows an L shape instead of its bounding box', () => {
    const r = mesh([[0, 0, 40, 10], [0, 10, 10, 30]]); // 40×10 + 10×20 = 600 m², bbox 1200
    expect(area(r)).toBeGreaterThan(590);
    expect(area(r)).toBeLessThan(615);
    expect(pointInRegion([25, 20], r)).toBe(false); // inside corner is open
    expect(pointInRegion([5, 20], r)).toBe(true);
  });

  it('follows a U shape and leaves the courtyard open', () => {
    const r = mesh([[0, 0, 40, 10], [0, 10, 10, 40], [30, 10, 40, 40]]);
    expect(pointInRegion([20, 30], r)).toBe(false);
    expect(signedDistanceToRegion([20, 30], r)).toBeCloseTo(10, 0); // 10 m to each wing
  });

  it('keeps a closed courtyard as a hole', () => {
    const r = mesh([[0, 0, 40, 10], [0, 30, 40, 40], [0, 10, 10, 30], [30, 10, 40, 30]]);
    expect(r).toHaveLength(2);
    expect(r.map(signedArea).sort((a, b) => a - b)[0]).toBeLessThan(0); // hole ring is clockwise
    expect(pointInRegion([20, 20], r)).toBe(false);
    expect(pointInRegion([5, 20], r)).toBe(true);
  });

  it('lets crane candidates use the courtyard of a U-shaped building', () => {
    const s = { ...defaultSite().settings, craneBaseSize: 4, craneClearance: 1 };
    const zone: Shape = { id: 'z', layer: 'craneZone', points: [[0, 0], [40, 0], [40, 40], [0, 40]], props: { gridSpacing: 2 } };
    const u = mesh([[0, 0, 40, 10], [0, 10, 10, 40], [30, 10, 40, 40]]);
    const pts = craneCandidates([zone], [u], s).points;
    expect(pts.some(([x, y]) => x > 10 && x < 30 && y > 10)).toBe(true);
    const box = [[[0, 0], [40, 0], [40, 40], [0, 40]]] as [number, number][][];
    expect(craneCandidates([zone], [box], s).points).toHaveLength(0); // the old bounding-box behaviour
  });
});
