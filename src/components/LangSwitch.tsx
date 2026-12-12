import { useTranslation } from 'react-i18next';
import { setLanguage } from '../i18n';

export function LangSwitch() {
  const { i18n } = useTranslation();
  return (
    <div className="seg" role="group" aria-label="Language">
      {(['th', 'en'] as const).map((l) => (
        <button key={l} className={i18n.language === l ? 'on' : ''} onClick={() => setLanguage(l)}>{l.toUpperCase()}</button>
      ))}
    </div>
  );
}
