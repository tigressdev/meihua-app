import { Cloud, Folder, LifeBuoy, ListFilter, Palette, Signpost } from 'lucide-react';
import { lazy, Suspense, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Icon, type AnyIcon } from '../components/Icon';
import { IconButton } from '../components/IconButton';
import { LexemeList, StudySwitch, type Lexeme } from '../components/InlineLexeme';
import { askedNow } from '../content/address';
import { useContent, useSoft } from '../content/ContentProvider';
import { search } from '../content/search';
import type { Entry } from '../content/schemas';
import { isAutoHidden, kindOf, type EntryKind } from '../content/store';
import { inTopic, topicsOf } from '../content/topics';
import { useLocale } from '../i18n/locale';
import { forPlace } from '../meihuaJourney/words';
import { ensureGlyphs } from '../styles/fullFonts';
import { TourResume } from '../tour/parts';

/** Brings the guide with it, which a visit to the dictionary alone does not need. */
const PlaceFile = lazy(() => import('../meihuaJourney/PlaceFile'));

const PAGE = 80;
const KINDS: { kind: EntryKind; key: string }[] = [
  { kind: 'character', key: 'characters' },
  { kind: 'word', key: 'words' },
  { kind: 'expression', key: 'expressions' },
];
/** The drawing on each divider. A topic that is not here still has its divider, with a plain folder. */
const FOLDERS: Record<string, AnyIcon> = {
  food: 'food',
  nationality: 'nationality',
  airport: 'airport',
  rail: 'rail',
  street: Signpost,
  hotel: 'hotel',
  shops: 'shops',
  health: 'health',
  help: LifeBuoy,
  social: 'social',
  journey: 'map',
  location: 'pin',
  heritage: 'portal',
  culture: 'culture',
  art: Palette,
  music: 'music',
  nature: 'nature',
  weather: Cloud,
  calendar: 'calendar',
  tech: 'chip',
};
/** The two that a traveller opens most stand first; the others keep the order of the list. */
const FIRST = ['food', 'nationality'];

/**
 * The list of words, consulted in place. The one search field is in the top bar: what is typed there arrives here
 * as `q` and looks through everything, characters and index radicals too, unless one kind is chosen. Asked for from
 * a place of the journey (`fromPoi`), it has only the words of that place, and all of them, until that is cleared.
 */
export function Dictionary() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const { pathname, state } = useLocation();
  const [params, setParams] = useSearchParams();
  const poi = params.get('fromPoi');
  /** The words of one place. An id that the guide does not know is the dictionary as it always is. */
  const view = useMemo(() => {
    const v = poi ? forPlace(poi, c.entries) : null;
    return v?.items.length ? v : null;
  }, [poi, c]);
  const label = c.nav.primary.find((m) => m.id === 'dictionary')?.children.find((x) => x.route === '/dictionary')?.label;
  const q = (params.get('q') ?? '').trim();
  const asked = KINDS.find((k) => k.kind === params.get('kind'))?.kind;
  const kind: EntryKind | null = asked ?? (q || view ? null : 'word');
  const topic = params.get('topic') ?? '';
  /** A word somebody was sent here to see: open, and brought into view once. */
  const wanted = params.get('open');
  const page = useRef<HTMLDivElement>(null);
  const [limit, setLimit] = useState(PAGE);
  const [filters, setFilters] = useState(false);
  const [full, setFull] = useState(false);
  const panel = useId();
  // Radicals join the results when they arrive; the dictionary alone is enough to search.
  const withRadicals = useSoft(...(q && !view ? (['KNOWLEDGE'] as const) : []));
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

  /** Everything of the chosen kind, or everything that the search found, before one topic is taken out of it. */
  const found = useMemo<Lexeme[]>(() => {
    const fits = (e: Entry) => (kind === null || kindOf(e.id) === kind) && !isAutoHidden(e);
    if (view) {
      const its = q ? new Set(search({ entries: new Map(view.items.map((e) => [e.id, e])), staffOnly: c.staffOnly }, q).map((h) => (h.kind === 'entry' ? h.entry.id : ''))) : null;
      return view.items.filter((e) => fits(e) && (!its || its.has(e.id)));
    }
    if (!q) return rowsOf(c, kind).filter(fits);
    // An exact search may find what the lists leave out, such as her own sample phrases.
    return search(withRadicals ? c : { entries: c.entries, staffOnly: c.staffOnly }, q, 2000).flatMap((h): Lexeme[] =>
      h.kind === 'radical' ? (kind === null ? [h.radical] : []) : kind === null || fits(h.entry) ? [h.entry] : [],
    );
  }, [c, q, kind, view, withRadicals]);
  /** Only topics with something behind them: no divider opens on nothing. */
  const topics = useMemo(() => {
    const all = new Set(found.flatMap((x) => (isEntry(x) && !isAutoHidden(x) ? topicsOf(x) : [])));
    if (topic) all.add(topic);
    return [...FIRST.filter((x) => all.has(x)), ...[...all].filter((x) => !FIRST.includes(x))];
  }, [found, topic]);
  const tabs = kind !== 'character' && topics.length > 0;
  const list = useMemo(() => (topic ? found.filter((x) => isEntry(x) && inTopic(x, topic) && !isAutoHidden(x)) : found), [found, topic]);

  /** What was asked for last. The page may still be catching up with one tap when the next one comes. */
  const latest = useRef(params);
  useLayoutEffect(() => {
    latest.current = params;
  }, [params]);
  const set = (patch: Record<string, string>) => {
    // A letter typed a moment ago is in the address before it is on the page.
    const next = askedNow({ pathname, search: latest.current.toString() });
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    latest.current = next;
    // Where the reader came from stays with the page while it rewrites its own address.
    setParams(next, { replace: true, state });
  };
  const lost = !!poi && !view;
  useEffect(() => {
    if (lost) set({ fromPoi: '' });
    // Once, when the address asks for a place that is not there.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lost]);
  /** The topic stays when the other kind has it too. */
  const turnTo = (next: EntryKind | null) => {
    const on = latest.current.get('topic') ?? '';
    set({ kind: next ?? '', topic: rowsOf(c, next).some((e) => !isAutoHidden(e) && inTopic(e, on)) ? on : '' });
  };

  if (view && poi) {
    const kinds = KINDS.filter((k) => view.items.some((e) => kindOf(e.id) === k.kind)).map((k) => ({ key: k.kind as string, name: t(k.key) }));
    return (
      <div className="page dict" ref={page}>
        <Suspense
          fallback={
            <p className="muted loading-line" role="status">
              {t('loading')}
            </p>
          }
        >
          <PlaceFile
            key={poi}
            poi={poi}
            view={view}
            filters={
              <>
                <Folders
                  label={t('filter')}
                  tabs={[{ key: '', name: t('all') }, ...kinds, ...(topic ? [{ key: topic, name: t(topic), icon: FOLDERS[topic] ?? Folder }] : [])]}
                  on={topic || (kind ?? '')}
                  count={list.length}
                  onPick={(key) => set(key === topic ? { kind: '' } : { kind: key, topic: '' })}
                />
                <p className="sr-only" role="status">
                  {list.length} {t('results')}
                </p>
              </>
            }
            items={list}
            onAll={() => set({ fromPoi: '', kind: '', topic: '' })}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="page dict" ref={page}>
      <TourResume />
      <h1 lang={locale}>{label ? pick(label) : t('dictionary')}</h1>
      <div className="dict-bar">
        <div className="segments" role="group" aria-label={t('filter')}>
          {KINDS.filter((k) => k.kind !== 'character' || kind === 'character').map((k) => (
            // While searching, a second tap on the chosen kind goes back to looking through everything.
            <button key={k.kind} type="button" aria-pressed={k.kind === kind} onClick={() => turnTo(q && k.kind === kind ? null : k.kind)}>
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
      {/* The chosen divider carries the number for the eye. Where there are none, the line says it. */}
      <p className={q && !tabs ? 'dict-count muted small' : 'sr-only'} role="status">
        {list.length} {t('results')}
        {topic && `: ${t(topic)}`}
      </p>
      {full && <p className="muted small">{t('lx_studyHint')}</p>}
      {tabs && (
        <Folders
          label={t('topic')}
          tabs={[{ key: '', name: t('all'), icon: 'folders' }, ...topics.map((key) => ({ key, name: t(key), icon: FOLDERS[key] ?? Folder }))]}
          on={topic}
          count={list.length}
          onPick={(key) => set({ topic: key })}
        />
      )}
      {list.length === 0 ? <p>{t('noResults')}</p> : <LexemeList key={wanted} items={list.slice(0, limit)} first={wanted ?? undefined} className="results" study={full ? 'on' : 'off'} />}
      {list.length > limit && (
        <button type="button" className="btn" onClick={() => setLimit((l) => l + PAGE)}>
          {t('more')}
        </button>
      )}
    </div>
  );
}

const isEntry = (x: Lexeme): x is Entry => 'topic' in x;
const rowsOf = (c: ReturnType<typeof useContent>, kind: EntryKind | null): Entry[] =>
  kind === null ? [...c.entries.values()] : kind === 'character' ? c.characters : kind === 'word' ? c.words : c.expressions;

/** The dividers of the card file, in one row that slides. The chosen one is always in sight, wherever it was chosen. */
function Folders({ label, tabs, on, count, onPick }: { label: string; tabs: { key: string; name: string; icon?: AnyIcon }[]; on: string; count: number; onPick: (key: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const names = tabs.map((x) => x.name).join();
  useLayoutEffect(() => {
    const box = row.current;
    const chosen = box?.querySelector('[aria-pressed="true"]');
    if (!box || !chosen) return;
    const [a, b] = [chosen.getBoundingClientRect(), box.getBoundingClientRect()];
    // Only the row moves, never the page, and only when part of the divider is out of sight.
    if (a.left < b.left + 24 || a.right > b.right - 24) box.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
  }, [on, names]);
  return (
    <div className="mh-folders" role="group" aria-label={label} ref={row}>
      {tabs.map(({ key, name, icon }) => (
        <button key={key} type="button" aria-pressed={on === key} onClick={() => onPick(key)}>
          {icon && <Icon of={icon} size={16} />}
          {name}
          {on === key && <small aria-hidden="true">{count}</small>}
        </button>
      ))}
    </div>
  );
}
