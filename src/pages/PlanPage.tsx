import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../store';
import { NumField } from '../components/fields';
import { Icon } from '../components/Icon';
import { buildProblem, clock, type Problem } from '../engine/model';
import { baselinePlan, routeChoice, type Plan } from '../engine/plan';
import type { Direction, ObjectiveId, PlanSettings, RouteChoice } from '../engine/settings';
import { combinedScore, optimizeRoutes } from '../engine/routes';
import { simulate, type Op, type SimResult } from '../engine/simulate';
import { useCandidates } from '../site/derived';
import { toSurvey } from '../site/georef';
import { setoutCsv, setoutRows } from '../results/setout';
import { saveBytes } from '../export/csv';
import type { LogisticsSettings } from '../cranes/types';
import { formatDuration } from '../format';

const DIRS: { id: Direction; arrow: string }[] = [
  { id: 'xAsc', arrow: '→' }, { id: 'xDesc', arrow: '←' }, { id: 'yAsc', arrow: '↑' }, { id: 'yDesc', arrow: '↓' },
];
const money = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 0 });
const num = (n: number, d = 1) => n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });

export interface RouteInfo { objectives: ObjectiveId[]; start: number; best: number; viaYard: number; autoCount: number; evals: number; cancelled: boolean }
export interface Run { prob: Problem; plan: Plan; res: SimResult; ms: number; at: string; routes: RouteInfo | null }

/** Quick plan run: the user's settings + baseline heuristics; 'auto' routes searched for one objective;
 *  with "optimizer picks the direction", all four directions are tried and the best is kept. */
export function useQuickRun() {
  const { t } = useTranslation();
  const project = useApp((s) => s.project!);
  const update = useApp((s) => s.update);
  const cands = useCandidates();
  const ps = project.plan;
  const setPs = (mut: (p: PlanSettings) => PlanSettings) => update((p) => ({ ...p, plan: mut(p.plan) }));
  const [run, setRun] = useState<Run | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number; best: number } | null>(null);
  const stop = useRef(false);
  const autoCount = useMemo(() => project.elements.filter((e) => e.isPrecast && routeChoice(ps, e.expressId, e.ifcType) === 'auto').length, [project.elements, ps]);

  const go = async () => {
    setError(null);
    stop.current = false;
    try {
      const t0 = performance.now();
      const prob = buildProblem(project);
      if (!prob.lifts.length) throw new Error(t('plan.errNoPrecast'));
      if (!prob.bays.length) throw new Error(t('plan.errNoBay'));
      const pickDir = project.optimize.sequenceMode === 'direction';
      const dirs: Direction[] = pickDir ? DIRS.map((d) => d.id) : [ps.sequence.direction];
      // One overall score from the objectives chosen for the optimizer (relative to the first result, 100 = first).
      const objs = project.optimize.objectives.length ? project.optimize.objectives : (['time'] as ObjectiveId[]);
      let ref: SimResult['objectives'] | null = null;
      const score = (r: SimResult): [number, number] => combinedScore(r, objs, (ref ??= { ...r.objectives }));
      const better = (a: SimResult, b: SimResult) => { const x = score(a), y = score(b); return x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]); };
      let best: Run | null = null;
      for (const dir of dirs) {
        const psd: PlanSettings = pickDir ? { ...ps, sequence: { ...ps.sequence, mode: 'direction', direction: dir } } : ps;
        let plan = baselinePlan(prob, psd, cands.points);
        if (!plan.cranes.length) throw new Error(t('plan.errNoCrane'));
        let res: SimResult, routes: RouteInfo | null = null;
        if (autoCount > 0) {
          setProgress({ done: 0, total: 1, best: NaN });
          const r = await optimizeRoutes(prob, psd, cands.points, objs, { onProgress: (done, total, b) => setProgress({ done, total, best: b }), shouldStop: () => stop.current });
          plan = r.plan; res = r.result;
          routes = { objectives: objs, start: r.start, best: r.best, viaYard: r.viaYard, autoCount: r.autoCount, evals: r.evals, cancelled: r.cancelled };
        } else res = simulate(prob, plan);
        if (pickDir) plan = { ...plan, direction: dir };
        if (!best || better(res, best.res)) best = { prob, plan, res, ms: 0, at: '', routes };
        if (stop.current) break;
      }
      const b = best!;
      // Remember the route decision so later runs and the model page show it.
      if (b.routes) setPs((p) => ({ ...p, autoRoutes: Object.fromEntries([...b.plan.assign].filter(([id]) => routeChoice(p, id, b.prob.byId.get(id)!.ifcType) === 'auto').map(([id, a]) => [String(id), a.route])) }));
      setRun({ ...b, ms: performance.now() - t0, at: new Date().toLocaleTimeString() });
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); setRun(null); }
    finally { setProgress(null); }
  };
  return { run, error, progress, go, stop: () => { stop.current = true; }, autoCount };
}

/** Installation sequence: the user's direction or order, or left to the optimizer (direction only, or free order). */
export function SequenceCard() {
  const { t } = useTranslation();
  const project = useApp((s) => s.project!);
  const update = useApp((s) => s.update);
  const ps = project.plan, om = project.optimize.sequenceMode;
  const setPs = (mut: (p: PlanSettings) => PlanSettings) => update((p) => ({ ...p, plan: mut(p.plan) }));
  type Mode = 'userDir' | 'manual' | 'optDir' | 'optFree';
  const mode: Mode = om === 'direction' ? 'optDir' : om === 'optimize' ? 'optFree' : ps.sequence.mode === 'manual' ? 'manual' : 'userDir';
  const setMode = (m: Mode) => update((p) => ({
    ...p,
    optimize: { ...p.optimize, sequenceMode: m === 'optDir' ? 'direction' : m === 'optFree' ? 'optimize' : 'user' },
    plan: m === 'userDir' || m === 'manual' ? { ...p.plan, sequence: { ...p.plan.sequence, mode: m === 'manual' ? 'manual' : 'direction' } } : p.plan,
  }));
  return (
    <section className="card">
      <h2>{t('plan.sequence')}</h2>
      <div className="seq-modes">
        {(['userDir', 'manual', 'optDir', 'optFree'] as const).map((m) => (
          <label key={m} className={'seq-mode' + (mode === m ? ' on' : '')}>
            <input type="radio" name="seqmode" checked={mode === m} onChange={() => setMode(m)} />
            <span><b>{t(`plan.seqMode.${m}`)}</b><small>{t(`plan.seqModeHint.${m}`)}</small></span>
          </label>
        ))}
      </div>
      {mode !== 'optDir' && (
        <>
          <p className="small muted">{mode === 'optFree' ? t('plan.dirStartHint') : t('plan.dirHint')}</p>
          <div className="dir-pick">
            {DIRS.map((d) => (
              <button key={d.id} className={'dir' + (ps.sequence.direction === d.id ? ' on' : '')} onClick={() => setPs((p) => ({ ...p, sequence: { ...p.sequence, direction: d.id } }))} title={t(`plan.dir.${d.id}`)}>
                <b>{d.arrow}</b><span>{t(`plan.dir.${d.id}`)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="form-grid two">
        <NumField label={t('plan.band')} unit="m" value={ps.sequence.bandWidth} min={0.5} step={0.5} onChange={(v) => v != null && setPs((p) => ({ ...p, sequence: { ...p.sequence, bandWidth: v } }))} title={t('plan.bandHint')} />
        <label className="toggle sm stage-toggle"><input type="checkbox" checked={ps.sequence.stageFirst} onChange={(e) => setPs((p) => ({ ...p, sequence: { ...p.sequence, stageFirst: e.target.checked } }))} />{t('plan.stageFirst')}</label>
      </div>
      <p className="small muted">{mode === 'manual' ? t('plan.manualHint') : t('plan.supportsHint')}</p>
    </section>
  );
}

/** Routes per IFC type (per element on the Model page): direct, via the yard, or decided by the optimizer. */
export function RoutesCard() {
  const { t } = useTranslation();
  const project = useApp((s) => s.project!);
  const update = useApp((s) => s.update);
  const setPage = useApp((s) => s.setPage);
  const ps = project.plan;
  const setPs = (mut: (p: PlanSettings) => PlanSettings) => update((p) => ({ ...p, plan: mut(p.plan) }));
  const types = useMemo(() => [...new Set(project.elements.filter((e) => e.isPrecast).map((e) => e.ifcType))].sort(), [project.elements]);
  const counts = useMemo(() => {
    const c: Record<RouteChoice, number> = { direct: 0, yard: 0, auto: 0 };
    for (const e of project.elements) if (e.isPrecast) c[routeChoice(ps, e.expressId, e.ifcType)]++;
    return c;
  }, [project.elements, ps]);
  const elementOverrides = Object.keys(ps.routeByElement).length;
  return (
    <section className="card">
      <h2>{t('plan.routes')}</h2>
      <p className="small muted">{t('plan.routesHint2')} <button className="link-btn" onClick={() => setPage('model')}>{t('plan.routesOnModel')}</button></p>
      <table className="tbl compact">
        <tbody>
          {types.map((ty) => (
            <tr key={ty}>
              <td className="mono">{ty}</td>
              <td className="num">
                <div className="seg sm">
                  {(['direct', 'yard', 'auto'] as RouteChoice[]).map((r) => (
                    <button key={r} className={(ps.routeByType[ty] ?? 'direct') === r ? 'on' : ''} onClick={() => setPs((p) => ({ ...p, routeByType: { ...p.routeByType, [ty]: r } }))}>{t(`plan.route.${r}`)}</button>
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small">{t('plan.routeCounts', { d: counts.direct, y: counts.yard, a: counts.auto })}</p>
      {elementOverrides > 0 && <p className="small">{t('plan.elementOverrides', { n: elementOverrides })} <button className="link-btn" onClick={() => setPs((p) => ({ ...p, routeByElement: {} }))}>{t('plan.clearOverrides')}</button></p>}
      <p className="small muted">{t('plan.routeObjectiveHint2', { objs: project.optimize.objectives.map((o) => t(`plan.kpi.${o}`)).join(' + ') })}</p>
      <NumField label={t('plan.yardLead')} unit={t('common.unit.min')} value={ps.yardLeadMin} min={0} step={15} onChange={(v) => v != null && setPs((p) => ({ ...p, yardLeadMin: v }))} title={t('plan.yardLeadHint')} />
    </section>
  );
}

/** Coordinates to set out on site: crane bases, trailer bays, gates and yards (local X, Y and survey E, N). */
function SetoutTable({ run }: { run: Run }) {
  const { t } = useTranslation();
  const project = useApp((s) => s.project!);
  const dir = useApp((s) => s.dir);
  const georef = project.site.georef;
  const rows = useMemo(() => setoutRows(run.prob, run.plan, run.res, georef), [run, georef]);
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const save = async () => {
    const name = `setout-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv`;
    const saved = await saveBytes(name, new TextEncoder().encode(setoutCsv(rows)), 'text/csv', dir);
    setMsg(t('res.savedTo', { f: saved ?? name }));
  };
  return (
    <div className="setout">
      <div className="btn-row">
        <button className="btn sm" onClick={() => setOpen(!open)}><Icon name="pin" />{t('plan.setout')} ({rows.length})</button>
        <button className="btn sm" onClick={() => void save()}><Icon name="export" />{t('plan.setoutCsv')}</button>
        {msg && <span className="small muted">{msg}</span>}
      </div>
      {open && (
        <div className="tbl-scroll">
          <table className="tbl compact">
            <thead><tr><th>{t('plan.setoutKind')}</th><th>{t('model.name')}</th><th className="num">X</th><th className="num">Y</th>{georef.source !== 'none' && <><th className="num">E</th><th className="num">N</th></>}<th>{t('plan.setoutNote')}</th><th className="num">{t('plan.setoutUses')}</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className={r.uses || r.kind === 'yard' ? '' : 'muted'}>
                  <td>{t(`plan.setoutK.${r.kind}`)}</td><td><b>{r.name}</b></td>
                  <td className="num mono">{r.x.toFixed(3)}</td><td className="num mono">{r.y.toFixed(3)}</td>
                  {georef.source !== 'none' && <><td className="num mono">{r.e?.toFixed(3)}</td><td className="num mono">{r.n?.toFixed(3)}</td></>}
                  <td className="small">{r.note}</td><td className="num">{r.kind === 'yard' ? '' : r.uses}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function Results({ run, log }: { run: Run; log: LogisticsSettings }) {
  const { t } = useTranslation();
  const project = useApp((s) => s.project!);
  const update = useApp((s) => s.update);
  const { res, plan, prob } = run;
  const at = (m: number) => { const c = clock(m, log); return `D${c.day} ${c.hhmm}`; };
  const name = (id: number) => prob.byId.get(id)?.name ?? `#${id}`;
  const days = res.makespan / prob.dayMin;
  const georef = project.site.georef;
  const [tab, setTab] = useState<'gantt' | 'trips' | 'sequence'>('gantt');
  const installOf = useMemo(() => new Map(res.ops.filter((o) => o.kind === 'install').map((o) => [o.liftId, o])), [res]);
  const manual = project.plan.sequence.mode === 'manual';

  return (
    <>
      <div className="kpis">
        <div className="kpi"><span>{t('plan.kpi.time')}</span><b>{formatDuration(t, res.makespan, prob.dayMin)}</b><small>{t('plan.finishAt', { at: at(res.makespan) })} · {num(days, 2)} {t('plan.workdays')} ({num(prob.dayMin / 60)} {t('log.hPerDay')}) · {money(res.makespan)} {t('common.unit.min')}</small></div>
        <div className="kpi"><span>{t('plan.kpi.cost')}</span><b>{money(res.objectives.cost)}</b><small>THB</small></div>
        <div className="kpi"><span>{t('plan.kpi.carbon')}</span><b>{num(res.objectives.carbon)}</b><small>kgCO₂e · {res.trips.length} {t('log.trips')}</small></div>
        <div className="kpi"><span>{t('plan.kpi.congestion')}</span><b>{num(res.objectives.congestion)}</b><small>{t('plan.kpi.congestionUnit')}</small></div>
      </div>

      {plan.direction && <div className="banner info"><Icon name="optimize" />{t('plan.dirPicked', { d: `${DIRS.find((x) => x.id === plan.direction)?.arrow ?? ''} ${t(`plan.dir.${plan.direction}`)}` })}</div>}
      {run.routes && (
        <div className="banner info"><Icon name="optimize" />
          {t(run.routes.cancelled ? 'plan.routeDoneCancelled' : 'plan.routeDone', { yard: run.routes.viaYard, n: run.routes.autoCount, obj: run.routes.objectives.map((o) => t(`plan.kpi.${o}`)).join(' + '), a: run.routes.start.toFixed(1), b: run.routes.best.toFixed(1), evals: run.routes.evals })}
        </div>
      )}
      {res.violations.length > 0 ? (
        <section className="card viol-card">
          <h2><Icon name="alert" />{t('plan.violations', { n: res.violations.length })}</h2>
          <ul className="issues">
            {res.violations.slice(0, 30).map((v, i) => <li key={i} className="error">{t(`plan.v.${v.code}`, { name: v.liftId != null ? name(v.liftId) : v.tripId ?? '', value: v.value?.toFixed(2), limit: v.limit?.toFixed(2) })}</li>)}
            {res.violations.length > 30 && <li className="muted">+{res.violations.length - 30}</li>}
          </ul>
        </section>
      ) : <div className="banner ok"><Icon name="check" />{t('plan.feasible')}</div>}

      <section className="card">
        <h2>{t('plan.cranes')}</h2>
        <table className="tbl compact">
          <thead><tr><th>{t('model.name')}</th><th>{t('cranes.type')}</th><th className="num">X, Y</th>{georef.source !== 'none' && <th className="num">E, N</th>}<th className="num">{t('plan.lifts')}</th><th className="num">{t('plan.util')}</th><th className="num">{t('plan.conflictWait')}</th><th>{t('plan.source')}</th></tr></thead>
          <tbody>
            {res.cranes.map((c, i) => {
              const q = toSurvey(georef, c.pos);
              return (
                <tr key={i}>
                  <td><b>{c.name}</b></td><td className="small"><span className="ellipsis wide">{c.typeName}</span></td>
                  <td className="num mono">{num(c.pos[0])}, {num(c.pos[1])}</td>
                  {georef.source !== 'none' && <td className="num mono">{num(q[0], 2)}, {num(q[1], 2)}</td>}
                  <td className="num">{c.ops}</td><td className="num">{num(c.utilisation * 100, 0)}%</td><td className="num">{num(c.conflictWaitMin)} {t('common.unit.min')}</td>
                  <td><span className={'tag ' + (plan.craneSource[i] === 'user' ? 'manual' : '')}>{t(`plan.src.${plan.craneSource[i]}`)}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <SetoutTable run={run} />
        <p className="small muted">{t('plan.costLine', { fixed: money(res.costBreakdown.craneFixed), variable: money(res.costBreakdown.craneVariable), trips: money(res.costBreakdown.truckTrips), hours: money(res.costBreakdown.truckHours), fuel: money(res.costBreakdown.fuel), yard: money(res.costBreakdown.yardHandling) })}</p>
      </section>

      <section className="card">
        <div className="slot-head">
          <div className="seg">
            <button className={tab === 'gantt' ? 'on' : ''} onClick={() => setTab('gantt')}>{t('plan.tab.gantt')}</button>
            <button className={tab === 'trips' ? 'on' : ''} onClick={() => setTab('trips')}>{t('plan.tab.trips')} ({res.trips.length})</button>
            <button className={tab === 'sequence' ? 'on' : ''} onClick={() => setTab('sequence')}>{t('plan.tab.sequence')} ({plan.order.length})</button>
          </div>
        </div>
        {tab === 'gantt' && <Gantt run={run} at={at} />}
        {tab === 'trips' && (
          <div className="tbl-scroll tall">
            <table className="tbl compact">
              <thead><tr><th>{t('plan.trip')}</th><th className="num">{t('plan.truck')}</th><th>{t('plan.bay')}</th><th>{t('plan.items')}</th><th>{t('plan.gateIn')}</th><th>{t('plan.atBay')}</th><th>{t('plan.firstLift')}</th><th>{t('plan.gateOut')}</th><th className="num">{t('plan.waits')}</th><th className="num">{t('plan.onSiteShort')}</th><th className="num">L</th><th className="num">kgCO₂e</th></tr></thead>
              <tbody>
                {res.trips.map((tr) => (
                  <tr key={tr.id}>
                    <td>{tr.id} {tr.route === 'yard' && <span className="tag">{t('plan.route.yard')}</span>}</td><td className="num">{tr.truck + 1}</td><td>{prob.bays[tr.bay]?.name}</td>
                    <td className="small"><span className="ellipsis wide" title={tr.liftIds.map(name).join(', ')}>{tr.liftIds.map(name).join(', ')}</span></td>
                    <td className="mono">{at(tr.gateIn)}</td><td className="mono">{at(tr.atBay)}</td><td className="mono">{at(tr.firstLift)}</td><td className="mono">{at(tr.gateOut)}</td>
                    <td className="num" title={t('plan.waitsHint')}>{num(tr.gateWait)} / {num(tr.queueWait ?? 0)} / {num(tr.bayWait)} / {num(tr.liftWait)}</td>
                    <td className="num">{formatDuration(t, tr.gateOut - tr.gateIn, prob.dayMin)}</td><td className="num">{num(tr.litres, 2)}</td><td className="num">{num(tr.kgCO2e, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {tab === 'sequence' && (
          <div className="tbl-scroll tall">
            <table className="tbl compact">
              <thead><tr><th className="num">#</th>{manual && <th className="num">{t('plan.priority')}</th>}<th>{t('model.name')}</th><th>{t('model.storey')}</th><th>{t('cranes.type')}</th><th>{t('plan.routes')}</th><th>{t('plan.trip')}</th><th>{t('plan.start')}</th><th>{t('plan.end')}</th><th className="num">{t('plan.duration')}</th></tr></thead>
              <tbody>
                {plan.order.map((id, i) => {
                  const o = installOf.get(id), a = plan.assign.get(id), l = prob.byId.get(id)!;
                  return (
                    <tr key={id} className={o ? '' : 'bad-row'}>
                      <td className="num">{i + 1}</td>
                      {manual && <td className="num"><input className="cell" type="number" defaultValue={project.plan.sequence.manualOrder[String(id)] ?? ''} placeholder="—"
                        onBlur={(e) => { const v = e.target.value; update((p) => { const mo = { ...p.plan.sequence.manualOrder }; if (v === '') delete mo[String(id)]; else mo[String(id)] = Number(v); return { ...p, plan: { ...p.plan, sequence: { ...p.plan.sequence, manualOrder: mo } } }; }); }} /></td>}
                      <td>{l.name}</td><td className="muted">F{l.floor + 1}</td><td>{a ? plan.cranes[a.crane].name : '—'}</td>
                      <td>{a ? t(`plan.route.${a.route}`) : '—'}{routeChoice(project.plan, id, l.ifcType) === 'auto' && <span className="tag" title={t('plan.autoTag')}>opt</span>}</td><td>{o?.tripId ?? '—'}</td>
                      <td className="mono">{o ? at(o.start) : '—'}</td><td className="mono">{o ? at(o.end) : '—'}</td><td className="num">{o ? formatDuration(t, o.end - o.start, prob.dayMin) : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

/** Crane usage bars (spec item 13): rows per crane and per truck, coloured by phase. */
function Gantt({ run, at }: { run: Run; at: (m: number) => string }) {
  const { t } = useTranslation();
  const { res, plan, prob } = run;
  const [hover, setHover] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const end = Math.max(res.makespan, ...res.trips.map((x) => x.gateOut), 1);
  if (!Number.isFinite(end)) return <div className="banner warn"><Icon name="alert" />{t('plan.notFinite')}</div>;
  const W = Math.max(900, 900 * zoom), rowH = 26, labelW = 70, top = 26;
  const trucks = Math.max(0, ...res.trips.map((x) => x.truck + 1));
  const rows = plan.cranes.length + trucks;
  const H = top + rows * rowH + 10;
  const x = (m: number) => labelW + (m / end) * (W - labelW - 10);
  const dayTicks = Array.from({ length: Math.floor(end / prob.dayMin) + 1 }, (_, i) => i * prob.dayMin);
  const name = (id: number) => prob.byId.get(id)?.name ?? `#${id}`;
  const seg = (o: Op) => {
    const s1 = o.start + o.empty, s2 = s1 + o.rig, s3 = s2 + o.loaded;
    return [[o.start, s1, 'empty'], [s1, s2, 'rig'], [s2, s3, 'loaded'], [s3, o.end, 'place']] as [number, number, string][];
  };
  return (
    <div className="gantt-wrap">
      <div className="btn-row">
        <span className="legend"><i className="ph-empty" />{t('plan.ph.empty')}<i className="ph-rig" />{t('plan.ph.rig')}<i className="ph-loaded" />{t('plan.ph.loaded')}<i className="ph-place" />{t('plan.ph.place')}<i className="ph-wait" />{t('plan.ph.wait')}<i className="ph-site" />{t('plan.ph.site')}</span>
        <span className="spacer" />
        <button className="btn sm" onClick={() => setZoom((z) => Math.max(1, z / 2))}>−</button>
        <button className="btn sm" onClick={() => setZoom((z) => Math.min(32, z * 2))}>+</button>
      </div>
      <div className="gantt-scroll">
        <svg width={W} height={H} className="gantt">
          {dayTicks.map((d, i) => <g key={d}><path d={`M${x(d)},${top - 6}V${H}`} className="day" /><text x={x(d) + 3} y={12}>D{i + 1}</text></g>)}
          {plan.cranes.map((c, ci) => (
            <g key={'c' + ci} transform={`translate(0,${top + ci * rowH})`}>
              <text x={4} y={rowH / 2 + 4} className="lbl">{c.name}</text>
              {res.ops.filter((o) => o.crane === ci).map((o) => (
                <g key={o.id} onMouseEnter={() => setHover(o.kind === 'park' ? `${c.name} · ${t('plan.park')} · ${at(o.start)}–${at(o.end)}` : `${c.name} · ${o.kind === 'unload' ? t('plan.unload') : t('plan.install')} ${name(o.liftId)} · ${at(o.start)}–${at(o.end)} · ${o.tripId}`)} onMouseLeave={() => setHover(null)}>
                  {o.conflictWait > 0 && <rect x={x(o.start - o.conflictWait)} y={rowH / 2 - 2} width={Math.max(0.5, x(o.start) - x(o.start - o.conflictWait))} height={4} className="ph-wait" />}
                  {seg(o).map(([a, b, k]) => <rect key={k} x={x(a)} y={4} width={Math.max(0.6, x(b) - x(a))} height={rowH - 8} className={'ph-' + k} />)}
                </g>
              ))}
            </g>
          ))}
          {Array.from({ length: trucks }, (_, k) => (
            <g key={'t' + k} transform={`translate(0,${top + (plan.cranes.length + k) * rowH})`}>
              <text x={4} y={rowH / 2 + 4} className="lbl">🚚 {k + 1}</text>
              {res.trips.filter((tr) => tr.truck === k).map((tr) => (
                <g key={tr.id} onMouseEnter={() => setHover(`${tr.id} · ${t('plan.gateIn')} ${at(tr.gateIn)} · ${t('plan.gateOut')} ${at(tr.gateOut)} · ${tr.liftIds.map(name).join(', ')}`)} onMouseLeave={() => setHover(null)}>
                  {tr.gateWait > 0 && <rect x={x(tr.wantGate)} y={rowH / 2 - 2} width={Math.max(0.5, x(tr.gateIn) - x(tr.wantGate))} height={4} className="ph-wait" />}
                  <rect x={x(tr.gateIn)} y={6} width={Math.max(0.6, x(tr.gateOut) - x(tr.gateIn))} height={rowH - 12} className="ph-site" />
                </g>
              ))}
            </g>
          ))}
        </svg>
      </div>
      <p className="small muted gantt-hover">{hover ?? t('plan.hoverHint')}</p>
    </div>
  );
}
