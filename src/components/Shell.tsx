import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp, type PageId } from '../store';
import { detectHardware, type HardwareInfo } from '../hw';
import { flush } from '../project/autosave';
import { LangSwitch } from './LangSwitch';
import { Icon } from './Icon';

const NAV: { id: PageId; icon: string; phase: number }[] = [
  { id: 'model', icon: 'model', phase: 1 },
  { id: 'site', icon: 'site', phase: 2 },
  { id: 'cranes', icon: 'crane', phase: 3 },
  { id: 'logistics', icon: 'truck', phase: 3 },
  { id: 'optimize', icon: 'optimize', phase: 5 },
  { id: 'results', icon: 'results', phase: 6 },
  { id: 'simulation', icon: 'play', phase: 6 },
];
export const phaseOf = (id: PageId) => NAV.find((n) => n.id === id)!.phase;

export function Shell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const project = useApp((s) => s.project)!;
  const page = useApp((s) => s.page);
  const setPage = useApp((s) => s.setPage);
  const closeProject = useApp((s) => s.closeProject);
  const presentation = useApp((s) => s.presentation);
  const [hw, setHw] = useState<HardwareInfo | null>(null);
  useEffect(() => { void detectHardware().then(setHw); }, []);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">PCO</span></div>
        <div className="proj-name" title={project.name}>{project.name}</div>
        {presentation ? <span className="chip pco-chip" title={t('pco.copyHint')}><Icon name="play" />{t('pco.badge', { f: presentation })}</span> : <SaveBadge />}
        <div className="spacer" />
        {hw && (
          <div className="hw" title={hw.gpu.available ? hw.gpu.name : hw.gpu.reason}>
            <span className="chip"><Icon name="cpu" />{t('hw.cpu', { n: hw.threads })}</span>
            <span className={'chip ' + (hw.gpu.available ? '' : 'off')}><Icon name="gpu" />{hw.gpu.available ? truncate(hw.gpu.name, 28) || t('hw.gpu') : t('hw.noGpu')}</span>
          </div>
        )}
        <LangSwitch />
        <button className="btn ghost icon-only" title={t('common.close')} onClick={async () => { await flush(); closeProject(); }}><Icon name="close" /></button>
      </header>
      <nav className="sidenav">
        {NAV.map((n) => (
          <button key={n.id} className={'nav-item' + (page === n.id ? ' on' : '') + (n.phase > 6 ? ' later' : '')} onClick={() => setPage(n.id)} title={t(`nav.${n.id}`)}>
            <Icon name={n.icon} size={18} /><span>{t(`nav.${n.id}`)}</span>
          </button>
        ))}
      </nav>
      <main className="content">{children}</main>
    </div>
  );
}

const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

function SaveBadge() {
  const { t } = useTranslation();
  const status = useApp((s) => s.saveStatus);
  const err = useApp((s) => s.saveError);
  const at = useApp((s) => s.lastSavedAt);
  const label = t(`save.${status}`);
  return (
    <span className={`save save-${status}`} title={err ?? (at ? t('save.at', { time: new Date(at).toLocaleTimeString() }) : '')} role="status">
      <i />{label}
    </span>
  );
}
