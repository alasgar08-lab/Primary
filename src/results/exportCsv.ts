// CSV export (spec item 21): every table of the Results page in one zip, UTF-8 with BOM.
import { toCsv, zip, type Cell } from '../export/csv';
import { clock } from '../engine/model';
import { makeTimeline } from '../engine/timeline';
import { toSurvey } from '../site/georef';
import type { Project } from '../project/schema';
import { ALL_OBJ, feasibleRows, type Analysis } from './analyze';
import type { Georef } from '../site/types';
import type { Decoded } from './session';
import { setoutCsv, setoutRows } from './setout';

const OBJ_H = ['time_min', 'cost_THB', 'carbon_kgCO2e', 'congestion_min'];

export function solutionCsvs(d: Decoded, project: Project): { name: string; data: string }[] {
  const { prob, plan, res } = d, log = project.logistics;
  const at = (m: number) => { if (!Number.isFinite(m)) return ['', '']; const c = clock(m, log); return [c.day, c.hhmm]; };
  const name = (id: number) => prob.byId.get(id)?.name ?? `#${id}`;
  const geo = project.site.georef;
  const files: { name: string; data: string }[] = [];
  files.push({ name: 'solution_kpi.csv', data: toCsv(['item', 'value', 'unit'], [
    ['label', d.label, ''], ['makespan', res.makespan, 'min'], ['working_hours_per_day', prob.dayMin / 60, 'h'], ['workdays', res.makespan / prob.dayMin, 'day'],
    ['cost', res.objectives.cost, 'THB'], ['carbon', res.objectives.carbon, 'kgCO2e'], ['congestion', res.objectives.congestion, 'min'],
    ...Object.entries(res.costBreakdown).map(([k, v]) => [`cost_${k}`, v, 'THB'] as Cell[]),
    ['trips', res.trips.length, ''], ['violations', res.violations.length, ''],
  ]) });
  files.push({ name: 'cranes.csv', data: toCsv(['crane', 'type', 'x', 'y', 'easting', 'northing', 'lifts', 'busy_min', 'utilisation', 'fixed_THB', 'variable_THB', 'conflict_wait_min'],
    res.cranes.map((c) => { const q = geo.source !== 'none' ? toSurvey(geo, c.pos) : [null, null]; return [c.name, c.typeName, c.pos[0], c.pos[1], q[0], q[1], c.ops, c.busyMin, c.utilisation, c.fixedTHB, c.variableTHB, c.conflictWaitMin]; })) });
  files.push({ name: 'crane_ops.csv', data: toCsv(['op', 'kind', 'element_id', 'element', 'crane', 'trip', 'start_min', 'end_min', 'start_day', 'start_time', 'end_day', 'end_time', 'empty_min', 'rig_min', 'loaded_min', 'place_min', 'conflict_wait_min', 'pick_radius_m', 'drop_radius_m'],
    res.ops.map((o) => [o.id, o.kind, o.liftId, name(o.liftId), plan.cranes[o.crane]?.name, o.tripId, o.start, o.end, ...at(o.start), ...at(o.end), o.empty, o.rig, o.loaded, o.place, o.conflictWait, o.pickRadius, o.dropRadius])) });
  files.push({ name: 'trips.csv', data: toCsv(['trip', 'route', 'truck', 'bay', 'elements', 'want_gate_min', 'gate_in_min', 'at_bay_min', 'first_lift_min', 'gate_out_min', 'gate_in_day', 'gate_in_time', 'gate_out_day', 'gate_out_time', 'gate_wait_min', 'queue_wait_min', 'bay_wait_min', 'lift_wait_min', 'drive_min', 'idle_min', 'litres', 'kgCO2e', 'cost_THB'],
    res.trips.map((t) => [t.id, t.route, t.truck + 1, prob.bays[t.bay]?.name, t.liftIds.map(name).join(' '), t.wantGate, t.gateIn, t.atBay, t.firstLift, t.gateOut, ...at(t.gateIn), ...at(t.gateOut), t.gateWait, t.queueWait ?? 0, t.bayWait, t.liftWait, t.driveMin, t.idleMin, t.litres, t.kgCO2e, t.costTHB])) });
  files.push({ name: 'setout_coordinates.csv', data: setoutCsv(setoutRows(prob, plan, res, geo)) });
  const inst = new Map(res.ops.filter((o) => o.kind === 'install').map((o) => [o.liftId, o]));
  files.push({ name: 'sequence.csv', data: toCsv(['order', 'element_id', 'element', 'ifc_type', 'floor', 'crane', 'route', 'trip', 'start_min', 'end_min', 'weight_t'],
    plan.order.map((id, i) => { const l = prob.byId.get(id)!, a = plan.assign.get(id), o = inst.get(id); return [i + 1, id, l.name, l.ifcType, l.floor + 1, a ? plan.cranes[a.crane]?.name : '', a?.route, o?.tripId, o?.start, o?.end, l.load]; })) });
  const tl = makeTimeline(prob, res), step = 15;
  const rows: Cell[][] = [];
  for (let t = 0; t <= tl.end + step; t += step) { const s = tl.at(Math.min(t, tl.end)); rows.push([s.t, ...at(s.t), s.installed, s.total, s.cost, s.carbon, s.congestion, s.trucksOnSite, s.yardStock, ...s.cranes.map((c) => c.phase)]); if (t >= tl.end) break; }
  files.push({ name: 'timeline_15min.csv', data: toCsv(['t_min', 'day', 'time', 'installed', 'total', 'cost_THB', 'carbon_kgCO2e', 'congestion_min', 'trucks_on_site', 'yard_stock', ...plan.cranes.map((c) => `${c.name}_state`)], rows) });
  if (res.violations.length) files.push({ name: 'violations.csv', data: toCsv(['code', 'element', 'trip', 'value', 'limit'], res.violations.map((v) => [v.code, v.liftId != null ? name(v.liftId) : '', v.tripId, v.value, v.limit])) });
  return files;
}

export function optimizationCsvs(a: Analysis, topsisScore: Map<string, number>, opts: { geo?: Georef; craneNames?: string[] } = {}): { name: string; data: string }[] {
  const objH = a.objectives.map((k) => OBJ_H[ALL_OBJ.indexOf(k)]);
  // Every distinct feasible result, also those whose plan was not kept, with each crane's base coordinates.
  const fr = feasibleRows(a);
  const nCr = Math.max(0, ...fr.map((r) => r.cranes.length));
  const geo = opts.geo && opts.geo.source !== 'none' ? opts.geo : null;
  const crName = (i: number) => (opts.craneNames?.[i] ?? `crane${i + 1}`).replace(/[^A-Za-z0-9_-]+/g, '_');
  const crH = Array.from({ length: nCr }, (_, i) => [`${crName(i)}_x`, `${crName(i)}_y`, ...(geo ? [`${crName(i)}_E`, `${crName(i)}_N`] : [])]).flat();
  const crCells = (cr: [number, number][]) => Array.from({ length: nCr }, (_, i) => { const p = cr[i]; if (!p) return geo ? [null, null, null, null] : [null, null]; const q = geo ? toSurvey(geo, p) : null; return [p[0], p[1], ...(q ? [q[0], q[1]] : [])]; }).flat();
  const files = [
    { name: 'runs.csv', data: toCsv(['algorithm', 'seed', 'evaluations', 'runtime_s', 'hypervolume', 'igd_plus', 'front_size', 'feasible_eval_pct'], a.runs.map((r) => [r.algo, r.seed, r.evals, r.ms / 1000, r.hv, r.igd, r.front, r.feasPct])) },
    { name: 'algorithms.csv', data: toCsv(['algorithm', 'runs', 'hv_mean', 'hv_sd', 'hv_ci95_lo', 'hv_ci95_hi', 'igd_plus_mean', 'front_mean', 'feasible_eval_pct', 'runtime_s_mean'], a.algos.map((x) => [x.algo, x.n, x.hvMean, x.hvSd, x.hvCI[0], x.hvCI[1], x.igdMean, x.front, x.feasPct, x.ms / 1000])) },
    { name: 'archive_all.csv', data: toCsv(['algorithm', 'seed', 'index', 'pooled_nondominated', ...OBJ_H, ...crH], a.pool.map((p) => [p.algo, p.seed, p.ai + 1, p.nd, ...ALL_OBJ.map((k) => p.all[k]), ...crCells(p.cranes ?? [])])) },
    { name: 'feasible_all.csv', data: toCsv(['pareto', 'plan_kept', 'algorithm', 'seed', 'index', ...OBJ_H, 'queued_on_site_max', ...crH], fr.map((r) => [r.nd, !!r.pp, r.pp?.algo ?? '', r.pp?.seed ?? '', r.pp ? r.pp.ai + 1 : '', ...ALL_OBJ.map((k) => r.all[k]), r.queueMax ?? '', ...crCells(r.cranes)])) },
    { name: 'pareto_front.csv', data: toCsv(['rank', 'topsis', 'algorithm', 'seed', 'index', ...objH, ...OBJ_H.filter((h) => !objH.includes(h))],
      a.nd.slice().sort((x, y) => (topsisScore.get(y.key) ?? 0) - (topsisScore.get(x.key) ?? 0)).map((p, i) => [i + 1, topsisScore.get(p.key), p.algo, p.seed, p.ai + 1, ...p.objectives, ...ALL_OBJ.filter((k) => !a.objectives.includes(k)).map((k) => p.all[k])])) },
    { name: 'convergence.csv', data: toCsv(['algorithm', 'evaluations', 'hv_mean', 'hv_min', 'hv_max'], a.convergence.flatMap((c) => c.pts.map((p, i) => [c.algo, p.x, p.y, c.band[i].lo, c.band[i].hi]))) },
    { name: 'correlation_spearman.csv', data: toCsv(['objective', ...ALL_OBJ], ALL_OBJ.map((k, i) => [k, ...a.corr.m[i]])) },
  ];
  if (a.baseline) files.push({ name: 'baseline.csv', data: toCsv(objH, [a.baseline]) });
  if (a.paired) files.push({ name: 'paired_vs_nsga2.csv', data: toCsv(['algorithm', 'pairs', 'mean_diff', 'ci95_lo', 'ci95_hi', 'wins', 'losses', 'ties', 'sign_p', 'holm_p'], a.paired.map((r) => [r.algo, r.n, r.mean, r.lo, r.hi, r.w, r.l, r.t, r.p, r.holm])) });
  return files;
}

export function buildZip(parts: { name: string; data: string }[]): Uint8Array {
  return zip(parts);
}
