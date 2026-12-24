import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Entry } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { Zh } from './Zh';

/** Entries as links that move the focus of the explorer. */
export function EntryChipsLink({ entries, to, label, max = Infinity, big = false }: { entries: Entry[]; to: (id: string) => string; label: string; max?: number; big?: boolean }) {
  const { pick, locale, t } = useLocale();
  const [all, setAll] = useState(false);
  const shown = all ? entries.slice(0, 60) : entries.slice(0, max);
  return (
    <ul className={big ? 'cx-doors' : 'cx-chips'} aria-label={label}>
      {shown.map((e) => (
        <li key={e.id}>
          <Link className={big ? 'cx-door' : 'cx-chip'} to={to(e.id)}>
            <Zh className="cx-chip-zh">{e.text['zh-CN']}</Zh>
            {locale !== 'zh-CN' && <span lang={locale}>{pick(e.text)}</span>}
          </Link>
        </li>
      ))}
      {!all && entries.length > max && (
        <li>
          <button type="button" className="link-btn" onClick={() => setAll(true)}>
            {t('cx_rest', { n: Math.min(60, entries.length) - max })}
          </button>
        </li>
      )}
    </ul>
  );
}
