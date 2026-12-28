import { ExternalLink } from 'lucide-react';
import { Icon } from '../../components/Icon';
import { withChinese, Zh } from '../../components/Zh';
import { useLocale } from '../../i18n/locale';
import entries from './atlas.json';

/** The topics of Culture that have readings, and what each one calls them. */
const TITLES: Record<string, 'atlasPoetry' | 'atlasFood' | 'atlasHistory'> = { poetry: 'atlasPoetry', food: 'atlasFood', history: 'atlasHistory' };

const readings = (topic: string) => entries.filter((e) => e.topic === topic);

/** All the words of the readings of a topic, in every language, for the search of the index. */
export const atlasText = (topic: string) =>
  readings(topic)
    .flatMap((e) => [e.zh, e.author, ...[e.title, e.body, e.symbols, ...e.lines.map((l) => l.gloss)].flatMap((x) => Object.values(x)), ...e.lines.map((l) => l.zh)])
    .join(' ');

/** The readings of a topic, folded: a poem line by line, the table of a region, a step of the imperial route. */
export function Atlas({ topic }: { topic: string }) {
  const { t, locale } = useLocale();
  const title = TITLES[topic];
  if (!title) return null;
  /** Readers of Chinese get the page in Chinese: there is nothing to tell apart in it. */
  const text = (s: string) => (locale === 'zh-CN' ? s : withChinese(s));
  return (
    <section className="mh-atlas" aria-labelledby="atlas">
      <h2 id="atlas">{t(title)}</h2>
      <div className="mh-atlas-list">
        {readings(topic).map((e) => (
          <details key={e.zh}>
            <summary>
              <span className="mh-atlas-name">
                <Zh>{e.zh}</Zh> {e.author && <small lang="zh-CN">{e.author}</small>}
                {e.title[locale] !== e.zh && (
                  <span className="mh-atlas-title" lang={locale}>
                    {text(e.title[locale])}
                  </span>
                )}
              </span>
            </summary>
            <p lang={locale}>{text(e.body[locale])}</p>
            {e.lines.length > 0 && (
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
              <div className="mh-atlas-symbols">
                <p className="eyebrow">{t('atlasSymbols')}</p>
                <p lang={locale}>{text(e.symbols[locale])}</p>
              </div>
            )}
            <p className="mh-atlas-sources">
              {t('atlasSource')}
              {e.sources.map((url) => (
                <a key={url} href={url} target="_blank" rel="noopener noreferrer">
                  {new URL(url).hostname.replace(/^www\./, '')} <Icon of={ExternalLink} size={16} />
                </a>
              ))}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
