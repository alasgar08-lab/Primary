import type { AlgoId } from '../engine/settings';

/** Fixed per-algorithm identity (validated categorical palette, light mode: all checks pass; charts stay off the app's red, which is kept for brand and alerts). */
export const ALGO_COLOR: Record<AlgoId, string> = { nsga2: '#0d9488', memetic: '#d97706', nsga3: '#2563eb', moead: '#db2777', mopso: '#65a30d', 'single-ga': '#7c3aed' };
/** Secondary encoding so identity never relies on colour alone. */
export const ALGO_SHAPE: Record<AlgoId, 'circle' | 'square' | 'triangle' | 'diamond' | 'down' | 'cross'> = { nsga2: 'circle', memetic: 'square', nsga3: 'triangle', moead: 'diamond', mopso: 'down', 'single-ga': 'cross' };

/** SVG path of a marker centred at (x, y) with radius r. */
export function markerPath(shape: (typeof ALGO_SHAPE)[AlgoId], x: number, y: number, r: number): string {
  const f = (n: number) => n.toFixed(1);
  switch (shape) {
    case 'square': return `M${f(x - r * 0.85)},${f(y - r * 0.85)}h${f(r * 1.7)}v${f(r * 1.7)}h${f(-r * 1.7)}Z`;
    case 'triangle': return `M${f(x)},${f(y - r)}L${f(x + r)},${f(y + r * 0.8)}L${f(x - r)},${f(y + r * 0.8)}Z`;
    case 'down': return `M${f(x)},${f(y + r)}L${f(x + r)},${f(y - r * 0.8)}L${f(x - r)},${f(y - r * 0.8)}Z`;
    case 'diamond': return `M${f(x)},${f(y - r)}L${f(x + r)},${f(y)}L${f(x)},${f(y + r)}L${f(x - r)},${f(y)}Z`;
    case 'cross': { const k = r * 0.35; return `M${f(x - k)},${f(y - r)}h${f(2 * k)}v${f(r - k)}h${f(r - k)}v${f(2 * k)}h${f(k - r)}v${f(r - k)}h${f(-2 * k)}v${f(k - r)}h${f(k - r)}v${f(-2 * k)}h${f(r - k)}Z`; }
    default: return `M${f(x - r)},${f(y)}a${f(r)},${f(r)} 0 1,0 ${f(2 * r)},0a${f(r)},${f(r)} 0 1,0 ${f(-2 * r)},0`;
  }
}

export const PHASE_COLOR = { idle: '#a1a1aa', empty: '#93c5fd', rig: '#fbbf24', loaded: '#7c3aed', place: '#16a34a' } as const;
