import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../store';
import { PlanCanvas, type Tool } from '../site/PlanCanvas';
import { effectiveBaseSize, useCandidates, useFootprints } from '../site/derived';
import { calibrateTwoPoint, CRS_LIST, fromMapConversion, toLocal, toSurvey } from '../site/georef';
import { polygonArea, polylineLength } from '../site/geom';
import { LAYERS, layerDef, type CrsId, type LayerId, type Shape, type ShapeProps, type Vec2 } from '../site/types';
import { Icon } from '../components/Icon';
import { NumField } from '../components/fields';
import { TWO_LANE_MIN_WIDTH } from '../engine/roads';

const TOOLS: { id: Tool; icon: string; key: string }[] = [
  { id: 'select', icon: 'cursor', key: 'V' },
  { id: 'line', icon: 'pen', key: 'L' },
  { id: 'rect', icon: 'rect', key: 'R' },
  { id: 'point', icon: 'pin', key: 'P' },
  { id: 'measure', icon: 'tape', key: 'T' },
  { id: 'pan', icon: 'hand', key: 'H' },
];

export function SitePage() {
  const { t } = useTranslation();
  const page = useApp((s) => s.page);
  const site = useApp((s) => s.project!.site);
  const craneData = useApp((s) => s.project!.cranes);
  const updateSite = useApp((s) => s.updateSite);
  const undo = useApp((s) => s.undoSite), redo = useApp((s) => s.redoSite);
  const canUndo = useApp((s) => s.sitePast.length > 0), canRedo = useApp((s) => s.siteFuture.length > 0);
  const [tool, setTool] = useState<Tool>('select');
  const [activeLayer, setActiveLayer] = useState<LayerId>('boundary');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pick, setPick] = useState<((p: Vec2) => void) | null>(null);
  const footprints = useFootprints();
  const candidates = useCandidates();

  const chooseLayer = (id: LayerId) => {
    setActiveLayer(id);
    const k = layerDef(id).kind;
    if (k === 'point') setTool('point');
    else if (tool === 'point' || tool === 'select' || tool === 'pan' || tool === 'measure') setTool('line');
    else if (k === 'polyline' && tool === 'rect') setTool('line');
  };

  useEffect(() => {
    if (page !== 'site') return;
    const onKey = (e: KeyboardEvent) => {
      const tg = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || tg.tagName === 'INPUT' || tg.tagName === 'SELECT' || tg.tagName === 'TEXTAREA') return;
      const found = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (found) setTool(found.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [page]);

  const requestPick = useCallback((cb: (p: Vec2) => void) => setPick(() => (p: Vec2) => { cb(p); setPick(null); }), []);
  const selected = site.shapes.find((s) => s.id === selectedId) ?? null;

  return (
    <div className="site-page">
      <div className="toolrail">
        {TOOLS.map((x) => (
          <button key={x.id} className={'tool' + (tool === x.id ? ' on' : '')} onClick={() => setTool(x.id)} title={`${t(`site.tools.${x.id}`)} (${x.key})`}>
            <Icon name={x.icon} size={18} />
          </button>
        ))}
        <span className="sep" />
        <button className="tool" onClick={undo} disabled={!canUndo} title={t('site.undo') + ' (Ctrl+Z)'}><Icon name="undo" size={18} /></button>
        <button className="tool" onClick={redo} disabled={!canRedo} title={t('site.redo') + ' (Ctrl+Y)'}><Icon name="redo" size={18} /></button>
      </div>

      <div className="plan-wrap">
        <div className="plan-head">
          <span className="chip strong" style={{ ['--c' as string]: layerDef(activeLayer).color } as React.CSSProperties}><i className="sw" />{t(`site.layers.${activeLayer}`)}</span>
          <span className="muted small">{t(`site.toolHint.${tool}`, { kind: t(`site.kind.${layerDef(activeLayer).kind}`) })}</span>
        </div>
        <PlanCanvas tool={tool} activeLayer={activeLayer} selectedId={selectedId} onSelect={setSelectedId}
          footprints={footprints} candidates={candidates.points} pickRequest={pick} onToolDone={() => setTool('select')} />
      </div>

      <aside className="panel site-panel">
        <section>
          <h3 className="section-title">{t('site.layersTitle')}</h3>
          <ul className="layer-list">
            {LAYERS.map((l) => {
              const count = site.shapes.filter((s) => s.layer === l.id).length;
              const hidden = site.hiddenLayers.includes(l.id);
              return (
                <li key={l.id} className={activeLayer === l.id ? 'on' : ''} onClick={() => chooseLayer(l.id)}>
                  <input type="checkbox" checked={!hidden} onClick={(e) => e.stopPropagation()} title={t('model.show')}
                    onChange={() => updateSite((s) => ({ ...s, hiddenLayers: hidden ? s.hiddenLayers.filter((x) => x !== l.id) : [...s.hiddenLayers, l.id] }), false)} />
                  <i className="sw" style={{ background: l.color }} />
                  <span>{t(`site.layers.${l.id}`)}</span>
                  <span className="muted small">{t(`site.kind.${l.kind}`)}</span>
                  <b className="count">{count || ''}</b>
                </li>
              );
            })}
          </ul>
        </section>

        {selected ? <ShapeCard shape={selected} onDelete={() => setSelectedId(null)} /> : <p className="muted small hint-card">{t('site.noSelection')}</p>}

        <section className="card-sec">
          <h3 className="section-title">{t('site.cranes.title')}</h3>
          <div className="form-grid">
            <NumField label={t('site.cranes.base')} unit="m" value={site.settings.craneBaseSize} min={1} step={0.5}
              onChange={(v) => v != null && updateSite((s) => ({ ...s, settings: { ...s.settings, craneBaseSize: v } }))} />
            <NumField label={t('site.cranes.clearance')} unit="m" value={site.settings.craneClearance} min={0} step={0.5}
              onChange={(v) => v != null && updateSite((s) => ({ ...s, settings: { ...s.settings, craneClearance: v } }))} />
            <NumField label={t('site.snapGrid')} unit="m" value={site.settings.snapGrid} min={0} step={0.1}
              onChange={(v) => v != null && updateSite((s) => ({ ...s, settings: { ...s.settings, snapGrid: v } }), false)} />
          </div>
          <p className="small">
            <b className="accent-text">{candidates.points.length.toLocaleString()}</b> {t('site.cranes.candidates')}
            {candidates.rejected > 0 && <span className="muted"> · {t('site.cranes.rejected', { n: candidates.rejected.toLocaleString() })}</span>}
          </p>
          {(() => { const b = effectiveBaseSize({ site, cranes: craneData }); return (<>
            <p className="muted small">{t('site.cranes.offsetInfo', { zone: (b / 2).toFixed(2), bldg: (b / 2 + site.settings.craneClearance).toFixed(2) })}</p>
            {b > site.settings.craneBaseSize + 1e-9 && <p className="small">{t('site.cranes.baseFromType', { b: b.toFixed(1) })}</p>}
          </>); })()}
          {!site.shapes.some((s) => s.layer === 'craneZone') && <p className="muted small">{t('site.cranes.needZone')}</p>}
        </section>

        <GeorefCard requestPick={requestPick} picking={!!pick} cancelPick={() => setPick(null)} />
        <PasteCard activeLayer={activeLayer} onCreated={setSelectedId} />
      </aside>
    </div>
  );
}

function ShapeCard({ shape, onDelete }: { shape: Shape; onDelete(): void }) {
  const { t } = useTranslation();
  const georef = useApp((s) => s.project!.site.georef);
  const updateSite = useApp((s) => s.updateSite);
  const def = layerDef(shape.layer);
  const setProps = (p: Partial<ShapeProps>) => updateSite((s) => ({ ...s, shapes: s.shapes.map((x) => (x.id === shape.id ? { ...x, props: { ...x.props, ...p } } : x)) }));
  const setPoint = (i: number, p: Vec2) => updateSite((s) => ({ ...s, shapes: s.shapes.map((x) => (x.id === shape.id ? { ...x, points: x.points.map((q, k) => (k === i ? p : q)) } : x)) }));
  const showSurvey = georef.source !== 'none';
  return (
    <section className="card-sec sel-card" style={{ ['--c' as string]: def.color } as React.CSSProperties}>
      <div className="list-head">
        <h3 className="section-title"><i className="sw" />{t(`site.layers.${shape.layer}`)}</h3>
        <select className="sm-select" value={shape.layer} onChange={(e) => {
          const to = e.target.value as LayerId;
          if (layerDef(to).kind !== def.kind) return;
          updateSite((s) => ({ ...s, shapes: s.shapes.map((x) => (x.id === shape.id ? { ...x, layer: to, props: { ...layerDef(to).defaults, name: x.props.name } } : x)) }));
        }} title={t('site.moveLayer')}>
          {LAYERS.filter((l) => l.kind === def.kind).map((l) => <option key={l.id} value={l.id}>{t(`site.layers.${l.id}`)}</option>)}
        </select>
        <button className="btn sm ghost icon-only" title={t('common.remove') + ' (Del)'} onClick={() => { updateSite((s) => ({ ...s, shapes: s.shapes.filter((x) => x.id !== shape.id) })); onDelete(); }}><Icon name="trash" /></button>
      </div>
      <div className="form-grid">
        <label className="field field-span">
          <span>{t('model.name')}</span>
          <input value={shape.props.name ?? ''} onChange={(e) => setProps({ name: e.target.value || undefined })} placeholder={t(`site.layers.${shape.layer}`)} />
        </label>
        {shape.layer === 'obstacle' && <NumField label={t('site.props.height')} unit="m" value={shape.props.height} min={0} onChange={(v) => v != null && setProps({ height: v })} />}
        {shape.layer === 'yard' && <>
          <NumField label={t('site.props.capacity')} unit={t('site.props.pcs')} value={shape.props.capacity} min={0} step={1} onChange={(v) => v != null && setProps({ capacity: v })} title={t('site.props.capacityHint')} />
          <NumField label={t('site.props.stackLayers')} unit={t('site.props.layers')} value={shape.props.stackLayers ?? 4} min={1} max={12} step={1} onChange={(v) => v != null && setProps({ stackLayers: v })} title={t('site.props.stackHint')} />
          <p className="small muted">{t('site.props.yardNote')}</p>
        </>}
        {shape.layer === 'holding' && <>
          <NumField label={t('site.props.holdCap')} unit={t('site.props.trucks')} value={shape.props.capacity} min={0} step={1} onChange={(v) => v != null && setProps({ capacity: v })} title={t('site.props.holdCapHint')} />
          <p className="small muted field-span">{t('site.props.holdNote')}</p>
        </>}
        {shape.layer === 'craneZone' && <NumField label={t('site.props.gridSpacing')} unit="m" value={shape.props.gridSpacing} min={0.5} step={0.5} onChange={(v) => v != null && setProps({ gridSpacing: v })} />}
        {shape.layer === 'road' && <>
          <NumField label={t('site.props.width')} unit="m" value={shape.props.width} min={2} onChange={(v) => v != null && setProps({ width: v })} title={t('site.props.widthHint', { w: TWO_LANE_MIN_WIDTH })} />
          <div className="field field-span">
            <span>{t('site.props.traffic')}</span>
            <div className="seg sm">
              <button className={!shape.props.oneWay ? 'on' : ''} onClick={() => setProps({ oneWay: false })} title={t('site.props.twoWayHint')}>{t('site.props.twoWay')}</button>
              <button className={shape.props.oneWay ? 'on' : ''} onClick={() => setProps({ oneWay: true })} title={t('site.props.oneWayHint')}>{t('site.props.oneWay')}</button>
            </div>
          </div>
          <p className={'small field-span ' + (!shape.props.oneWay && (shape.props.width ?? 7) < TWO_LANE_MIN_WIDTH ? 'warn-text' : 'muted')}>
            {shape.props.oneWay ? t('site.props.oneWayNote') : (shape.props.width ?? 7) >= TWO_LANE_MIN_WIDTH ? t('site.props.twoLaneOk', { w: TWO_LANE_MIN_WIDTH }) : t('site.props.twoLaneNarrow', { w: TWO_LANE_MIN_WIDTH })}
          </p>
          {shape.props.oneWay && <button className="btn sm field-span" onClick={() => updateSite((s) => ({ ...s, shapes: s.shapes.map((x) => (x.id === shape.id ? { ...x, points: x.points.slice().reverse() } : x)) }))}>⇄ {t('site.props.reverse')}</button>}
        </>}
        {shape.layer === 'gate' && (
          <label className="field">
            <span>{t('site.props.gateUse')}</span>
            <select value={shape.props.gateUse ?? 'both'} onChange={(e) => setProps({ gateUse: e.target.value as 'both' | 'in' | 'out' })}>
              {(['both', 'in', 'out'] as const).map((u) => <option key={u} value={u}>{t(`site.props.gate.${u}`)}</option>)}
            </select>
          </label>
        )}
        {shape.layer === 'bay' && <>
          <NumField label={t('site.props.length')} unit="m" value={shape.props.length} min={4} onChange={(v) => v != null && setProps({ length: v })} />
          <NumField label={t('site.props.bayWidth')} unit="m" value={shape.props.bayWidth} min={2} onChange={(v) => v != null && setProps({ bayWidth: v })} />
        </>}
        {(shape.layer === 'bay' || shape.layer === 'gate') && <NumField label={t('site.props.heading')} unit="°" value={shape.props.headingDeg} step={5} onChange={(v) => v != null && setProps({ headingDeg: v })} />}
      </div>
      {def.kind !== 'point' && (
        <p className="small muted">
          {def.kind === 'polygon'
            ? <>{t('site.props.area')} <b>{polygonArea(shape.points).toFixed(2)}</b> m² · {t('site.props.perimeter')} <b>{polylineLength(shape.points, true).toFixed(2)}</b> m</>
            : <>{t('site.props.lengthTotal')} <b>{polylineLength(shape.points).toFixed(2)}</b> m</>}
        </p>
      )}
      <div className="tbl-scroll coords">
        <table className="tbl compact">
          <thead><tr><th>#</th><th className="num">X</th><th className="num">Y</th>{showSurvey && <><th className="num">E</th><th className="num">N</th></>}</tr></thead>
          <tbody>
            {shape.points.map((p, i) => {
              const q = toSurvey(georef, p);
              return (
                <tr key={i}>
                  <td className="muted">{i + 1}</td>
                  <td className="num"><CoordInput v={p[0]} onSet={(v) => setPoint(i, [v, p[1]])} /></td>
                  <td className="num"><CoordInput v={p[1]} onSet={(v) => setPoint(i, [p[0], v])} /></td>
                  {showSurvey && <>
                    <td className="num"><CoordInput v={q[0]} wide onSet={(v) => setPoint(i, toLocal(georef, [v, q[1]]))} /></td>
                    <td className="num"><CoordInput v={q[1]} wide onSet={(v) => setPoint(i, toLocal(georef, [q[0], v]))} /></td>
                  </>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Commits on blur/Enter so typing a long coordinate does not move the shape on every key. */
function CoordInput({ v, onSet, wide }: { v: number; onSet(v: number): void; wide?: boolean }) {
  const [text, setText] = useState(v.toFixed(3));
  useEffect(() => { setText(v.toFixed(3)); }, [v]);
  const commit = () => { const n = Number(text); if (text.trim() !== '' && Number.isFinite(n) && Math.abs(n - v) > 1e-9) onSet(n); else setText(v.toFixed(3)); };
  return <input className={'cell' + (wide ? ' wide' : '')} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
}

function GeorefCard({ requestPick, picking, cancelPick }: { requestPick(cb: (p: Vec2) => void): void; picking: boolean; cancelPick(): void }) {
  const { t } = useTranslation();
  const project = useApp((s) => s.project!);
  const g = project.site.georef;
  const updateSite = useApp((s) => s.updateSite);
  const set = (p: Partial<typeof g>) => updateSite((s) => ({ ...s, georef: { ...s.georef, ...p, source: p.source ?? (s.georef.source === 'none' ? 'manual' : s.georef.source === 'ifc' ? 'manual' : s.georef.source) } }));
  const [pairs, setPairs] = useState<{ local: string; survey: string }[]>([{ local: '', survey: '' }, { local: '', survey: '' }]);
  const [fitMsg, setFitMsg] = useState<string | null>(null);
  const parse = (s: string): Vec2 | null => { const m = s.split(/[,;\s]+/).filter(Boolean).map(Number); return m.length === 2 && m.every(Number.isFinite) ? [m[0], m[1]] : null; };

  const fit = () => {
    const a = parse(pairs[0].local), b = parse(pairs[1].local), A = parse(pairs[0].survey), B = parse(pairs[1].survey);
    if (!a || !b || !A || !B) { setFitMsg(t('site.geo.needPairs')); return; }
    try {
      const r = calibrateTwoPoint(a, b, A, B, g.crs);
      const { fittedScale, ...geo } = r;
      updateSite((s) => ({ ...s, georef: geo }));
      setFitMsg(t('site.geo.fitted', { rot: geo.rotationDeg.toFixed(4), ppm: ((fittedScale - 1) * 1e6).toFixed(0) }));
    } catch (e) { setFitMsg(e instanceof Error ? e.message : String(e)); }
  };
  const mc = project.model?.mapConversion;

  return (
    <section className="card-sec">
      <div className="list-head">
        <h3 className="section-title">{t('site.geo.title')}</h3>
        <span className={'tag ' + g.source}>{t(`site.geo.src.${g.source}`)}</span>
      </div>
      <div className="form-grid">
        <label className="field field-span">
          <span>{t('site.geo.crs')}</span>
          <select value={g.crs} onChange={(e) => set({ crs: e.target.value as CrsId })}>
            {CRS_LIST.map((c) => <option key={c.id} value={c.id}>{t(`site.geo.crsName.${c.id}`)}</option>)}
          </select>
        </label>
        <NumField label="E₀" unit="m" value={g.e0} step={0.001} onChange={(v) => v != null && set({ e0: v })} title={t('site.geo.e0Hint')} />
        <NumField label="N₀" unit="m" value={g.n0} step={0.001} onChange={(v) => v != null && set({ n0: v })} />
        <NumField label={t('site.geo.rotation')} unit="°" value={g.rotationDeg} step={0.0001} onChange={(v) => v != null && set({ rotationDeg: v })} title={t('site.geo.rotHint')} />
      </div>
      {mc && <button className="btn sm" onClick={() => updateSite((s) => ({ ...s, georef: fromMapConversion(mc, project.model!.modelOffset, g.crs) }))}>{t('site.geo.useIfc')}</button>}
      <details className="calib">
        <summary>{t('site.geo.twoPoint')}</summary>
        <p className="muted small">{t('site.geo.twoPointHint')}</p>
        {pairs.map((pr, i) => (
          <div key={i} className="pair-row">
            <b>P{i + 1}</b>
            <input placeholder={t('site.geo.localPh')} value={pr.local} onChange={(e) => setPairs((ps) => ps.map((x, k) => (k === i ? { ...x, local: e.target.value } : x)))} />
            <button className="btn sm icon-only" title={t('site.geo.pick')} onClick={() => (picking ? cancelPick() : requestPick((p) => setPairs((ps) => ps.map((x, k) => (k === i ? { ...x, local: `${p[0].toFixed(3)}, ${p[1].toFixed(3)}` } : x)))))}><Icon name="pin" /></button>
            <input placeholder={t('site.geo.surveyPh')} value={pr.survey} onChange={(e) => setPairs((ps) => ps.map((x, k) => (k === i ? { ...x, survey: e.target.value } : x)))} />
          </div>
        ))}
        <button className="btn sm primary" onClick={fit}>{t('site.geo.fit')}</button>
        {fitMsg && <p className="small">{fitMsg}</p>}
      </details>
    </section>
  );
}

function PasteCard({ activeLayer, onCreated }: { activeLayer: LayerId; onCreated(id: string): void }) {
  const { t } = useTranslation();
  const georef = useApp((s) => s.project!.site.georef);
  const updateSite = useApp((s) => s.updateSite);
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'survey' | 'local'>(georef.source !== 'none' ? 'survey' : 'local');
  const [msg, setMsg] = useState<string | null>(null);
  const pts = useMemo(() => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
    const nums = l.split(/[,;\t ]+/).map(Number).filter((n) => Number.isFinite(n));
    return nums.length >= 2 ? (nums.slice(-2) as Vec2) : null; // "name,E,N" or "E,N"
  }), [text]);
  const valid = pts.filter((p): p is Vec2 => !!p);
  const def = layerDef(activeLayer);
  const need = def.kind === 'polygon' ? 3 : def.kind === 'polyline' ? 2 : 1;

  const create = () => {
    if (valid.length < need) { setMsg(t('site.paste.need', { n: need })); return; }
    const local = valid.map((p) => (mode === 'survey' ? toLocal(georef, p) : p));
    const shapes: Shape[] = def.kind === 'point'
      ? local.map((p) => ({ id: Math.random().toString(36).slice(2, 10), layer: activeLayer, points: [p], props: { ...def.defaults } }))
      : [{ id: Math.random().toString(36).slice(2, 10), layer: activeLayer, points: local, props: { ...def.defaults } }];
    updateSite((s) => ({ ...s, shapes: [...s.shapes, ...shapes] }));
    onCreated(shapes[0].id);
    setMsg(t('site.paste.done', { n: shapes.length }));
    setText('');
  };

  return (
    <details className="card-sec">
      <summary className="section-title">{t('site.paste.title')}</summary>
      <p className="muted small">{t('site.paste.hint', { layer: t(`site.layers.${activeLayer}`) })}</p>
      <div className="seg sm">
        <button className={mode === 'survey' ? 'on' : ''} onClick={() => setMode('survey')} disabled={georef.source === 'none'}>E, N</button>
        <button className={mode === 'local' ? 'on' : ''} onClick={() => setMode('local')}>X, Y</button>
      </div>
      <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={'P1, 662100.250, 1521330.125\nP2, 662140.250, 1521330.125\n…'} />
      <div className="btn-row">
        <button className="btn sm primary" onClick={create} disabled={!valid.length}>{t('site.paste.create', { n: valid.length })}</button>
        {msg && <span className="small muted">{msg}</span>}
      </div>
    </details>
  );
}
