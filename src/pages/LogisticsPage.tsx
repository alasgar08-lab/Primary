import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../store';
import { NumField } from '../components/fields';
import { Icon } from '../components/Icon';
import { tripCarbon, type LogisticsSettings } from '../cranes/types';
import { readiness } from '../cranes/readiness';
import { useCandidates } from '../site/derived';
import type { Stage } from '../project/schema';
import type { PageId } from '../store';

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
const fromHhmm = (s: string) => { const [h, m] = s.split(':').map(Number); return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null; };

/** Where each readiness item is fixed. */
const FIX: Record<string, PageId> = { precast: 'model', library: 'cranes', costs: 'cranes', cranes: 'cranes', fixedSet: 'cranes', candidates: 'site', heaviest: 'cranes', bays: 'site', gate: 'site', yard: 'site', fleet: 'logistics' };

export function LogisticsPage() {
  const { t } = useTranslation();
  const project = useApp((s) => s.project!);
  const update = useApp((s) => s.update);
  const setPage = useApp((s) => s.setPage);
  const l = project.logistics;
  const set = (p: Partial<LogisticsSettings>) => update((pr) => ({ ...pr, logistics: { ...pr.logistics, ...p } }));
  const setStageTime = (key: 'defaultRigMinutes' | 'defaultInstallMinutes', st: Stage, v: number) =>
    update((pr) => ({ ...pr, settings: { ...pr.settings, [key]: { ...pr.settings[key], [st]: v } } }));
  const cands = useCandidates();
  const checks = readiness(project, cands.points.length);
  const [ex, setEx] = useState({ drive: 8, idle: 40 });
  const c = tripCarbon(l, ex.drive, ex.idle);
  const min = t('common.unit.min');

  return (
    <div className="logistics-page">
      <div className="page-head"><h1>{t('log.title')}</h1></div>
      <div className="two-col">
        <div className="col-main">
          <section className="card">
            <h2><Icon name="truck" />{t('log.fleet')}</h2>
            <div className="form-grid four">
              <NumField label={t('log.fleetSize')} unit={t('log.vehicles')} value={l.fleetSize} min={1} step={1} onChange={(v) => v != null && set({ fleetSize: Math.round(v) })} />
              <NumField label={t('log.maxPieces')} unit={t('site.props.pcs')} value={l.maxPiecesPerTrip} min={1} step={1} onChange={(v) => v != null && set({ maxPiecesPerTrip: Math.round(v) })} />
              <NumField label={t('log.payload')} unit="t" value={l.payloadT} min={1} step={1} onChange={(v) => v != null && set({ payloadT: v })} />
              <NumField label={t('log.speedOnSite')} unit="km/h" value={l.speedOnSiteKmh} min={1} step={1} onChange={(v) => v != null && set({ speedOnSiteKmh: v })} />
              <NumField label={t('log.truckLength')} unit="m" value={l.truckLengthM} min={8} max={30} step={0.5} onChange={(v) => v != null && set({ truckLengthM: v })} title={t('log.truckLengthHint')} />
              <NumField label={t('log.queueGap')} unit="m" value={l.queueGapM} min={3} step={1} onChange={(v) => v != null && set({ queueGapM: v })} title={t('log.queueGapHint', { pitch: (l.truckLengthM + l.queueGapM).toFixed(1) })} />
            </div>
            <p className="small muted">{t('log.queueNote', { len: l.truckLengthM, gap: l.queueGapM, pitch: (l.truckLengthM + l.queueGapM).toFixed(1) })}</p>
          </section>

          <section className="card">
            <h2><Icon name="results" />{t('log.timing')}</h2>
            <div className="form-grid four">
              <NumField label={t('log.travel')} unit={min} value={l.travelMin} min={0} step={5} onChange={(v) => v != null && set({ travelMin: v })} title={t('log.travelHint')} />
              <NumField label={t('log.headway')} unit={min} value={l.gateHeadwayMin} min={0} step={0.5} onChange={(v) => v != null && set({ gateHeadwayMin: v })} title={t('log.headwayHint')} />
              <NumField label={t('log.shift')} unit={min} value={l.maxArrivalShiftMin} min={0} step={5} onChange={(v) => v != null && set({ maxArrivalShiftMin: v })} title={t('log.shiftHint')} />
              <NumField label={t('log.hoursPerDay')} unit={t('log.hPerDay')} value={(l.workEnd - l.workStart) / 60} min={1} max={24} step={0.5}
                onChange={(v) => v != null && set({ workEnd: Math.min(24 * 60, l.workStart + Math.round(v * 60)) })} title={t('log.hoursPerDayHint')} />
              <div className="field span2">
                <span>{t('log.workHours')}</span>
                <div className="time-pair">
                  <input type="time" value={hhmm(l.workStart)} onChange={(e) => { const v = fromHhmm(e.target.value); if (v != null && v < l.workEnd) set({ workStart: v }); }} />
                  <span>–</span>
                  <input type="time" value={hhmm(l.workEnd)} onChange={(e) => { const v = fromHhmm(e.target.value); if (v != null && v > l.workStart) set({ workEnd: v }); }} />
                </div>
              </div>
            </div>
            <h3 className="section-title">{t('log.elementTimes')}</h3>
            <table className="tbl compact stage-times">
              <thead><tr><th>{t('model.stage')}</th><th className="num">{t('model.rigFull')}</th><th className="num">{t('model.installFull')}</th></tr></thead>
              <tbody>
                {([0, 1, 2] as Stage[]).map((st) => (
                  <tr key={st}>
                    <td>{t(`model.stages.${st}`)}</td>
                    <td className="num"><span className="input-unit inline"><input className="cell" type="number" min={0} value={project.settings.defaultRigMinutes[st]} onChange={(e) => { const v = Number(e.target.value); if (e.target.value !== '' && v >= 0) setStageTime('defaultRigMinutes', st, v); }} /><em>{min}</em></span></td>
                    <td className="num"><span className="input-unit inline"><input className="cell" type="number" min={0} value={project.settings.defaultInstallMinutes[st]} onChange={(e) => { const v = Number(e.target.value); if (e.target.value !== '' && v >= 0) setStageTime('defaultInstallMinutes', st, v); }} /><em>{min}</em></span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="small muted">{t('log.elementTimesHint')}</p>
            <div className="form-grid four">
              <NumField label={t('log.yardMin')} unit={min} value={l.yardHandlingMin} min={0} step={0.5} onChange={(v) => v != null && set({ yardHandlingMin: v })} title={t('log.yardHint')} />
            </div>
          </section>

          <section className="card">
            <h2>฿ {t('log.costs')}</h2>
            <div className="form-grid four">
              <NumField label={t('log.tripCost')} unit="THB" value={l.tripCostTHB} min={0} step={100} onChange={(v) => v != null && set({ tripCostTHB: v })} />
              <NumField label={t('log.hourly')} unit="THB/h" value={l.trailerHourlyTHB} min={0} step={50} onChange={(v) => v != null && set({ trailerHourlyTHB: v })} />
              <NumField label={t('log.diesel')} unit="THB/L" value={l.dieselTHBPerL} min={0} step={0.5} onChange={(v) => v != null && set({ dieselTHBPerL: v })} />
              <NumField label={t('log.yardCost')} unit="THB" value={l.yardHandlingTHB} min={0} step={100} onChange={(v) => v != null && set({ yardHandlingTHB: v })} />
            </div>
            <p className="small muted">{t('log.craneCostNote')}</p>
          </section>

          <section className="card">
            <h2>CO₂ {t('log.carbon')}</h2>
            <div className="form-grid four">
              <NumField label={t('log.fuelDrive')} unit="L/h" value={l.fuelDriveLph} min={0} step={0.5} onChange={(v) => v != null && set({ fuelDriveLph: v })} />
              <NumField label={t('log.fuelIdle')} unit="L/h" value={l.fuelIdleLph} min={0} step={0.5} onChange={(v) => v != null && set({ fuelIdleLph: v })} />
              <NumField label={t('log.ef')} unit="kgCO₂e/L" value={l.emissionKgPerL} min={0} step={0.01} onChange={(v) => v != null && set({ emissionKgPerL: v })} title={t('log.efHint')} />
              <div className="field"><span>&nbsp;</span>
                <button className="btn sm" disabled={l.fuelIdleLph === l.fuelDriveLph} onClick={() => set({ fuelIdleLph: l.fuelDriveLph })}>{t('log.sameRate')}</button>
              </div>
            </div>
            <div className="example">
              <span className="muted small">{t('log.example')}</span>
              <label className="inline-num">{t('log.drive')} <input type="number" min={0} value={ex.drive} onChange={(e) => setEx({ ...ex, drive: Math.max(0, Number(e.target.value) || 0) })} /> {min}</label>
              <label className="inline-num">{t('log.idle')} <input type="number" min={0} value={ex.idle} onChange={(e) => setEx({ ...ex, idle: Math.max(0, Number(e.target.value) || 0) })} /> {min}</label>
              <span className="eq">= <b>{c.litres.toFixed(2)}</b> L · <b className="accent-text">{c.kgCO2e.toFixed(2)}</b> kgCO₂e · <b>{c.fuelTHB.toFixed(0)}</b> THB</span>
            </div>
            <p className="formula mono small">CO₂ = Σ<sub>{t('log.trips')}</sub> (t<sub>{t('log.drive')}</sub>·L/h<sub>{t('log.drive')}</sub> + t<sub>{t('log.idle')}</sub>·L/h<sub>{t('log.idle')}</sub>) / 60 × EF</p>
          </section>
        </div>

        <aside className="col-side">
          <section className="card ready-card">
            <h2>{t('ready.title')}</h2>
            <p className="small muted">{t('ready.lead')}</p>
            <ul className="checks">
              {checks.map((k) => (
                <li key={k.code} className={k.ok ? 'ok' : k.severity}>
                  <Icon name={k.ok ? 'check' : 'alert'} />
                  <span>{t(`ready.${k.code}.${k.ok ? 'ok' : 'bad'}`, k.params)}</span>
                  {!k.ok && FIX[k.code] !== 'logistics' && <button className="link-btn" onClick={() => setPage(FIX[k.code])}>{t('ready.go')}</button>}
                </li>
              ))}
            </ul>
            <p className={'ready-sum ' + (checks.some((k) => !k.ok && k.severity === 'error') ? 'bad' : 'good')}>
              {checks.some((k) => !k.ok && k.severity === 'error') ? t('ready.notReady') : t('ready.ready')}
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
