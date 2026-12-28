import { ListFilter } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { IconButton } from '../components/IconButton';
import { LexemeList, StudySwitch, type Lexeme } from '../components/InlineLexeme';
import { useContent, useSoft } from '../content/ContentProvider';
import { search } from '../content/search';
import type { Entry } from '../content/schemas';
import { isAutoHidden, kindOf, type EntryKind } from '../content/store';
import { useLocale } from '../i18n/locale';
import { ensureGlyphs } from '../styles/fullFonts';
import { TourResume } from '../tour/parts';

const PAGE = 80;
const KINDS: { kind: EntryKind; key: string }[] = [
  { kind: 'character', key: 'characters' },
  { kind: 'word', key: 'words' },
  { kind: 'expression', key: 'expressions' },
];

/**
 * The list of words, consulted in place. The one search field is in the top bar: what is typed there arrives here
 * as `q` and looks through everything, characters and index radicals too, unless one kind is chosen.
 */
export function Dictionary() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const [params, setParams] = useSearchParams();
  const label = c.nav.primary.find((m) => m.id === 'dictionary')?.children.find((x) => x.route === '/dictionary')?.label;
  const q = (params.get('q') ?? '').trim();
  const asked = KINDS.find((k) => k.kind === params.get('kind'))?.kind;
  const kind: EntryKind | null = asked ?? (q ? null : 'word');
  const topic = params.get('topic') ?? '';
  /** A word somebody was sent here to see: open, and brought into view once. */
  const wanted = params.get('open');
  const page = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(PAGE);
  const [filters, setFilters] = useState(false);
  const [full, setFull] = useState(false);
  const panel = useId();
  // Radicals join the results when they arrive; the dictionary alone is enough to search.
  const withRadicals = useSoft(...(q ? (['KNOWLEDGE'] as const) : []));
  useEffect(() => void ensureGlyphs(q).catch(() => {}), [q]);
  useEffect(() => setLimit(PAGE), [q, kind, topic]);
  useEffect(() => {
    if (!wanted) return;
    const frame = requestAnimationFrame(() => {
      const word = page.current?.querySelector<HTMLElement>(`.lexeme[data-id="${CSS.escape(wanted)}"] .lexeme-word`);
      word?.scrollIntoView({ block: 'center', behavior: 'instant' });
      word?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [wanted]);

  const base = useMemo<Entry[]>(() => (kind === null ? [...c.entries.values()] : kind === 'character' ? c.characters : kind === 'word' ? c.words : c.expressions), [c, kind]);
  const topics = useMemo(() => [...new Set(base.map((e) => e.topic))], [base]);
  const list = useMemo<Lexeme[]>(() => {
    const fits = (e: Entry) => (kind === null || kindOf(e.id) === kind) && (!topic || e.topic === topic) && !isAutoHidden(e);
    if (!q) return base.filter(fits);
    // An exact search may find what the lists leave out, such as her own sample phrases.
    return search(withRadicals ? c : { entries: c.entries, staffOnly: c.staffOnly }, q, 2000).flatMap((h): Lexeme[] =>
      h.kind === 'radical' ? (kind === null && !topic ? [h.radical] : []) : (kind === null && !topic) || fits(h.entry) ? [h.entry] : [],
    );
  }, [c, q, base, kind, topic, withRadicals]);

  const set = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  return (
    <div className="page dict" ref={page}>
      <TourResume />
      <h1 lang={locale}>{label ? pick(label) : t('dictionary')}</h1>
      <div className="dict-bar">
        <div className="segments" role="group" aria-label={t('filter')}>
          {KINDS.filter((k) => k.kind !== 'character' || kind === 'character').map((k) => (
            // While searching, a second tap on the chosen kind goes back to looking through everything.
            <button key={k.kind} type="button" aria-pressed={k.kind === kind} onClick={() => set({ kind: q && k.kind === kind ? '' : k.kind, topic: '' })}>
              {t(k.key)}
            </button>
          ))}
        </div>
        <span className="dict-tools">
          <IconButton icon={ListFilter} className="ib-soft" label={t('filter')} aria-expanded={filters} aria-controls={panel} data-active={topic ? true : undefined} onClick={() => setFilters(!filters)} />
          <StudySwitch on={full} onChange={setFull} />
        </span>
      </div>
      <div id={panel} className="dict-filters" hidden={!filters}>
        <div className="filter">
          <label htmlFor="dict-topic">{t('topic')}</label>
          <select id="dict-topic" value={topic} onChange={(e) => set({ topic: e.target.value })}>
            <option value="">{t('all')}</option>
            {topics.map((tp) => (
              <option key={tp} value={tp}>
                {t(tp)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className={q || topic ? 'dict-count muted small' : 'sr-only'}>
        <span role="status">
          {list.length} {t('results')}
        </span>
        {topic && (
          <button type="button" className="text-btn" onClick={() => set({ topic: '' })}>
            {t(topic)} <Icon of="close" size={14} />
            <span className="sr-only">: {t('clear')}</span>
          </button>
        )}
      </p>
      {full && <p className="muted small">{t('lx_studyHint')}</p>}
      {list.length === 0 ? <p>{t('noResults')}</p> : <LexemeList key={wanted} items={list.slice(0, limit)} first={wanted ?? undefined} className="results" study={full ? 'on' : 'off'} />}
      {list.length > limit && (
        <button type="button" className="btn" onClick={() => setLimit((l) => l + PAGE)}>
          {t('more')}
        </button>
      )}
    </div>
  );
}
