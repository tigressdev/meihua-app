import { ChevronRight, ExternalLink } from 'lucide-react';
import type { ToggleEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { withChinese, Zh } from '../../components/Zh';
import { fold } from '../../content/search';
import { useLocale } from '../../i18n/locale';
import { NEW_STRINGS } from '../../i18n/newStrings';
import { art, TRIM } from './art';
import entries from './atlas.json';

type Reading = Omit<(typeof entries)[number], 'art'> & { art?: string };

/** The topics of Culture that have readings, and what each one calls them. */
const TITLES: Record<string, 'atlasPoetry' | 'atlasFood' | 'atlasHistory'> = { poetry: 'atlasPoetry', food: 'atlasFood', history: 'atlasHistory' };
/** The drawings of a topic all have one size, known before they arrive. */
const SIZES = { poetry: { width: 768, height: 512 }, food: { width: 362, height: 362 }, symbols: { width: 418, height: 418 } };

const readings = (topic: string): Reading[] => entries.filter((e) => e.topic === topic);

/** All the words of a reading, in every language. */
const words = (e: Reading) => [e.zh, e.author, ...[e.title, e.body, e.symbols, ...e.lines.map((l) => l.gloss)].flatMap((x) => Object.values(x)), ...e.lines.map((l) => l.zh)].join(' ');

/** All the words of the readings of a topic, for the search of the index. */
export const atlasText = (topic: string) => readings(topic).map(words).join(' ');

const SYMBOLS = readings('symbols').map((e) => ({ e, text: fold(words(e)) }));
const ALBUM = fold(Object.values(NEW_STRINGS.atlasAlbum).join(' '));

/** The symbols that a search finds, given folded: all of them when it names the album itself. */
export const symbolsFor = (query: string) => (ALBUM.includes(query) ? SYMBOLS : SYMBOLS.filter((x) => x.text.includes(query))).map((x) => x.e);

/** What was open on each visit to a page, so that going back finds it as it was left, at the same height (ScrollToTop). */
const left = new Map<string, Set<string>>();

function useFolds() {
  const { key, state } = useLocation();
  const asked = (state as { reading?: string } | null)?.reading;
  return {
    isOpen: (id: string) => left.get(key)?.has(id) ?? asked === id,
    note: (id: string) => (e: ToggleEvent<HTMLDetailsElement>) => {
      const open = left.get(key) ?? new Set();
      if (e.currentTarget.open) open.add(id);
      else open.delete(id);
      left.set(key, open);
    },
  };
}

/** Inside a sentence of another language: a line quoted in Chinese, whole with its marks, and the one name given in pinyin. */
const QUOTED = /(《[^》]+》「[^」]+」|Yuè Lǎo)/;
const spoken = (text: string) =>
  text.split(QUOTED).map((part, i) =>
    i % 2 === 0 ? (
      withChinese(part)
    ) : (
      <span key={i} lang={part[0] === '《' ? 'zh-CN' : 'zh-Latn-pinyin'}>
        {part}
      </span>
    ),
  );

/** A drawing on its own paper. What it shows is said by the name beside it. */
function Ink({ of, topic }: { of: string; topic: string }) {
  return (
    <span className="mh-ink">
      <img src={art[of]} {...SIZES[topic as keyof typeof SIZES]} alt="" loading="lazy" decoding="async" style={TRIM[of] ? { clipPath: `inset(0 ${TRIM[of]} 0 0)` } : undefined} />
    </span>
  );
}

/** Readings, folded: a poem line by line, the table of a region, a step of the imperial route, a symbol. */
function Readings({ of }: { of: Reading[] }) {
  const { t, locale } = useLocale();
  const { isOpen, note } = useFolds();
  /** Readers of Chinese get the page in Chinese: there is nothing to tell apart in it. */
  const text = (s: string) => (locale === 'zh-CN' ? s : spoken(s));
  return (
    <div className="mh-atlas-list">
      {of.map((e) => {
        const symbol = e.topic === 'symbols';
        const id = `${e.topic}:${e.zh}`;
        return (
          <details key={id} className={e.art && 'mh-drawn'} data-topic={e.topic} open={isOpen(id)} onToggle={note(id)}>
            <summary>
              {e.art && <Ink of={e.art} topic={e.topic} />}
              <span className="mh-atlas-name">
                <Zh>{e.zh}</Zh> {e.author && <small lang={symbol ? 'zh-Latn-pinyin' : 'zh-CN'}>{e.author}</small>}
                {e.title[locale] !== e.zh && (
                  <span className="mh-atlas-title" lang={locale}>
                    {text(e.title[locale])}
                  </span>
                )}
              </span>
            </summary>
            <p lang={locale}>{text(e.body[locale])}</p>
            {e.lines.length > 0 && (
              // Safari does not announce a list without markers unless it is told.
              <ol className="mh-verses" role="list">
                {e.lines.map((l) => (
                  <li key={l.zh}>
                    <Zh className="mh-verse">{l.zh}</Zh>
                    <span lang={locale}>{l.gloss[locale]}</span>
                  </li>
                ))}
              </ol>
            )}
            {e.symbols[locale] && (
              // Above is what the tale, the poem or the painting says. In the album, this is a question for who reads now.
              <div className="mh-atlas-symbols">
                <p className="eyebrow">{t(symbol ? 'atlasToday' : 'atlasSymbols')}</p>
                <p lang={locale}>{text(e.symbols[locale])}</p>
              </div>
            )}
            {id === 'symbols:梅花' && (
              <Link to="/culture/poetry" state={{ reading: 'poetry:梅花' }} className="mh-atlas-on">
                {t('atlasPoetry')} · <Zh>王安石</Zh> <Icon of={ChevronRight} size={18} />
              </Link>
            )}
            <p className="mh-atlas-sources">
              {t('atlasSource')}
              {e.sources.map((url) => (
                <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                  {new URL(url).hostname.replace(/^www\./, '')} <Icon of={ExternalLink} size={16} />
                </a>
              ))}
              {e.art && <span>{t('glossIllustration')}</span>}
            </p>
          </details>
        );
      })}
    </div>
  );
}

/** The readings of a topic of Culture. */
export function Atlas({ topic }: { topic: string }) {
  const { t } = useLocale();
  const title = TITLES[topic];
  if (!title) return null;
  return (
    <section className="mh-atlas" aria-labelledby="atlas">
      <h2 id="atlas">{t(title)}</h2>
      <Readings of={readings(topic)} />
    </section>
  );
}

/** The album of symbols: one closed card above the topics of Culture. A search opens it on what it found. */
export function SymbolAlbum({ found, searching }: { found: Reading[]; searching: boolean }) {
  const { t, locale } = useLocale();
  const { isOpen, note } = useFolds();
  if (!found.length) return null;
  return (
    <section className="mh-atlas mh-album" aria-label={t('atlasAlbum')}>
      <div className="mh-atlas-list">
        <details key={String(searching)} open={searching || isOpen('symbols')} onToggle={searching ? undefined : note('symbols')}>
          <summary>
            <Ink of="symbol0" topic="symbols" />
            <span className="mh-atlas-name">
              <span className="topic-title" lang={locale}>
                {t('atlasAlbum')}
              </span>
              <Zh className="mh-atlas-title">红绳 · 梅花 · 松柏</Zh>
            </span>
          </summary>
          <Readings of={found} />
        </details>
      </div>
    </section>
  );
}
