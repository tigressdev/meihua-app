import { ChevronRight, MessagesSquare, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { fold } from '../content/search';
import { isAutoHidden } from '../content/store';
import { useLocale } from '../i18n/locale';
import { ArtSlot } from '../components/ArtSlot';
import { EntryChips } from '../components/Refs';
import { Reading } from '../components/Reading';
import { Zh } from '../components/Zh';
import { AudioButton } from '../audio/AudioButton';
import { SpeedControl } from '../audio/SpeedControl';
import type { Dialogue, Entry, Trilingual } from '../content/schemas';

const hay = (...tri: Trilingual[]) => fold(tri.flatMap((x) => [x['pt-BR'], x.en, x['zh-CN']]).join(' '));

/** Travel mode: scenes as tasks, a filter, and an optional city context that orders but never hides. */
export function Travel() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const [params, setParams] = useSearchParams();
  const city = params.get('city') ?? '';
  const [q, setQ] = useState('');
  const f = fold(q.trim());
  const rows = useMemo(
    () =>
      c.scenes.map((s) => {
        const ext = c.sceneExt.get(s.id);
        return { s, ext, text: hay(s.title, ...(ext ? [ext.intro, ext.recognise, ...ext.groups.map((g) => g.title)] : [])) };
      }),
    [c],
  );
  const matched = f ? rows.filter((r) => r.text.includes(f)) : rows;
  const inCity = (r: (typeof rows)[number]) => !!city && !!r.ext?.cityIds.includes(city);
  const ordered = city ? [...matched.filter(inCity), ...matched.filter((r) => !inCity(r))] : matched;
  return (
    <div className="page">
      <header className="travel-head">
        <h1>{t('travel')}</h1>
        {c.artApproved.has('xiaomei') && <ArtSlot id="xiaomei" className="guide-figure" decorative />}
      </header>
      <div className="filter-row">
        <div className="filter">
          <label htmlFor="travel-q">{t('filterScenes')}</label>
          <input id="travel-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
        </div>
        <div className="filter">
          <label htmlFor="travel-city">{t('cityFilter')}</label>
          <select
            id="travel-city"
            value={city}
            onChange={(e) => {
              const next = new URLSearchParams(params);
              if (e.target.value) next.set('city', e.target.value);
              else next.delete('city');
              setParams(next, { replace: true });
            }}
          >
            <option value="">{t('allCities')}</option>
            {c.journey.map((s) => {
              const e = c.entries.get(s.city);
              return (
                <option key={s.city} value={s.city}>
                  {e ? `${e.text['zh-CN']}${locale !== 'zh-CN' ? ` · ${pick(e.text)}` : ''}` : s.city}
                </option>
              );
            })}
          </select>
        </div>
      </div>
      {city && <p className="muted small">{t('cityFirst')}</p>}
      <p role="status" className="sr-only">
        {ordered.length} / {rows.length}
      </p>
      {ordered.length === 0 && <p>{t('noResults')}</p>}
      <ul className="task-list">
        {ordered.map(({ s, ext }) => (
          <li key={s.id} className={inCity({ s, ext, text: '' }) ? 'task-here' : undefined}>
            <Link to={`/travel/${s.id}${city ? `?city=${city}` : ''}`} className="task-tile">
              <span className="task-head">
                <Zh className="scene-zh">{s.title['zh-CN']}</Zh>
                {locale !== 'zh-CN' && <span lang={locale}>{pick(s.title)}</span>}
              </span>
              {ext && (
                <span className="muted small" lang={locale}>
                  {pick(ext.intro)}
                </span>
              )}
              <ChevronRight size={20} strokeWidth={1.7} aria-hidden="true" className="task-go" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SceneView() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const [card, setCard] = useState<Entry | null>(null);
  const scene = c.scenes.find((s) => s.id === id);
  if (!scene)
    return (
      <div className="page">
        <p role="alert">{t('notFound')}</p>
        <Link to="/travel">{t('travel')}</Link>
      </div>
    );
  const ext = c.sceneExt.get(scene.id);
  const city = params.get('city');
  const back = city && c.cityIds.has(city) ? `/travel?city=${city}` : '/travel';
  const dialogues = c.dialogues.filter((d) => d.sceneId === scene.id);
  // Without the complement, fall back to the kit's single show card.
  const groups = ext?.groups ?? [{ id: 'card', title: c.ui.cardFor ?? scene.title, expressionIds: [scene.showCard] }];
  return (
    <article className="page scene">
      <nav className="return-bar">
        <Link to={back} className="btn btn-return">
          ← {t('travel')}
        </Link>
        {city && c.cityIds.has(city) && (
          <Link to={`/journey/${city}`} className="btn btn-return">
            ← <Zh>{c.entries.get(city)?.text['zh-CN']}</Zh>
          </Link>
        )}
      </nav>
      <h1>
        <Zh>{scene.title['zh-CN']}</Zh>
        {locale !== 'zh-CN' && (
          <span className="h1-sub" lang={locale}>
            {pick(scene.title)}
          </span>
        )}
      </h1>
      <ArtSlot id={scene.id} className="scene-art" />
      {ext && (
        <p className="lead" lang={locale}>
          {pick(ext.intro)}
        </p>
      )}
      <section aria-labelledby="signs">
        <h2 id="signs">{t('travelSigns')}</h2>
        {ext && <p lang={locale}>{pick(ext.recognise)}</p>}
        <EntryChips ids={ext?.entryIds ?? scene.anchors} ret={`scene:${scene.id}`} />
      </section>
      {ext && (
        <aside className="editorial">
          <p className="eyebrow">{t('practical')}</p>
          <p lang={locale}>{pick(ext.practicalNote)}</p>
        </aside>
      )}
      <section aria-labelledby="cards">
        <h2 id="cards">{t('travelCards')}</h2>
        <SpeedControl />
        <p className="notice" lang={locale}>
          {t('travelChoose')}
        </p>
        {groups.map((g) => (
          <section key={g.id} className="phrase-group" aria-labelledby={`g-${g.id}`}>
            <h3 id={`g-${g.id}`} lang={locale}>
              {pick(g.title)}
            </h3>
            <ul className="phrase-list">
              {g.expressionIds.map((eid) => {
                const e = c.entries.get(eid);
                if (!e || isAutoHidden(e)) return null;
                return (
                  <li key={eid} className="phrase-row">
                    <Link to={`/e/${eid}?ret=scene:${scene.id}`} className="phrase-text">
                      <Reading zh={e.text['zh-CN']} guide={e.guide} tones={e.tone} />
                      {locale !== 'zh-CN' && (
                        <span className="phrase-gloss" lang={locale}>
                          {pick(e.text)}
                        </span>
                      )}
                    </Link>
                    <span className="phrase-actions">
                      <AudioButton refId={eid} label={e.text['zh-CN']} />
                      <button type="button" className="btn" onClick={() => setCard(e)}>
                        {t('show')}
                        <span className="sr-only">: {e.text['zh-CN']}</span>
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </section>
      {dialogues.map((d) => (
        <DialogueView key={d.id} d={d} />
      ))}
      {ext && ext.relatedSceneIds.length > 0 && (
        <section aria-labelledby="rel">
          <h2 id="rel">{t('relatedScenes')}</h2>
          <ul className="chips">
            {ext.relatedSceneIds.map((rid) => {
              const r = c.scenes.find((x) => x.id === rid);
              return r ? (
                <li key={rid}>
                  <Link className="entry-link" to={`/travel/${rid}${city ? `?city=${city}` : ''}`}>
                    <Zh className="entry-link-zh">{r.title['zh-CN']}</Zh>
                    {locale !== 'zh-CN' && (
                      <span className="entry-link-gloss" lang={locale}>
                        {pick(r.title)}
                      </span>
                    )}
                  </Link>
                </li>
              ) : null;
            })}
          </ul>
        </section>
      )}
      {card && <ShowCard entry={card} onClose={() => setCard(null)} />}
    </article>
  );
}

/**
 * A simulated exchange, opened deliberately. Staff answers (neverAutoShow) appear only here, labelled
 * with the speaker's role, and no turn can become a show card (showCardAllowed is always false).
 */
function DialogueView({ d }: { d: Dialogue }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  return (
    <details className="dialogue">
      <summary>
        <MessagesSquare size={20} strokeWidth={1.7} aria-hidden="true" /> {t('dialogue')}: <span lang={locale}>{pick(d.title)}</span>
      </summary>
      <p className="muted small">{t('dialogueNote')}</p>
      <ol className="dialogue-turns">
        {d.turns.map((turn, i) => {
          const e = c.entries.get(turn.ref);
          if (!e) return null;
          return (
            <li key={i} className={`turn turn-${turn.role}`}>
              <p className="eyebrow">{turn.role === 'staff' ? t('travelStaff') : t('travelTraveller')}</p>
              <Reading zh={e.text['zh-CN']} guide={e.guide} tones={e.tone} />
              {locale !== 'zh-CN' && (
                <p className="phrase-gloss" lang={locale}>
                  {pick(e.text)}
                </p>
              )}
              <AudioButton refId={turn.ref} voice={turn.voice} label={e.text['zh-CN']} />
            </li>
          );
        })}
      </ol>
    </details>
  );
}

/** Full-screen card for staff: large Chinese only, the traveller's language small below. */
function ShowCard({ entry, onClose }: { entry: Entry; onClose: () => void }) {
  const { t, pick, locale } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
    return () => d?.close?.();
  }, []);
  return (
    <dialog ref={ref} className="showcard" onClose={onClose} aria-labelledby="showcard-zh">
      <button type="button" className="icon-btn showcard-close" onClick={onClose}>
        <X size={24} strokeWidth={1.7} aria-hidden="true" />
        <span className="sr-only">{t('close')}</span>
      </button>
      <Zh as="p" className="showcard-zh">
        <span id="showcard-zh">{entry.text['zh-CN']}</span>
      </Zh>
      {locale !== 'zh-CN' && (
        <p className="showcard-own" lang={locale}>
          {pick(entry.text)}
        </p>
      )}
    </dialog>
  );
}
