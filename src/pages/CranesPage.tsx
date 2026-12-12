import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../store';
import type { Project } from '../project/schema';
import { NumField, TextField, saveTextFile } from '../components/fields';
import { Icon } from '../components/Icon';
import { exportLibrary, fromCatalog, importLibrary, loadCatalog, type Catalog } from '../cranes/catalog';
import { coverage, typesFor } from '../cranes/readiness';
import {
  capacityAt, hoistSpeed, maxCapacity, maxRadius, newCraneType, newProjectCrane, parseTable, validateCraneType,
  type CraneData, type CraneSettings, type CraneType, type ProjectCrane,
} from '../cranes/types';
import { positionProblem } from '../site/candidates';
import { useCandidates, useFootprints } from '../site/derived';
import { toLocal, toSurvey } from '../site/georef';
import { dist } from '../site/geom';
import type { Vec2 } from '../site/types';

const uid = () => Math.random().toString(36).slice(2, 10);
const fmt = (n: number | null | undefined, d = 1) => (n == null ? '—' : n.toLocaleString(undefined, { maximumFractionDigits: d }));

function useCranes() {
  const data = useApp((s) => s.project!.cranes);
  const update = useApp((s) => s.update);
  const set = (mut: (c: CraneData) => CraneData) => update((p: Project) => ({ ...p, cranes: mut(p.cranes) }));
  return { data, set };
}

export function CranesPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<'project' | 'library'>('project');
  const { data } = useCranes();
  return (
    <div className="cranes-page">
      <div className="page-head">
        <h1>{t('cranes.title')}</h1>
        <div className="seg">
          <button className={tab === 'project' ? 'on' : ''} onClick={() => setTab('project')}>{t('cranes.tabProject')} <b className="badge">{data.cranes.length}</b></button>
          <button className={tab === 'library' ? 'on' : ''} onClick={() => setTab('library')}>{t('cranes.tabLibrary')} <b className="badge">{data.library.length}</b></button>
        </div>
      </div>
      {tab === 'project' ? <ProjectCranes onOpenLibrary={() => setTab('library')} /> : <Library />}
    </div>
  );
}

// ======================= Project cranes =======================

function ProjectCranes({ onOpenLibrary }: { onOpenLibrary(): void }) {
  const { t } = useTranslation();
  const { data, set } = useCranes();
  const candidates = useCandidates();
  const s = data.settings;
  const setS = (p: Partial<CraneSettings>) => set((c) => ({ ...c, settings: { ...c.settings, ...p } }));
  // New cranes start at the library's free-standing hook height (the lowest type, so any type the optimizer picks can stand).
  const add = () => set((c) => ({ ...c, cranes: [...c.cranes, { ...newProjectCrane(uid(), c.cranes.length + 1), ...(c.library.length ? { hookHeight: Math.min(...c.library.map((x) => x.defaultHookHeight)) } : {}) }] }));

  return (
    <div className="two-col">
      <div className="col-main">
        {data.library.length === 0 && (
          <div className="banner warn"><Icon name="alert" />{t('cranes.emptyLibrary')}<button className="btn sm" onClick={onOpenLibrary}>{t('cranes.openLibrary')}</button></div>
        )}
        {data.cranes.map((c) => <CraneSlot key={c.id} crane={c} candidateCount={candidates.points.length} />)}
        <button className="btn add-slot" onClick={add}><Icon name="plus" />{t('cranes.addCrane')}</button>
      </div>
      <aside className="col-side">
        <section className="card">
          <h2>{t('cranes.settingsTitle')}</h2>
          <p className="muted small">{t('cranes.settingsLead')}</p>
          <div className="form-grid two">
            <NumField label={t('cranes.s.jibBuffer')} unit="m" value={s.jibBuffer} min={0} step={0.5} onChange={(v) => v != null && setS({ jibBuffer: v })} title={t('cranes.s.jibBufferHint')} />
            <NumField label={t('cranes.s.verticalSeparation')} unit="m" value={s.verticalSeparation} min={0} step={0.5} onChange={(v) => v != null && setS({ verticalSeparation: v })} title={t('cranes.s.verticalHint')} />
            <NumField label={t('cranes.s.timeBuffer')} unit={t('common.unit.min')} value={s.timeBufferMin} min={0} step={0.5} onChange={(v) => v != null && setS({ timeBufferMin: v })} />
            <NumField label={t('cranes.s.liftSetup')} unit={t('common.unit.min')} value={s.liftSetupMin} min={0} step={0.5} onChange={(v) => v != null && setS({ liftSetupMin: v })} title={t('cranes.s.liftSetupHint')} />
            <NumField label={t('cranes.s.capacityFactor')} unit="×" value={s.capacityFactor} min={0.5} max={1} step={0.05} onChange={(v) => v != null && setS({ capacityFactor: v })} title={t('cranes.s.capacityHint')} />
            <NumField label={t('cranes.s.rigging')} unit="t" value={s.riggingMass} min={0} step={0.1} onChange={(v) => v != null && setS({ riggingMass: v })} />
            <NumField label={t('cranes.s.sling')} unit="m" value={s.slingHeight} min={0} step={0.5} onChange={(v) => v != null && setS({ slingHeight: v })} title={t('cranes.s.slingHint')} />
            <span />
            <NumField label="α" unit="" value={s.alpha} min={0} max={1} step={0.05} onChange={(v) => v != null && setS({ alpha: v })} title={t('cranes.s.alphaHint')} />
            <NumField label="β" unit="" value={s.beta} min={0} max={1} step={0.05} onChange={(v) => v != null && setS({ beta: v })} title={t('cranes.s.betaHint')} />
          </div>
          <p className="formula mono small">t = max(t<sub>h</sub>, t<sub>v</sub>) + β·min(…) · t<sub>h</sub> = max(t<sub>trolley</sub>, t<sub>slew</sub>) + α·min(…)</p>
        </section>
      </aside>
    </div>
  );
}

function CraneSlot({ crane, candidateCount }: { crane: ProjectCrane; candidateCount: number }) {
  const { t } = useTranslation();
  const project = useApp((s) => s.project!);
  const { data, set } = useCranes();
  const footprints = useFootprints();
  const georef = project.site.georef;
  const patch = (p: Partial<ProjectCrane>) => set((c) => ({ ...c, cranes: c.cranes.map((x) => (x.id === crane.id ? { ...x, ...p } : x)) }));
  const remove = () => set((c) => ({ ...c, cranes: c.cranes.filter((x) => x.id !== crane.id) }));
  const type = data.library.find((x) => x.id === crane.typeId) ?? null;
  const types = typesFor(crane, data.library);
  const problem = crane.positionMode === 'fixed' && crane.position ? positionProblem(crane.position, project.site.shapes, footprints, project.site.settings, Math.max(project.site.settings.craneBaseSize, ...types.map((x) => x.baseSize || 0))) : null;
  // Free-standing height of the types this crane may use (library default hook height).
  const freeH = types.length ? Math.max(...types.map((x) => x.defaultHookHeight)) : null;
  const lowH = types.length ? Math.min(...types.map((x) => x.defaultHookHeight)) : null;
  const cov = coverage(project, crane);
  const survey = crane.position ? toSurvey(georef, crane.position) : null;
  const cands = useCandidates();

  const snapToCandidate = () => {
    if (!crane.position || !cands.points.length) return;
    const best = cands.points.reduce((b, p) => (dist(p, crane.position!) < dist(b, crane.position!) ? p : b));
    patch({ position: best });
  };

  return (
    <section className="card crane-slot">
      <div className="slot-head">
        <Icon name="crane" size={20} />
        <input className="slot-name" value={crane.name} onChange={(e) => patch({ name: e.target.value })} aria-label={t('model.name')} />
        <span className="spacer" />
        <button className="btn sm ghost icon-only" title={t('common.remove')} onClick={remove}><Icon name="trash" /></button>
      </div>
      <div className="slot-grid">
        <div className="slot-block">
          <div className="block-head"><b>{t('cranes.type')}</b>
            <div className="seg sm">
              <button className={crane.typeMode === 'fixed' ? 'on' : ''} onClick={() => patch({ typeMode: 'fixed' })}>{t('cranes.userSet')}</button>
              <button className={crane.typeMode === 'optimize' ? 'on' : ''} onClick={() => patch({ typeMode: 'optimize' })}>Optimize</button>
            </div>
          </div>
          {crane.typeMode === 'fixed' ? (
            <>
              <select value={crane.typeId ?? ''} onChange={(e) => { const tp = data.library.find((x) => x.id === e.target.value); patch({ typeId: e.target.value || null, ...(tp ? { hookHeight: tp.defaultHookHeight } : {}) }); }} className={crane.typeId ? '' : 'invalid'}>
                <option value="">{t('cranes.chooseType')}</option>
                {data.library.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
              {type && <p className="small muted">{t('cranes.typeSummary', { r: fmt(maxRadius(type)), c: fmt(maxCapacity(type)), tip: fmt(type.loadChart.at(-1)?.[1], 2) })}</p>}
            </>
          ) : (
            <div className="checklist">
              <label className="toggle sm"><input type="checkbox" checked={crane.candidateTypeIds.length === 0} onChange={(e) => patch({ candidateTypeIds: e.target.checked ? [] : data.library.slice(0, 1).map((x) => x.id) })} />{t('cranes.allTypes', { n: data.library.length })}</label>
              {crane.candidateTypeIds.length > 0 && data.library.map((x) => (
                <label key={x.id} className="toggle sm"><input type="checkbox" checked={crane.candidateTypeIds.includes(x.id)}
                  onChange={(e) => patch({ candidateTypeIds: e.target.checked ? [...crane.candidateTypeIds, x.id] : crane.candidateTypeIds.filter((i) => i !== x.id) })} />{x.name}</label>
              ))}
              <p className="small muted">{t('cranes.optimizeTypes', { n: types.length })}</p>
            </div>
          )}
        </div>

        <div className="slot-block">
          <div className="block-head"><b>{t('cranes.position')}</b>
            <div className="seg sm">
              <button className={crane.positionMode === 'fixed' ? 'on' : ''} onClick={() => patch({ positionMode: 'fixed' })}>{t('cranes.userSet')}</button>
              <button className={crane.positionMode === 'optimize' ? 'on' : ''} onClick={() => patch({ positionMode: 'optimize' })}>Optimize</button>
            </div>
          </div>
          {crane.positionMode === 'fixed' ? (
            <>
              <div className="form-grid two">
                <NumField label="X" unit="m" value={crane.position?.[0]} step={0.1} error={!crane.position} onChange={(v) => v != null && patch({ position: [v, crane.position?.[1] ?? 0] })} />
                <NumField label="Y" unit="m" value={crane.position?.[1]} step={0.1} error={!crane.position} onChange={(v) => v != null && patch({ position: [crane.position?.[0] ?? 0, v] })} />
                {georef.source !== 'none' && <>
                  <NumField label="E" unit="m" value={survey?.[0]} step={0.001} onChange={(v) => v != null && patch({ position: toLocal(georef, [v, survey?.[1] ?? georef.n0] as Vec2) })} />
                  <NumField label="N" unit="m" value={survey?.[1]} step={0.001} onChange={(v) => v != null && patch({ position: toLocal(georef, [survey?.[0] ?? georef.e0, v] as Vec2) })} />
                </>}
              </div>
              {problem && <p className="small warn-text"><Icon name="alert" />{t(`cranes.pos.${problem}`)} <button className="link-btn" onClick={snapToCandidate} disabled={!cands.points.length}>{t('cranes.snapCandidate')}</button></p>}
              {!problem && crane.position && <p className="small ok-text"><Icon name="check" />{t('cranes.pos.ok')}</p>}
            </>
          ) : (
            <p className="small">{candidateCount > 0 ? t('cranes.fromCandidates', { n: candidateCount.toLocaleString() }) : <span className="warn-text"><Icon name="alert" />{t('cranes.noCandidates')}</span>}</p>
          )}
        </div>

        <div className="slot-block">
          <div className="block-head"><b>{t('cranes.height')}</b></div>
          <NumField label={t('cranes.hookHeight')} unit="m" value={crane.hookHeight} min={5} max={200} step={0.5} onChange={(v) => v != null && patch({ hookHeight: v })} title={t('cranes.hookHeightHint')} />
          {freeH != null && crane.hookHeight > freeH + 1e-9 && <p className="small warn-text"><Icon name="alert" />{t('cranes.heightOverFree', { h: freeH.toFixed(1) })}</p>}
          {lowH != null && crane.hookHeight < lowH * 0.6 && <p className="small muted">{t('cranes.heightLow', { h: lowH.toFixed(1) })} <button className="link-btn" onClick={() => patch({ hookHeight: lowH })}>{t('cranes.heightUseFree')}</button></p>}
          {cov && (
            <div className="coverage">
              <div className="cov-bar"><i style={{ width: `${(cov.lift / Math.max(1, cov.total)) * 100}%` }} /><i className="reach" style={{ width: `${((cov.reach - cov.lift) / Math.max(1, cov.total)) * 100}%` }} /></div>
              <p className="small">{t('cranes.coverage', { lift: cov.lift, reach: cov.reach, total: cov.total })}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// ======================= Library =======================

function Library() {
  const { t } = useTranslation();
  const { data, set } = useCranes();
  const [selId, setSelId] = useState<string | null>(data.library[0]?.id ?? null);
  const [q, setQ] = useState('');
  const [showCatalog, setShowCatalog] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sel = data.library.find((x) => x.id === selId) ?? null;
  const list = data.library.filter((x) => !q || (x.name + x.manufacturer).toLowerCase().includes(q.toLowerCase()));

  const addTypes = (types: CraneType[]) => {
    const have = new Set(data.library.map((x) => x.id));
    const fresh = types.map((x) => (have.has(x.id) ? { ...x, id: `${x.id}-${uid()}` } : x));
    set((c) => ({ ...c, library: [...c.library, ...fresh] }));
    if (fresh[0]) setSelId(fresh[0].id);
    return fresh.length;
  };
  const doImport = async (f: File) => {
    try {
      const r = importLibrary(await f.text());
      const n = addTypes(r.types);
      setMsg(t('cranes.lib.imported', { n, skipped: r.skipped }));
    } catch (e) { setMsg(e instanceof Error && e.message === 'NOT_LIBRARY' ? t('cranes.lib.notLibrary') : String(e)); }
  };
  const removeType = (id: string) => {
    set((c) => ({ ...c, library: c.library.filter((x) => x.id !== id), cranes: c.cranes.map((k) => ({ ...k, typeId: k.typeId === id ? null : k.typeId, candidateTypeIds: k.candidateTypeIds.filter((i) => i !== id) })) }));
    setSelId(null);
  };

  return (
    <div className="lib-layout">
      <aside className="lib-list card">
        <div className="btn-row">
          <button className="btn sm primary" onClick={() => setShowCatalog(true)}><Icon name="plus" />{t('cranes.lib.fromCatalog')}</button>
          <button className="btn sm" onClick={() => addTypes([newCraneType(uid())])}>{t('cranes.lib.new')}</button>
        </div>
        <div className="btn-row">
          <button className="btn sm" onClick={() => fileRef.current?.click()}><Icon name="import" />{t('cranes.lib.import')}</button>
          <button className="btn sm" disabled={!data.library.length} onClick={() => void saveTextFile('crane-library.json', exportLibrary(data.library))}><Icon name="export" />{t('cranes.lib.export')}</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void doImport(f); }} />
        </div>
        {msg && <p className="small muted">{msg}</p>}
        <input className="search" placeholder={t('common.search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <ul className="type-list">
          {list.map((x) => {
            const issues = validateCraneType(x);
            const err = issues.some((i) => i.severity === 'error'), warn = issues.length > 0;
            return (
              <li key={x.id} className={x.id === selId ? 'on' : ''} onClick={() => setSelId(x.id)}>
                <span className={'dot ' + (err ? 'err' : warn ? 'warn' : 'ok')} />
                <span className="tname">{x.name}</span>
                <span className="muted small mono">{fmt(maxCapacity(x))} t · {fmt(maxRadius(x))} m</span>
              </li>
            );
          })}
          {!list.length && <li className="muted small empty">{t('cranes.lib.empty')}</li>}
        </ul>
      </aside>
      <div className="lib-editor">
        {sel ? <TypeEditor type={sel} onRemove={() => removeType(sel.id)} onDuplicate={() => addTypes([{ ...sel, id: uid(), name: sel.name + ' (copy)' }])} /> : <p className="muted hint-card">{t('cranes.lib.select')}</p>}
      </div>
      {showCatalog && <CatalogPicker onClose={() => setShowCatalog(false)} onAdd={(types) => { const n = addTypes(types); setMsg(t('cranes.lib.added', { n })); setShowCatalog(false); }} />}
    </div>
  );
}

function TypeEditor({ type, onRemove, onDuplicate }: { type: CraneType; onRemove(): void; onDuplicate(): void }) {
  const { t } = useTranslation();
  const { set } = useCranes();
  const patch = (p: Partial<CraneType>) => set((c) => ({ ...c, library: c.library.map((x) => (x.id === type.id ? { ...x, ...p } : x)) }));
  const issues = validateCraneType(type);
  const bad = (f: string) => issues.some((i) => i.field === f && i.severity === 'error');
  const n = (v: number | null) => v;

  return (
    <div className="type-editor">
      <div className="card">
        <div className="slot-head">
          <h2 className="grow">{type.name}</h2>
          <button className="btn sm" onClick={onDuplicate}>{t('cranes.lib.duplicate')}</button>
          <button className="btn sm ghost icon-only" title={t('common.remove')} onClick={onRemove}><Icon name="trash" /></button>
        </div>
        {issues.length > 0 && (
          <ul className="issues">
            {issues.map((i, k) => <li key={k} className={i.severity}><Icon name="alert" />{t(`cranes.issue.${i.code}`, { field: t(`cranes.f.${i.field}`) })}</li>)}
          </ul>
        )}
        <div className="form-grid four">
          <TextField className="span2" label={t('cranes.f.name')} value={type.name} onChange={(v) => patch({ name: v })} error={bad('name')} />
          <TextField label={t('cranes.f.manufacturer')} value={type.manufacturer} onChange={(v) => patch({ manufacturer: v })} />
          <NumField label={t('cranes.f.reeving')} unit={t('cranes.falls')} value={type.reeving} min={1} step={1} allowEmpty onChange={(v) => patch({ reeving: n(v) })} />
          <NumField label={t('cranes.f.jib')} unit="m" value={type.jib} min={1} step={0.5} error={bad('jib')} onChange={(v) => v != null && patch({ jib: v })} />
          <NumField label={t('cranes.f.minJib')} unit="m" value={type.minJib} min={0} step={0.5} error={bad('minJib')} onChange={(v) => v != null && patch({ minJib: v })} />
          <NumField label={t('cranes.f.maxJib')} unit="m" value={type.maxJib} min={0} step={0.5} onChange={(v) => v != null && patch({ maxJib: v })} />
          <NumField label={t('cranes.f.minRadius')} unit="m" value={type.minRadius} min={0} step={0.5} error={bad('minRadius')} onChange={(v) => v != null && patch({ minRadius: v })} />
          <NumField label={t('cranes.f.defaultHookHeight')} unit="m" value={type.defaultHookHeight} min={1} step={0.5} error={bad('defaultHookHeight')} onChange={(v) => v != null && patch({ defaultHookHeight: v })} />
          <NumField label={t('cranes.f.counterJib')} unit="m" value={type.counterJib} min={0} step={0.5} allowEmpty onChange={(v) => patch({ counterJib: v })} />
          <NumField label={t('cranes.f.baseSize')} unit="m" value={type.baseSize} min={1} step={0.5} onChange={(v) => v != null && patch({ baseSize: v })} />
          <span />
          <NumField label={t('cranes.f.slewRadPerMin')} unit="rad/min" value={type.slewRadPerMin} min={0.01} step={0.01} allowEmpty error={bad('slewRadPerMin')} onChange={(v) => patch({ slewRadPerMin: v })} title={type.slewRadPerMin ? `${((type.slewRadPerMin * 180) / Math.PI).toFixed(0)} °/min · ${(type.slewRadPerMin / (2 * Math.PI)).toFixed(2)} rpm` : ''} />
          <NumField label={t('cranes.f.trolleyMPerMin')} unit="m/min" value={type.trolleyMPerMin} min={1} step={1} allowEmpty error={bad('trolleyMPerMin')} onChange={(v) => patch({ trolleyMPerMin: v })} />
          <div className="field span2 readout" title={t('cranes.fromCurve')}>
            <span>{t('cranes.f.hook')}</span>
            <b className="mono">{fmt(hoistSpeed(type, 0), 0)} → {fmt(hoistSpeed(type, maxCapacity(type)), 0)} <small>m/min</small></b>
          </div>
          <NumField label={t('cranes.f.fixedCost')} unit="THB" value={type.fixedCost} min={0} step={10000} allowEmpty onChange={(v) => patch({ fixedCost: v })} title={t('cranes.fixedCostHint')} />
          <NumField label={t('cranes.f.variableCostPerHour')} unit="THB/h" value={type.variableCostPerHour} min={0} step={100} allowEmpty onChange={(v) => patch({ variableCostPerHour: v })} title={t('cranes.variableCostHint')} />
        </div>
        <p className="small muted">{t('cranes.f.source')}: {type.source}{type.notes ? ` · ${type.notes}` : ''}</p>
      </div>
      <div className="curves">
        <PairTable title={t('cranes.loadChart')} colA={t('cranes.radius')} unitA="m" colB={t('cranes.capacity')} unitB="t" rows={type.loadChart} invalid={bad('loadChart')}
          onChange={(rows) => patch({ loadChart: rows })} chart={<LoadChartPlot type={type} />} />
        <PairTable title={t('cranes.hoistCurve')} colA={t('cranes.load')} unitA="t" colB={t('cranes.speed')} unitB="m/min" rows={type.hoistCurve} invalid={bad('hoistCurve')}
          onChange={(rows) => patch({ hoistCurve: rows })} />
      </div>
    </div>
  );
}

function PairTable({ title, colA, unitA, colB, unitB, rows, onChange, chart, invalid }: {
  title: string; colA: string; unitA: string; colB: string; unitB: string; rows: [number, number][]; onChange(r: [number, number][]): void; chart?: React.ReactNode; invalid?: boolean;
}) {
  const { t } = useTranslation();
  const [paste, setPaste] = useState<string | null>(null);
  const setCell = (i: number, k: 0 | 1, v: string) => {
    const n = Number(v);
    if (v === '' || !Number.isFinite(n)) return;
    onChange(rows.map((r, j) => (j === i ? (k ? [r[0], n] : [n, r[1]]) : r)));
  };
  return (
    <section className={'card pair-card' + (invalid ? ' invalid' : '')}>
      <div className="slot-head">
        <h3 className="grow">{title}</h3>
        <button className="btn sm" onClick={() => setPaste(paste == null ? '' : null)}>{t('cranes.paste')}</button>
        <button className="btn sm" onClick={() => onChange([...rows, rows.length ? [rows[rows.length - 1][0] + 1, rows[rows.length - 1][1]] : [1, 1]])}><Icon name="plus" /></button>
      </div>
      {paste != null && (
        <div className="stack">
          <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={`${colA}\t${colB}\n19.8\t20\n25\t15.34`} />
          <div className="btn-row">
            <button className="btn sm primary" disabled={!parseTable(paste).length} onClick={() => { onChange(parseTable(paste)); setPaste(null); }}>{t('cranes.replaceRows', { n: parseTable(paste).length })}</button>
            <span className="small muted">{t('cranes.pasteHint')}</span>
          </div>
        </div>
      )}
      {chart}
      <div className="tbl-scroll pairs">
        <table className="tbl compact">
          <thead><tr><th>#</th><th className="num">{colA} <small>{unitA}</small></th><th className="num">{colB} <small>{unitB}</small></th><th /></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="muted">{i + 1}</td>
                <td className="num"><input className="cell" type="number" defaultValue={r[0]} key={'a' + r[0]} onBlur={(e) => setCell(i, 0, e.target.value)} /></td>
                <td className="num"><input className="cell" type="number" defaultValue={r[1]} key={'b' + r[1]} onBlur={(e) => setCell(i, 1, e.target.value)} /></td>
                <td><button className="btn sm ghost icon-only" onClick={() => onChange(rows.filter((_, j) => j !== i))}><Icon name="x" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Step plot of the conservative capacity used by the engine, with chart points. */
function LoadChartPlot({ type }: { type: CraneType }) {
  const W = 420, H = 170, P = { l: 36, r: 10, t: 10, b: 24 };
  const rMax = Math.max(maxRadius(type), 1), cMax = Math.max(maxCapacity(type), 1);
  const x = (r: number) => P.l + (r / rMax) * (W - P.l - P.r), y = (c: number) => H - P.b - (c / cMax) * (H - P.t - P.b);
  const steps = useMemo(() => {
    const pts: string[] = [];
    let first = true;
    for (let r = type.minRadius; r <= rMax + 1e-9; r += rMax / 300) {
      const c = capacityAt(type, r);
      if (c == null) continue;
      pts.push(`${first ? 'M' : 'L'}${x(r).toFixed(1)},${y(c).toFixed(1)}`); first = false;
    }
    return pts.join('');
  }, [type]); // eslint-disable-line react-hooks/exhaustive-deps
  const ticks = (max: number) => { const s = [1, 2, 5, 10, 20, 50].find((k) => max / k <= 6) ?? 100; return Array.from({ length: Math.floor(max / s) + 1 }, (_, i) => i * s); };
  return (
    <svg className="lc-plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Load chart">
      {ticks(cMax).map((c) => <g key={'c' + c}><path d={`M${P.l},${y(c)}H${W - P.r}`} className="gl" /><text x={P.l - 4} y={y(c) + 3} textAnchor="end">{c}</text></g>)}
      {ticks(rMax).map((r) => <g key={'r' + r}><text x={x(r)} y={H - 8} textAnchor="middle">{r}</text></g>)}
      <path d={steps} className="step" />
      {type.loadChart.map(([r, c], i) => <circle key={i} cx={x(r)} cy={y(c)} r={2.5} />)}
      <text x={W - P.r} y={H - 8} textAnchor="end" className="axl">m</text>
      <text x={P.l - 4} y={P.t - 1} textAnchor="end" className="axl">t</text>
    </svg>
  );
}

function CatalogPicker({ onClose, onAdd }: { onClose(): void; onAdd(types: CraneType[]): void }) {
  const { t } = useTranslation();
  const [cat, setCat] = useState<Catalog | null>(null);
  const [modelId, setModelId] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  useEffect(() => { void loadCatalog().then((c) => { setCat(c); setModelId(c.models[0]?.id ?? null); }); }, []);
  const model = cat?.models.find((m) => m.id === modelId);
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const add = () => {
    if (!cat) return;
    const out: CraneType[] = [];
    for (const m of cat.models) for (const c of m.configs) if (picked.has(c.id)) out.push(fromCatalog(m, c));
    onAdd(out);
  };
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="slot-head"><h2 className="grow">{t('cranes.cat.title')}</h2><button className="btn sm ghost icon-only" onClick={onClose}><Icon name="x" /></button></div>
        <p className="small warn-text"><Icon name="alert" />{t('cranes.cat.warning')}</p>
        {!cat ? <p className="muted">…</p> : (
          <div className="cat-grid">
            <ul className="type-list">
              {cat.models.map((m) => (
                <li key={m.id} className={m.id === modelId ? 'on' : ''} onClick={() => setModelId(m.id)}>
                  <span className="tname">{m.name}</span><span className="muted small">{m.manufacturer} · {m.configs.length}</span>
                </li>
              ))}
            </ul>
            <div className="tbl-scroll">
              <table className="tbl compact">
                <thead><tr><th className="chk" /><th>{t('cranes.cat.config')}</th><th className="num">Jib</th><th className="num">{t('cranes.cat.max')}</th><th className="num">{t('cranes.cat.tip')}</th><th>{t('cranes.cat.speeds')}</th></tr></thead>
                <tbody>
                  {model?.configs.map((c) => (
                    <tr key={c.id} className="clickable" onClick={() => toggle(c.id)}>
                      <td className="chk"><input type="checkbox" checked={picked.has(c.id)} readOnly /></td>
                      <td>{c.label}</td>
                      <td className="num">{c.jib}</td>
                      <td className="num">{Math.max(...c.chart.map((x) => x[1]))} t</td>
                      <td className="num">{c.chart.at(-1)?.[1]} t</td>
                      <td className={c.slewRadPerMin && c.trolleyMPerMin && c.hoist.length ? 'muted small' : 'warn-text small'}>{c.slewRadPerMin && c.trolleyMPerMin && c.hoist.length ? '✓' : t('cranes.cat.missingSpeed')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div className="btn-row end">
          <span className="small muted">{t('cranes.cat.picked', { n: picked.size })}</span>
          <button className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn primary" disabled={!picked.size} onClick={add}>{t('cranes.cat.add', { n: picked.size })}</button>
        </div>
      </div>
    </div>
  );
}
