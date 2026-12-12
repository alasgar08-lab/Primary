import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../store';
import { Icon } from '../components/Icon';
import { Results, RoutesCard, SequenceCard, useQuickRun } from './PlanPage';
import { OptimizerCard, SessionView, useOpt, useOptimizerRun } from './OptimizerPanel';

/** One Optimize page: the user decides what is fixed (sequence/direction, routes per type or per element,
 *  cranes) and what is left open; "Simulate this plan" checks the user's plan quickly, "Run optimizer"
 *  searches everything left open. */
export function OptimizePage() {
  const { t } = useTranslation();
  const project = useApp((s) => s.project!);
  const setPage = useApp((s) => s.setPage);
  const quick = useQuickRun();
  const opt = useOptimizerRun();
  const session = useOpt((s) => s.session);
  const [view, setView] = useState<'quick' | 'opt'>(session ? 'opt' : 'quick');
  // Show whichever result was produced last.
  const lastQuick = useRef(quick.run);
  useEffect(() => { if (quick.run && quick.run !== lastQuick.current) { lastQuick.current = quick.run; setView('quick'); } }, [quick.run]);
  const lastSess = useRef(session?.started);
  useEffect(() => { if (session && session.started !== lastSess.current) { lastSess.current = session.started; setView('opt'); } }, [session]);
  const open = project.optimize.sequenceMode !== 'user';

  return (
    <div className="optimize-page">
      <div className="two-col plan-cols">
        <aside className="col-side plan-settings">
          <p className="small muted opt-lead">{t('opt.lead')}</p>
          <SequenceCard />
          <RoutesCard />
          <section className="card">
            <h2>{t('opt.cranesTitle')}</h2>
            <p className="small muted">{t('opt.cranesHint')} <button className="link-btn" onClick={() => setPage('cranes')}>{t('opt.cranesLink')}</button></p>
          </section>
          <OptimizerCard threads={opt.threads} runs={opt.specs.length} />
          <div className="run-actions">
            {quick.progress ? (
              <div className="card run-progress">
                <div className="bar"><i style={{ width: `${(100 * quick.progress.done) / Math.max(1, quick.progress.total)}%` }} /></div>
                <span className="small">{t('plan.searching', { done: quick.progress.done, total: quick.progress.total })}</span>
                <button className="btn sm" onClick={quick.stop}>{t('plan.stop')}</button>
              </div>
            ) : (
              <button className="btn run-btn" onClick={() => void quick.go()} disabled={opt.running} title={t('opt.quickHint')}>
                <Icon name="play" />{t('opt.quickRun')}
              </button>
            )}
            {opt.running
              ? <button className="btn run-btn" onClick={opt.cancel}><Icon name="x" />{t('opt.stop')}</button>
              : <button className="btn primary run-btn" onClick={() => void opt.start()} disabled={!opt.ready || !!quick.progress} title={t('opt.runHint')}><Icon name="optimize" />{t('opt.run')}</button>}
            <p className="small muted">{open ? t('opt.openNote') : t('opt.fixedNote')}</p>
          </div>
          {quick.error && <div className="banner warn"><Icon name="alert" />{quick.error}</div>}
          {opt.error && <div className="banner warn"><Icon name="alert" />{opt.error}</div>}
        </aside>

        <div className="col-main">
          {quick.run && session && (
            <div className="seg big result-switch">
              <button className={view === 'quick' ? 'on' : ''} onClick={() => setView('quick')}>{t('opt.viewQuick')}</button>
              <button className={view === 'opt' ? 'on' : ''} onClick={() => setView('opt')}>{t('opt.viewOpt')}{opt.running && <i className="live" />}</button>
            </div>
          )}
          {view === 'quick' && quick.run ? (
            <>
              <p className="small muted">{t('plan.ranIn', { ms: quick.run.ms.toFixed(0), at: quick.run.at })}</p>
              <div className="btn-row">
                <span className="spacer" />
                <button className="btn sm primary" onClick={() => { const r = quick.run!; useOpt.getState().set({ sim: { prob: r.prob, plan: r.plan, res: r.res, ms: r.ms, label: t('opt.viewQuick') } }); setPage('simulation'); }}><Icon name="play" />{t('sim.open')}</button>
              </div>
              <Results run={quick.run} log={project.logistics} />
            </>
          ) : session ? <SessionView s={session} /> : (
            <div className="card empty-run"><Icon name="optimize" size={28} /><p className="muted">{t('opt.emptyBoth')}</p></div>
          )}
        </div>
      </div>
    </div>
  );
}
