import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../store';
import { useModelCache } from '../ifc/cache';
import { parseIfc } from '../ifc/load';
import { readModelFile, saveModelFile } from '../project/fs';
import { elementWeight, groundZ, guessStage, toElevation, type ElementRecord, type Stage } from '../project/schema';
import { fromMapConversion } from '../site/georef';
import { routeChoice } from '../engine/plan';
import type { RouteChoice } from '../engine/settings';
import { siteOverlay, useCandidates } from '../site/derived';
import { ModelViewer, type ViewerColors } from '../viewer/ModelViewer';
import { Icon } from '../components/Icon';

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const viewerColors = (): ViewerColors => ({
  base: css('--model-base'), precast: css('--accent'), selected: css('--select'),
  hover: css('--hover'), background: css('--viewport'), grid: css('--grid'), soil: css('--soil'),
});
const fmt = (n: number, d = 2) => n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
const ROW_LIMIT = 400;
/** Project id currently being re-parsed (guards StrictMode double effects). */
let reparsing: string | null = null;

/** Parser progress → one rising 1–100% figure: geometry fills 3–97%, never goes backwards. */
function ifcProgress(done: number, total: number) {
  const cache = useModelCache.getState();
  const f = 0.03 + 0.94 * Math.min(1, total ? done / total : 0);
  cache.set({ progress: Math.max(cache.progress ?? 0, f) });
}
/** The shown % climbs one step at a time toward the parser's figure (1, 2, 3 … 100), never back. */
function useCountUp(target: number) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (target <= 0) { setShown(0); return; }
    if (shown >= target) return;
    const id = setTimeout(() => setShown((s) => Math.min(target, s + Math.max(1, Math.round((target - s) / 5)))), 12);
    return () => clearTimeout(id);
  }, [target, shown]);
  return shown;
}

export function ModelPage() {
  const { t } = useTranslation();
  const project = useApp((s) => s.project)!;
  const dir = useApp((s) => s.dir)!;
  const update = useApp((s) => s.update);
  const patch = useApp((s) => s.patchElements);
  const selected = useApp((s) => s.selectedIds);
  const select = useApp((s) => s.select);
  const cache = useModelCache();
  const host = useRef<HTMLDivElement>(null);
  const viewer = useRef<ModelViewer | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [showOnly, setShowOnly] = useState(false);
  const [listFilter, setListFilter] = useState<'precast' | 'all' | 'selected'>('all');
  const [query, setQuery] = useState('');
  const hiddenIds = useApp((s) => s.hiddenIds);
  const setHidden = useApp((s) => s.setHidden);
  const [boxMode, setBoxMode] = useState(false);
  // Element list height (drag the bar above it); remembered between visits.
  const [listH, setListH] = useState(() => Number(localStorage.getItem('pco.model.listH')) || 360);
  useEffect(() => { localStorage.setItem('pco.model.listH', String(Math.round(listH))); }, [listH]);
  const dragList = (ev: React.PointerEvent) => {
    ev.preventDefault();
    const panel = (ev.currentTarget as HTMLElement).parentElement!, y0 = ev.clientY, h0 = Math.min(listH, panel.clientHeight - 60), max = panel.clientHeight - 60;
    const move = (e: PointerEvent) => setListH(Math.max(140, Math.min(max, h0 + (y0 - e.clientY))));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); document.body.classList.remove('resizing-v'); };
    document.body.classList.add('resizing-v');
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };
  const [rowLimit, setRowLimit] = useState(ROW_LIMIT);
  /** Last clicked list row (anchor for Shift+click ranges). */
  const anchor = useRef<number | null>(null);

  // Viewer lifecycle
  useEffect(() => {
    if (!host.current) return;
    const v = new ModelViewer(host.current, viewerColors());
    viewer.current = v;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => v.setColors(viewerColors());
    mq.addEventListener('change', onScheme);
    return () => { mq.removeEventListener('change', onScheme); v.dispose(); viewer.current = null; };
  }, []);

  useEffect(() => {
    const v = viewer.current;
    if (!v) return;
    v.onPick = (id, additive) => { if (id == null && additive) return; select(id == null ? [] : [id], additive ? 'toggle' : 'replace'); };
    v.onBoxSelect = (ids, additive) => select(ids, additive ? 'add' : 'replace');
  }, [select]);
  useEffect(() => { if (viewer.current) viewer.current.boxMode = boxMode; }, [boxMode]);

  // Re-parse model.ifc when opening a project that already has a model.
  useEffect(() => {
    if (!project.model || (cache.meshes && cache.projectId === project.id) || (cache.progress != null && cache.progress < 1) || reparsing === project.id) return;
    reparsing = project.id;
    void (async () => {
      const data = await readModelFile(dir);
      if (!data) { cache.set({ error: 'model.ifc missing in project folder' }); return; }
      cache.set({ progress: 0, error: null });
      try {
        const r = await parseIfc(data, ifcProgress);
        // Projects imported before plan outlines existed get them now (bounding boxes until then).
        if (useApp.getState().project?.elements.some((e) => !e.plan)) {
          const plans = new Map(r.elements.map((e) => [e.expressId, e.plan]));
          update((p) => ({ ...p, elements: p.elements.map((e) => (e.plan ? e : { ...e, plan: plans.get(e.expressId) })) }));
        }
        cache.set({ meshes: r.meshes, projectId: project.id, progress: 1 });
      } catch (e) { cache.set({ progress: null, error: e instanceof Error ? e.message : String(e) }); }
    })();
  }, [project.id, project.model, dir]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (viewer.current && cache.meshes && cache.projectId === project.id) viewer.current.load(cache.meshes);
  }, [cache.meshes, cache.projectId, project.id]);

  const precastIds = useMemo(() => new Set(project.elements.filter((e) => e.isPrecast).map((e) => e.expressId)), [project.elements]);
  const gz = useMemo(() => groundZ(project), [project.elements, project.settings, project.model]); // eslint-disable-line react-hooks/exhaustive-deps
  const offIds = useMemo(() => {
    const ht = new Set(project.settings.hiddenTypes), hs = new Set(project.settings.hiddenStoreys), below = !project.settings.showBelowGround;
    return new Set(project.elements.filter((e) => hiddenIds.has(e.expressId) || ht.has(e.ifcType) || hs.has(e.storey) || (below && e.max[2] < gz + 0.01)).map((e) => e.expressId));
  }, [project.elements, project.settings, gz, hiddenIds]);
  // Every hide / isolate / show-all is remembered, so "Undo hide" steps back one action at a time.
  const hideHistory = useRef<Set<number>[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const changeHidden = (next: Set<number>) => {
    hideHistory.current = [...hideHistory.current.slice(-49), hiddenIds];
    setUndoCount(hideHistory.current.length);
    setHidden(next);
  };
  const undoHide = () => {
    const prev = hideHistory.current.pop();
    setUndoCount(hideHistory.current.length);
    if (prev) setHidden(prev);
  };
  const hideSelected = () => { changeHidden(new Set([...hiddenIds, ...selected])); select([]); };
  const isolateSelected = () => { changeHidden(new Set(project.elements.filter((e) => !selected.has(e.expressId)).map((e) => e.expressId))); };
  const selHidden = [...selected].filter((id) => hiddenIds.has(id)).length;
  const unhideSelected = () => changeHidden(new Set([...hiddenIds].filter((id) => !selected.has(id))));
  useEffect(() => { viewer.current?.setGround(gz); }, [gz, cache.meshes]);
  useEffect(() => { viewer.current?.setStates(precastIds, selected, showOnly, offIds); }, [precastIds, selected, showOnly, offIds, cache.meshes]);
  const candidates = useCandidates();
  useEffect(() => { viewer.current?.setSite(siteOverlay(project), candidates.points); }, [project.site, candidates, cache.meshes]); // eslint-disable-line react-hooks/exhaustive-deps

  const importFile = async (file: File) => {
    const data = await file.arrayBuffer();
    cache.set({ progress: 0, error: null });
    try {
      const r = await parseIfc(data, ifcProgress);
      await saveModelFile(dir, data);
      const prev = new Map(project.elements.map((e) => [e.guid, e]));
      const elements: ElementRecord[] = r.elements.map((p) => {
        const old = prev.get(p.guid);
        return {
          ...p,
          isPrecast: old?.isPrecast ?? false,
          weightOverride: old?.weightOverride ?? null,
          stage: old?.stage ?? guessStage(p.ifcType),
          rigMinutes: old?.rigMinutes ?? null,
          installMinutes: old?.installMinutes ?? null,
        };
      });
      update((p) => ({
        ...p, elements,
        model: { fileName: file.name, schema: r.schema, importedAt: new Date().toISOString(), coordinationMatrix: r.coordinationMatrix, modelOffset: r.modelOffset, mapConversion: r.mapConversion },
        // Take survey georeference from IfcMapConversion unless the user already set one.
        site: r.mapConversion && (p.site.georef.source === 'none' || p.site.georef.source === 'ifc')
          ? { ...p.site, georef: fromMapConversion(r.mapConversion, r.modelOffset, p.site.georef.crs) } : p.site,
      }));
      select([]);
      cache.set({ meshes: r.meshes, projectId: project.id, progress: 1 });
    } catch (e) {
      cache.set({ progress: null, error: e instanceof Error ? e.message : String(e) });
    }
  };

  // Aggregates
  const s = project.settings;
  const precast = project.elements.filter((e) => e.isPrecast);
  const precastWeight = precast.reduce((a, e) => a + elementWeight(e, s), 0);
  const types = useMemo(() => {
    const m = new Map<string, { type: string; count: number; precast: number; ids: number[] }>();
    for (const e of project.elements) {
      const r = m.get(e.ifcType) ?? { type: e.ifcType, count: 0, precast: 0, ids: [] };
      r.count++; if (e.isPrecast) r.precast++; r.ids.push(e.expressId); m.set(e.ifcType, r);
    }
    return [...m.values()].sort((a, b) => b.count - a.count);
  }, [project.elements]);

  const storeys = useMemo(() => {
    const m = new Map<string, { name: string; count: number; precast: number; ids: number[]; z: number }>();
    for (const e of project.elements) {
      const r = m.get(e.storey) ?? { name: e.storey, count: 0, precast: 0, ids: [], z: Infinity };
      r.count++; if (e.isPrecast) r.precast++; r.ids.push(e.expressId); r.z = Math.min(r.z, e.min[2]); m.set(e.storey, r);
    }
    return [...m.values()].sort((a, b) => a.z - b.z);
  }, [project.elements]);
  const [layerTab, setLayerTab] = useState<'type' | 'storey'>('type');
  /** Per-element route (spec item 8); null = follow the type setting on the Optimize page. */
  const setRoute = (ids: Iterable<number>, r: RouteChoice | null) => update((p) => {
    const m = { ...p.plan.routeByElement };
    for (const id of ids) { if (r == null) delete m[String(id)]; else m[String(id)] = r; }
    return { ...p, plan: { ...p.plan, routeByElement: m } };
  });
  const toggleHidden = (key: 'hiddenTypes' | 'hiddenStoreys', v: string) =>
    update((p) => {
      const cur = p.settings[key];
      return { ...p, settings: { ...p.settings, [key]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] } };
    });

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    // Stable order (no jumping rows), so Shift+click ranges mean what the user sees.
    return project.elements.filter((e) => (listFilter === 'all' || (listFilter === 'precast' ? e.isPrecast : selected.has(e.expressId)))
      && (!q || e.name.toLowerCase().includes(q) || e.ifcType.toLowerCase().includes(q) || e.storey.toLowerCase().includes(q)));
  }, [project.elements, listFilter, query, listFilter === 'selected' ? selected : null]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Row click: plain = select one, Ctrl = toggle, Shift = range from the last clicked row (Ctrl+Shift adds the range). */
  const rowClick = (ev: React.MouseEvent, idx: number) => {
    const id = rows[idx].expressId;
    if (ev.shiftKey && anchor.current != null) {
      const a = rows.findIndex((r) => r.expressId === anchor.current);
      if (a >= 0) {
        const [i0, i1] = a < idx ? [a, idx] : [idx, a];
        select(rows.slice(i0, i1 + 1).map((r) => r.expressId), ev.ctrlKey || ev.metaKey ? 'add' : 'replace');
        window.getSelection()?.removeAllRanges();
        return;
      }
    }
    anchor.current = id;
    select([id], ev.ctrlKey || ev.metaKey ? 'toggle' : 'replace');
  };
  /** PC checkbox: Shift+click sets the whole range from the last clicked row; a selected row applies to the whole selection. */
  const pcClick = (ev: React.MouseEvent, idx: number, on: boolean) => {
    const id = rows[idx].expressId;
    if (ev.shiftKey && anchor.current != null) {
      const a = rows.findIndex((r) => r.expressId === anchor.current);
      if (a >= 0) { const [i0, i1] = a < idx ? [a, idx] : [idx, a]; patch(rows.slice(i0, i1 + 1).map((r) => r.expressId), { isPrecast: on }); anchor.current = id; return; }
    }
    anchor.current = id;
    patch(selected.has(id) && selected.size > 1 ? selected : [id], { isPrecast: on });
  };

  const loading = cache.progress != null;
  const shownPct = useCountUp(loading ? Math.round((cache.progress ?? 0) * 100) : 0);
  // Once the count reaches 100%, hold "File loaded" briefly, then close the overlay.
  useEffect(() => {
    if (shownPct < 100) return;
    const id = setTimeout(() => { const c = useModelCache.getState(); if ((c.progress ?? 0) >= 1) c.set({ progress: null }); }, 1000);
    return () => clearTimeout(id);
  }, [shownPct]);

  return (
    <div className="model-page">
      <div className="viewport-wrap">
        <div ref={host} className="viewport" />
        <div className="vp-toolbar">
          <button className="btn primary sm" onClick={() => fileInput.current?.click()} disabled={loading}>
            <Icon name="import" />{project.model ? t('model.replaceIfc') : t('model.importIfc')}
          </button>
          <input ref={fileInput} type="file" accept=".ifc" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void importFile(f); }} />
          {project.model && <span className="chip mono">{project.model.fileName} · {project.model.schema}</span>}
          <div className="spacer" />
          <button className={'btn sm' + (boxMode ? ' primary' : '')} onClick={() => setBoxMode((b) => !b)} title={t('model.boxHint')}><Icon name="rect" />{t('model.boxSelect')}</button>
          <button className="btn sm" disabled={!selected.size} onClick={hideSelected} title={t('model.hideSelHint')}>{t('model.hideSel')}</button>
          <button className="btn sm" disabled={!selected.size} onClick={isolateSelected} title={t('model.isolateHint')}>{t('model.isolate')}</button>
          <button className="btn sm" disabled={!undoCount} onClick={undoHide} title={t('model.undoHideHint')}><Icon name="undo" />{t('model.undoHide')}</button>
          <button className="btn sm" disabled={!hiddenIds.size} onClick={() => changeHidden(new Set())} title={t('model.showAllHint')}>{t('model.showAll', { n: hiddenIds.size })}</button>
          <label className="toggle sm"><input type="checkbox" checked={showOnly} onChange={(e) => setShowOnly(e.target.checked)} />{t('model.showOnly')}</label>
          <button className="btn sm" onClick={() => viewer.current?.fit(selected.size ? [...selected] : undefined)}><Icon name="fit" />{t('model.resetCam')}</button>
        </div>
        {!project.model && !loading && (
          <div className="vp-empty">
            <Icon name="model" size={40} />
            <h2>{t('model.empty')}</h2>
            <p className="muted">{t('model.emptyLead')}</p>
            <button className="btn primary" onClick={() => fileInput.current?.click()}><Icon name="import" />{t('model.importIfc')}</button>
          </div>
        )}
        {loading && (
          <div className="vp-loading">
            <div className="bar"><i style={{ width: `${shownPct}%` }} /></div>
            <span>{shownPct >= 100 ? <b className="ok-text">✓ {t('model.loaded')}</b> : t('model.loading', { pct: Math.max(1, shownPct) })}</span>
          </div>
        )}
        {cache.error && <div className="banner warn vp-error"><Icon name="alert" />{cache.error}</div>}
        <div className="vp-hint muted small">{boxMode ? t('model.hintBox') : t('model.hintClick')}</div>
      </div>

      <aside className="panel">
        <div className="panel-top">
        <div className="stats">
          <div className="stat"><span>{t('model.elements')}</span><b>{project.elements.length.toLocaleString()}</b></div>
          <div className="stat accent"><span>{t('model.precast')}</span><b>{precast.length.toLocaleString()}</b></div>
          <div className="stat"><span>{t('model.totalWeight')}</span><b>{fmt(precastWeight, 1)} <small>{t('common.unit.t')}</small></b></div>
        </div>

        <div className="form-grid">
          <label className="field">
            <span>{t('model.density')}</span>
            <span className="input-unit"><input type="number" step="0.05" min="0.5" max="5" value={s.densityTPerM3}
              onChange={(e) => { const v = Number(e.target.value); if (v > 0) update((p) => ({ ...p, settings: { ...p.settings, densityTPerM3: v } })); }} /><em>t/m³</em></span>
          </label>
          <label className="field">
            <span title={t('model.groundHint')}>{t('model.ground')} {s.groundElevation == null && <i className="tag">{t('model.auto')}</i>}</span>
            <span className="input-unit"><input type="number" step="0.05" value={s.groundElevation ?? Number(toElevation(project, gz).toFixed(3))}
              onChange={(e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v === null || Number.isFinite(v)) update((p) => ({ ...p, settings: { ...p.settings, groundElevation: v } })); }} /><em>m</em></span>
          </label>
          <div className="field">
            <span>&nbsp;</span>
            <div className="btn-row">
              <button className="btn sm" disabled={s.groundElevation == null} onClick={() => update((p) => ({ ...p, settings: { ...p.settings, groundElevation: null } }))} title={t('model.autoHint')}>{t('model.auto')}</button>
              <button className="btn sm" onClick={() => update((p) => ({ ...p, settings: { ...p.settings, groundElevation: 0 } }))} title={t('model.zeroHint')}>±0.00</button>
            </div>
          </div>
          <label className="toggle sm field-span">
            <input type="checkbox" checked={s.showBelowGround} onChange={(e) => update((p) => ({ ...p, settings: { ...p.settings, showBelowGround: e.target.checked } }))} />
            {t('model.showBelow')}
          </label>
        </div>

        {selected.size > 0 && (
          <div className="selbar">
            <b>{t('model.selection', { n: selected.size })}</b>
            <button className="btn sm primary" onClick={() => patch(selected, { isPrecast: true })}>{t('model.setPrecast')}</button>
            <button className="btn sm" onClick={() => patch(selected, { isPrecast: false })}>{t('model.unsetPrecast')}</button>
            <button className="btn sm ghost icon-only" title={t('model.clearSel')} onClick={() => select([])}><Icon name="x" /></button>
            <div className="selbar-row">
              <span className="small">{t('model.stage')}:</span>
              <div className="seg sm">
                {([0, 1, 2] as const).map((k) => <button key={k} onClick={() => patch(selected, { stage: k })}>{t(`model.stages.${k}`)}</button>)}
              </div>
              <span className="spacer" />
              <button className="btn sm" onClick={hideSelected}>{t('model.hideSel')}</button>
              {selHidden > 0 && <button className="btn sm" onClick={unhideSelected} title={t('model.unhideSelHint')}>{t('model.unhideSel', { n: selHidden })}</button>}
              <button className="btn sm" onClick={isolateSelected}>{t('model.isolate')}</button>
            </div>
            <div className="selbar-row">
              <span className="small">{t('model.routeFor')}</span>
              <div className="seg sm">
                {(['direct', 'yard', 'auto'] as RouteChoice[]).map((r) => <button key={r} onClick={() => setRoute(selected, r)}>{t(`plan.route.${r}`)}</button>)}
                <button onClick={() => setRoute(selected, null)} title={t('model.routeByTypeHint')}>{t('model.routeByType')}</button>
              </div>
            </div>
          </div>
        )}

        <div className="list-head">
          <h3 className="section-title">{t('model.layers')}</h3>
          <div className="seg sm">
            <button className={layerTab === 'type' ? 'on' : ''} onClick={() => setLayerTab('type')}>{t('model.type')}</button>
            <button className={layerTab === 'storey' ? 'on' : ''} onClick={() => setLayerTab('storey')}>{t('model.storey')}</button>
          </div>
        </div>
        {layerTab === 'storey' ? (
          <table className="tbl compact">
            <thead><tr><th className="chk">{t('model.show')}</th><th>{t('model.storey')}</th><th className="num">{t('model.count')}</th><th className="num">{t('model.precast')}</th></tr></thead>
            <tbody>
              {storeys.map((r) => (
                <tr key={r.name} onClick={() => select(r.ids)} className="clickable">
                  <td className="chk" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={!s.hiddenStoreys.includes(r.name)} onChange={() => toggleHidden('hiddenStoreys', r.name)} />
                  </td>
                  <td>{r.name || '—'}</td><td className="num">{r.count}</td><td className="num">{r.precast || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
        <table className="tbl compact">
          <thead><tr><th className="chk">{t('model.show')}</th><th className="chk" title={t('model.markType')}>PC</th><th>{t('model.type')}</th><th className="num">{t('model.count')}</th><th className="num">{t('model.precast')}</th></tr></thead>
          <tbody>
            {types.map((r) => (
              <tr key={r.type} onClick={() => select(r.ids)} className="clickable">
                <td className="chk" onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" checked={!s.hiddenTypes.includes(r.type)} onChange={() => toggleHidden('hiddenTypes', r.type)} aria-label={t('model.show')} />
                </td>
                <td className="chk" onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" checked={r.precast === r.count && r.count > 0}
                    ref={(el) => { if (el) el.indeterminate = r.precast > 0 && r.precast < r.count; }}
                    onChange={(e) => patch(r.ids, { isPrecast: e.target.checked })} aria-label={t('model.markType')} />
                </td>
                <td className="mono">{r.type.replace(/^IFC/, 'Ifc')}</td>
                <td className="num">{r.count}</td>
                <td className="num">{r.precast || ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        )}
        </div>

        <div className="split-v" onPointerDown={dragList} onDoubleClick={(ev) => { const max = (ev.currentTarget.parentElement?.clientHeight ?? 800) - 60; setListH((h) => (h < max - 20 ? max : 360)); }} title={t('model.resizeList')}><i /></div>
        <div className="panel-list" style={{ height: listH }}>
        <div className="list-head">
          <h3 className="section-title">{t('model.elements')}</h3>
          <div className="seg sm">
            <button className={listFilter === 'all' ? 'on' : ''} onClick={() => setListFilter('all')}>{t('model.filterAll')}</button>
            <button className={listFilter === 'precast' ? 'on' : ''} onClick={() => setListFilter('precast')}>{t('model.filterPrecast')}</button>
            <button className={listFilter === 'selected' ? 'on' : ''} onClick={() => setListFilter('selected')}>{t('model.filterSelected')}</button>
          </div>
          <input className="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('common.search')} />
        </div>
        <div className="tbl-scroll">
          <table className="tbl compact elements">
            <thead><tr>
              <th className="chk">PC</th><th>{t('model.name')}</th><th>{t('model.storey')}</th>
              <th className="num">{t('model.weight')} <small>t</small></th><th>{t('model.stage')}</th>
              <th className="num" title={t('model.rigFull')}>{t('model.rig')} <small>{t('common.unit.min')}</small></th>
              <th className="num" title={t('model.installFull')}>{t('model.install')} <small>{t('common.unit.min')}</small></th>
              <th title={t('model.routeHint')}>{t('model.route')}</th>
            </tr></thead>
            <tbody>
              {rows.slice(0, rowLimit).map((e, i) => (
                <ElementRow key={e.expressId} e={e} sel={selected.has(e.expressId)} off={hiddenIds.has(e.expressId)} onRow={(ev) => rowClick(ev, i)} onPc={(ev, on) => pcClick(ev, i, on)} />
              ))}
            </tbody>
          </table>
          {rows.length > rowLimit && <p className="muted small pad">+{(rows.length - rowLimit).toLocaleString()} … <button className="link-btn" onClick={() => setRowLimit((n) => n + ROW_LIMIT * 2)}>{t('model.showMore')}</button></p>}
          <p className="muted small pad">{t('model.listHint')}</p>
        </div>
        </div>
      </aside>
    </div>
  );
}

function ElementRow({ e, sel, off, onRow, onPc }: { e: ElementRecord; sel: boolean; off: boolean; onRow(ev: React.MouseEvent): void; onPc(ev: React.MouseEvent, on: boolean): void }) {
  const { t } = useTranslation();
  const s = useApp((st) => st.project!.settings);
  const patch = useApp((st) => st.patchElements);
  const w = elementWeight(e, s);
  const num = (v: string): number | null => (v.trim() === '' ? null : Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);
  return (
    <tr className={(sel ? 'sel ' : '') + (e.isPrecast ? 'pc ' : '') + (off ? 'is-hidden' : '')} title={off ? t('model.hiddenRow') : undefined} onMouseDown={(ev) => { if (ev.shiftKey) ev.preventDefault(); }} onClick={onRow}>
      <td className="chk" onClick={(ev) => ev.stopPropagation()}><input type="checkbox" checked={e.isPrecast} onChange={() => {}} onClick={(ev) => onPc(ev, !e.isPrecast)} /></td>
      <td title={`${e.ifcType} · ${e.guid}`}><span className="ellipsis">{e.name}</span></td>
      <td className="muted"><span className="ellipsis">{e.storey}</span></td>
      <td className="num" onClick={(ev) => ev.stopPropagation()}>
        <input className={'cell' + (e.weightOverride == null ? ' auto' : '')} type="number" step="0.1" min="0"
          placeholder={w.toFixed(2)} value={e.weightOverride ?? ''} title={e.weightOverride == null ? t('model.weightAuto') : ''}
          onChange={(ev) => patch([e.expressId], { weightOverride: num(ev.target.value) })} />
      </td>
      <td onClick={(ev) => ev.stopPropagation()}>
        <select className="cell" value={e.stage} onChange={(ev) => patch([e.expressId], { stage: Number(ev.target.value) as Stage })}>
          {([0, 1, 2] as const).map((k) => <option key={k} value={k}>{t(`model.stages.${k}`)}</option>)}
        </select>
      </td>
      <td className="num" onClick={(ev) => ev.stopPropagation()}>
        <input className={'cell' + (e.rigMinutes == null ? ' auto' : '')} type="number" min="0" step="1" placeholder={String(s.defaultRigMinutes[e.stage])}
          value={e.rigMinutes ?? ''} onChange={(ev) => patch([e.expressId], { rigMinutes: num(ev.target.value) })} />
      </td>
      <td className="num" onClick={(ev) => ev.stopPropagation()}>
        <input className={'cell' + (e.installMinutes == null ? ' auto' : '')} type="number" min="0" step="1" placeholder={String(s.defaultInstallMinutes[e.stage])}
          value={e.installMinutes ?? ''} onChange={(ev) => patch([e.expressId], { installMinutes: num(ev.target.value) })} />
      </td>
      <td onClick={(ev) => ev.stopPropagation()}>{e.isPrecast && <RouteCell id={e.expressId} ifcType={e.ifcType} />}</td>
    </tr>
  );
}

function RouteCell({ id, ifcType }: { id: number; ifcType: string }) {
  const { t } = useTranslation();
  const plan = useApp((st) => st.project!.plan);
  const update = useApp((st) => st.update);
  const own = plan.routeByElement[String(id)];
  const eff = routeChoice(plan, id, ifcType);
  const decided = eff === 'auto' ? plan.autoRoutes[String(id)] : undefined;
  return (
    <span className="route-cell">
      <select className={'cell route ' + (own ? '' : 'auto')} value={own ?? ''} title={decided ? t('model.autoDecided', { r: t(`plan.route.${decided}`) }) : ''}
        onChange={(ev) => update((p) => { const m = { ...p.plan.routeByElement }; if (ev.target.value) m[String(id)] = ev.target.value as RouteChoice; else delete m[String(id)]; return { ...p, plan: { ...p.plan, routeByElement: m } }; })}>
        <option value="">{t('model.routeTypeShort', { r: t(`plan.route.${plan.routeByType[ifcType] ?? 'direct'}`) })}</option>
        {(['direct', 'yard', 'auto'] as RouteChoice[]).map((r) => <option key={r} value={r}>{t(`plan.route.${r}`)}</option>)}
      </select>
      {decided === 'yard' && <i className="route-dot" title={t('model.autoDecided', { r: t('plan.route.yard') })} />}
    </span>
  );
}
