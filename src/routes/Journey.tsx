import { ArrowDown, ArrowUp, RotateCcw, Stamp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ArtSlot } from '../components/ArtSlot';
import { Icon } from '../components/Icon';
import { PassportStamp } from '../components/PassportStamp';
import { Zh } from '../components/Zh';
import { useContent } from '../content/ContentProvider';
import { CITY_COORDS } from '../content/geo';
import type { JourneyStop } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { dayLabel } from '../journeyGuide/core/chinaTime';
import { CityDates, NextStop, TripLinks } from '../journeyGuide/ui/NextStop';
import { passportState } from '../meihuaJourney/passport';
import { DestinationCard } from '../scenes/DestinationCard';
import { move, updateProgress, useProgress } from '../state/progress';
import { artUrl } from '../meihuaUX/integration';
import { useOrderedStops } from '../state/stops';
import { usePhone } from '../state/usePhone';
import { JOURNEY_GUIDE } from '../journeyGuide/flag';
import { StampAward } from './cityParts';

const icon = { size: 24, strokeWidth: 1.7, 'aria-hidden': true } as const;

/** 11-stop itinerary: schematic map, reorderable timeline (the accessible list), stamps. */
export function Journey() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const p = useProgress();
  const stops = useOrderedStops();
  const ids = stops.map((s) => s.city);
  const phone = usePhone();
  const branch = artUrl(c, 'hero');
  const custom = p.order !== null && ids.join() !== c.journey.map((s) => s.city).join();
  return (
    <div className="page">
      <header className="journey-head">
        <h1>{t('trip')}</h1>
        {branch && <img src={branch} alt="" decoding="async" onError={(e) => (e.currentTarget.hidden = true)} />}
      </header>
      {JOURNEY_GUIDE ? <NextStop /> : phone && <DestinationCard />}
      {JOURNEY_GUIDE && <TripLinks />}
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
                    {JOURNEY_GUIDE && <CityDates cityId={s.city} />}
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
            <Link to="/passport" className="icon-line">
              <Icon of="passport" /> {t('tripOpenPassport')}
            </Link>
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

export function Passport() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const p = useProgress();
  const stops = useOrderedStops();
  const { count, total, bonus } = passportState(new Set(p.stamps));
  const nextStop = stops.find((s) => !p.stamps.includes(s.city));
  return (
    <div className="page passport">
      <h1>{t('passport')}</h1>
      <p className="muted" lang={locale}>
        {pick(c.nav.passport.description)}
      </p>
      <div className="passport-top">
        <p className="passport-count">
          <Icon of="passport" size={26} /> {count} / {total}
        </p>
        {nextStop && (
          <Link className="btn btn-primary" to={`/journey/${nextStop.city}`}>
            {t('tripNext')}: <Zh>{nextStop.stamp}</Zh>
          </Link>
        )}
      </div>
      <ul className="passport-grid">
        {stops.map((s) => {
          const on = p.stamps.includes(s.city);
          const city = c.entries.get(s.city);
          const day = on && p.stampedOn?.[s.city];
          return (
            <li key={s.city}>
              <Link to={`/journey/${s.city}`} className={`passport-cell ${on ? '' : 'passport-empty'}`}>
                <PassportStamp text={s.stamp} city={s.city} day={p.stampedOn?.[s.city]} faded={!on} />
                <span className="passport-name">
                  <Zh>{city?.text['zh-CN'] ?? s.stamp}</Zh> {city && locale !== 'zh-CN' && <span lang={locale}>{pick(city.text)}</span>}
                </span>
                <span className="passport-state">{on ? t('tripStamped') : t('tripNotVisited')}</span>
                {day && <span className="passport-day">{dayLabel(day, locale, { day: '2-digit', month: '2-digit', year: 'numeric' })}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      {count === 0 && <p>{t('noStamps')}</p>}
      <StampAward earned={bonus} as="h2" />
    </div>
  );
}
