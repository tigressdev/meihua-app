import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { fold } from '../content/search';
import { useLocale } from '../i18n/locale';
import { allTexts } from '../i18n/russian';
import { MediaCredits, SourceList } from '../components/Refs';
import { Icon } from '../components/Icon';
import { LexemeList } from '../components/InlineLexeme';
import { CultureCover, MediaVisuals, cityArt, topicArt } from '../meihuaUX/integration';
import { SaveButton } from '../pocket/SaveButton';
import { noteBookmark } from '../pocket/saved';
import { PracticeLink } from '../practice/PracticeLink';
import type { Article, Trilingual } from '../content/schemas';
import { Atlas, atlasText, SymbolAlbum, symbolsFor } from './album/Atlas';

const hay = (...tri: Trilingual[]) => fold(tri.flatMap(allTexts).join(' '));

/** Topics that open straight on one article (Helen's UX brief: História imperial → Duas capitais, uma direção). */
const OPEN_ON: Record<string, string> = { history: 'north-south' };

/** Open, searchable index of the 12 culture topics (phase 4 replaces the progressive reveal). */
export function Culture() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const [q, setQ] = useState('');
  const f = fold(q.trim());
  const topics = useMemo(
    () =>
      c.culture.map((x) => {
        const articles = c.articlesByTopic.get(x.key) ?? [];
        return { x, articles, text: fold(atlasText(x.key)) + ' ' + hay(x.title, x.body, ...articles.flatMap((a) => [a.title, a.body, ...(a.subtitle ? [a.subtitle] : []), ...(a.summary ? [a.summary] : [])])) };
      }),
    [c],
  );
  const shown = f ? topics.filter((r) => r.text.includes(f)) : topics;
  const symbols = symbolsFor(f);
  return (
    <div className="page">
      <h1>{t('culture')}</h1>
      <p className="muted" lang={locale}>
        {t('cultureExplore')}
      </p>
      <div className="filter">
        <label htmlFor="culture-q">{t('filterTopics')}</label>
        <input id="culture-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      </div>
      <p role="status" className="sr-only">
        {shown.length + symbols.length} / {topics.length + symbolsFor('').length}
      </p>
      <SymbolAlbum found={symbols} searching={!!f} />
      {shown.length + symbols.length === 0 && <p>{t('noResults')}</p>}
      <ul className="topic-grid">
        {shown.map(({ x, articles }) => (
          <li key={x.key}>
            <Link to={OPEN_ON[x.key] ? `/culture/${x.key}/${OPEN_ON[x.key]}` : `/culture/${x.key}`} className="topic-tile topic-card">
              <CultureCover topic={x.key} mediaIds={articles.flatMap((a) => a.mediaIds)} />
              <span className="topic-title" lang={locale}>
                {pick(x.title)}
              </span>
              <span className="muted small" lang={locale}>
                {articles.slice(0, 4).map((a) => pick(a.title)).join(' · ')}
                {articles.length > 4 && ` ${t('moreArticles', { n: articles.length - 4 })}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NotFound({ to, label }: { to: string; label: string }) {
  const { t } = useLocale();
  return (
    <div className="page">
      <p role="alert">{t('notFound')}</p>
      <Link to={to}>{label}</Link>
    </div>
  );
}

/** One topic: the kit's original introduction, then the complement's articles. */
export function CultureTopic() {
  const { key = '' } = useParams();
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const topic = c.culture.find((x) => x.key === key);
  if (!topic) return <NotFound to="/culture" label={t('culture')} />;
  const articles = c.articlesByTopic.get(key) ?? [];
  return (
    <article className="page culture-page">
      <nav className="return-bar" aria-label={t('back')}>
        <Link to="/culture" className="btn btn-return">
          ← {t('allTopics')}
        </Link>
      </nav>
      <h1 lang={locale}>{pick(topic.title)}</h1>
      <p lang={locale} className="lead">
        {pick(topic.body)}
      </p>
      <Atlas topic={key} />
      <LexemeList ids={topic.links} ret={`culture:${key}`} label={t('words')} study />
      {articles.length > 0 && (
        <section aria-labelledby="arts">
          <h2 id="arts">{t('articles')}</h2>
          <ul className="article-list">
            {articles.map((a) => (
              <li key={a.id}>
                <Link to={`/culture/${key}/${a.id}`} className="article-tile">
                  <span className="topic-title" lang={locale}>
                    {pick(a.title)}
                  </span>
                  <span className="muted" lang={locale}>
                    {pick(a.summary ?? a.observe)}
                  </span>
                  {a.calendarNote && (
                    <span className="small">
                      <Icon of="calendar" size={16} /> {a.calendarNote.date}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

/** The other articles of a topic: all of them while they are few, otherwise the next ones in order. */
function neighbours(all: Article[], a: Article, max = 6): Article[] {
  const at = all.indexOf(a);
  const others = all.filter((x) => x !== a);
  return others.length <= max ? others : [...all.slice(at + 1), ...all.slice(0, at)].slice(0, max);
}

/** Long texts and the code that draws them are fetched only when such an article is opened. */
const ArticleText = lazy(() => import('../editorial/ArticleText'));

export function CultureArticle() {
  const { key = '', article = '' } = useParams();
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const topic = c.culture.find((x) => x.key === key);
  const a = c.articles.find((x) => (x.id === article || x.slug === article) && (x.topicKey === key || x.topicKeys?.includes(key)));
  const found = !!topic && !!a;
  const id = a?.id;
  useEffect(() => {
    if (found) noteBookmark('culture', `article:${id}`, `/culture/${key}/${id}`);
  }, [found, key, id]);
  if (!topic || !a) return <NotFound to={topic ? `/culture/${key}` : '/culture'} label={topic ? pick(topic.title) : t('culture')} />;
  const siblings = neighbours(c.articlesByTopic.get(key) ?? [], a);
  const closing = [...a.entryIds, ...a.cityIds].filter((e) => !a.inText?.includes(e));
  return (
    <article className="page culture-page">
      <nav className="return-bar" aria-label={t('back')}>
        <Link to={`/culture/${key}`} className="btn btn-return">
          ← <span lang={locale}>{pick(topic.title)}</span>
        </Link>
      </nav>
      <div className="article-top">
        <p className="eyebrow" lang={locale}>
          {pick(topic.title)}
          {a.readingMinutes && <span className="muted"> · {t('readingTime', { n: a.readingMinutes })}</span>}
        </p>
        <SaveButton id={`article:${a.id}`} label={pick(a.title)} />
      </div>
      <h1 lang={locale}>{pick(a.title)}</h1>
      {a.subtitle && (
        <p className="article-sub" lang={locale}>
          {pick(a.subtitle)}
        </p>
      )}
      <MediaVisuals ids={a.mediaIds} fallback={cityArt(c, a.cityIds[0]) || topicArt(c, key)} />
      <p lang={locale} className="lead">
        {pick(a.body)}
      </p>
      {a.learningObjectives && (
        <div className="article-goals">
          <p className="eyebrow">{t('learningGoals')}</p>
          <ul lang={locale}>
            {a.learningObjectives.map((x) => (
              <li key={x['pt-BR']}>{pick(x)}</li>
            ))}
          </ul>
        </div>
      )}
      {a.bodySrc && (
        <Suspense
          fallback={
            <p className="muted loading-line" role="status">
              {t('loading')}
            </p>
          }
        >
          <ArticleText key={a.id} article={a} />
        </Suspense>
      )}
      {/* The topic opens on this article, so its readings are here as well, after the introduction, as on the page of the topic. */}
      {OPEN_ON[key] === a.id && <Atlas topic={key} />}
      <aside className="editorial">
        <p className="eyebrow">{t('cultureObserve')}</p>
        <p lang={locale}>{pick(a.observe)}</p>
      </aside>
      {a.calendarNote && (
        <aside className="calendar-note" aria-labelledby="cal-h">
          <p className="eyebrow">
            <Icon of="calendar" size={18} /> <time dateTime={a.calendarNote.date}>{a.calendarNote.date}</time>
          </p>
          <h2 id="cal-h" lang={locale}>
            {pick(a.calendarNote.title)}
          </h2>
          <p lang={locale}>{pick(a.calendarNote.body)}</p>
          <SourceList ids={a.calendarNote.sourceIds} />
        </aside>
      )}
      {closing.length > 0 && (
        <section aria-labelledby="aw">
          <h2 id="aw">{t('words')}</h2>
          <LexemeList ids={closing} ret={`culture:${a.id}`} study />
          {!a.practiceInText && <PracticeLink mode="article" id={a.id} ret={`culture:${a.id}`} />}
        </section>
      )}
      <MediaCredits ids={a.mediaIds} />
      <SourceList ids={a.sourceIds} />
      {siblings.length > 0 && (
        <nav className="stepper-buttons" aria-label={t('articles')}>
          {siblings.map((s) => (
            <Link key={s.id} className="btn" to={`/culture/${key}/${s.id}`} lang={locale}>
              {pick(s.title)} →
            </Link>
          ))}
        </nav>
      )}
    </article>
  );
}
