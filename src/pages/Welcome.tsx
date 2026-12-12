import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { newProject } from '../project/schema';
import { createProjectFolder, forgetRecent, fsSupported, listRecent, loadProject, pickExistingProject, rememberRecent, type RecentEntry } from '../project/fs';
import { useApp } from '../store';
import { LangSwitch } from '../components/LangSwitch';
import { Icon } from '../components/Icon';
import { openPresentation } from '../project/presentation';
import { useOpt } from '../results/session';

export function Welcome() {
  const { t } = useTranslation();
  const openProject = useApp((s) => s.openProject);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentEntry[]>([]);
  const supported = fsSupported();

  useEffect(() => { void listRecent().then(setRecent); }, []);

  const explain = (e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    if (e instanceof DOMException && e.name === 'AbortError') return null;
    if (msg.startsWith('FOLDER_EXISTS:')) return t('welcome.errExists', { name: msg.slice(14) });
    if (msg === 'NOT_A_PROJECT') return t('welcome.errNotProject');
    if (msg === 'PERMISSION_DENIED') return t('welcome.errPermission');
    if (msg === 'NOT_A_PRESENTATION') return t('welcome.errNotPco');
    return msg;
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(explain(e)); } finally { setBusy(false); }
  };

  const create = () => run(async () => {
    const p = newProject(name.trim());
    const dir = await createProjectFolder(p);
    await rememberRecent(p.id, p.name, dir);
    openProject(p, dir);
  });
  const open = () => run(async () => {
    const { dir, project } = await pickExistingProject();
    await rememberRecent(project.id, project.name, dir);
    openProject(project, dir);
  });
  const openRecent = (r: RecentEntry) => run(async () => {
    try {
      const project = await loadProject(r.dir);
      await rememberRecent(project.id, project.name, r.dir);
      openProject(project, r.dir);
    } catch (e) {
      if (e instanceof Error && e.message === 'NOT_A_PROJECT') { await forgetRecent(r.id); setRecent(await listRecent()); }
      throw e;
    }
  });

  const openPco = (file: File) => run(async () => {
    const o = await openPresentation(new Uint8Array(await file.arrayBuffer()));
    openProject(o.project, o.dir);
    useApp.getState().setPresentation(file.name);
    useOpt.getState().set({ session: null, pick: null, sim: o.sim });
    useApp.getState().setPage('simulation');
  });

  return (
    <div className="welcome">
      <header className="welcome-top">
        <div className="brand"><span className="brand-mark">PCO</span><span>{t('app.title')}</span></div>
        <LangSwitch />
      </header>
      <main className="welcome-main">
        <h1>{t('welcome.heading')}</h1>
        <p className="muted">{t('welcome.lead')}</p>
        {!supported && <div className="banner warn"><Icon name="alert" />{t('welcome.unsupported')}</div>}
        {error && <div className="banner warn" role="alert"><Icon name="alert" />{error}</div>}
        <div className="welcome-grid">
          <section className="card">
            <h2><Icon name="plus" />{t('welcome.newTitle')}</h2>
            <p className="muted small">{t('welcome.newHint')}</p>
            <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) void create(); }} className="stack">
              <label className="field">
                <span>{t('welcome.name')}</span>
                <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t('welcome.namePh')} maxLength={80} />
              </label>
              <button className="btn primary" disabled={!supported || busy || !name.trim()}><Icon name="folder" />{t('welcome.chooseAndCreate')}</button>
            </form>
          </section>
          <section className="card">
            <h2><Icon name="open" />{t('welcome.openTitle')}</h2>
            <p className="muted small">{t('welcome.openHint')}</p>
            <button className="btn" onClick={() => void open()} disabled={!supported || busy}><Icon name="folder" />{t('welcome.openBtn')}</button>
            <label className={'btn' + (busy ? ' disabled' : '')} title={t('welcome.pcoHint')}>
              <Icon name="play" />{t('welcome.openPco')}
              <input type="file" accept=".pco" hidden disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void openPco(f); }} />
            </label>
            <p className="muted small">{t('welcome.pcoHint')}</p>
            <h3 className="sub">{t('welcome.recent')}</h3>
            {recent.length === 0 ? <p className="muted small">{t('welcome.noRecent')}</p> : (
              <ul className="recent">
                {recent.map((r) => (
                  <li key={r.id}>
                    <button className="link" onClick={() => void openRecent(r)} disabled={busy}>
                      <span>{r.name}</span><span className="muted small mono">{new Date(r.openedAt).toLocaleDateString()}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
