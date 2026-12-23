import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AudioLines, Blocks, PenLine } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import { search } from '../content/search';
import { isAutoHidden, kindOf, type EntryKind } from '../content/store';
import type { Entry } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { EntryLink } from '../components/EntryLink';

const PAGE = 80;
const KINDS: { kind: EntryKind; key: string }[] = [
  { kind: 'character', key: 'characters' },
  { kind: 'word', key: 'words' },
  { kind: 'expression', key: 'expressions' },
];

/** Browse all 1,564 entries by kind and topic, with the same glyph / guide / gloss search. */
export function Dictionary() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const [params, setParams] = useSearchParams();
  const macro = c.nav.primary.find((m) => m.id === 'dictionary');
  const label = (route: string) => {
    const ch = macro?.children.find((x) => x.route === route);
    return ch ? pick(ch.label) : '';
  };
  const kind = (KINDS.find((k) => k.kind === params.get('kind'))?.kind ?? 'word') as EntryKind;
  const topic = params.get('topic') ?? '';
  const q = params.get('q') ?? '';
  const [limit, setLimit] = useState(PAGE);

  const base: Entry[] = kind === 'character' ? c.characters : kind === 'word' ? c.words : c.expressions;
  const topics = useMemo(() => [...new Set(base.map((e) => e.topic))], [base]);
  const list = useMemo(() => {
    const pool = q.trim() ? search(c, q, 2000).flatMap((h) => (h.kind === 'entry' ? [h.entry] : [])).filter((e) => kindOf(e.id) === kind) : base;
    return pool.filter((e) => (!topic || e.topic === topic) && !isAutoHidden(e));
  }, [c, q, base, kind, topic]);

  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
    setLimit(PAGE);
  };

  return (
    <div className="page">
      <h1 lang={locale}>{label('/dictionary') || t('dictionary')}</h1>
      <div className="filters dict-search">
        <label>
          <span>{t('search')}</span>
          <input type="search" value={q} onChange={(e) => set({ q: e.target.value })} autoComplete="off" />
        </label>
      </div>
      <ul className="dict-shortcuts" aria-label={pick(macro?.label ?? { 'pt-BR': '', en: '', 'zh-CN': '' })}>
        <li>
          <Link to="/hanzi" className="dict-shortcut">
            <PenLine size={24} strokeWidth={1.7} aria-hidden="true" />
            <span lang={locale}>
              {t('hanziLab')} <span lang="zh-CN">(汉字)</span>
            </span>
          </Link>
        </li>
        <li>
          <Link to="/radicals" className="dict-shortcut">
            <Blocks size={24} strokeWidth={1.7} aria-hidden="true" />
            <span lang={locale}>{label('/radicals')}</span>
          </Link>
        </li>
        <li>
          <Link to="/pronunciation" className="dict-shortcut">
            <AudioLines size={24} strokeWidth={1.7} aria-hidden="true" />
            <span lang={locale}>{label('/pronunciation')}</span>
          </Link>
        </li>
      </ul>
      <div className="tabs" role="group" aria-label={t('filter')}>
        {KINDS.filter((k) => k.kind !== 'character' || kind === 'character').map((k) => (
          <button key={k.kind} type="button" className={`btn ${k.kind === kind ? 'btn-primary' : ''}`} aria-pressed={k.kind === kind} onClick={() => set({ kind: k.kind, topic: '' })}>
            {t(k.key)}
          </button>
        ))}
      </div>
      <div className="filters">
        {topics.length > 1 && (
          <label>
            <span>{t('topic')}</span>
            <select value={topic} onChange={(e) => set({ topic: e.target.value })}>
              <option value="">{t('all')}</option>
              {topics.map((tp) => (
                <option key={tp} value={tp}>
                  {t(tp)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p className="muted" role="status">
        {list.length} {t('results')}
      </p>
      {list.length === 0 ? (
        <p>{t('noResults')}</p>
      ) : (
        <ul className="results">
          {list.slice(0, limit).map((e) => (
            <li key={e.id}>
              <EntryLink entry={e} />
            </li>
          ))}
        </ul>
      )}
      {list.length > limit && (
        <button type="button" className="btn" onClick={() => setLimit((l) => l + PAGE)}>
          {t('more')}
        </button>
      )}
    </div>
  );
}
