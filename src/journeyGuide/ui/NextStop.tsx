import { ArrowRight, CalendarDays, Smartphone } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ListenButton } from '../../audio/ListenButton';
import { Icon } from '../../components/Icon';
import { Zh } from '../../components/Zh';
import { useContent } from '../../content/ContentProvider';
import { artUrl } from '../../meihuaUX/integration';
import { useHere } from '../../pocket/here';
import { useProgress } from '../../state/progress';
import { useOrderedStops } from '../../state/stops';
import { usePhone } from '../../state/usePhone';
import { daysBetween } from '../core/chinaTime';
import { dayView, nextStep, phaseOf, type Plan } from '../core/trip';
import { guide } from '../data';
import { chooseDay, useJournal, useToday } from '../store/journal';
import { wordsOf } from '../words';
import { useWords } from './parts';

/** How far along the trip is, in a few words. Null without a calendar. */
export function usePhaseLine(plan: Plan | null, today: string): string | null {
  const { t, count } = useWords();
  const phase = plan && phaseOf(plan, today);
  const first = plan?.days[0]?.date;
  if (!plan || !phase || !first) return null;
  if (phase === 'before') return count('jg_toGo', Math.max(1, daysBetween(today, first)));
  if (phase === 'after') return t('jg_over');
  return t('jg_dayOf', { n: Math.max(1, daysBetween(first, today) + 1), m: daysBetween(first, plan.days.at(-1)!.date) + 1 });
}

/**
 * The next stop, at the top of the itinerary. Which city: the one chosen in "Estou em…", then the city of today in the
 * calendar, then the first one without a stamp. With a calendar it also names the next visit of the day.
 */
export function NextStop() {
  const c = useContent();
  const { t, pick, locale, readingHelp, day } = useWords();
  const phone = usePhone();
  const here = useHere();
  const { stamps } = useProgress();
  const stops = useOrderedStops();
  const { ready, plan, seen } = useJournal();
  const today = useToday();
  const now = useMemo(() => (plan ? dayView(plan, guide, today) : null), [plan, today]);
  const at = stops.find((s) => s.city === here);
  const planned = stops.filter((s) => now?.cities.includes(s.city)).sort((a, b) => now!.cities.indexOf(a.city) - now!.cities.indexOf(b.city));
  const stop = at ?? planned[0] ?? stops.find((s) => !stamps.includes(s.city));
  const city = stop && c.entries.get(stop.city);
  // On a wide screen the map and the list are already in view: the card is only worth its place when it knows the day.
  if (!stop || !city || (!phone && !planned.length)) return null;
  const zh = city.text['zh-CN'];
  const src = artUrl(c, stop.art);
  const step = now?.cities.includes(stop.city) ? nextStep(now, seen, today) : null;
  const place = step?.kind === 'go' && guide.cityOf(step.id)?.cityId === stop.city ? guide.place(step.id) : undefined;
  const others = planned.filter((s) => s.city !== stop.city);
  return (
    <section className={phone ? 'dest' : 'jg-now'} aria-labelledby="dest-h" aria-busy={!ready}>
      {src && <img className={phone ? 'dest-art' : 'jg-now-art'} src={src} alt="" decoding="async" />}
      <div className={phone ? 'dest-in' : 'jg-now-in'}>
        <p className="dest-where">
          <Icon of="pin" size={16} /> {at ? t('iAmIn') : planned.length ? `${t('jg_today')} · ${day(today)}` : t('tripNext')}
        </p>
        <div className="dest-title">
          <h2 id="dest-h">
            <Zh>{zh}</Zh>
          </h2>
          <ListenButton refId={city.id} label={zh} />
        </div>
        <p className="sh-sub">
          {locale !== 'zh-CN' && <span lang={locale}>{pick(city.text)}</span>}
          {readingHelp !== 'none' && (
            <span className="sh-guide" lang={readingHelp}>
              {city.guide[readingHelp]}
            </span>
          )}
        </p>
        {place && (
          <Link className="jg-visit-next" to={`/journey/${stop.city}?poi=${place.id}`} onClick={() => chooseDay(null)}>
            <span>
              <small>{t('jg_nextPlace')}</small>
              <b lang="zh-CN">{place.name['zh-CN']}</b>
              {locale !== 'zh-CN' && <span lang={locale}>{wordsOf(place, locale).name}</span>}
            </span>
            <Icon of="next" size={20} />
          </Link>
        )}
        {step?.kind === 'free' && <p className="jg-freeline">{t('jg_free')}</p>}
        <div className="acts">
          <Link className="act act-main" to={`/journey/${city.id}`} onClick={() => chooseDay(null)}>
            <Icon of="map" size={19} /> {t('glossOpenStop')}
          </Link>
          <Link className="act" to={`/travel?city=${city.id}`}>
            <Icon of="list" size={19} /> {t('travel')}
          </Link>
        </div>
        {others.map((s) => {
          const name = pick(c.entries.get(s.city)!.text);
          return (
            <p key={s.city} className="jg-elsewhere">
              <span>{t(at && !now?.cities.includes(at.city) ? 'jg_todayElsewhere' : 'jg_todayAlso', { city: name })}</span>
              <Link to={`/journey/${s.city}`}>{t('jg_goToCity', { city: name })}</Link>
            </p>
          );
        })}
      </div>
    </section>
  );
}

/** The two pages behind the itinerary: the calendar, and getting the phone ready. */
export function TripLinks() {
  const { t } = useWords();
  const { ready, stored, plan } = useJournal();
  const today = useToday();
  const line = usePhaseLine(plan, today);
  return (
    <ul className="jg-rows">
      <li>
        <Link to="/journey/plan">
          <Icon of={CalendarDays} />
          <span>
            <b>{t('jg_fullPlan')}</b>
            <small>{!ready ? ' ' : (line ?? t(stored?.paused ? 'jg_pausedShort' : stored ? 'jg_stays' : 'jg_noPlanShort'))}</small>
          </span>
          <Icon of={ArrowRight} size={18} />
        </Link>
      </li>
      <li>
        <Link to="/journey/prepare">
          <Icon of={Smartphone} />
          <span>
            <b>{t('jg_prepare')}</b>
            <small>{t('jg_prepareShort')}</small>
          </span>
          <Icon of={ArrowRight} size={18} />
        </Link>
      </li>
    </ul>
  );
}

/** The days a city has in the calendar, beside its name in the itinerary. */
export function CityDates({ cityId }: { cityId: string }) {
  const { day } = useWords();
  const { plan } = useJournal();
  const days = useMemo(() => (plan?.days ?? []).filter((d) => dayView(plan!, guide, d.date).cities.includes(cityId)).map((d) => d.date), [plan, cityId]);
  if (!days.length) return null;
  const short: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  const last = days.at(-1)!;
  return <span className="jg-dates">{days[0] === last ? day(last, short) : `${day(days[0]!, short)} – ${day(last, short)}`}</span>;
}
