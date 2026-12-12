// Read-only mapping of a simulated plan to display time (Phase 6): what has happened by time t.
// Accrual convention (display only; terminal totals equal the plan's objectives):
//  crane fixed cost at t = 0; crane variable cost linear over [0, makespan];
//  trip charge at gate-in; trailer hours, fuel and carbon linear over the trip's on-site interval;
//  yard handling when the unload ends; congestion (waiting) linear from wanted gate time to first lift.
import type { LogisticsSettings } from '../cranes/types';
import type { Op, SimResult, TripResult } from './simulate';
import type { Problem } from './model';

interface Item { t0: number; t1: number; v: number }
const part = (it: Item, t: number) => (t >= it.t1 ? it.v : t <= it.t0 ? 0 : (it.v * (t - it.t0)) / (it.t1 - it.t0));
const sum = (xs: Item[], t: number) => xs.reduce((a, it) => a + part(it, t), 0);

export type Phase = 'idle' | 'empty' | 'rig' | 'loaded' | 'place';
export interface Snapshot {
  t: number;
  cost: number; carbon: number; congestion: number;
  installed: number; total: number;
  trucksOnSite: number; yardStock: number;
  /** Per crane: current phase and busy minutes so far. */
  cranes: { phase: Phase; op: Op | null; busy: number }[];
}

export interface Timeline {
  end: number;
  at(t: number): Snapshot;
  /** Series sampled at n+1 even steps over [0, end]. */
  series(n: number): Snapshot[];
}

export function phaseAt(o: Op, t: number): Phase {
  if (t < o.start || t >= o.end) return 'idle';
  const x = t - o.start;
  if (x < o.empty) return 'empty';
  if (x < o.empty + o.rig) return 'rig';
  if (x < o.empty + o.rig + o.loaded) return 'loaded';
  return 'place';
}

export function tripCosts(tr: TripResult, log: LogisticsSettings) {
  return { trip: log.tripCostTHB, hours: ((tr.gateOut - tr.gateIn) / 60) * log.trailerHourlyTHB, fuel: tr.litres * log.dieselTHBPerL };
}

export function makeTimeline(p: Problem, res: SimResult): Timeline {
  const L = p.log;
  const end = Math.max(res.makespan, ...res.trips.map((x) => x.gateOut).filter(Number.isFinite), 0);
  const cost: Item[] = [], carbon: Item[] = [], wait: Item[] = [];
  const fixed = res.costBreakdown.craneFixed;
  if (res.makespan > 0) cost.push({ t0: 0, t1: res.makespan, v: res.costBreakdown.craneVariable });
  for (const tr of res.trips) {
    const c = tripCosts(tr, L);
    const a = tr.gateIn, b = Math.max(tr.gateIn + 1e-6, tr.gateOut);
    cost.push({ t0: a, t1: a + 1e-6, v: c.trip }, { t0: a, t1: b, v: c.hours + c.fuel });
    carbon.push({ t0: a, t1: b, v: tr.kgCO2e });
    // Congestion accrues while the truck waits on site: from entering the gate to its first lift.
    const w = (tr.queueWait ?? 0) + tr.bayWait + tr.liftWait;
    const w1 = Number.isFinite(tr.firstLift) ? Math.max(tr.gateIn + 1e-6, tr.firstLift) : b;
    if (w > 0) wait.push({ t0: tr.gateIn, t1: w1, v: w });
  }
  for (const o of res.ops) if (o.kind === 'unload') cost.push({ t0: o.end, t1: o.end + 1e-6, v: L.yardHandlingTHB });

  const installs = res.ops.filter((o) => o.kind === 'install').map((o) => o.end).sort((a, b) => a - b);
  const yardIn = res.ops.filter((o) => o.kind === 'unload').map((o) => o.end);
  const unloaded = new Set(res.ops.filter((o) => o.kind === 'unload').map((o) => o.liftId));
  const yardOut = res.ops.filter((o) => o.kind === 'install' && unloaded.has(o.liftId)).map((o) => o.start + o.empty + o.rig);
  const byCrane = res.cranes.map((_, ci) => res.ops.filter((o) => o.crane === ci).sort((a, b) => a.start - b.start));
  const count = (xs: number[], t: number) => xs.reduce((a, x) => a + (x <= t ? 1 : 0), 0);

  const at = (t: number): Snapshot => ({
    t,
    cost: fixed + sum(cost, t), carbon: sum(carbon, t), congestion: sum(wait, t),
    installed: count(installs, t), total: p.lifts.length,
    trucksOnSite: res.trips.reduce((a, x) => a + (x.gateIn <= t && t < x.gateOut ? 1 : 0), 0),
    yardStock: count(yardIn, t) - count(yardOut, t),
    cranes: byCrane.map((ops) => {
      let busy = 0, cur: Op | null = null;
      for (const o of ops) {
        if (o.start >= t) break;
        busy += Math.min(t, o.end) - o.start;
        if (t < o.end) cur = o;
      }
      return { phase: cur ? phaseAt(cur, t) : 'idle', op: cur, busy };
    }),
  });
  return { end, at, series: (n) => Array.from({ length: n + 1 }, (_, i) => at((end * i) / n)) };
}
