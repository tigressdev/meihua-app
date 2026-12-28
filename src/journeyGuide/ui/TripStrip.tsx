import { ArrowRight, CalendarDays, CircleAlert, FolderOpen, Plus } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type AnyIcon } from '../../components/Icon';
import { useContent } from '../../content/ContentProvider';
import { daysBetween } from '../core/chinaTime';
import { choose, dayView, nextStep, phaseOf, settleDay, type DayView, type Plan, type Step } from '../core/trip';
import { guide } from '../data';
import { chooseDay, editPlan, useChosenDay, useJournal, useToday, useWaiting } from '../store/journal';
import { wordsOf } from '../words';
import { usePanel } from './panelContext';
import { useAct, useWords } from './parts';

/** "All of the city", chosen on purpose, is different from no choice at all: then today is shown when it is here. */
export const WHOLE = 'whole';

/** What the plan says about one city: its days, the day in view and everything on it. */
export function useCityDays(cityId: string) {
  const { ready, stored, plan, seen } = useJournal();
  const today = useToday();
  const chosen = useChosenDay();
  return useMemo(() => {
    const days = (plan?.days ?? []).filter((d) => dayView(plan!, guide, d.date).cities.includes(cityId)).map((d) => d.date);
    const day = chosen === WHOLE ? null : chosen && days.includes(chosen) ? chosen : days.includes(today) ? today : null;
    const view = plan && day ? dayView(plan, guide, day) : null;
    /** Today, when she is here: it stays in sight whatever the filter shows. */
    const now = plan && days.includes(today) ? dayView(plan, guide, today) : null;
    return { ready, stored, plan, seen, today, days, day, view, now, phase: plan ? phaseOf(plan, today) : null };
  }, [ready, stored, plan, seen, today, chosen, cityId]);
}
export type CityDays = ReturnType<typeof useCityDays>;

const OPEN: Step['kind'][] = ['transfer', 'choose', 'stay'];

/** The days of this city, and under them a single thing to decide. */
export function TripStrip({ cityId, d, onOpen, onStamp }: { cityId: string; d: CityDays; onOpen: (id: string) => void; onStamp: () => void }) {
  const { t, count, day } = useWords();
  const { plan, today, phase } = d;
  const waiting = useWaiting();
  if (!d.ready)
    return waiting ? (
      <p className="jg-notice" role="status">
        {t('jg_waiting')}
      </p>
    ) : (
      <section className="jg-strip jg-strip-wait" aria-hidden="true" />
    );
  if (!plan) return <NoPlan paused={!!d.stored} />;
  const first = plan.days[0]?.date;
  const last = plan.days.at(-1)?.date;
  /** The number of the day in view; without one, how far the trip is. */
  const at = d.day ?? (phase === 'during' && first && last && today >= first && today <= last ? today : null);
  const heading = at && first && last ? t('jg_dayOf', { n: daysBetween(first, at) + 1, m: daysBetween(first, last) + 1 }) : phase === 'before' && first ? count('jg_toGo', daysBetween(today, first)) : phase === 'after' ? t('jg_over') : t('jg_calendar');
  // Without a chosen day, the first day of this city that still has something open speaks for it.
  const pending = d.view ? null : (d.days.filter((x) => x >= today).map((x) => dayView(plan, guide, x)).find((v) => OPEN.includes(nextStep(v, d.seen, today).kind)) ?? null);
  const view = d.view ?? pending;
  return (
    <section className="jg-strip" aria-labelledby="jg-trip">
      <div className="jg-strip-head">
        <h2 id="jg-trip" tabIndex={-1}>
          {heading}
        </h2>
        <Link to="/journey/plan" className="jg-quiet-link">
          {t('jg_fullPlan')} <Icon of={ArrowRight} size={18} />
        </Link>
      </div>
      {d.days.length > 0 && (
        <ul className="jg-days" aria-label={t('jg_days')}>
          <li>
            <button type="button" className="jg-day jg-day-all" aria-pressed={!d.day} onClick={() => chooseDay(WHOLE)}>
              {t('jg_wholeCity')}
            </button>
          </li>
          {d.days.map((x) => (
            <li key={x}>
              <button type="button" className="jg-day" aria-pressed={d.day === x} onClick={() => chooseDay(x)} data-past={x < today || undefined}>
                <small aria-hidden="true">{x === today ? t('jg_today') : day(x, { weekday: 'short' }).replace('.', '')}</small>
                <b aria-hidden="true">{day(x, { day: 'numeric' }).replace(/\D/g, '')}</b>
                <span className="sr-only">
                  {x === today && `${t('jg_today')}, `}
                  {day(x, { weekday: 'long', day: 'numeric', month: 'long' })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {view ? <Decision cityId={cityId} view={view} plan={plan} d={d} onOpen={onOpen} onStamp={onStamp} dated={!d.view} /> : <Nothing here={d.days.length > 0} />}
      <Elsewhere cityId={cityId} plan={plan} today={today} />
    </section>
  );
}

function Card({ icon, eyebrow, title, zh, name, children, actions, tone, headingId }: { icon: AnyIcon; eyebrow?: ReactNode; title?: string; zh?: string; name?: string; children?: ReactNode; actions?: ReactNode; tone?: 'open'; headingId?: string }) {
  const { locale } = useWords();
  // Alone on the page the card is a section of its own; under the days it belongs to them.
  const Heading = headingId ? 'h2' : 'h3';
  return (
    <div className="jg-next" data-tone={tone}>
      {eyebrow && (
        <p className="eyebrow">
          <Icon of={icon} size={16} /> {eyebrow}
        </p>
      )}
      <Heading id={headingId} tabIndex={headingId ? -1 : undefined} className="jg-next-h">
        {zh && (
          <span className="jg-next-zh" lang="zh-CN">
            {zh}
          </span>
        )}
        {name && locale !== 'zh-CN' && (
          <span className="jg-next-pt" lang={locale}>
            {name}
          </span>
        )}
        {title && <span>{title}</span>}
      </Heading>
      {children}
      {actions && <div className="acts">{actions}</div>}
    </div>
  );
}

function Nothing({ here }: { here: boolean }) {
  const { t } = useWords();
  return (
    <Card icon={here ? 'check' : CalendarDays} title={t(here ? 'jg_allClear' : 'jg_notInPlan')}>
      {here && <p>{t('jg_allClearText')}</p>}
    </Card>
  );
}

/** What to do next on this day. One thing: the rest of the day is in the list below. */
function Decision({ cityId, view, plan, d, onOpen, onStamp, dated }: { cityId: string; view: DayView; plan: Plan; d: CityDays; onOpen: (id: string) => void; onStamp: () => void; dated: boolean }) {
  const { t, count, day, locale } = useWords();
  const show = usePanel();
  const act = useAct();
  const step = nextStep(view, d.seen, d.today);
  const when = dated ? day(view.date) : undefined;
  const both = view.from && view.to && view.from.id !== view.to.id;
  const lead = (key: string) => [t(key), when].filter(Boolean).join(' · ');
  let card: ReactNode;
  switch (step.kind) {
    case 'transfer':
      card = (
        <Card
          icon={CircleAlert}
          tone="open"
          eyebrow={when ?? day(view.date)}
          title={t('jg_transfer')}
          actions={
            <button type="button" className="act act-main" onClick={() => void act(editPlan((p) => settleDay(p, view.date)), t('jg_kept'))}>
              <Icon of="check" size={19} /> {t('jg_transferDone')}
            </button>
          }
        >
          <p>{t('jg_transferText')}</p>
        </Card>
      );
      break;
    case 'choose':
      card = (
        <Card icon={CircleAlert} tone="open" eyebrow={when ?? day(view.date)} title={t('jg_toChoose')}>
          <p>{t('jg_toChooseText')}</p>
          <Options ids={step.block.ids} />
        </Card>
      );
      break;
    case 'stay':
      card = (
        <Card
          icon="stay"
          tone="open"
          eyebrow={when ?? day(view.date)}
          title={t('jg_stayOpen')}
          actions={
            <button type="button" className="act act-main" onClick={() => show({ kind: 'stay', draft: step.stay })}>
              <Icon of="stay" size={19} /> {t('jg_stayFix')}
            </button>
          }
        >
          <p>
            {step.stay.title && <strong>{step.stay.title}. </strong>}
            {t(step.missing === 'address' ? 'jg_stayNoAddress' : 'jg_stayOpenText')}
          </p>
        </Card>
      );
      break;
    case 'go': {
      const place = guide.place(step.id)!;
      const words = wordsOf(place, locale);
      // On a day of travel the next door may be in the other city: its details are there.
      const away = guide.cityOf(step.id)!.cityId;
      card = (
        <Card
          icon="pin"
          eyebrow={lead(view.date === d.today ? 'jg_nextPlace' : 'jg_firstPlace')}
          zh={place.name['zh-CN']}
          name={words.name}
          actions={
            <>
              {away === cityId ? (
                <button type="button" className="act act-main" onClick={() => onOpen(place.id)}>
                  <Icon of="next" size={19} /> {t('jg_openCard')}
                </button>
              ) : (
                <Link className="act act-main" to={`/journey/${away}?poi=${place.id}`}>
                  <Icon of="next" size={19} /> {t('jg_openCard')}
                </Link>
              )}
              <button type="button" className="act" onClick={() => show({ kind: 'card', zh: place.name['zh-CN'] })}>
                <Icon of="expand" size={19} /> {t('jg_show')}
              </button>
            </>
          }
        >
          <p className="small muted">
            <span lang={words.lang}>{words.duration}</span>
            {' · '}
            {count('jg_leftToday', step.left)}
          </p>
        </Card>
      );
      break;
    }
    case 'done': {
      // The invitation to stamp comes with the last visit of the last day here; the decision stays hers.
      const later = d.days.some((x) => x > view.date);
      card = (
        <Card
          icon="check"
          eyebrow={when ?? day(view.date)}
          title={t('jg_dayDone')}
          actions={
            !later && (
              <button type="button" className="act" onClick={onStamp}>
                <Icon of="passport" size={19} /> {t('jg_toStamp')}
              </button>
            )
          }
        >
          {!later && <p>{t('jg_dayDoneText')}</p>}
        </Card>
      );
      break;
    }
    case 'free':
      card = (
        <Card icon="leaf" eyebrow={when ?? day(view.date)} title={t('jg_free')}>
          <p>{t(view.optional.length ? 'jg_freeText' : 'jg_freeBare')}</p>
        </Card>
      );
      break;
    case 'past':
      card = (
        <Card icon={CalendarDays} eyebrow={when ?? day(view.date)} title={t(step.of ? 'jg_past' : 'jg_free')}>
          {step.of > 0 && <p>{t('jg_pastText', { n: step.seen, m: step.of })}</p>}
        </Card>
      );
  }
  return (
    <>
      {card}
      {(both || view.day?.note) && !dated && (
        <dl className="jg-dayinfo">
          {both &&
            ([['jg_from', view.from!], ['jg_to', view.to!]] as const).map(([key, stay]) => (
              <div key={key}>
                <dt>{t(key)}</dt>
                <dd>
                  <button type="button" className="link-btn" onClick={() => show({ kind: 'hotel', cityId, date: view.date })}>
                    {locale === 'zh-CN' ? stay.zh || stay.title : stay.title || stay.zh}
                  </button>
                </dd>
              </div>
            ))}
          {view.day?.note && (
            <div>
              <dt>{t('jg_note')}</dt>
              <dd>{view.day.note}</dd>
            </div>
          )}
        </dl>
      )}
      {!dated && <OtherCities cityId={cityId} view={view} today={view.date === d.today} plan={plan} />}
    </>
  );
}

/** The ways to spend one block of the day, side by side. Taking one lets the other go. */
export function Options({ ids }: { ids: string[] }) {
  const { t, locale } = useWords();
  const act = useAct();
  return (
    <ul className="jg-options">
      {ids.map((id) => {
        const p = guide.place(id)!;
        const w = wordsOf(p, locale);
        return (
          <li key={id}>
            <span className="jg-options-zh" lang="zh-CN">
              {p.name['zh-CN']}
            </span>
            {locale !== 'zh-CN' && <span lang={w.lang}>{w.name}</span>}
            <small lang={w.lang}>{w.duration}</small>
            <button type="button" className="btn btn-small" onClick={() => void act(editPlan((x) => choose(x, guide, id)), t('jg_chosen'))}>
              {t('jg_take')}
              <span className="sr-only" lang="zh-CN">
                : {p.name['zh-CN']}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** A day of travel happens in two cities: the other one is one tap away. */
function OtherCities({ cityId, view, today, plan }: { cityId: string; view: DayView; today: boolean; plan: Plan }) {
  const c = useContent();
  const { t, pick } = useWords();
  const others = view.cities.filter((x) => x !== cityId && plan.days.length > 0);
  if (!others.length || !today) return null;
  return (
    <>
      {others.map((x) => (
        <CityLine key={x} to={x} text={t('jg_todayAlso', { city: pick(c.entries.get(x)!.text) })} />
      ))}
    </>
  );
}

/** Somebody reading about a city that is not today's: said once, with the way there. */
function Elsewhere({ cityId, plan, today }: { cityId: string; plan: Plan; today: string }) {
  const c = useContent();
  const { t, pick } = useWords();
  const now = dayView(plan, guide, today);
  if (!now.cities.length || now.cities.includes(cityId)) return null;
  const to = now.cities[0]!;
  return <CityLine to={to} text={t('jg_todayElsewhere', { city: pick(c.entries.get(to)!.text) })} />;
}

function CityLine({ to, text }: { to: string; text: string }) {
  const c = useContent();
  const { t, pick } = useWords();
  return (
    <p className="jg-elsewhere">
      <span>{text}</span>
      <Link to={`/journey/${to}`} onClick={() => chooseDay(null)}>
        {t('jg_goToCity', { city: pick(c.entries.get(to)!.text) })}
      </Link>
    </p>
  );
}

function NoPlan({ paused }: { paused: boolean }) {
  const { t } = useWords();
  return (
    <section className="jg-strip" aria-labelledby="jg-trip">
      <Card
        icon={CalendarDays}
        headingId="jg-trip"
        title={t(paused ? 'jg_paused' : 'jg_noPlan')}
        actions={
          paused ? (
            <Link className="act" to="/journey/plan">
              <Icon of={CalendarDays} size={19} /> {t('jg_openPlan')}
            </Link>
          ) : (
            <>
              <Link className="act" to="/journey/plan#import">
                <Icon of={FolderOpen} size={19} /> {t('jg_import')}
              </Link>
              <Link className="act" to="/journey/plan#blank">
                <Icon of={Plus} size={19} /> {t('jg_startBlank')}
              </Link>
            </>
          )
        }
      >
        <p>{t(paused ? 'jg_pausedText' : 'jg_noPlanText')}</p>
      </Card>
    </section>
  );
}
