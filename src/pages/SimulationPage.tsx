// 3D simulation (Phase 6, spec item 16): playback of a plan with live KPIs and WebM recording.
// "6D" view as in MoCrane-6D: 3D scene + time + cost + carbon, plus congestion, trucks and yard stock.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../store';
import { useModelCache } from '../ifc/cache';
import { Icon } from '../components/Icon';
import { groundZ } from '../project/schema';
import { siteOverlay, useCandidates } from '../site/derived';
import { toSurvey } from '../site/georef';
import { buildProblem, clock } from '../engine/model';
import { baselinePlan } from '../engine/plan';
import { simulate } from '../engine/simulate';
import { makeTimeline, type Phase, type Snapshot } from '../engine/timeline';
import { formatDuration } from '../format';
import type { TFunction } from 'i18next';
import { saveBytes } from '../export/csv';
import { useOpt, type Decoded } from '../results/session';
import { PHASE_COLOR } from '../results/colors';
import { ModelViewer, type CameraView, type ViewerColors } from '../viewer/ModelViewer';
import { CRANE_COLORS, SimScene } from '../viewer/SimScene';
import { buildPresentation } from '../project/presentation';

const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const viewerColors = (): ViewerColors => ({ base: css('--model-base'), precast: css('--accent'), selected: css('--select'), hover: css('--hover'), background: css('--viewport'), grid: css('--grid'), soil: css('--soil') });
/** Playback speed as a multiple of real time (x60 = one working minute per second). */
const SPEEDS = [1, 10, 30, 60, 120, 300, 600, 1200, 3600];
const SCRUB_STEPS = 2000;
const money = (v: number) => Math.round(v).toLocaleString();

export function SimulationPage() {
  const { t } = useTranslation();
  const sim = useOpt((s) => s.sim);
  const project = useApp((s) => s.project!);
  const setPage = useApp((s) => s.setPage);
  const cands = useCandidates();
  const meshes = useModelCache((s) => (s.projectId === project.id ? s.meshes : null));
  const progress = useModelCache((s) => s.progress);

  const useBaseline = () => {
    const prob = buildProblem(project);
    const t0 = performance.now();
    const plan = baselinePlan(prob, project.plan, cands.points);
    useOpt.getState().set({ sim: { prob, plan, res: simulate(prob, plan), ms: performance.now() - t0, label: 'baseline' } });
  };

  if (!meshes) return <div className="card empty-run sim-empty"><Icon name="model" size={28} /><p className="muted">{progress != null ? t('sim.loadingModel') : t('sim.noModel')}</p></div>;
  if (!sim) {
    return (
      <div className="card empty-run sim-empty"><Icon name="play" size={28} /><p className="muted">{t('sim.empty')}</p>
        <div className="btn-row center">
          <button className="btn primary" onClick={useBaseline} disabled={!project.elements.some((e) => e.isPrecast)}>{t('sim.useBaseline')}</button>
          <button className="btn" onClick={() => setPage('results')}>{t('res.open')}</button>
        </div>
      </div>
    );
  }
  return <Player key={sim.label + sim.res.makespan} d={sim} onBaseline={useBaseline} />;
}

function Player({ d, onBaseline }: { d: Decoded; onBaseline(): void }) {
  const { t } = useTranslation();
  const project = useApp((s) => s.project!);
  const dir = useApp((s) => s.dir);
  const meshes = useModelCache((s) => s.meshes)!;
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<ModelViewer | null>(null);
  const scene = useRef<SimScene | null>(null);
  const tl = useMemo(() => makeTimeline(d.prob, d.res), [d]);
  const end = tl.end;
  const dayMin = d.prob.dayMin, log = project.logistics;
  const defSpeed = SPEEDS.find((s) => (end * 60) / s <= 400) ?? SPEEDS[SPEEDS.length - 1];
  const [snap, setSnap] = useState<Snapshot>(() => tl.at(0));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(defSpeed);
  const [rings, setRings] = useState(true);
  const [view, setView] = useState<CameraView>('iso');
  const [rec, setRec] = useState<'idle' | 'rec' | 'saving'>('idle');
  const [msg, setMsg] = useState<string | null>(null);
  const [pcoBusy, setPcoBusy] = useState(false);
  /** Presentation file: project + model + run + this exact solution, to replay later without re-running. */
  const savePco = async () => {
    setPcoBusy(true);
    try {
      const bytes = await buildPresentation(project, dir, d, useOpt.getState().session);
      const safe = (s: string) => s.replace(/[^A-Za-z0-9ก-๙ _.-]+/g, '-').trim() || 'project';
      const name = `${safe(project.name)}-${safe(d.label)}.pco`;
      const where = await saveBytes(name, bytes, 'application/octet-stream', dir);
      setMsg(t('pco.saved', { f: where ?? name }));
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setPcoBusy(false); }
  };
  const tRef = useRef(0), playRef = useRef(false), speedRef = useRef(defSpeed);
  const recRef = useRef<{ mr: MediaRecorder; chunks: Blob[]; canvas: HTMLCanvasElement } | null>(null);
  playRef.current = playing; speedRef.current = speed;

  // viewer + scene
  useEffect(() => {
    const v = new ModelViewer(host.current!, viewerColors());
    viewer.current = v;
    v.load(meshes);
    const gz = groundZ(project);
    v.setGround(gz);
    const precast = new Set(project.elements.filter((e) => e.isPrecast).map((e) => e.expressId));
    const ht = new Set(project.settings.hiddenTypes), hs = new Set(project.settings.hiddenStoreys), below = !project.settings.showBelowGround;
    const off = new Set(project.elements.filter((e) => !e.isPrecast && (ht.has(e.ifcType) || hs.has(e.storey) || (below && e.max[2] < gz + 0.01))).map((e) => e.expressId));
    v.setStates(precast, new Set(), false, off);
    v.setSkyGround(true);
    v.setSite(siteOverlay(project, 'surfaces'), []);
    // Non-precast elements appear (from nothing) once the work below them is installed.
    const others = project.elements.filter((e) => !e.isPrecast && !off.has(e.expressId)).map((e) => ({ id: e.expressId, bottomZ: e.min[2] }));
    // Crane tags also carry the base coordinates (survey E/N when the site is georeferenced).
    const geo = project.site.georef;
    const coordText = (p: [number, number]) => { if (geo.source !== 'none') { const q = toSurvey(geo, p); return `E ${q[0].toFixed(2)}  N ${q[1].toFixed(2)}`; } return `x ${p[0].toFixed(1)}  y ${p[1].toFixed(1)}`; };
    const sc = new SimScene(v, d.prob, d.plan, d.res, others, coordText);
    scene.current = sc;
    sc.update(0);
    v.fitAround(sc.extent(), gz);
    v.setShadowSpan(Math.max(60, ...d.plan.cranes.map((c) => c.type.jib * 1.4)));
    return () => { stopRecording(true); sc.dispose(); v.dispose(); scene.current = null; viewer.current = null; };
  }, [d, meshes]); // eslint-disable-line react-hooks/exhaustive-deps

  // playback loop
  useEffect(() => {
    let raf = 0, last = performance.now(), lastUi = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (!playRef.current) return;
      let x = tRef.current + (dt * speedRef.current) / 60;
      if (x >= end) { x = end; setPlaying(false); if (recRef.current) stopRecording(false); }
      tRef.current = x;
      scene.current?.update(x);
      if (now - lastUi > 50 || x >= end) { lastUi = now; setSnap(tl.at(x)); }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [tl, end]); // eslint-disable-line react-hooks/exhaustive-deps

  const seek = (x: number) => { tRef.current = Math.max(0, Math.min(end, x)); scene.current?.update(tRef.current); setSnap(tl.at(tRef.current)); };
  useEffect(() => { scene.current?.setRings(rings); }, [rings]);

  const label = (x: number) => { const c = clock(x, log); return `D${c.day} ${c.hhmm}`; };
  const elementName = (id: number) => d.prob.byId.get(id)?.name ?? `#${id}`;
  const fin = d.res.objectives;

  // ----- recording (WebM of the 3D view with the KPI overlay burnt in) -----
  const startRecording = () => {
    const v = viewer.current;
    if (!v || typeof MediaRecorder === 'undefined') { setMsg(t('sim.noRecorder')); return; }
    const src = v.canvas, k = Math.min(1, 1920 / src.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(src.width * k) & ~1; canvas.height = Math.round(src.height * k) & ~1;
    const ctx = canvas.getContext('2d')!;
    const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
    const mr = new MediaRecorder(canvas.captureStream(30), { mimeType: type || undefined, videoBitsPerSecond: 8_000_000 });
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    v.onAfterRender = () => { ctx.drawImage(src, 0, 0, canvas.width, canvas.height); drawHud(ctx, canvas.width, canvas.height, tl.at(tRef.current), { label: d.label, clock: label(tRef.current), elapsed: fmtDhm(t, tRef.current, dayMin), cranes: d.plan.cranes.map((c) => c.name), t }); };
    recRef.current = { mr, chunks, canvas };
    mr.start(250);
    setRec('rec'); setMsg(null);
    seek(0); setPlaying(true);
  };
  function stopRecording(discard: boolean) {
    const r = recRef.current;
    if (!r) return;
    recRef.current = null;
    if (viewer.current) viewer.current.onAfterRender = null;
    if (discard) { try { r.mr.stop(); } catch { /* already stopped */ } setRec('idle'); return; }
    setRec('saving');
    r.mr.onstop = async () => {
      const blob = new Blob(r.chunks, { type: 'video/webm' });
      const name = `simulation-${d.label.replace(/[^\w-]+/g, '_')}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.webm`;
      const saved = await saveBytes(name, blob, 'video/webm', dir);
      setRec('idle'); setMsg(t('sim.saved', { f: saved ?? name, mb: (blob.size / 1e6).toFixed(1) }));
    };
    r.mr.stop();
    setPlaying(false);
  }

  const pct = snap.total ? snap.installed / snap.total : 0;
  return (
    <div className="sim-page">
      <div className="sim-view" ref={host}>
        <div className="hud hud-tl">
          <div className="hud-card">
            <span className="hud-k">{t('sim.plan')}: <b>{d.label}</b>{d.res.violations.length > 0 && <em className="warn-text"> · {t('sim.violations', { n: d.res.violations.length })}</em>}</span>
            <b className="hud-clock">{label(snap.t)}</b>
            <span className="hud-k">{t('sim.elapsed')}: {fmtDhm(t, snap.t, dayMin)}</span>
            <div className="hud-prog"><i style={{ width: `${pct * 100}%` }} /></div>
            <span className="hud-k">{t('sim.installed', { n: snap.installed, total: snap.total })} · {(pct * 100).toFixed(0)}%</span>
          </div>
          <div className="hud-card cranes">
            {snap.cranes.map((c, i) => (
              <div key={i} className="hud-crane">
                <i className="sw" style={{ background: CRANE_COLORS[i % CRANE_COLORS.length] }} />
                <b>{d.plan.cranes[i].name}</b>
                <span className="ph" style={{ background: PHASE_COLOR[c.phase] }}>{t(`sim.ph.${c.phase}`)}</span>
                <span className="small">{c.op ? `${c.op.kind === 'park' ? '⟲' : `${c.op.kind === 'unload' ? '↘ ' : ''}${elementName(c.op.liftId)}`}` : ''}</span>
                <span className="small muted num">{snap.t > 0 ? `${((c.busy / snap.t) * 100).toFixed(0)}%` : ''}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="view-pick" role="group" aria-label={t('sim.views')}>
          {(['iso', 'top', 'front', 'back', 'left', 'right'] as const).map((v) => (
            <button key={v} className={view === v ? 'on' : ''} title={t(`sim.view.${v}`)} onClick={() => { setView(v); if (scene.current) viewer.current?.fitAround(scene.current.extent(), d.prob.groundZ, v); }}>
              <ViewGlyph v={v} /><span>{t(`sim.viewShort.${v}`)}</span>
            </button>
          ))}
        </div>
        <div className="hud hud-tr">
          <Kpi k={t('plan.kpi.cost')} v={money(snap.cost)} total={money(fin.cost)} unit="THB" />
          <Kpi k={t('plan.kpi.carbon')} v={snap.carbon.toFixed(1)} total={fin.carbon.toFixed(1)} unit="kgCO₂e" />
          <Kpi k={t('plan.kpi.congestion')} v={snap.congestion.toFixed(0)} total={fin.congestion.toFixed(0)} unit={t('common.unit.min')} />
          <Kpi k={t('res.trucks')} v={String(snap.trucksOnSite)} unit={t('sim.onSite')} />
          <Kpi k={t('res.yard')} v={String(snap.yardStock)} unit={t('sim.pcs')} />
        </div>
      </div>
      <div className="sim-bar">
        <MiniGantt d={d} end={end} t={snap.t} onSeek={seek} />
        <div className="sim-controls">
          <button className="btn icon-only" onClick={() => { seek(0); }} title={t('sim.start')} disabled={rec !== 'idle'}><Icon name="back" /></button>
          <button className="btn primary icon-only" onClick={() => { if (tRef.current >= end) seek(0); setPlaying(!playing); }} title={playing ? t('sim.pause') : t('sim.play')} disabled={rec !== 'idle'}><Icon name={playing ? 'pause' : 'play'} /></button>
          <button className="btn icon-only" onClick={() => seek(end)} title={t('sim.end')} disabled={rec !== 'idle'}><Icon name="fwd" /></button>
          <input className="scrub" type="range" min={0} max={SCRUB_STEPS} step={1} value={Math.round((snap.t / (end || 1)) * SCRUB_STEPS)} onChange={(e) => seek((Number(e.target.value) / SCRUB_STEPS) * end)} disabled={rec !== 'idle'} />
          <span className="mono small nowrap">{label(snap.t)} / {label(end)}</span>
          <label className="field inline"><span>{t('sim.speed')}</span>
            <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} disabled={rec === 'rec'}>
              {SPEEDS.map((s) => <option key={s} value={s}>{t('sim.speedOpt', { n: s, d: playLen(t, (end * 60) / s) })}</option>)}
            </select>
          </label>
          <label className="toggle sm"><input type="checkbox" checked={rings} onChange={(e) => setRings(e.target.checked)} />{t('sim.rings')}</label>
          <span className="spacer" />
          {rec === 'rec'
            ? <button className="btn rec-on" onClick={() => stopRecording(false)}><Icon name="stop" />{t('sim.stopRec')}</button>
            : <button className="btn" onClick={startRecording} disabled={rec === 'saving'}><Icon name="record" />{rec === 'saving' ? t('sim.savingRec') : t('sim.record')}</button>}
          <button className="btn" onClick={() => void savePco()} disabled={rec !== 'idle' || pcoBusy} title={t('pco.saveHint')}><Icon name="export" />{pcoBusy ? t('pco.saving') : t('pco.save')}</button>
          {d.label !== 'baseline' && <button className="btn sm ghost" onClick={onBaseline} disabled={rec !== 'idle'}>{t('sim.useBaseline')}</button>}
        </div>
        {msg && <p className="small muted">{msg}</p>}
      </div>
    </div>
  );
}

function Kpi({ k, v, total, unit }: { k: string; v: string; total?: string; unit: string }) {
  return <div className="hud-card kpi-h"><span className="hud-k">{k}</span><b>{v}</b><small>{total ? `/ ${total} ` : ''}{unit}</small></div>;
}

function fmtDhm(t: TFunction, m: number, dayMin: number) {
  return formatDuration(t, m, dayMin);
}

/** Crane rows coloured by phase + truck on-site bars, with a draggable playhead. */
/** 3D: a cube. Other views: the plan square with a filled marker on the side the camera looks from (north up). */
function ViewGlyph({ v }: { v: CameraView }) {
  if (v === 'iso') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden>
        <path d="M12 3 20 7 12 11 4 7Z" fill="currentColor" fillOpacity={0.55} />
        <path d="M4 7 12 11V21L4 17Z" fill="currentColor" fillOpacity={0.3} />
        <path d="M12 11 20 7V17L12 21Z" fill="currentColor" fillOpacity={0.15} />
      </svg>
    );
  }
  const eye: Record<Exclude<CameraView, 'iso' | 'top'>, string> = { front: 'M8 22h8l-4-4Z', back: 'M8 2h8l-4 4Z', left: 'M2 8v8l4-4Z', right: 'M22 8v8l-4-4Z' };
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden>
      <rect x="7" y="7" width="10" height="10" rx="1" fill={v === 'top' ? 'currentColor' : 'none'} fillOpacity={0.35} />
      {v === 'top' ? <circle cx="12" cy="12" r="2" fill="currentColor" /> : <path d={eye[v]} fill="currentColor" stroke="none" />}
    </svg>
  );
}

function MiniGantt({ d, end, t, onSeek }: { d: Decoded; end: number; t: number; onSeek(x: number): void }) {
  const rows = d.plan.cranes.length, trucks = Math.max(0, ...d.res.trips.map((x) => x.truck + 1));
  const W = 1000, rowH = 9, H = (rows + (trucks ? 1 : 0)) * (rowH + 3) + 4;
  const X = (m: number) => (m / (end || 1)) * W;
  const seg = useMemo(() => d.res.ops.flatMap((o) => {
    const s1 = o.start + o.empty, s2 = s1 + o.rig, s3 = s2 + o.loaded;
    return ([[o.start, s1, 'empty'], [s1, s2, 'rig'], [s2, s3, 'loaded'], [s3, o.end, 'place']] as [number, number, Phase][]).map(([a, b, k]) => ({ a, b, k, row: o.crane }));
  }), [d]);
  const days = Math.floor(end / d.prob.dayMin);
  // Pointer capture keeps the drag going past the strip's ends, so it always reaches exactly the start and the end.
  const dragging = useRef(false);
  const drag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.type === 'pointerdown') { dragging.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not a live pointer */ } }
    else if (!dragging.current) return;
    const r = e.currentTarget.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * end);
  };
  const stop = (e: React.PointerEvent<SVGSVGElement>) => { dragging.current = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* already released */ } };
  return (
    <svg className="mini-gantt" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" onPointerDown={drag} onPointerMove={drag} onPointerUp={stop} onPointerCancel={stop}>
      {Array.from({ length: days }, (_, i) => <path key={i} d={`M${X((i + 1) * d.prob.dayMin)},0V${H}`} className="day" />)}
      {seg.map((s, i) => <rect key={i} x={X(s.a)} y={2 + s.row * (rowH + 3)} width={Math.max(0.4, X(s.b) - X(s.a))} height={rowH} fill={PHASE_COLOR[s.k]} />)}
      {trucks > 0 && d.res.trips.map((tr) => <rect key={tr.id} x={X(tr.gateIn)} y={2 + rows * (rowH + 3) + ((tr.truck % 3) * rowH) / 3} width={Math.max(0.4, X(tr.gateOut) - X(tr.gateIn))} height={rowH / 3} fill="#64748b" />)}
      <path d={`M${X(t)},0V${H}`} className="playhead" />
    </svg>
  );
}

/** KPI overlay drawn into the recorded video (fixed dark style so it reads on any scene). */
function drawHud(ctx: CanvasRenderingContext2D, W: number, H: number, s: Snapshot, o: { label: string; clock: string; elapsed: string; cranes: string[]; t: TFunction }) {
  const k = Math.max(0.7, Math.min(1.6, W / 1400));
  const font = (px: number, w = 400) => `${w} ${Math.round(px * k)}px 'IBM Plex Sans Thai', 'Noto Sans Thai', system-ui, sans-serif`;
  const panel = (x: number, y: number, w: number, h: number) => { ctx.fillStyle = 'rgba(24,24,27,0.78)'; ctx.beginPath(); ctx.roundRect(x, y, w, h, 10 * k); ctx.fill(); ctx.fillStyle = '#dc2626'; ctx.fillRect(x, y + 8 * k, 3 * k, h - 16 * k); };
  const pad = 14 * k;
  // clock panel
  const pw = 300 * k, ph = 118 * k + s.cranes.length * 20 * k;
  panel(pad, pad, pw, ph);
  ctx.fillStyle = '#a1a1aa'; ctx.font = font(12); ctx.fillText(o.label, pad + 14 * k, pad + 22 * k);
  ctx.fillStyle = '#fafafa'; ctx.font = font(28, 700); ctx.fillText(o.clock, pad + 14 * k, pad + 54 * k);
  ctx.fillStyle = '#d4d4d8'; ctx.font = font(12); ctx.fillText(o.elapsed, pad + 14 * k, pad + 74 * k);
  const pct = s.total ? s.installed / s.total : 0;
  ctx.fillStyle = '#3f3f46'; ctx.fillRect(pad + 14 * k, pad + 84 * k, pw - 28 * k, 6 * k);
  ctx.fillStyle = '#dc2626'; ctx.fillRect(pad + 14 * k, pad + 84 * k, (pw - 28 * k) * pct, 6 * k);
  ctx.fillStyle = '#fafafa'; ctx.font = font(12, 600); ctx.fillText(`${s.installed}/${s.total} · ${(pct * 100).toFixed(0)}%`, pad + 14 * k, pad + 106 * k);
  s.cranes.forEach((c, i) => {
    const y = pad + 126 * k + i * 20 * k;
    ctx.fillStyle = CRANE_COLORS[i % CRANE_COLORS.length]; ctx.fillRect(pad + 14 * k, y - 9 * k, 9 * k, 9 * k);
    ctx.fillStyle = '#fafafa'; ctx.font = font(12, 600); ctx.fillText(o.cranes[i] ?? '', pad + 28 * k, y);
    ctx.fillStyle = PHASE_COLOR[c.phase]; ctx.beginPath(); ctx.roundRect(pad + 110 * k, y - 11 * k, 80 * k, 15 * k, 7 * k); ctx.fill();
    ctx.fillStyle = '#18181b'; ctx.font = font(11, 600); ctx.fillText(o.t(`sim.ph.${c.phase}`), pad + 118 * k, y);
    ctx.fillStyle = '#a1a1aa'; ctx.font = font(11); ctx.fillText(s.t > 0 ? `${((c.busy / s.t) * 100).toFixed(0)}%` : '', pad + 200 * k, y);
  });
  // KPI tiles (top right)
  const tiles: [string, string, string][] = [
    [o.t('plan.kpi.cost'), Math.round(s.cost).toLocaleString(), 'THB'],
    [o.t('plan.kpi.carbon'), s.carbon.toFixed(1), 'kgCO₂e'],
    [o.t('plan.kpi.congestion'), s.congestion.toFixed(0), o.t('common.unit.min')],
    [o.t('res.trucks'), String(s.trucksOnSite), ''],
    [o.t('res.yard'), String(s.yardStock), ''],
  ];
  const tw = 150 * k, th = 58 * k;
  tiles.forEach(([a, b, u], i) => {
    const x = W - pad - tw, y = pad + i * (th + 8 * k);
    panel(x, y, tw, th);
    ctx.fillStyle = '#a1a1aa'; ctx.font = font(11); ctx.fillText(a, x + 14 * k, y + 18 * k);
    ctx.fillStyle = '#fafafa'; ctx.font = font(19, 700); ctx.fillText(b, x + 14 * k, y + 42 * k);
    const bw = ctx.measureText(b).width;
    ctx.fillStyle = '#a1a1aa'; ctx.font = font(10); ctx.fillText(u, x + 20 * k + bw, y + 42 * k);
  });
  ctx.fillStyle = 'rgba(250,250,250,0.6)'; ctx.font = font(10); ctx.fillText('PCO · precast crane optimizer', pad, H - pad);
}


/** Real playback length for a speed option ("~45 s", "~6 min", "~1.5 h"). */
function playLen(t: TFunction, sec: number) {
  if (sec < 90) return t('sim.lenS', { n: Math.max(1, Math.round(sec)) });
  if (sec < 5400) return t('sim.lenM', { n: Math.round(sec / 60) });
  return t('sim.lenH', { n: (sec / 3600).toFixed(1) });
}
