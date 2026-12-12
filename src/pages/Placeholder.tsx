import { useTranslation } from 'react-i18next';
import { useApp } from '../store';
import { phaseOf } from '../components/Shell';

export function Placeholder() {
  const { t } = useTranslation();
  const page = useApp((s) => s.page);
  return (
    <div className="placeholder">
      <span className="phase-tag">{t('phase.soon', { n: phaseOf(page) })}</span>
      <h1>{t(`nav.${page}`)}</h1>
      <p className="muted">{t('phase.soonLead')}</p>
    </div>
  );
}
