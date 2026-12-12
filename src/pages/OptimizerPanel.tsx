import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../store';
import { NumField } from '../components/fields';
import { Icon } from '../components/Icon';
import { buildProblem, clock } from '../engine/model';
import { MULTI_ALGOS, pointsOf, type OptimizeSettings, type RunOutput } from '../engine/optimize';
import type { ObjectiveId } from '../engine/settings';
import { radiusTable } from '../engine/gpu';
import { defaultThreads, runPool, runSpecs } from '../engine/pool';
import { bounds, hypervolume, mean, nondominated, normalize, sd } from '../engine/metrics';
import { detectHardware, type HardwareInfo } from '../hw';
import { useCandidates } from '../site/derived';
import { fmtElapsed, formatDuration } from '../format';
import { Results, type Run } from './PlanPage';
import { ALGO_COLOR } from '../results/colors';
import { decodePick, saveRunFile, useOpt, type Session } from '../results/session';
import { parseSeeds } from '../engine/seeds';

const OBJ: ObjectiveId[] = ['time', 'cost', 'carbon', 'congestion'];

export { useOpt };

/** Optimizer runs (worker pool) for the current project; results go to the shared session. */
export function useOptimizerRun() {
  const { t } = useTranslation();
  const project = useApp((s) => s.project!);
  const dir = useApp((s) => s.dir);
  const cands = useCandidates();
  const o = project.optimize;
  const handle = useOpt((s) => s.handle);
  const [error, setError] = useState<string | null>(null);
  const specs = runSpecs(o);
  const threads = Math.max(1, Math.min(specs.length, o.threads || defaultThreads()));

  const start = async () => {
    setError(null);
    try {
      const prob = buildProblem(project);
      if (!prob.lifts.length) throw new Error(t('plan.errNoPrecast'));
      if (!prob.bays.length) throw new Error(t('plan.errNoBay'));
      if (!o.objectives.length) throw new Error(t('opt.errNoObjective'));
      if (!specs.length) throw new Error(t('opt.errNoAlgo'));
      const { table, info } = await radiusTable(cands.points, pointsOf(prob), o.compute);
      const sess: Session = { settings: o, project, cands: cands.points, table, tableInfo: info, threads, started: performance.now(), finished: null, status: {}, errors: {}, outputs: [], savedAs: null };
      useOpt.getState().set({ session: sess, pick: null });
      const h = runPool(project, cands.points, o, table, info, (key, p, msg) => {
        useOpt.getState().patch((s) => ({ ...s, status: { ...s.status, [key]: p }, errors: msg ? { ...s.errors, [key]: msg } : s.errors }));
      });
      useOpt.getState().set({ handle: h });
      const outputs = await h.done;
      useOpt.getState().patch((s) => ({ ...s, outputs, finished: performance.now() }));
      useOpt.getState().set({ handle: null });
      const done = useOpt.getState().session;
      if (dir && done && outputs.length) {
        try { const f = await saveRunFile(dir, done); useOpt.getState().patch((x) => ({ ...x, savedAs: f })); } catch { /* saving is best-effort; results stay on screen */ }
      }
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); useOpt.getState().set({ handle: null }); }
  };
  return { start, cancel: () => handle?.cancel(), running: !!handle, error, specs, threads, ready: o.objectives.length > 0 && specs.length > 0 };
}

/** Optimizer settings: objectives, algorithms, budget, compute. (Sequence and routes have their own cards.) */
export function OptimizerCard({ threads, runs }: { threads: number; runs: number }) {
  const { t } = useTranslation();
  const project = useApp((s) => s.project!);
  const update = useApp((s) => s.update);
  const o = project.optimize;
  const setO = (p: Partial<OptimizeSettings>) => update((pr) => ({ ...pr, optimize: { ...pr.optimize, ...p } }));
  const [hw, setHw] = useState<HardwareInfo | null>(null);
  const [seedText, setSeedText] = useState(o.seeds.join(', '));
  useEffect(() => { void detectHardware().then(setHw); }, []);
  useEffect(() => { setSeedText(o.seeds.join(', ')); }, [o.seeds]);
  const evalsPerRun = o.populationSize * (o.generations + 1);
  const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
  return (
    <section className="card">
      <h2>{t('opt.title')}</h2>
      <h3 className="section-title">{t('opt.objectives')}</h3>
      <div className="chip-pick">
        {OBJ.map((k) => <label key={k} className={'pick' + (o.objectives.includes(k) ? ' on' : '')}><input type="checkbox" checked={o.objectives.includes(k)} onChange={() => setO({ objectives: OBJ.filter((x) => (x === k ? !o.objectives.includes(k) : o.objectives.includes(x))) })} />{t(`plan.kpi.${k}`)}</label>)}
      </div>
      <p className="small muted">{t('opt.objHint', { n: o.objectives.length })}</p>
      <h3 className="section-title">{t('opt.algorithms')}</h3>
      {o.objectives.length === 1 ? <p className="small">{t('opt.singleGA')}</p> : (
        <div className="algo-list">
          {MULTI_ALGOS.map((a) => (
            <label key={a} className="toggle sm"><input type="checkbox" checked={o.algorithms.includes(a)} onChange={() => setO({ algorithms: toggle(o.algorithms, a) })} />
              <i className="algo-dot" style={{ background: ALGO_COLOR[a] }} />{t(`opt.algo.${a}`)}{a === 'nsga3' && o.objectives.length >= 4 && <span className="tag">{t('opt.recommended')}</span>}</label>
          ))}
        </div>
      )}
      <div className="form-grid two">
        <NumField label={t('opt.population')} value={o.populationSize} min={4} max={500} step={2} onChange={(v) => v != null && setO({ populationSize: Math.round(v) })} />
        <NumField label={t('opt.generations')} value={o.generations} min={1} max={2000} step={5} onChange={(v) => v != null && setO({ generations: Math.round(v) })} />
        <label className="field field-span">
          <span>{t('opt.seeds')}</span>
          <input value={seedText} onChange={(e) => setSeedText(e.target.value)} onBlur={() => { const s = parseSeeds(seedText); if (s.length) setO({ seeds: s }); else setSeedText(o.seeds.join(', ')); }} placeholder="1-30" />
        </label>
      </div>
      <h3 className="section-title">{t('opt.compute')}</h3>
      <div className="seg full">
        <button className={o.compute === 'cpu' ? 'on' : ''} onClick={() => setO({ compute: 'cpu' })}><Icon name="cpu" />CPU</button>
        <button className={o.compute === 'gpu' ? 'on' : ''} onClick={() => setO({ compute: 'gpu' })} disabled={hw ? !hw.gpu.available : false}><Icon name="gpu" />GPU</button>
      </div>
      <p className="small muted">{hw ? t('opt.hw', { threads: hw.threads, gpu: hw.gpu.available ? hw.gpu.name : t('hw.noGpu') }) : '…'}</p>
      <NumField label={t('opt.threads')} value={o.threads || null} placeholder={String(defaultThreads())} min={1} max={64} step={1} allowEmpty onChange={(v) => setO({ threads: v == null ? 0 : Math.round(v) })} title={t('opt.threadsHint')} />
      <ThreadsBox cpu={hw?.threads ?? defaultThreads() + 1} threads={threads} runs={runs} algos={o.algorithms.length} seeds={o.seeds.length} />
      <p className="small muted">{t('opt.computeNote')}</p>
      <div className="budget small">{t('opt.budget', { runs, evals: evalsPerRun.toLocaleString(), total: (evalsPerRun * runs).toLocaleString(), threads })}</div>
    </section>
  );
}

export { SessionView };

function SessionView({ s }: { s: Session }) {
  const { t } = useTranslation();
  const specs = runSpecs(s.settings);
  const objs = s.settings.objectives;
  const outs = s.outputs;
  const baseline = outs[0]?.baseline;
  const pick = useOpt((x) => x.pick);
  const sel = pick && pick !== 'baseline' ? pick : null;
  const setSel = (p: { run: number; idx: number }) => useOpt.getState().set({ pick: p });
  const setPage = useApp((x) => x.setPage);
  const [axes, setAxes] = useState<[number, number]>([0, Math.min(1, objs.length - 1)]);
  const elapsed = ((s.finished ?? performance.now()) - s.started) / 1000;
  // Share of the whole session done: every run's evaluations over its budget, averaged over the runs.
  const overall = specs.length ? specs.reduce((a, sp) => { const st = s.status[sp.key]; return a + (st === 'done' ? 1 : typeof st === 'object' ? Math.min(1, st.evals / st.budget) : 0); }, 0) / specs.length : 0;
  const [, tick] = useState(0);
  useEffect(() => { if (s.finished) return; const h = setInterval(() => tick((x) => x + 1), 500); return () => clearInterval(h); }, [s.finished]);

  const stats = useMemo(() => {
    if (!outs.length) return null;
    const fronts = outs.map((r) => r.archive.filter((a) => a.feasible).map((a) => a.objectives));
    const b = bounds([...fronts, baseline ? [baseline.objectives] : []].filter((f) => f.length));
    const hv = fronts.map((f) => hypervolume(f.map((p) => normalize(p, b))));
    const union = nondominated(outs.flatMap((r, ri) => r.archive.filter((a) => a.feasible).map((a, ai) => ({ ri, ai, v: a.objectives }))), (x) => x.v)
      .sort((x, y) => x.v[0] - y.v[0]);
    const conv = outs.map((r) => r.history.map((h) => ({ x: h.evals, y: hypervolume(h.front.map((p) => normalize(p, b))) })));
    const byAlgo = [...new Set(outs.map((r) => r.algorithm))].map((a) => {
      const idx = outs.map((r, i) => (r.algorithm === a ? i : -1)).filter((i) => i >= 0);
      return { a, n: idx.length, hvMean: mean(idx.map((i) => hv[i])), hvSd: sd(idx.map((i) => hv[i])), msMean: mean(idx.map((i) => outs[i].ms)), front: mean(idx.map((i) => fronts[i].length)) };
    });
    return { b, hv, union, conv, byAlgo };
  }, [outs, baseline]);

  const fmt = (k: ObjectiveId, v: number, dayMin: number) => (k === 'time' ? formatDuration(t, v, dayMin) : k === 'cost' ? Math.round(v).toLocaleString() : v.toLocaleString(undefined, { maximumFractionDigits: 1 }));
  const prob = useMemo(() => buildProblem(s.project), [s.project]);
  const detail: Run | null = useMemo(() => {
    if (!sel) return null;
    const d = decodePick(s, sel, prob);
    return d ? { prob: d.prob, plan: d.plan, res: d.res, ms: d.ms, at: d.label, routes: null } : null;
  }, [sel, outs, prob, s]);

  return (
    <>
      <section className="card">
        <div className="slot-head">
          <h2 className="grow">{s.finished ? t('opt.done', { s: fmtElapsed(t, elapsed, true) }) : t('opt.running', { s: fmtElapsed(t, elapsed, false) })}</h2>
          <span className="chip strong">{t('opt.pct', { p: (overall * 100).toFixed(overall < 1 ? 1 : 0) })}</span>
          <span className="chip">{t('opt.threadsUsed', { n: s.threads })}</span>
          <span className="chip" title={s.tableInfo.note}>{s.tableInfo.used.toUpperCase()} · {t('opt.tableMs', { ms: s.tableInfo.ms.toFixed(1), n: s.tableInfo.size.toLocaleString() })}</span>
        </div>
        {s.tableInfo.note && <p className="small warn-text"><Icon name="alert" />{s.tableInfo.note}</p>}
        <div className="bar total"><i style={{ width: `${overall * 100}%` }} /></div>
        <div className="run-rows">
          {specs.map((sp) => {
            const st = s.status[sp.key];
            const pr = typeof st === 'object' ? st : null;
            const frac = st === 'done' ? 1 : pr ? pr.evals / pr.budget : 0;
            return (
              <div key={sp.key} className="run-row">
                <span className="mono small"><i className="algo-dot" style={{ background: ALGO_COLOR[sp.algorithm] }} />{t(`opt.algo.${sp.algorithm}`)} · seed {sp.seed}</span>
                <div className="bar"><i style={{ width: `${frac * 100}%` }} /></div>
                <span className="small muted">{st === 'done' ? '✓' : st === 'error' ? s.errors[sp.key] : st === 'queued' || !st ? t('opt.queued') : `${(frac * 100).toFixed(0)}% · ${pr!.evals}/${pr!.budget} · gen ${pr!.generation}`}</span>
              </div>
            );
          })}
        </div>
        {s.savedAs && <p className="small muted">{t('opt.saved', { f: s.savedAs })}</p>}
      </section>

      {stats && baseline && (
        <>
          <section className="card">
            <h2>{t('opt.compare')}</h2>
            <div className="tbl-scroll">
              <table className="tbl compact">
                <thead><tr><th>{t('opt.run1')}</th><th className="num">HV</th><th className="num">{t('opt.front')}</th>{objs.map((k) => <th key={k} className="num">{t('opt.bestOf', { k: t(`plan.kpi.${k}`) })}</th>)}<th className="num">{t('opt.time')}</th><th className="num">{t('opt.evals')}</th></tr></thead>
                <tbody>
                  <tr className="muted"><td>{t('opt.baseline')}</td><td /><td />{objs.map((k, j) => <td key={k} className="num">{fmt(k, baseline.objectives[j], prob.dayMin)}</td>)}<td /><td /></tr>
                  {outs.map((r, i) => {
                    const f = r.archive.filter((a) => a.feasible);
                    return (
                      <tr key={i}>
                        <td><i className="algo-dot" style={{ background: ALGO_COLOR[r.algorithm] }} />{t(`opt.algo.${r.algorithm}`)} · {r.seed}{r.cancelled && <span className="tag">{t('opt.stopped')}</span>}</td>
                        <td className="num"><b>{stats.hv[i].toFixed(3)}</b></td><td className="num">{f.length}</td>
                        {objs.map((k, j) => { const best = f.length ? Math.min(...f.map((a) => a.objectives[j])) : NaN; const gain = (1 - best / baseline.objectives[j]) * 100; return <td key={k} className="num">{Number.isFinite(best) ? fmt(k, best, prob.dayMin) : '—'} {Number.isFinite(gain) && gain > 0.05 && <small className="ok-text">−{gain.toFixed(1)}%</small>}</td>; })}
                        <td className="num">{(r.ms / 1000).toFixed(1)} s</td><td className="num">{r.evals.toLocaleString()}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {stats.byAlgo.some((x) => x.n > 1) && (
              <table className="tbl compact algo-sum">
                <thead><tr><th>{t('opt.algorithm')}</th><th className="num">{t('opt.seedsN')}</th><th className="num">HV {t('opt.meanSd')}</th><th className="num">{t('opt.front')}</th><th className="num">{t('opt.time')}</th></tr></thead>
                <tbody>{stats.byAlgo.sort((a, b) => b.hvMean - a.hvMean).map((x) => <tr key={x.a}><td><i className="algo-dot" style={{ background: ALGO_COLOR[x.a] }} />{t(`opt.algo.${x.a}`)}</td><td className="num">{x.n}</td><td className="num">{x.hvMean.toFixed(3)} ± {x.hvSd.toFixed(3)}</td><td className="num">{x.front.toFixed(1)}</td><td className="num">{(x.msMean / 1000).toFixed(1)} s</td></tr>)}</tbody>
              </table>
            )}
            <GainLegend />
            <p className="small muted">{t('opt.hvNote')}</p>
          </section>

          <div className="chart-row">
            <section className="card">
              <div className="slot-head">
                <h2 className="grow">{t('opt.pareto2d')}</h2>
                {objs.length > 1 && <>
                  <select className="sm-select" value={axes[0]} onChange={(e) => setAxes([Number(e.target.value), axes[1]])}>{objs.map((k, j) => <option key={k} value={j}>X: {t(`plan.kpi.${k}`)}</option>)}</select>
                  <select className="sm-select" value={axes[1]} onChange={(e) => setAxes([axes[0], Number(e.target.value)])}>{objs.map((k, j) => <option key={k} value={j}>Y: {t(`plan.kpi.${k}`)}</option>)}</select>
                </>}
              </div>
              <Scatter outs={outs} baseline={baseline.objectives} ax={axes} sel={sel} onPick={setSel} labels={[t(`plan.kpi.${objs[axes[0]]}`), t(`plan.kpi.${objs[axes[1]]}`)]} />
            </section>
            <section className="card">
              <h2>{t('opt.convergence')}</h2>
              <Convergence series={stats.conv} outs={outs} />
            </section>
          </div>

          <section className="card">
            <h2>{t('opt.pareto', { n: stats.union.length })}</h2>
            <div className="tbl-scroll tall">
              <table className="tbl compact">
                <thead><tr><th>#</th>{objs.map((k) => <th key={k} className="num">{t(`plan.kpi.${k}`)}</th>)}{OBJ.filter((k) => !objs.includes(k)).map((k) => <th key={k} className="num muted">{t(`plan.kpi.${k}`)}</th>)}<th>{t('opt.source')}</th></tr></thead>
                <tbody>
                  {stats.union.map((u, i) => {
                    const a = outs[u.ri].archive[u.ai];
                    const on = sel?.run === u.ri && sel.idx === u.ai;
                    return (
                      <tr key={i} className={'clickable' + (on ? ' sel' : '')} onClick={() => setSel({ run: u.ri, idx: u.ai })}>
                        <td>{i + 1}</td>
                        {objs.map((k, j) => { const gain = (1 - a.objectives[j] / baseline.objectives[j]) * 100; return <td key={k} className="num">{fmt(k, a.objectives[j], prob.dayMin)} {Math.abs(gain) >= 0.05 && <small className={gain > 0 ? 'ok-text' : 'warn-text'}>{gain > 0 ? '−' : '+'}{Math.abs(gain).toFixed(1)}%</small>}</td>; })}
                        {OBJ.filter((k) => !objs.includes(k)).map((k) => <td key={k} className="num muted">{fmt(k, a.all[k], prob.dayMin)}</td>)}
                        <td className="small"><i className="algo-dot" style={{ background: ALGO_COLOR[outs[u.ri].algorithm] }} />{t(`opt.algo.${outs[u.ri].algorithm}`)} · {outs[u.ri].seed}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <GainLegend />
            <p className="small muted">{t('opt.pickHint')}</p>
          </section>

          {detail && (
            <section className="detail">
              <div className="slot-head">
                <h2 className="detail-title grow">{t('opt.detail', { src: detail.at })} · <span className="muted small">{t('opt.decodedIn', { ms: detail.ms.toFixed(0), at: clock(detail.res.makespan, s.project.logistics).hhmm })}</span></h2>
                <button className="btn sm" onClick={() => setPage('results')}><Icon name="results" />{t('res.open')}</button>
                <button className="btn sm primary" onClick={() => { useOpt.getState().set({ sim: { prob: detail.prob, plan: detail.plan, res: detail.res, ms: detail.ms, label: detail.at } }); setPage('simulation'); }}><Icon name="play" />{t('sim.open')}</button>
              </div>
              <Results run={detail} log={s.project.logistics} />
            </section>
          )}
        </>
      )}
    </>
  );
}

function Scatter({ outs, baseline, ax, sel, onPick, labels }: { outs: RunOutput[]; baseline: number[]; ax: [number, number]; sel: { run: number; idx: number } | null; onPick(s: { run: number; idx: number }): void; labels: [string, string] }) {
  const W = 460, H = 300, P = { l: 56, r: 12, t: 12, b: 36 };
  const pts = outs.flatMap((r, ri) => r.archive.filter((a) => a.feasible).map((a) => ({ ri, ai: r.archive.indexOf(a), x: a.objectives[ax[0]], y: a.objectives[ax[1]], c: ALGO_COLOR[r.algorithm] })));
  const xs = [...pts.map((p) => p.x), baseline[ax[0]]], ys = [...pts.map((p) => p.y), baseline[ax[1]]];
  const [x0, x1] = pad(Math.min(...xs), Math.max(...xs)), [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
  const X = (v: number) => P.l + ((v - x0) / (x1 - x0 || 1)) * (W - P.l - P.r), Y = (v: number) => H - P.b - ((v - y0) / (y1 - y0 || 1)) * (H - P.t - P.b);
  const ticks = (a: number, b: number) => Array.from({ length: 5 }, (_, i) => a + ((b - a) * i) / 4);
  const short = (v: number) => (Math.abs(v) >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : Math.abs(v) >= 1e4 ? `${(v / 1e3).toFixed(0)}k` : v.toFixed(0));
  return (
    <svg className="scatter" viewBox={`0 0 ${W} ${H}`}>
      {ticks(y0, y1).map((v, i) => <g key={'y' + i}><path d={`M${P.l},${Y(v)}H${W - P.r}`} className="gl" /><text x={P.l - 4} y={Y(v) + 3} textAnchor="end">{short(v)}</text></g>)}
      {ticks(x0, x1).map((v, i) => <text key={'x' + i} x={X(v)} y={H - P.b + 14} textAnchor="middle">{short(v)}</text>)}
      <text x={(W + P.l) / 2} y={H - 4} textAnchor="middle" className="axl">{labels[0]}</text>
      <text x={12} y={(H - P.b) / 2} textAnchor="middle" className="axl" transform={`rotate(-90 12 ${(H - P.b) / 2})`}>{labels[1]}</text>
      <g className="base"><path d={`M${X(baseline[ax[0]]) - 6},${Y(baseline[ax[1]]) - 6}l12,12m0,-12l-12,12`} /><text x={X(baseline[ax[0]]) + 8} y={Y(baseline[ax[1]]) - 6}>baseline</text></g>
      {pts.map((p, i) => {
        const on = sel?.run === p.ri && sel.idx === p.ai;
        return <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={on ? 7 : 4.5} fill={p.c} className={on ? 'on' : ''} onClick={() => onPick({ run: p.ri, idx: p.ai })} />;
      })}
    </svg>
  );
}
const pad = (a: number, b: number): [number, number] => { const d = (b - a || Math.abs(a) || 1) * 0.08; return [a - d, b + d]; };

function Convergence({ series, outs }: { series: { x: number; y: number }[][]; outs: RunOutput[] }) {
  const W = 460, H = 300, P = { l: 44, r: 12, t: 12, b: 36 };
  const xMax = Math.max(1, ...series.flat().map((p) => p.x)), yMax = Math.max(0.01, ...series.flat().map((p) => p.y));
  const X = (v: number) => P.l + (v / xMax) * (W - P.l - P.r), Y = (v: number) => H - P.b - (v / yMax) * (H - P.t - P.b);
  return (
    <svg className="scatter" viewBox={`0 0 ${W} ${H}`}>
      {[0, 0.25, 0.5, 0.75, 1].map((k) => <g key={k}><path d={`M${P.l},${Y(k * yMax)}H${W - P.r}`} className="gl" /><text x={P.l - 4} y={Y(k * yMax) + 3} textAnchor="end">{(k * yMax).toFixed(2)}</text><text x={X(k * xMax)} y={H - P.b + 14} textAnchor="middle">{Math.round(k * xMax)}</text></g>)}
      <text x={(W + P.l) / 2} y={H - 4} textAnchor="middle" className="axl">evaluations</text>
      <text x={12} y={(H - P.b) / 2} textAnchor="middle" className="axl" transform={`rotate(-90 12 ${(H - P.b) / 2})`}>HV</text>
      {series.map((s, i) => <path key={i} d={s.map((p, k) => `${k ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('')} fill="none" stroke={ALGO_COLOR[outs[i].algorithm]} strokeWidth={1.8} opacity={0.85} />)}
    </svg>
  );
}

function ThreadsBox({ cpu, threads, runs, algos, seeds }: { cpu: number; threads: number; runs: number; algos: number; seeds: number }) {
  const { t } = useTranslation();
  const used = Math.max(1, Math.min(threads, runs || 1));
  const waves = runs ? Math.ceil(runs / used) : 0;
  return (
    <div className="info-box small">
      <b>{t('opt.thr.title')}</b>
      <ul>
        <li>{t('opt.thr.what')}</li>
        <li>{t('opt.thr.runs', { algos, seeds, runs })}</li>
        <li>{t('opt.thr.now', { threads: used, runs, waves, wait: Math.max(0, runs - used) })}</li>
        <li>{t('opt.thr.machine', { cpu, auto: Math.max(1, cpu - 1) })}</li>
        <li>{t('opt.thr.tip')}</li>
      </ul>
    </div>
  );
}

/** Explains the small −x% / +x% tags next to objective values. */
export function GainLegend() {
  const { t } = useTranslation();
  return (
    <div className="info-box small gain-legend">
      <span><b>{t('gain.title')}</b> {t('gain.base')}</span>
      <span><small className="ok-text">−5.0%</small> {t('gain.better')}</span>
      <span><small className="warn-text">+2.0%</small> {t('gain.worse')}</span>
      <span className="muted">{t('gain.none')}</span>
    </div>
  );
}
