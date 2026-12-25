import { useEffect } from 'react';
import { ArrowDown, ArrowUp, RotateCcw, Stamp } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useContent, useSoft } from '../content/ContentProvider';
import { CITY_COORDS } from '../content/geo';
import type { JourneyStop } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { ArtSlot } from '../components/ArtSlot';
import { MediaCredits, SourceList } from '../components/Refs';
import { LexemeList } from '../components/InlineLexeme';
import { MediaVisuals, cityArt } from '../meihuaUX/integration';
import { Reading } from '../components/Reading';
import { AudioButton } from '../audio/AudioButton';
import { ListenButton } from '../audio/ListenButton';
import { Zh } from '../components/Zh';
import { PassportStamp } from '../components/PassportStamp';
import { SaveButton } from '../pocket/SaveButton';
import { PracticeLink } from '../practice/PracticeLink';
import { noteBookmark } from '../pocket/saved';
import { move, updateProgress, useProgress } from '../state/progress';
import { useOrderedStops } from '../state/stops';
import { usePhone } from '../state/usePhone';
import { DestinationCard } from '../scenes/DestinationCard';
import { SituationLinks } from '../scenes/SituationLinks';

const icon = { size: 24, strokeWidth: 1.7, 'aria-hidden': true } as const;

/** 11-stop itinerary: schematic map, reorderable timeline (the accessible list), stamps. */
export function Journey() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const p = useProgress();
  const stops = useOrderedStops();
  const ids = stops.map((s) => s.city);
  const phone = usePhone();
  const custom = p.order !== null && ids.join() !== c.journey.map((s) => s.city).join();
  return (
    <div className="page">
      <h1>{t('navItinerary')}</h1>
      {phone && <DestinationCard />}
      <div className="journey-layout">
        <JourneyMap stops={stops} stamps={p.stamps} />
        <section aria-labelledby="timeline" className="journey-timeline">
          <h2 id="timeline">{t('timeline')}</h2>
          <p className="muted small">{t('reorderNote')}</p>
          <ol className="stops" aria-label={t('map')}>
            {stops.map((s, i) => {
              const city = c.entries.get(s.city);
              if (!city) return null;
              const stamped = p.stamps.includes(s.city);
              return (
                <li key={s.city} className="stop">
                  <Link to={`/journey/${s.city}`} className="stop-link">
                    <span className="stop-n" aria-hidden="true">
                      {i + 1}
                    </span>
                    <Zh className="stop-zh">{city.text['zh-CN']}</Zh>
                    {locale !== 'zh-CN' && <span lang={locale}>{pick(city.text)}</span>}
                    {stamped && (
                      <span className="badge badge-city">
                        <Stamp size={16} strokeWidth={1.7} aria-hidden="true" /> {t('tripStamped')}
                      </span>
                    )}
                    {c.artApproved.has(s.art) && <ArtSlot id={s.art} className="stop-thumb" decorative />}
                    <span className="sr-only">
                      {t('stop')} {i + 1}
                    </span>
                  </Link>
                  <span className="stop-move">
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={i === 0}
                      onClick={() => updateProgress((q) => ({ ...q, order: move(ids, s.city, -1) }))}
                    >
                      <ArrowUp {...icon} />
                      <span className="sr-only">
                        {t('moveUp')}: {city.text['zh-CN']}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={i === stops.length - 1}
                      onClick={() => updateProgress((q) => ({ ...q, order: move(ids, s.city, 1) }))}
                    >
                      <ArrowDown {...icon} />
                      <span className="sr-only">
                        {t('moveDown')}: {city.text['zh-CN']}
                      </span>
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
          {custom && (
            <button type="button" className="btn" onClick={() => updateProgress((q) => ({ ...q, order: null }))}>
              <RotateCcw {...icon} /> {t('resetOrder')}
            </button>
          )}
          <p>
            <Link to="/passport">{t('tripOpenPassport')} →</Link>
          </p>
        </section>
      </div>
    </div>
  );
}

/** Numbered markers on an equirectangular sketch. No borders or base map. Decorative twin of the list. */
function JourneyMap({ stops, stamps }: { stops: JourneyStop[]; stamps: string[] }) {
  const c = useContent();
  const { t } = useLocale();
  const k = 22;
  const lon0 = 107.5;
  const lat0 = 41;
  const cos = Math.cos((31 * Math.PI) / 180);
  const xy = (id: string) => {
    const g = CITY_COORDS[id];
    return g ? { x: 20 + (g.lon - lon0) * cos * k, y: 20 + (lat0 - g.lat) * k } : null;
  };
  const pts = stops.map((s) => ({ s, p: xy(s.city) })).filter((x): x is { s: JourneyStop; p: { x: number; y: number } } => !!x.p);
  const w = 20 + (125 - lon0) * cos * k;
  const h = 20 + (lat0 - 21.5) * k;
  return (
    <figure className="journey-map">
      <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
        <polyline points={pts.map(({ p }) => `${p.x},${p.y}`).join(' ')} className="map-route" />
        {pts.map(({ s, p }, i) => {
          const stamped = stamps.includes(s.city);
          return (
            <g key={s.city} className={`map-stop ${stamped ? 'map-stop-on' : ''}`}>
              <circle cx={p.x} cy={p.y} r="8" />
              <text x={p.x} y={p.y + 4} textAnchor="middle">
                {i + 1}
              </text>
              {(i === 0 || i === pts.length - 1 || ['W0001', 'W0002', 'W0003', 'W0007', 'W0009'].includes(s.city)) && (
                <text x={p.x + 13} y={p.y + 5} className="map-label" lang="zh-CN">
                  {c.entries.get(s.city)?.text['zh-CN']}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="muted small">{t('mapCaption')}</figcaption>
    </figure>
  );
}

export function City() {
  const { id = '' } = useParams();
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const phone = usePhone();
  const p = useProgress();
  const more = useSoft('SITUATIONS');
  const stops = useOrderedStops();
  const stop = stops.find((s) => s.city === id);
  const city = c.entries.get(id);
  const found = !!stop && !!city;
  useEffect(() => {
    if (found) noteBookmark('journey', `city:${id}`, `/journey/${id}`);
  }, [found, id]);
  if (!stop || !city)
    return (
      <div className="page">
        <p role="alert">{t('notFound')}</p>
        <Link to="/journey">{t('trip')}</Link>
      </div>
    );
  const idx = stops.indexOf(stop);
  const prev = stops[idx - 1];
  const next = stops[idx + 1];
  const ext = c.cityExt.get(id);
  const topicKeys = [...new Set([...(ext?.cultureKeys ?? []), ...c.culture.filter((x) => x.links.includes(id)).map((x) => x.key)])];
  const topics = topicKeys.map((k) => c.culture.find((x) => x.key === k)).filter((x) => !!x);
  const scenes = (ext?.sceneIds ?? []).map((sid) => c.scenes.find((x) => x.id === sid)).filter((x) => !!x);
  const situations = more ? c.situations.filter((x) => x.cityIds.includes(id)) : [];
  const stamped = p.stamps.includes(id);
  return (
    <article className="page city">
      <nav className="return-bar" aria-label={t('back')}>
        <Link to="/journey" className="btn btn-return">
          ← {t('trip')}
        </Link>
      </nav>
      <p className="eyebrow">
        {t('stop')} {idx + 1} {t('of')} {stops.length}
      </p>
      {c.artApproved.has(stop.art) ? (
        <header className="city-hero">
          <ArtSlot id={stop.art} className="city-hero-art" />
          <div className="city-hero-title">
            <h1>
              <Reading zh={city.text['zh-CN']} guide={city.guide} tones={city.tone} size="xl" />
            </h1>
            <span className="title-actions">
              {phone ? <ListenButton refId={city.id} label={city.text['zh-CN']} /> : <AudioButton refId={city.id} label={city.text['zh-CN']} withSpeed />}
              <SaveButton id={`city:${id}`} label={city.text['zh-CN']} />
              <PracticeLink mode="city" id={id} />
            </span>
            {locale !== 'zh-CN' && (
              <p className="gloss" lang={locale}>
                {pick(city.text)}
              </p>
            )}
          </div>
        </header>
      ) : (
        <>
          <h1>
            <Reading zh={city.text['zh-CN']} guide={city.guide} tones={city.tone} size="xl" />
          </h1>
          <span className="title-actions">
            {phone ? <ListenButton refId={city.id} label={city.text['zh-CN']} /> : <AudioButton refId={city.id} label={city.text['zh-CN']} withSpeed />}
            <SaveButton id={`city:${id}`} label={city.text['zh-CN']} />
            <PracticeLink mode="city" id={id} />
          </span>
          {locale !== 'zh-CN' && (
            <p className="gloss" lang={locale}>
              {pick(city.text)}
            </p>
          )}
          <ArtSlot id={stop.art} className="city-art" />
        </>
      )}
      {ext && (
        <p className="lead" lang={locale}>
          {pick(ext.intro)}
        </p>
      )}
      {ext && ext.highlights.length > 0 && (
        <section aria-labelledby="hl">
          <h2 id="hl">{t('cityHighlights')}</h2>
          {ext.highlights.map((h) => (
            <article key={h.id} className="highlight" aria-labelledby={`hl-${h.id}`}>
              <div className="highlight-head">
                <h3 id={`hl-${h.id}`}>
                  <Zh>{h.title['zh-CN']}</Zh>
                  {locale !== 'zh-CN' && (
                    <span className="h-sub" lang={locale}>
                      {' '}
                      · {pick(h.title)}
                    </span>
                  )}
                </h3>
                <SaveButton id={`landmark:${h.id}`} label={h.title['zh-CN']} />
              </div>
              <MediaVisuals ids={h.mediaIds} fallback={cityArt(c, id)} />
              <p lang={locale}>{pick(h.body)}</p>
              <p className="observe" lang={locale}>
                <strong>{t('cultureObserve')}:</strong> {pick(h.observe)}
              </p>
              <LexemeList ids={h.entryIds} ret={`city:${id}`} label={`${t('cityWords')}: ${h.title['zh-CN']}`} />
              <MediaCredits ids={h.mediaIds} />
              <SourceList ids={h.sourceIds} />
            </article>
          ))}
        </section>
      )}
      <section aria-labelledby="here">
        <h2 id="here">{t('cityWords')}</h2>
        <LexemeList ids={stop.links} ret={`city:${id}`} study />
      </section>
      {scenes.length > 0 && (
        <section aria-labelledby="useful">
          <h2 id="useful">{t('cityUseful')}</h2>
          <ul className="chips">
            {scenes.map((sc) => (
              <li key={sc.id}>
                <Link className="entry-link" to={`/travel/${sc.id}?city=${id}`}>
                  <Zh className="entry-link-zh">{sc.title['zh-CN']}</Zh>
                  {locale !== 'zh-CN' && (
                    <span className="entry-link-gloss" lang={locale}>
                      {pick(sc.title)}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {more && situations.length > 0 && (
            <>
              <h3>{t('sc_situations')}</h3>
              <SituationLinks list={situations} city={id} />
            </>
          )}
        </section>
      )}
      {topics.length > 0 && (
        <section aria-labelledby="ctopics">
          <h2 id="ctopics">{t('relatedTopics')}</h2>
          <ul className="chips">
            {topics.map((x) => (
              <li key={x.key}>
                <Link className="btn" to={`/culture/${x.key}`} lang={locale}>
                  {pick(x.title)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="stamp-box" aria-labelledby="stamp-h">
        <h2 id="stamp-h">{t('passport')}</h2>
        <PassportStamp text={stop.stamp} faded={!stamped} />
        <p className="muted small" lang={locale}>
          {pick(c.nav.passport.description)}
        </p>
        <p className="stamp-state">{stamped ? t('tripStamped') : t('tripNotVisited')}</p>
        <button
          type="button"
          className={`btn ${stamped ? '' : 'btn-primary'}`}
          onClick={() =>
            updateProgress((q) => ({ ...q, stamps: stamped ? q.stamps.filter((s) => s !== id) : [...q.stamps, id] }))
          }
        >
          <Stamp {...icon} /> {stamped ? t('tripUnstamp') : t('tripStamp')}
        </button>
        <p role="status" className="sr-only">
          {stamped ? t('tripStamped') : ''}
        </p>
      </section>
      <nav className="stepper-buttons" aria-label={t('trip')}>
        {prev && (
          <Link className="btn" to={`/journey/${prev.city}`} rel="prev">
            ← <Zh>{prev.stamp}</Zh>
          </Link>
        )}
        {next && (
          <Link className="btn btn-primary" to={`/journey/${next.city}`} rel="next">
            <Zh>{next.stamp}</Zh> →
          </Link>
        )}
      </nav>
    </article>
  );
}

export function Passport() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const p = useProgress();
  const stops = useOrderedStops();
  const validStamps = stops.filter((s) => p.stamps.includes(s.city)).length;
  const nextStop = stops.find((s) => !p.stamps.includes(s.city));
  return (
    <div className="page">
      <h1>{t('passport')}</h1>
      <p className="muted" lang={locale}>
        {pick(c.nav.passport.description)}
      </p>
      <p>
        {validStamps} / {stops.length}
      </p>
      {nextStop && (
        <p>
          <Link className="btn btn-primary" to={`/journey/${nextStop.city}`}>
            {t('tripNext')}: <Zh>{nextStop.stamp}</Zh>
          </Link>
        </p>
      )}
      <ul className="passport-grid">
        {stops.map((s) => {
          const on = p.stamps.includes(s.city);
          const city = c.entries.get(s.city);
          return (
            <li key={s.city}>
              <Link to={`/journey/${s.city}`} className={`passport-cell ${on ? '' : 'passport-empty'}`}>
                <PassportStamp text={s.stamp} faded={!on} />
                <span lang={locale}>{city && locale !== 'zh-CN' ? pick(city.text) : ''}</span>
                <span className="sr-only">{on ? t('tripStamped') : t('tripNotVisited')}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {p.stamps.length === 0 && <p>{t('noStamps')}</p>}
    </div>
  );
}
