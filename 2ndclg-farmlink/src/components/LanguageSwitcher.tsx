import React from 'react';
import { Languages } from 'lucide-react';
import { LANGUAGES, LANGUAGE_NAMES, useLang, type Lang } from '../i18n/index.ts';

/** Small persisted language switcher used in the public nav and dashboards. */
export const LanguageSwitcher: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { lang, setLang } = useLang();
  return (
    <label className={`inline-flex items-center gap-1.5 ${compact ? '' : 'px-1'}`}>
      <Languages className="w-4 h-4 text-foreground-secondary" aria-hidden="true" />
      <span className="sr-only">Language</span>
      <select
        value={lang}
        onChange={(event) => setLang(event.target.value as Lang)}
        aria-label="Choose language"
        className="h-11 min-h-[44px] rounded-full border border-[rgba(30,50,30,0.12)] bg-white/80 px-2 text-xs font-medium text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-fresh"
      >
        {LANGUAGES.map((code) => (
          <option key={code} value={code}>{LANGUAGE_NAMES[code]}</option>
        ))}
      </select>
    </label>
  );
};

export default LanguageSwitcher;
