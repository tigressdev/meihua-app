import { Link, useSearchParams } from 'react-router-dom';
import { categoryOf } from '../content/store';
import type { Entry } from '../content/schemas';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { Zh } from './Zh';

/** Keeps the contextual return token while the reader explores. */
export function useCarry(extra?: Record<string, string | number | undefined>) {
  const [params] = useSearchParams();
  return (path: string, drop: string[] = []) => {
    const q = new URLSearchParams();
    const ret = params.get('ret');
    if (ret && !drop.includes('ret')) q.set('ret', ret);
    for (const [k, v] of Object.entries(extra ?? {})) if (v !== undefined) q.set(k, String(v));
    const s = q.toString();
    return s ? `${path}?${s}` : path;
  };
}

export function CategoryBadge({ entry }: { entry: Entry }) {
  const c = useContent();
  const { t } = useLocale();
  const cat = categoryOf(c, entry);
  if (cat === 'general') return null;
  return <span className={`badge badge-${cat}`}>{t(cat)}</span>;
}

export function EntryLink({ entry, to }: { entry: Entry; to?: string }) {
  const { pick, locale, readingHelp } = useLocale();
  const carry = useCarry();
  return (
    <Link className="entry-link" to={to ?? carry(`/e/${entry.id}`)}>
      <Zh className="entry-link-zh">{entry.text['zh-CN']}</Zh>
      {readingHelp !== 'none' && (
        <span className="entry-link-guide" lang={readingHelp}>
          {entry.guide[readingHelp]}
        </span>
      )}
      {locale !== 'zh-CN' && (
        <span className="entry-link-gloss" lang={locale}>
          {pick(entry.text)}
        </span>
      )}
      <CategoryBadge entry={entry} />
    </Link>
  );
}
