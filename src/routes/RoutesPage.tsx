import { ArrowRight } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AudioButton } from '../audio/AudioButton';
import { EntryChipsLink } from '../components/ExplorerChips';
import { PartsRow, PlacesRows, Row } from '../components/Connections';
import { Reading } from '../components/Reading';
import { Zh } from '../components/Zh';
import { useContent } from '../content/ContentProvider';
import type { Entry } from '../content/schemas';
import { componentRouteHops } from '../content/slice';
import { isAutoHidden, notesFor } from '../content/store';
import { useLocale } from '../i18n/locale';
import { recordExposure } from '../learning/persistence/record';
import { PracticeLink } from '../practice/PracticeLink';
import { PLACES, useKnowledge } from '../knowledge/useKnowledge';
import { byUse } from '../knowledge/selectors';
import { LexemeList } from '../components/InlineLexeme';
import { SaveButton } from '../pocket/SaveButton';
import { savedIdOf } from '../pocket/items';

/** How many steps back the trail remembers. */
const TRAIL = 6;
/** Doors into the network that touch several parts of the app at once. */
const DOORS = ['北', '梅', '故宫', '爱', '花', '入口', '海', '风'];

/**
 * Conexões: one character or word at a time, and everything the content joins to it. Following a link moves
 * the focus and leaves a trail, so a walk like 北 → 北风 → 北京 → 南京 can be read and retraced.
 */
export function RoutesPage() {
  const c = useContent();
  const { t } = useLocale();
  const [params] = useSearchParams();
  const de = params.get('de') ?? '';
  const via = (params.get('via') ?? '').split('.').filter((x) => /^[CWER]\d{3,4}$/.test(x)).slice(-TRAIL);
  const hops = componentRouteHops(c);
  const entry = /^[CWE]\d{4}$/.test(de) ? c.entries.get(de) : undefined;
  const radical = /^R\d{3}$/.test(de) ? c.radicals.get(de) : undefined;
  const lesson = new Map(c.characters.map((e) => [e.text['zh-CN'], e]));
  const doors = DOORS.map((zh) => lesson.get(zh) ?? c.byGlyph.get(zh)).filter((e): e is Entry => !!e);
  const step = (id: string) => (de ? `/routes?de=${id}&via=${[...via.filter((x) => x !== id && x !== de), de].slice(-TRAIL).join('.')}` : `/routes?de=${id}`);
  const focus = entry && !isAutoHidden(entry) ? <EntryFocus key={de} entry={entry} step={step} /> : radical ? <RadicalFocus key={de} id={de} step={step} /> : null;
  return (
    <div className="page">
      <h1>{t('navConnections')}</h1>
      <p className="lead">{t('cx_intro')}</p>
      {focus && via.length > 0 && <Trail ids={via} now={de} />}
      {focus ?? <EntryChipsLink entries={doors} to={step} label={t('cx_doors')} big />}
      {focus && (
        <Row label={t('cx_doors')}>
          <EntryChipsLink entries={doors.filter((e) => e.id !== de).slice(0, 6)} to={(id) => `/routes?de=${id}`} label={t('cx_doors')} />
        </Row>
      )}

      <h2 id="study-routes">{t('routes')}</h2>
      <ol className="route-cards">
        {c.graph.paths.map((p, i) => (
          <li key={i}>
            <Link className="route-card" to={`/e/${p[0]}?path=${i}&step=0`}>
              <span className="eyebrow">
                {t('route')} {i + 1}
              </span>
              <Zh className="route-zh">{p.map((id) => c.entries.get(id)?.text['zh-CN']).join(' → ')}</Zh>
            </Link>
          </li>
        ))}
      </ol>
      <section aria-labelledby="route-words">
        <h2 id="route-words">{t('routeWords')}</h2>
        <LexemeList ids={c.graph.paths.flat()} ret="routes" study />
      </section>
      {hops && (
        <section aria-labelledby="comp-route">
          <h2 id="comp-route">{t('components')}</h2>
          <ol className="hop-list">
            {hops.map((h) => (
              <li key={h.from + h.to}>
                <Link to={`/g/${encodeURIComponent(h.from)}`}>
                  <Zh className="hanzi-md">{h.from}</Zh>
                </Link>
                <span aria-hidden="true"> → </span>
                <Link to={`/g/${encodeURIComponent(h.to)}`}>
                  <Zh className="hanzi-md">{h.to}</Zh>
                </Link>
                <span className="muted small"> · {h.via === 'occurrence' ? t('appearsIn') : t('components')}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/** The way so far. Each step can be taken again. */
function Trail({ ids, now }: { ids: string[]; now: string }) {
  const c = useContent();
  const { t } = useLocale();
  const zh = (id: string) => (id[0] === 'R' ? c.radicals.get(id) : c.entries.get(id))?.text['zh-CN'] ?? '';
  return (
    <nav className="cx-trail" aria-label={t('cx_trail')}>
      <ol>
        {ids.map((id, i) => (
          <li key={id}>
            <Link to={`/routes?de=${id}${i ? `&via=${ids.slice(0, i).join('.')}` : ''}`}>
              <Zh>{zh(id)}</Zh>
            </Link>
            <ArrowRight size={16} strokeWidth={1.7} aria-hidden="true" />
          </li>
        ))}
        <li aria-current="step">
          <Zh>{zh(now)}</Zh>
        </li>
      </ol>
    </nav>
  );
}

/** Focus follows the walk, so that a keyboard or screen reader lands on what was just chosen. */
function Focus({ head, children }: { head: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [params] = useSearchParams();
  const walked = params.has('via');
  useEffect(() => {
    if (!walked) return;
    ref.current?.focus({ preventScroll: true });
  }, [walked]);
  return (
    <section ref={ref} className="cx cx-focus" tabIndex={-1} aria-labelledby="cx-h">
      <div className="cx-head">{head}</div>
      <div className="cx-rows">{children}</div>
    </section>
  );
}

function EntryFocus({ entry, step }: { entry: Entry; step: (id: string) => string }) {
  const c = useContent();
  const k = useKnowledge(...PLACES);
  const { t, pick, locale } = useLocale();
  const zh = entry.text['zh-CN'];
  const isCharacter = entry.id[0] === 'C';
  useEffect(() => void recordExposure(entry.id, 'opened'), [entry.id]);
  const near = k.getLearningConnections(entry.id, 40);
  const joined = near.filter((x) => x.reason === 'cue' || x.reason === 'route' || x.reason === 'expression').map((x) => x.entry);
  const parts = near.filter((x) => x.reason === 'character').map((x) => x.entry);
  const words = isCharacter ? k.getRelatedWords(entry.id) : [];
  const cities = k.getRelatedCities(entry.id).map((p) => c.entries.get(p.node.id)!).filter((e) => !joined.includes(e));
  const sameRadical = isCharacter && 'radical' in entry ? k.getIncomingRelations(entry.radical, 'hasRadical').map((e) => c.entries.get(e.source)!).filter((e) => e.id !== entry.id).sort(byUse(c)) : [];
  const notes = notesFor(c, zh);
  return (
    <Focus
      head={
        <>
          <h2 id="cx-h">
            <Reading zh={zh} guide={entry.guide} tones={entry.tone} size="xl" />
          </h2>
          {locale !== 'zh-CN' && (
            <p className="gloss" lang={locale}>
              {pick(entry.text)}
            </p>
          )}
          <div className="entry-actions">
            <AudioButton refId={entry.id} label={zh} />
            <SaveButton id={savedIdOf(c, entry)} label={zh} />
            <PracticeLink mode="entry" id={entry.id} />
          </div>
          <Link className="cx-full" to={`/e/${entry.id}?ret=routes`}>
            {t('cx_open')} <Zh>{zh}</Zh>
          </Link>
        </>
      }
    >
      {words.length > 0 && (
        <Row label={t('cx_words')} note={t('spellingNote')}>
          <EntryChipsLink entries={words} to={step} label={t('cx_words')} max={6} />
        </Row>
      )}
      {parts.length > 0 && (
        <Row label={t('glossChars')}>
          <EntryChipsLink entries={parts} to={step} label={t('glossChars')} />
        </Row>
      )}
      {joined.length > 0 && (
        <Row label={t('cx_linked')}>
          <EntryChipsLink entries={joined} to={step} label={t('cx_linked')} max={6} />
          {notes.map((n, i) => (
            <p key={i} className="cx-note" lang={locale}>
              {pick(n.body)}
            </p>
          ))}
        </Row>
      )}
      {!isCharacter &&
        parts.map((ch) => {
          const also = k.getRelatedWords(ch.id).filter((e) => e.id !== entry.id && !joined.includes(e));
          return also.length ? (
            <Row key={ch.id} label={<>{t('cx_also')} <Zh>{ch.text['zh-CN']}</Zh></>}>
              <EntryChipsLink entries={also} to={step} label={`${t('cx_also')} ${ch.text['zh-CN']}`} max={4} />
            </Row>
          ) : null;
        })}
      {cities.length > 0 && (
        <Row label={t('cx_cities')}>
          <EntryChipsLink entries={cities} to={step} label={t('cx_cities')} max={5} />
        </Row>
      )}
      <PlacesRows found={k.getOccurrences(entry.id)} />
      <PartsRow k={k} entry={entry} link={step} />
      {sameRadical.length > 0 && (
        <Row label={t('cx_sameRadical')}>
          <EntryChipsLink entries={sameRadical} to={step} label={t('cx_sameRadical')} max={6} />
        </Row>
      )}
    </Focus>
  );
}

function RadicalFocus({ id, step }: { id: string; step: (id: string) => string }) {
  const c = useContent();
  const k = useKnowledge();
  const { t, pick, locale } = useLocale();
  const r = c.radicals.get(id)!;
  const lessons = k.getWordsByRadical(id);
  return (
    <Focus
      head={
        <>
          <h2 id="cx-h">
            <Zh className="hanzi-xl">{r.text['zh-CN']}</Zh>
          </h2>
          <p className="gloss" lang={locale}>
            {t('indexRadical')}
            {locale !== 'zh-CN' && ` · ${pick(r.text)}`}
          </p>
          <Link className="cx-full" to={`/radical/${id}`}>
            {t('cx_open')} <Zh>{r.text['zh-CN']}</Zh>
          </Link>
        </>
      }
    >
      {r.forms.length > 0 && (
        <Row label={t('variants')}>
          <Zh className="cx-part">{r.forms.join(' ')}</Zh>
        </Row>
      )}
      {lessons.length ? (
        <Row label={t('characters')}>
          <EntryChipsLink entries={lessons.map((x) => x.character)} to={step} label={t('characters')} max={12} />
        </Row>
      ) : (
        <p>{t('noResults')}</p>
      )}
    </Focus>
  );
}
