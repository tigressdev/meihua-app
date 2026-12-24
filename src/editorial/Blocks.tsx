import { ExternalLink } from 'lucide-react';
import { Fragment, useId, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { SourceList } from '../components/Refs';
import { Zh } from '../components/Zh';
import { useContent } from '../content/ContentProvider';
import { Need } from '../content/Need';
import type { Article, Trilingual } from '../content/schemas';
import { glyphsOf } from '../content/store';
import { useLocale } from '../i18n/locale';
import { ListenButton } from '../audio/ListenButton';
import { LexemeList } from '../components/InlineLexeme';
import { cityArt, MediaVisuals, topicArt } from '../meihuaUX/integration';
import { PracticeLink } from '../practice/PracticeLink';
import type { Block } from './schema';

type Of<T extends Block['type']> = Extract<Block, { type: T }>;

/** The text of a long article, block by block. Every word, picture and link comes from the collection by its id. */
export function Blocks({ blocks, article }: { blocks: Block[]; article: Article }) {
  return (
    <div className="article-text">
      {blocks.map((b, i) => (
        <Fragment key={i}>
          <View b={b} article={article} />
        </Fragment>
      ))}
    </div>
  );
}

function View({ b, article }: { b: Block; article: Article }): ReactNode {
  const c = useContent();
  const { t } = useLocale();
  const ret = `culture:${article.id}`;
  const fallback = cityArt(c, article.cityIds[0]) || topicArt(c, article.topicKey);
  switch (b.type) {
    case 'paragraph':
      return <Text of={b.text} />;
    case 'heading':
      return b.level === 3 ? (
        <h3>
          <Words of={b.text} />
        </h3>
      ) : (
        <h2>
          <Words of={b.text} />
        </h2>
      );
    case 'figure':
    case 'gallery':
      return (
        <div className="block-pictures">
          <MediaVisuals ids={b.type === 'figure' ? [b.mediaId] : b.mediaIds} fallback={fallback} />
          {b.text && <Text of={b.text} quiet />}
        </div>
      );
    case 'timeline':
      return <Timeline b={b} />;
    case 'quote':
      return <Quote b={b} />;
    case 'vocabulary':
      return (
        <div className="block-words">
          {b.text && <Text of={b.text} />}
          <LexemeList ids={b.entryIds} ret={ret} label={t('words')} study />
        </div>
      );
    case 'characterBreakdown':
      return (
        <Need domains={['KNOWLEDGE']} inline>
          <Breakdown b={b} ret={ret} />
        </Need>
      );
    case 'contextualObservation':
      return (
        <aside className="editorial">
          <p className="eyebrow">{t('cultureObserve')}</p>
          <Text of={b.text} />
        </aside>
      );
    case 'linkedCity':
      return <LinkedCity b={b} />;
    case 'linkedScene':
      return (
        <Need domains={['TRAVEL']} inline loading={null} failed={null}>
          <LinkedScene b={b} />
        </Need>
      );
    case 'relatedArticles':
      return <Related ids={b.articleIds} />;
    case 'practice':
      return (
        <div className="block-practice">
          {b.text && <Text of={b.text} />}
          <PracticeLink mode="article" id={article.id} ret={ret} />
        </div>
      );
  }
}

function Words({ of }: { of: Trilingual }) {
  const { pick, locale } = useLocale();
  return <span lang={locale}>{pick(of)}</span>;
}
function Text({ of, quiet = false }: { of: Trilingual; quiet?: boolean }) {
  const { pick, locale } = useLocale();
  return (
    <p lang={locale} className={quiet ? 'muted small' : undefined}>
      {pick(of)}
    </p>
  );
}

function Timeline({ b }: { b: Of<'timeline'> }) {
  const { t } = useLocale();
  const id = useId();
  const sources = [...new Set(b.items.flatMap((m) => ('periodId' in m ? [] : m.sourceIds)))];
  return (
    <section className="timeline" aria-labelledby={id}>
      <h2 id={id}>{b.title ? <Words of={b.title} /> : t('timeline')}</h2>
      <ol>
        {b.items.map((m, i) =>
          // The build writes periods out; one that is not known here has nothing to show.
          'periodId' in m ? null : (
            <li key={i}>
              <p className="timeline-when">
                <Words of={m.when} />
              </p>
              <div>
                <p className="timeline-title">
                  <Words of={m.title} />
                </p>
                {m.text && <Text of={m.text} />}
              </div>
            </li>
          ),
        )}
      </ol>
      <SourceList ids={sources} />
    </section>
  );
}

function Quote({ b }: { b: Of<'quote'> }) {
  const c = useContent();
  const source = c.sources.get(b.sourceId);
  return (
    <figure className="quote">
      <blockquote>
        <Text of={b.text} />
      </blockquote>
      <figcaption className="muted">
        <Words of={b.by} />
        {source && (
          <>
            {' · '}
            <a href={source.url} target="_blank" rel="noopener noreferrer">
              {source.title} <ExternalLink size={14} strokeWidth={1.7} aria-hidden="true" />
            </a>
          </>
        )}
      </figcaption>
    </figure>
  );
}

/** The characters of a word one by one: what each means alone and the radical it is filed under. */
function Breakdown({ b, ret }: { b: Of<'characterBreakdown'>; ret: string }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const e = c.entries.get(b.entryId);
  if (!e) return null;
  return (
    <section className="breakdown" aria-label={`${t('glossChars')}: ${e.text['zh-CN']}`}>
      <ul>
        {glyphsOf(e).map((g, i) => {
          const lesson = c.characters.find((x) => x.text['zh-CN'] === g);
          const radical = lesson && 'radical' in lesson ? c.radicals.get(lesson.radical) : undefined;
          return (
            <li key={i}>
              <Zh className="breakdown-zh">{g}</Zh>
              <div>
                <p>
                  {lesson ? (
                    <span lang={locale}>{pick(lesson.text)}</span>
                  ) : (
                    <Link to={`/g/${encodeURIComponent(g)}?ret=${ret}`}>{t('seeCharacter')}</Link>
                  )}
                </p>
                {radical && (
                  <p className="muted small">
                    {t('px_filed')} <Zh>{[radical.text['zh-CN'], ...radical.forms].join(' ')}</Zh> {locale !== 'zh-CN' && <span lang={locale}>{pick(radical.text)}</span>}
                  </p>
                )}
              </div>
              {lesson && <ListenButton refId={lesson.id} label={g} />}
            </li>
          );
        })}
      </ul>
      {b.text && <Text of={b.text} />}
    </section>
  );
}

function LinkedCity({ b }: { b: Of<'linkedCity'> }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const city = c.entries.get(b.cityId);
  if (!city) return null;
  return (
    <div className="block-link">
      <p className="eyebrow">{t('glossStop')}</p>
      <p>
        <Link to={`/journey/${city.id}`}>
          <Zh>{city.text['zh-CN']}</Zh>
          {locale !== 'zh-CN' && <span lang={locale}> {pick(city.text)}</span>}
        </Link>
      </p>
      {b.text && <Text of={b.text} />}
    </div>
  );
}

function LinkedScene({ b }: { b: Of<'linkedScene'> }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const s = c.scenes.find((x) => x.id === b.sceneId);
  if (!s) return null;
  return (
    <div className="block-link">
      <p className="eyebrow">{t('cx_travel')}</p>
      <p>
        <Link to={`/travel/${s.id}`} lang={locale}>
          {pick(s.title)}
        </Link>
      </p>
      {b.text && <Text of={b.text} />}
    </div>
  );
}

function Related({ ids }: { ids: string[] }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const list = ids.map((id) => c.articles.find((a) => a.id === id)).filter((a) => !!a);
  if (!list.length) return null;
  return (
    <div className="block-link">
      <p className="eyebrow">{t('readAlso')}</p>
      <ul>
        {list.map((a) => (
          <li key={a.id}>
            <Link to={`/culture/${a.topicKey}/${a.id}`} lang={locale}>
              {pick(a.title)}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
