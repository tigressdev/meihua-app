import { useSearchParams } from 'react-router-dom';
import { categoryOf } from '../content/store';
import type { Entry } from '../content/schemas';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';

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
