import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Entry } from '../content/schemas';
import { variantFor } from '../content/store';
import { useLocale } from '../i18n/locale';
import type { Knowledge } from '../knowledge/registry';
import type { Occurrences, Place } from '../knowledge/selectors';
import { PLACES, useKnowledge } from '../knowledge/useKnowledge';
import { Zh } from './Zh';

/** One line of an answer: what kind of connection on the left, the connected things on the right. */
export function Row({ label, note, children }: { label: ReactNode; note?: string; children: ReactNode }) {
  return (
    <div className="cx-row">
      <p className="eyebrow">{label}</p>
      <div>
        {children}
        {note && <p className="muted small cx-note">{note}</p>}
      </div>
    </div>
  );
}

export function PlaceLinks({ places, max = 4 }: { places: { zh: string; text?: { 'pt-BR': string; en: string; 'zh-CN': string }; path?: string; key: string; via?: Entry }[]; max?: number }) {
  const { pick, locale, t } = useLocale();
  const [all, setAll] = useState(false);
  const shown = all ? places : places.slice(0, max);
  return (
    <ul className="cx-places">
      {shown.map((p) => (
        <li key={p.key}>
          <Link to={p.path ?? '#'}>
            {locale === 'zh-CN' || !p.text ? <Zh>{p.zh}</Zh> : <span lang={locale}>{pick(p.text)}</span>}
          </Link>
          {p.via && (
            <span className="muted small">
              {' '}
              <Zh>{p.via.text['zh-CN']}</Zh>
            </span>
          )}
        </li>
      ))}
      {!all && places.length > max && (
        <li>
          <button type="button" className="link-btn" onClick={() => setAll(true)}>
            {t('cx_rest', { n: places.length - max })}
          </button>
        </li>
      )}
    </ul>
  );
}
const linksOf = (places: Place[]) => places.map((p) => ({ key: p.node.id, zh: p.node.zh, text: p.node.text, path: p.node.path, via: p.via }));

/** The verses, as the song prints them, with the word in question marked. Opens the player at the verse. */
export function VerseLinks({ song }: { song: Occurrences['song'] }) {
  return (
    <ul className="cx-verses">
      {song.map((s) => (
        <li key={s.verse.id}>
          <Link to={s.path} lang="zh-Hant">
            {s.verse.tokens.map((t) => (s.tokens.includes(t.zh) ? <mark key={t.id}>{t.zh}</mark> : <span key={t.id}>{t.zh}</span>))}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Song, travel, journey and culture: the same four answers for a panel, an entry page and the explorer. */
export function PlacesRows({ found }: { found: Occurrences }) {
  const { t } = useLocale();
  const travel = [...linksOf(found.scenes), ...linksOf(found.dialogues)];
  return (
    <>
      {found.song.length > 0 && (
        <Row label={t('cx_music')}>
          <VerseLinks song={found.song} />
        </Row>
      )}
      {travel.length > 0 && (
        <Row label={t('cx_travel')}>
          <PlaceLinks places={travel} />
        </Row>
      )}
      {found.landmarks.length > 0 && (
        <Row label={t('cx_journey')}>
          <PlaceLinks places={linksOf(found.landmarks)} />
        </Row>
      )}
      {found.articles.length + found.topics.length > 0 && (
        <Row label={t('cx_culture')}>
          <PlaceLinks places={linksOf(found.articles.length ? found.articles : found.topics)} />
        </Row>
      )}
    </>
  );
}

/** What a character is made of, as far as the content says. The index radical is a place in a list, not an origin. */
export function PartsRow({ k, entry, link }: { k: Knowledge; entry: Entry; link?: (id: string) => string }) {
  const { t, pick, locale } = useLocale();
  if (entry.id[0] !== 'C' || !k.has('KNOWLEDGE') || !('radical' in entry)) return null;
  const r = k.c.radicals.get(entry.radical);
  const parts = k.getRelations(entry.id, 'containsComponent').map((e) => k.getNode(e.target)!);
  const old = variantFor(k.c, entry.text['zh-CN']);
  return (
    <>
      {(r || parts.length > 0) && (
        <Row label={t('cx_parts')}>
          <ul className="cx-places">
            {parts.map((p) => (
              <li key={p.id}>
                <Link to={p.path!}>
                  <Zh className="cx-part">{p.zh}</Zh>
                </Link>{' '}
                <span className="muted small">{t('cx_visiblePart')}</span>
              </li>
            ))}
            {r && (
              <li>
                <Link to={link ? link(r.id) : `/radical/${r.id}`}>
                  <Zh className="cx-part">{r.text['zh-CN']}</Zh> {locale !== 'zh-CN' && <span lang={locale}>{pick(r.text)}</span>}
                </Link>{' '}
                <span className="muted small">{t('indexRadical')}</span>
              </li>
            )}
          </ul>
        </Row>
      )}
      {old && (
        <Row label={t('cx_old')}>
          <Zh className="cx-part">{old.traditional}</Zh>
        </Row>
      )}
    </>
  );
}

/** On the page of an entry: song, scenes, sights and articles where it appears. Quiet when there are none. */
export function WhereItAppears({ entry }: { entry: Entry }) {
  const k = useKnowledge(...PLACES);
  const { t } = useLocale();
  const found = k.getOccurrences(entry.id);
  if (!Object.values(found).some((x) => x.length)) return null;
  return (
    <section aria-labelledby="appears" className="cx">
      <h2 id="appears">{t('cx_inApp')}</h2>
      <PlacesRows found={found} />
      <p>
        <Link className="cx-full" to={`/routes?de=${entry.id}`}>
          {t('cx_explore')} <Zh>{entry.text['zh-CN']}</Zh>
        </Link>
      </p>
    </section>
  );
}
