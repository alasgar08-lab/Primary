// Results (Phase 6): trade-offs, algorithm comparison and the picked solution's timelines.
// Chart set follows MoCrane-6D (Figs. 4, 11–15): TOPSIS ranking, pairwise trade-offs,
// seed-level HV/IGD+, paired HV vs NSGA-II, convergence, Spearman correlations — plus a 3D Pareto
// and parallel coordinates.
import { GainLegend } from './OptimizerPanel';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../store';
import { Icon } from '../components/Icon';
import { useCandidates } from '../site/derived';
import { clock } from '../engine/model';
import { topsis } from '../engine/analysis';
import { makeTimeline } from '../engine/timeline';
import type { ObjectiveId } from '../engine/settings';
import { formatDuration } from '../format';
import { saveBytes } from '../export/csv';
import { ALL_OBJ, analyze, feasibleRows, type Analysis, type PoolPoint } from '../results/analyze';
import { toSurvey } from '../site/georef';
import type { Georef } from '../site/types';
import { decodePick, listRunFiles, readRunFile, useOpt, type Decoded, type Session } from '../results/session';
import { buildZip, optimizationCsvs, solutionCsvs } from '../results/exportCsv';
import { ALGO_COLOR, ALGO_SHAPE, markerPath } from '../results/colors';
import { DotPlot, HBars, Heatmap, Legend, LineChart, PairedDiff, ParallelCoords, ScatterMatrix, type ResPoint } from '../results/charts';
import { P3D_RAMP, Pareto3D } from '../results/Pareto3D';
import { Results } from './PlanPage';

const UNIT: Record<ObjectiveId, string> = { time: 'min', cost: 'THB', carbon: 'kgCO₂e', congestion: 'min' };

export function ResultsPage() {
  const { t } = useTranslation();
  const session = useOpt((s) => s.session);
  const running = useOpt((s) => !!s.handle);
  const dir = useApp((s) => s.dir);
  const project = useApp((s) => s.project!);
  const cands = useCandidates();
  const [files, setFiles] = useState<{ name: string; size: number; modified: number }[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const refresh = () => { if (dir) void listRunFiles(dir).then(setFiles).catch(() => setFiles([])); };
  useEffect(refresh, [dir, session?.savedAs]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = async (name: string) => {
    if (!dir || !name) return;
    setErr(null);
    try { useOpt.getState().set({ session: await readRunFile(dir, name, project, cands.points), pick: null }); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };
  const current = session?.loadedFrom ?? session?.savedAs ?? '';

  return (
    <div className="results-page">
      <div className="page-head res-head">
        <h1 className="grow">{t('nav.results')}</h1>
        <label className="field inline">
          <span>{t('res.source')}</span>
          <select value={current} onChange={(e) => void load(e.target.value.replace(/^runs\//, ''))} disabled={running}>
            {!current && <option value="">{session ? t('res.currentRun') : t('res.pickFile')}</option>}
            {files.map((f) => <option key={f.name} value={`runs/${f.name}`}>{f.name.replace(/^opt-|\.json$/g, '')} · {(f.size / 1024).toFixed(0)} kB</option>)}
          </select>
        </label>
        <button className="btn sm ghost" onClick={refresh} title={t('res.refresh')}><Icon name="refresh" /></button>
      </div>
      {err && <div className="banner warn"><Icon name="alert" />{err}</div>}
      {running && <div className="banner info"><Icon name="optimize" />{t('res.running')}</div>}
      {!session || !session.outputs.length ? (
        <div className="card empty-run"><Icon name="results" size={28} /><p className="muted">{files.length ? t('res.emptyFiles') : t('res.empty')}</p></div>
      ) : <ResultsView key={current + session.started} s={session} />}
    </div>
  );
}

function ResultsView({ s }: { s: Session }) {
  const { t } = useTranslation();
  const dir = useApp((x) => x.dir);
  const setPage = useApp((x) => x.setPage);
  const pick = useOpt((x) => x.pick);
  const objs = s.settings.objectives;
  const a = useMemo(() => analyze(s.outputs, objs), [s.outputs, objs]);
  const [tab, setTab] = useState<'trade' | 'algos' | 'solution'>('trade');
  const [weights, setWeights] = useState<number[]>(() => objs.map(() => 1));
  const [busy, setBusy] = useState<string | null>(null);
  const dayMin = Math.max(60, s.project.logistics.workEnd - s.project.logistics.workStart);

  const fmt = (k: ObjectiveId, v: number) => (k === 'time' ? formatDuration(t, v, dayMin) : k === 'cost' ? Math.round(v).toLocaleString() : v.toLocaleString(undefined, { maximumFractionDigits: 1 }));
  const lbl = (k: ObjectiveId) => `${t(`plan.kpi.${k}`)} (${UNIT[k]})`;
  const tipOf = (p: PoolPoint) => `${p.algo} · seed ${p.seed} · #${p.ai + 1}${p.nd ? ' ★' : ''}\n` + ALL_OBJ.map((k) => `${t(`plan.kpi.${k}`)}: ${fmt(k, p.all[k])}`).join('\n');

  const scores = useMemo(() => { const sc = topsis(a.nd.map((p) => p.objectives), weights); return new Map(a.nd.map((p, i) => [p.key, sc[i]])); }, [a.nd, weights]);
  const ranked = useMemo(() => a.nd.slice().sort((x, y) => (scores.get(y.key) ?? 0) - (scores.get(x.key) ?? 0)), [a.nd, scores]);
  const top = useMemo(() => new Set(ranked.slice(0, 5).map((p) => p.key)), [ranked]);
  const selKey = pick && pick !== 'baseline' ? `${pick.run}:${pick.idx}` : null;
  const choose = (p: { ri: number; ai: number }) => useOpt.getState().set({ pick: { run: p.ri, idx: p.ai } });

  const decoded = useMemo(() => (pick ? decodePick(s, pick) : null), [s, pick]);
  const distinct = useMemo(() => feasibleRows(a).length, [a]);
  const base = useMemo(() => decodePick(s, 'baseline'), [s]);

  const exportZip = async () => {
    setBusy('csv');
    try {
      const parts = optimizationCsvs(a, scores, { geo: s.project.site.georef, craneNames: s.project.cranes.cranes.map((c) => c.name) });
      if (decoded) parts.push(...solutionCsvs(decoded, s.project).map((f) => ({ ...f, name: `solution/${f.name}` })));
      const name = `results-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.zip`;
      const saved = await saveBytes(name, buildZip(parts), 'application/zip', dir);
      setBusy(saved ? t('res.savedTo', { f: saved }) : null);
    } catch (e) { setBusy(e instanceof Error ? e.message : String(e)); }
  };
  const toSim = (d: Decoded | null) => { if (!d) return; useOpt.getState().set({ sim: d }); setPage('simulation'); };

  return (
    <>
      <div className="res-count">
        <div className="rc-main"><span>{t('res.tally.total')}</span><b>{a.totalEvals.toLocaleString()}</b><small>{t('res.tally.unit')}</small></div>
        <div><span>{t('res.tally.feasible')}</span><b>{a.feasibleEvals.toLocaleString()}</b></div>
        <div><span>{t('res.tally.distinct')}</span><b>{distinct.toLocaleString()}</b></div>
        <div><span>{t('res.tally.pareto')}</span><b>{a.nd.length.toLocaleString()}</b></div>
        <div><span>{t('res.tally.runs')}</span><b>{s.outputs.length.toLocaleString()}</b></div>
      </div>
      <div className="res-bar">
        <div className="seg big">
          <button className={tab === 'trade' ? 'on' : ''} onClick={() => setTab('trade')}>{t('res.tab.trade')}</button>
          <button className={tab === 'algos' ? 'on' : ''} onClick={() => setTab('algos')}>{t('res.tab.algos')}</button>
          <button className={tab === 'solution' ? 'on' : ''} onClick={() => setTab('solution')}>{t('res.tab.solution')}{decoded && <i className="live ok" />}</button>
        </div>
        <span className="spacer" />
        {busy && busy !== 'csv' && <span className="small muted">{busy}</span>}
        <button className="btn sm" onClick={() => void exportZip()} disabled={busy === 'csv'}><Icon name="export" />{t('res.exportCsv')}</button>
        {tab !== 'solution' && <button className="btn sm primary" onClick={() => toSim(decoded ?? base)}><Icon name="play" />{t('sim.open')}</button>}
      </div>
      {s.projectFromCurrent && <div className="banner warn"><Icon name="alert" />{t('res.oldFile')}</div>}
      {!a.pool.length && <NoFeasible a={a} />}

      {tab === 'trade' && <TradeOffs a={a} lbl={lbl} fmt={fmt} tipOf={tipOf} selKey={selKey} choose={choose} weights={weights} setWeights={setWeights} top={top} geo={s.project.site.georef} craneNames={s.project.cranes.cranes.map((c) => c.name)} onDetail={() => setTab('solution')} />}
      {tab === 'algos' && <Algorithms a={a} />}
      {tab === 'solution' && (
        decoded
          ? <SolutionView d={decoded} base={base} s={s} onSim={() => toSim(decoded)} />
          : <div className="card empty-run"><Icon name="results" size={28} /><p className="muted">{t('res.pickFirst')}</p>
            <div className="btn-row center">
              {ranked[0] && <button className="btn primary" onClick={() => choose(ranked[0])}>{t('res.pickTop')}</button>}
              <button className="btn" onClick={() => useOpt.getState().set({ pick: 'baseline' })}>{t('res.pickBaseline')}</button>
            </div></div>
      )}
    </>
  );
}

function TradeOffs({ a, lbl, fmt, tipOf, selKey, choose, weights, setWeights, top, onDetail, geo, craneNames }: {
  a: Analysis; lbl(k: ObjectiveId): string; fmt(k: ObjectiveId, v: number): string; tipOf(p: PoolPoint): string;
  selKey: string | null; choose(p: { ri: number; ai: number }): void; weights: number[]; setWeights(w: number[]): void;
  top: Set<string>; onDetail(): void; geo: Georef; craneNames: string[];
}) {
  const { t } = useTranslation();
  const objs = a.objectives;
  const [ax3, setAx3] = useState<[number, number, number]>([0, 1, 2]);
  // 4th objective as colour (-1 = off); defaults to the objective not on an axis.
  const [ax4, setAx4] = useState<number>(objs.length >= 4 ? 3 : -1);
  const axes = ax4 >= 0 ? [...ax3, ax4] : [...ax3];
  const [ndOnly, setNdOnly] = useState(false);
  const shown = ndOnly ? a.pool.filter((p) => p.nd) : a.pool;
  const toRes = (p: PoolPoint, v: number[]): ResPoint => ({ key: p.key, ri: p.ri, ai: p.ai, algo: p.algo, seed: p.seed, v, nd: p.nd, tip: tipOf(p) });
  const pts = useMemo(() => shown.map((p) => toRes(p, p.objectives)), [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const pts3 = useMemo(() => shown.map((p) => toRes(p, axes.map((j) => p.objectives[j]))), [shown, ax3, ax4]); // eslint-disable-line react-hooks/exhaustive-deps
  const labels3 = useMemo(() => axes.map((j) => lbl(objs[j])), [ax3, ax4, objs]); // eslint-disable-line react-hooks/exhaustive-deps
  const cloud3 = useMemo(() => (ndOnly ? [] : a.cloud.map((v) => axes.map((j) => v[ALL_OBJ.indexOf(objs[j])]))), [a.cloud, ax3, ax4, objs, ndOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  // Only feasible results are drawn: the baseline marker appears only when the baseline itself is feasible.
  const base3 = useMemo(() => (a.baseline && a.baselineFeasible ? axes.map((j) => a.baseline![j]) : undefined), [a.baseline, a.baselineFeasible, ax3, ax4]); // eslint-disable-line react-hooks/exhaustive-deps
  const range4 = useMemo(() => { if (ax4 < 0) return null; const vs = [...pts3.map((p) => p.v[3]), ...cloud3.map((c) => c[3])]; return vs.length ? [Math.min(...vs), Math.max(...vs)] : null; }, [pts3, cloud3, ax4]);
  const ptsAll = useMemo(() => shown.map((p) => toRes(p, ALL_OBJ.map((k) => p.all[k]))), [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const algos = [...new Set(a.pool.map((p) => p.algo))];
  const pickRes = (p: ResPoint) => choose(p);
  // Ranking table: every distinct feasible result (kept solutions, which can be opened, plus the recorded
  // feasible evaluations), Pareto ones flagged. TOPSIS ranks over whatever the table shows.
  const [tblNd, setTblNd] = useState(false);
  const [tblMax, setTblMax] = useState(100);
  const rows = useMemo(() => feasibleRows(a), [a]);
  // Crane base coordinates: survey E/N when the site is georeferenced, else local x/y.
  const useEN = geo.source !== 'none';
  const crXY = (p: [number, number]) => { const q = useEN ? toSurvey(geo, p) : p; return [q[0].toFixed(useEN ? 2 : 1), q[1].toFixed(useEN ? 2 : 1)]; };
  const nCr = useMemo(() => rows.reduce((m, r) => Math.max(m, r.cranes.length), 0), [rows]);
  const tblRows = useMemo(() => {
    const set = tblNd ? rows.filter((r) => r.nd) : rows;
    const sc = topsis(set.map((r) => r.obj), weights);
    return set.map((r, i) => ({ r, sc: sc[i] })).sort((x, y) => y.sc - x.sc);
  }, [rows, tblNd, weights]);
  const nNd = rows.filter((r) => r.nd).length;

  return (
    <>
      <div className="btn-row">
        <Legend algos={algos} extra={<span><svg width="12" height="12"><path d={markerPath('circle', 6, 6, 4.5)} fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>{t('res.ndLegend')}</span>} />
        <span className="spacer" />
        <label className="toggle sm"><input type="checkbox" checked={ndOnly} onChange={(e) => setNdOnly(e.target.checked)} />{t('res.ndOnly')}</label>
      </div>
      <div className="res-grid">
        {objs.length >= 3 && (
          <section className="card span2">
            <div className="slot-head">
              <h2 className="grow">{t('res.pareto3d')}</h2>
              {[0, 1, 2].map((i) => (
                <select key={i} className="sm-select" value={ax3[i]} onChange={(e) => { const n = [...ax3] as [number, number, number]; n[i] = Number(e.target.value); setAx3(n); }}>
                  {objs.map((k, j) => <option key={k} value={j}>{['X', 'Y', 'Z'][i]}: {t(`plan.kpi.${k}`)}</option>)}
                </select>
              ))}
              <select className="sm-select" value={ax4} onChange={(e) => setAx4(Number(e.target.value))} title={t('res.p3dColorHint')}>
                <option value={-1}>{t('res.p3dColorOff')}</option>
                {objs.map((k, j) => <option key={k} value={j}>{t('res.p3dColor')}: {t(`plan.kpi.${k}`)}</option>)}
              </select>
            </div>
            <Pareto3D pts={pts3} cloud={cloud3} labels={labels3} sel={selKey} onPick={pickRes} baseline={base3} />
            <div className="p3d-legend small">
              <b>{t('res.p3dFeasibleOnly')}</b>
              <span><i className={'dot pareto' + (ax4 >= 0 ? ' ring' : '')} />{t('res.p3dPareto', { n: a.nd.length })}</span>
              <span><i className="dot archive" />{t('res.p3dArchive', { n: a.pool.length - a.nd.length })}</span>
              {cloud3.length > 0 && <span><i className="dot cloud" />{t('res.p3dCloud', { n: cloud3.length.toLocaleString() })}</span>}
              {ax4 >= 0 && range4 && (
                <span className="ramp-legend">{lbl(objs[ax4])}: <small>{fmt(objs[ax4], range4[0])}</small><i style={{ background: `linear-gradient(90deg, ${P3D_RAMP[0]}, ${P3D_RAMP[1]})` }} /><small>{fmt(objs[ax4], range4[1])}</small></span>
              )}
              <span className="muted">{t('res.p3dShapes')}</span>
              {!a.baselineFeasible && a.baseline && <span className="muted">{t('res.p3dBaseInfeasible')}</span>}
            </div>
            <p className="small muted">{t('res.p3dHint')}</p>
          </section>
        )}
        <section className="card span2">
          <h2>{t('res.topsis')}</h2>
          <div className="weights">
            {objs.map((k, j) => (
              <label key={k} className="wt">
                <span>{t(`plan.kpi.${k}`)}</span>
                <input type="range" min={0} max={5} step={0.5} value={weights[j]} onChange={(e) => { const w = weights.slice(); w[j] = Number(e.target.value); setWeights(w); }} />
                <b>{weights[j].toFixed(1)}</b>
              </label>
            ))}
          </div>
          <div className="feas-count small">
            <span>{t('res.feasEvals', { n: a.feasibleEvals.toLocaleString(), total: a.totalEvals.toLocaleString() })}</span>
            <span>{t('res.feasDistinct', { n: rows.length.toLocaleString() })}</span>
            <span><b className="pareto-tag">Pareto</b> {nNd.toLocaleString()} · {t('res.nonPareto', { n: (rows.length - nNd).toLocaleString() })}</span>
          </div>
          <div className="btn-row">
            <div className="seg">
              <button className={!tblNd ? 'on' : ''} onClick={() => setTblNd(false)}>{t('res.tblAll', { n: rows.length.toLocaleString() })}</button>
              <button className={tblNd ? 'on' : ''} onClick={() => setTblNd(true)}>{t('res.tblNd', { n: nNd.toLocaleString() })}</button>
            </div>
          </div>
          <div className="tbl-scroll tall">
            <table className="tbl compact">
              <thead>
                <tr><th className="num" rowSpan={2}>#</th><th rowSpan={2}>{t('res.closeness')}</th><th rowSpan={2}>Pareto</th>{objs.map((k) => <th key={k} className="num" rowSpan={2}>{t(`plan.kpi.${k}`)}</th>)}<th className="num" rowSpan={2} title={t('res.queueHint')}>{t('res.queueCol')}</th>{Array.from({ length: nCr }, (_, ci) => <th key={ci} colSpan={2} className="cr-head" title={t('res.craneXYHint')}>{craneNames[ci] ?? `#${ci + 1}`}</th>)}<th rowSpan={2}>{t('opt.source')}</th></tr>
                <tr>{Array.from({ length: nCr }, (_, ci) => [<th key={ci + 'x'} className="num cr-head cr-x">{useEN ? 'E' : 'x'} (m)</th>, <th key={ci + 'y'} className="num cr-head">{useEN ? 'N' : 'y'} (m)</th>])}</tr>
              </thead>
              <tbody>
                {tblRows.slice(0, tblMax).map(({ r, sc }, i) => {
                  const p = r.pp;
                  return (
                    <tr key={r.key} className={(p ? 'clickable' : 'dim') + (p && selKey === p.key ? ' sel' : '')} onClick={() => p && choose(p)} onDoubleClick={() => { if (p) { choose(p); onDetail(); } }} title={p ? undefined : t('res.notKept')}>
                      <td className="num">{i + 1}</td>
                      <td><span className="meter"><i style={{ width: `${sc * 100}%` }} /></span>{sc.toFixed(3)}</td>
                      <td>{r.nd ? <b className="pareto-tag">Pareto</b> : <span className="muted">—</span>}</td>
                      {objs.map((k, j) => {
                        const gain = a.baseline ? (1 - r.obj[j] / a.baseline[j]) * 100 : NaN;
                        return <td key={k} className="num">{fmt(k, r.obj[j])} {Number.isFinite(gain) && Math.abs(gain) >= 0.05 && <small className={gain > 0 ? 'ok-text' : 'warn-text'}>{gain > 0 ? '−' : '+'}{Math.abs(gain).toFixed(1)}%</small>}</td>;
                      })}
                      <td className="num">{r.queueMax == null ? <span className="muted">—</span> : r.queueMax === 0 ? <span className="muted">0</span> : <b>{r.queueMax}</b>}</td>
                      {Array.from({ length: nCr }, (_, ci) => { const c = r.cranes[ci]; const q = c ? crXY(c) : ['—', '—']; return [<td key={ci + 'x'} className="num mono cr-x">{q[0]}</td>, <td key={ci + 'y'} className="num mono">{q[1]}</td>]; })}
                      <td className="small nowrap">{p ? <><svg width="12" height="12"><path d={markerPath(ALGO_SHAPE[p.algo], 6, 6, 4.5)} fill={ALGO_COLOR[p.algo]} /></svg> {p.algo} · {p.seed}</> : <span className="muted">{t('res.evalOnly')}</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {tblRows.length > tblMax && <button className="btn sm" onClick={() => setTblMax(tblMax + 200)}>{t('res.showMore', { n: tblMax.toLocaleString(), total: tblRows.length.toLocaleString() })}</button>}
          <GainLegend />
          <p className="small muted">{t('res.topsisNote')}</p>
        </section>
        {objs.length >= 2 && (
          <section className="card">
            <h2>{t('res.matrix')}</h2>
            <ScatterMatrix pts={pts} labels={objs.map(lbl)} sel={selKey} onPick={pickRes} />
            <p className="small muted">{t('res.matrixNote')}</p>
          </section>
        )}
        <section className="card span2">
          <h2>{t('res.parallel')}</h2>
          <ParallelCoords pts={ptsAll} labels={ALL_OBJ.map(lbl)} fmt={(j, v) => fmt(ALL_OBJ[j], v)} sel={selKey} onPick={pickRes} emphasis={top} />
          <p className="small muted">{t('res.parallelNote')}</p>
        </section>
      </div>
    </>
  );
}

/** Nothing feasible: which constraints the evaluated plans ran into, most frequent first. */
function NoFeasible({ a }: { a: Analysis }) {
  const { t } = useTranslation();
  const vLabel = (code: string) => t(`plan.v.${code}`, { name: '', value: '…', limit: '…' }).replace(/^[ :]+/, '');
  return (
    <div className="card no-feas">
      <h3><Icon name="alert" />{t('res.noFeas')}</h3>
      {a.blockers.length ? <>
        <p className="small muted">{t('res.noFeasHint')}</p>
        <ul>{a.blockers.slice(0, 6).map((b) => <li key={b.code}><span className="meter"><i style={{ width: `${Math.min(100, b.pct)}%` }} /></span><b className="num">{b.pct.toFixed(0)}%</b> <code>{b.code}</code> {vLabel(b.code)}</li>)}</ul>
      </> : <p className="small muted">{t('res.noFeasNone')}</p>}
    </div>
  );
}

function Algorithms({ a }: { a: Analysis }) {
  const { t } = useTranslation();
  const groups = a.algos.map((x) => ({ algo: x.algo, hv: a.runs.filter((r) => r.algo === x.algo).map((r) => ({ v: r.hv, seed: r.seed })), igd: a.runs.filter((r) => r.algo === x.algo).map((r) => ({ v: r.igd, seed: r.seed })) }));
  const multiSeed = a.algos.some((x) => x.n > 1);
  return (
    <div className="res-grid">
      <section className="card span2">
        <h2>{t('res.algoTable')}</h2>
        <div className="tbl-scroll">
          <table className="tbl compact">
            <thead><tr><th>{t('opt.algorithm')}</th><th className="num">{t('opt.seedsN')}</th><th className="num">HV {t('res.meanCI')}</th><th className="num">SD</th><th className="num">IGD+</th><th className="num">{t('opt.front')}</th><th className="num">{t('res.feasEval')}</th><th className="num">{t('opt.time')}</th></tr></thead>
            <tbody>
              {a.algos.map((x) => (
                <tr key={x.algo}>
                  <td><svg width="12" height="12"><path d={markerPath(ALGO_SHAPE[x.algo], 6, 6, 4.5)} fill={ALGO_COLOR[x.algo]} /></svg> {t(`opt.algo.${x.algo}`)}</td>
                  <td className="num">{x.n}</td>
                  <td className="num"><b>{x.hvMean.toFixed(4)}</b>{x.n > 1 && <small className="muted"> [{x.hvCI[0].toFixed(4)}, {x.hvCI[1].toFixed(4)}]</small>}</td>
                  <td className="num">{x.n > 1 ? x.hvSd.toFixed(4) : '—'}</td>
                  <td className="num">{Number.isFinite(x.igdMean) ? x.igdMean.toFixed(4) : '—'}</td>
                  <td className="num">{x.front.toFixed(1)}</td>
                  <td className="num">{x.feasPct != null ? `${x.feasPct.toFixed(1)}%` : '—'}</td>
                  <td className="num">{(x.ms / 1000).toFixed(1)} s</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">{t('res.algoNote')}</p>
      </section>
      <section className="card">
        <h2>{t('res.seedHV')}</h2>
        <DotPlot groups={groups.map((g) => ({ algo: g.algo, values: g.hv }))} label="HV" better="high" />
      </section>
      <section className="card">
        <h2>{t('res.seedIGD')}</h2>
        <DotPlot groups={groups.map((g) => ({ algo: g.algo, values: g.igd }))} label="IGD+" better="low" />
      </section>
      <section className="card">
        <h2>{t('res.convergence')}</h2>
        <LineChart series={a.convergence.map((c) => ({ name: c.algo, color: ALGO_COLOR[c.algo], pts: c.pts, band: multiSeed ? c.band : undefined }))} xLabel={t('res.evals')} yLabel="HV" fmtY={(v) => v.toFixed(2)} fmtX={(v) => Math.round(v).toLocaleString()} />
        <p className="small muted">{t('res.convNote')}</p>
      </section>
      <section className="card">
        <h2>{t('res.paired')}</h2>
        {a.paired ? (
          <>
            <PairedDiff rows={a.paired} refName="nsga2" />
            <table className="tbl compact">
              <thead><tr><th>{t('opt.algorithm')}</th><th className="num">{t('res.meanCI')}</th><th className="num">W/L/T</th><th className="num">p</th><th className="num">Holm p</th></tr></thead>
              <tbody>{a.paired.map((r) => <tr key={r.algo}><td>{r.algo}</td><td className="num">{r.mean >= 0 ? '+' : ''}{r.mean.toFixed(4)} <small className="muted">[{r.lo.toFixed(4)}, {r.hi.toFixed(4)}]</small></td><td className="num">{r.w}/{r.l}/{r.t}</td><td className="num">{r.p.toPrecision(3)}</td><td className="num">{r.holm < 0.05 ? <b>{r.holm.toPrecision(3)}</b> : r.holm.toPrecision(3)}</td></tr>)}</tbody>
            </table>
          </>
        ) : <p className="muted small">{t('res.pairedNeed')}</p>}
        <p className="small muted">{t('res.pairedNote')}</p>
      </section>
      <section className="card">
        <h2>{t('res.corr')}</h2>
        <Heatmap labels={ALL_OBJ.map((k) => t(`plan.kpi.${k}`))} m={a.corr.m} note={(i, j) => `${a.corr.count[i][j]}/${a.corr.runs} runs`} />
        <p className="small muted">{t('res.corrNote')}</p>
      </section>
    </div>
  );
}

function SolutionView({ d, base, s, onSim }: { d: Decoded; base: Decoded | null; s: Session; onSim(): void }) {
  const { t } = useTranslation();
  const log = s.project.logistics, dayMin = d.prob.dayMin;
  const tl = useMemo(() => makeTimeline(d.prob, d.res), [d]);
  const tb = useMemo(() => (base ? makeTimeline(base.prob, base.res) : null), [base]);
  const N = 240;
  const ser = useMemo(() => tl.series(N), [tl]);
  const serB = useMemo(() => (tb ? tb.series(N) : []), [tb]);
  const fmtX = (m: number) => { const c = clock(m, log); return `D${c.day} ${c.hhmm}`; };
  const end = Math.max(tl.end, tb?.end ?? 0);
  const days = Math.ceil(end / dayMin);
  const xTicks = days <= 14 ? Array.from({ length: days + 1 }, (_, i) => i * dayMin).filter((x) => x <= end) : undefined;
  const fmtDay = (m: number) => `D${Math.round(m / dayMin) + 1}`;
  const cmp = (key: 'installed' | 'cost' | 'carbon' | 'congestion', name: string) => [
    { name, color: 'var(--chart-1)', pts: ser.map((x) => ({ x: x.t, y: x[key] })) },
    ...(tb && d.label !== 'baseline' ? [{ name: 'baseline', color: '#71717a', dash: true, pts: serB.map((x) => ({ x: x.t, y: x[key] })) }] : []),
  ];
  const cb = d.res.costBreakdown;
  const run = { prob: d.prob, plan: d.plan, res: d.res, ms: d.ms, at: d.label, routes: null };
  return (
    <>
      <div className="slot-head">
        <h2 className="grow">{t('res.solutionOf', { src: d.label })}</h2>
        <button className="btn sm primary" onClick={onSim}><Icon name="play" />{t('sim.open')}</button>
      </div>
      <div className="res-grid">
        <section className="card"><h2>{t('res.sCurve')}</h2><LineChart series={cmp('installed', t('res.thisPlan'))} xLabel={t('res.workTime')} yLabel={t('res.elements')} fmtX={xTicks ? fmtDay : fmtX} xTicks={xTicks} step fmtY={(v) => v.toFixed(0)} /></section>
        <section className="card"><h2>{t('res.cumCost')}</h2><LineChart series={cmp('cost', t('res.thisPlan'))} xLabel={t('res.workTime')} yLabel="THB" fmtX={xTicks ? fmtDay : fmtX} xTicks={xTicks} /></section>
        <section className="card"><h2>{t('res.cumCarbon')}</h2><LineChart series={cmp('carbon', t('res.thisPlan'))} xLabel={t('res.workTime')} yLabel="kgCO₂e" fmtX={xTicks ? fmtDay : fmtX} xTicks={xTicks} /></section>
        <section className="card"><h2>{t('res.onSite')}</h2>
          <LineChart series={[
            { name: t('res.trucks'), color: '#2563eb', pts: ser.map((x) => ({ x: x.t, y: x.trucksOnSite })) },
            { name: t('res.yard'), color: '#d97706', pts: ser.map((x) => ({ x: x.t, y: x.yardStock })) },
          ]} xLabel={t('res.workTime')} yLabel={t('res.count')} fmtX={xTicks ? fmtDay : fmtX} xTicks={xTicks} step fmtY={(v) => v.toFixed(0)} />
        </section>
        <section className="card"><h2>{t('res.util')}</h2>
          <HBars rows={d.res.cranes.map((c) => ({ label: c.name, value: c.utilisation * 100 }))} fmt={(v) => `${v.toFixed(0)}%`} />
        </section>
        <section className="card"><h2>{t('res.costSplit')}</h2>
          <HBars rows={(Object.keys(cb) as (keyof typeof cb)[]).filter((k) => cb[k] > 0).map((k) => ({ label: t(`res.cb.${k}`), value: cb[k] }))} fmt={(v) => Math.round(v).toLocaleString()} />
        </section>
      </div>
      <section className="detail"><Results run={run} log={log} /></section>
    </>
  );
}
