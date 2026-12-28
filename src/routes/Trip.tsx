import { CalendarPlus, CircleAlert, Download, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { handFile } from '../components/handFile';
import { Icon } from '../components/Icon';
import { say } from '../components/Toaster';
import { addDays, isDay } from '../journeyGuide/core/chinaTime';
import { writePrivate } from '../journeyGuide/core/privateFile';
import { blankDays, reviewTrip, type Finding, type Plan } from '../journeyGuide/core/trip';
import { guide } from '../journeyGuide/data';
import { editPlan, eraseTrip, readJournal, useJournal, useToday, useWaiting } from '../journeyGuide/store/journal';
import { Calendar } from '../journeyGuide/ui/Calendar';
import { ImportTrip } from '../journeyGuide/ui/ImportTrip';
import { usePhaseLine } from '../journeyGuide/ui/NextStop';
import { nameIn } from '../journeyGuide/words';
import { usePanel } from '../journeyGuide/ui/panelContext';
import { Panels } from '../journeyGuide/ui/panels';
import { useAct, useWords } from '../journeyGuide/ui/parts';
import { noteDone } from '../journeyGuide/ui/prepared';
import { draftFor, StayCard } from '../journeyGuide/ui/stays';

export { PreparePage } from '../journeyGuide/ui/Prepare';

/** "Minha viagem": the calendar, the hotels and the file that holds them. All of it stays on this device. */
export function PlanPage() {
  return (
    <Panels>
      <PlanBody />
    </Panels>
  );
}

function PlanBody() {
  const { t } = useWords();
  const { ready, stored } = useJournal();
  const waiting = useWaiting();
  const today = useToday();
  const line = usePhaseLine(stored, today);
  const act = useAct();
  return (
    <article className="page jg-plan">
      <nav className="return-bar" aria-label={t('back')}>
        <Link to="/journey" className="btn btn-return">
          ← {t('trip')}
        </Link>
      </nav>
      <header className="jg-plan-head">
        <h1>{t('jg_fullPlan')}</h1>
        <p className="muted">{[line, t('jg_private')].filter(Boolean).join(' · ')}</p>
      </header>
      {stored?.paused && (
        <div className="jg-ask">
          <p>
            <strong>{t('jg_paused')}.</strong> {t('jg_pausedText')}
          </p>
          <button type="button" className="btn btn-primary" onClick={() => void act(editPlan((p) => ({ ...p, paused: false })))}>
            <Icon of={Play} size={20} /> {t('jg_resume')}
          </button>
        </div>
      )}
      {!ready ? waiting ? <p className="jg-notice" role="status">{t('jg_waiting')}</p> : <p className="muted loading-line">{t('loading')}</p> : stored && (stored.days.length > 0 || stored.stays.length > 0) ? <Filled key={stored.createdAt} plan={stored} today={today} /> : <Begin today={today} />}
    </article>
  );
}

// ------------------------------------------------------------------ without a plan

function Begin({ today }: { today: string }) {
  const { t } = useWords();
  const show = usePanel();
  const { stored } = useJournal();
  return (
    <>
      <h2>{t('jg_begin')}</h2>
      <section className="jg-start" aria-labelledby="import">
        <h3 id="import" tabIndex={-1}>
          {t('jg_import')}
        </h3>
        <p>{t('jg_importText')}</p>
        <ImportTrip now={stored} onDone={() => {}} />
      </section>
      <section className="jg-start" aria-labelledby="blank">
        <h3 id="blank" tabIndex={-1}>
          {t('jg_startBlank')}
        </h3>
        <p>{t('jg_blankText')}</p>
        <Blank today={today} />
      </section>
      <section className="jg-start" aria-labelledby="stay-only">
        <h3 id="stay-only">{t('jg_onlyStay')}</h3>
        <p>{t('jg_noStayText')}</p>
        <button type="button" className="btn" onClick={() => show({ kind: 'stay', draft: draftFor(stored, guide.guide.cities[0]!.cityId, null, today) })}>
          <Icon of="hotel" size={20} /> {t('jg_addStay')}
        </button>
      </section>
    </>
  );
}

/** Two dates are enough for a calendar. */
function Blank({ today }: { today: string }) {
  const { t } = useWords();
  const act = useAct();
  const id = useId();
  const [first, setFirst] = useState(today);
  const [last, setLast] = useState(addDays(today, 9));
  const [bad, setBad] = useState(false);
  const make = (e: FormEvent) => {
    e.preventDefault();
    const days = isDay(first) && isDay(last) ? blankDays(first, last) : null;
    setBad(!days);
    if (days) void act(editPlan((p) => ({ ...p, days, paused: false })), t('jg_planIn'));
  };
  return (
    <form className="jg-form" onSubmit={make} noValidate>
      <div className="jg-two">
        <span>
          <label htmlFor={`${id}-a`}>{t('jg_firstDay')}</label>
          <input
            id={`${id}-a`}
            type="date"
            value={first}
            onChange={(e) => {
              setBad(false);
              setFirst(e.target.value);
              if (isDay(e.target.value) && e.target.value > last) setLast(e.target.value);
            }}
          />
        </span>
        <span>
          <label htmlFor={`${id}-b`}>{t('jg_lastDay')}</label>
          <input
            id={`${id}-b`}
            type="date"
            value={last}
            min={first}
            aria-invalid={bad || undefined}
            aria-describedby={bad ? `${id}-bad` : undefined}
            onChange={(e) => {
              setBad(false);
              setLast(e.target.value);
            }}
          />
        </span>
      </div>
      {bad && (
        <p id={`${id}-bad`} role="alert" className="jg-pend">
          <Icon of={CircleAlert} size={18} /> {t('jg_badRange')}
        </p>
      )}
      <button type="submit" className="btn">
        <Icon of={CalendarPlus} size={20} /> {t('jg_createCalendar')}
      </button>
    </form>
  );
}

// ------------------------------------------------------------------ with a plan

function Filled({ plan, today }: { plan: Plan; today: string }) {
  const { t } = useWords();
  const { hash } = useLocation();
  const show = usePanel();
  const findings = useMemo(() => reviewTrip(plan, guide), [plan]);
  const [open, setOpen] = useState<string | null>(() => (plan.days.some((d) => d.date === today) ? today : null));
  const goTo = (date: string) => {
    setOpen(date);
    requestAnimationFrame(() => {
      const row = document.getElementById(`dia-${date}`);
      row?.scrollIntoView({ block: 'start', behavior: 'instant' });
      row?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    });
  };
  return (
    <>
      <ToSettle plan={plan} findings={findings} today={today} onDay={goTo} />
      {plan.days.length > 0 ? (
        <Calendar plan={plan} today={today} findings={findings} open={open} onOpen={setOpen} />
      ) : (
        <section aria-labelledby="blank">
          <h2 id="blank" tabIndex={-1}>
            {t('jg_calendar')}
          </h2>
          <p>{t('jg_blankText')}</p>
          <Blank today={today} />
        </section>
      )}
      <section aria-labelledby="stays">
        <h2 id="stays" tabIndex={-1}>
          {t('jg_stays')}
        </h2>
        {plan.stays.length === 0 && <p className="muted">{t('jg_noStayText')}</p>}
        {plan.stays.map((s) => (
          <StayCard key={s.id} stay={s} />
        ))}
        <button type="button" className="btn btn-quiet" onClick={() => show({ kind: 'stay', draft: draftFor(plan, plan.stays.at(-1)?.cityId ?? guide.guide.cities[0]!.cityId, plan.stays.at(-1)?.end ?? null, today) })}>
          <Icon of={Plus} size={20} /> {t('jg_addStay')}
        </button>
      </section>
      <Copies plan={plan} importing={hash === '#import'} />
    </>
  );
}

/** What the plan still asks of her, each line leading to where it is solved. */
function ToSettle({ plan, findings, today, onDay }: { plan: Plan; findings: Finding[]; today: string; onDay: (date: string) => void }) {
  const { t, count, day, locale } = useWords();
  const show = usePanel();
  const [all, setAll] = useState(false);
  // What is over cannot be settled any more.
  const open = findings.flatMap((f): Finding[] => {
    if (f.kind === 'no-stay') {
      const dates = f.dates.filter((d) => d >= today);
      return dates.length ? [{ ...f, dates }] : [];
    }
    if ('stayId' in f) return plan.stays.some((s) => s.id === f.stayId && s.end >= today) ? [f] : [];
    return f.date >= today ? [f] : [];
  });
  const few = all ? open : open.slice(0, 4);
  return (
    <section aria-labelledby="todo" className="jg-todo">
      <h2 id="todo" tabIndex={-1}>
        {t('jg_todo')} {open.length > 0 && <span className="jg-n">{open.length}</span>}
      </h2>
      {open.length === 0 ? (
        <p className="jg-good">
          <Icon of="check" size={18} /> {t('jg_todoNone')}
        </p>
      ) : (
        <ul className="jg-rows">
          {few.map((f) => {
            const stay = 'stayId' in f ? plan.stays.find((s) => s.id === f.stayId) : undefined;
            const names = 'ids' in f ? f.ids.map((x) => nameIn(guide.place(x)!, locale)).join(' / ') : '';
            const run = () => {
              if (stay) show({ kind: 'stay', draft: stay });
              else if (f.kind === 'no-stay') show({ kind: 'stay', draft: draftFor(plan, cityOn(plan, f.dates[0]!), f.dates[0]!, today) });
              else if ('date' in f) onDay(f.date);
            };
            return (
              <li key={`${f.kind}-${stay?.id ?? ('date' in f ? f.date : '')}`}>
                <button type="button" onClick={run}>
                  <Icon of={CircleAlert} />
                  <span>
                    <b>{f.kind === 'no-stay' ? count('jg_f_no_stay', f.dates.length) : t(`jg_f_${f.kind.replaceAll('-', '_')}`)}</b>
                    <small>
                      {stay ? `${day(stay.start)} · ${stay.title || stay.zh}` : f.kind === 'no-stay' ? f.dates.slice(0, 3).map((d) => day(d, { day: 'numeric', month: 'short' })).join(', ') + (f.dates.length > 3 ? '…' : '') : 'date' in f ? day(f.date) : ''}
                      {names && (
                        <>
                          {' · '}
                          <span lang={locale}>{names}</span>
                        </>
                      )}
                    </small>
                  </span>
                  <Icon of="next" size={18} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {open.length > few.length && (
        <button type="button" className="btn btn-quiet" onClick={() => setAll(true)}>
          {t('jg_showAll')} ({open.length})
        </button>
      )}
    </section>
  );
}

/** Where a day without a stay happens, as far as the calendar tells. */
function cityOn(plan: Plan, date: string): string {
  const at = plan.days.findIndex((d) => d.date === date);
  const near = [...plan.days.slice(at), ...plan.days.slice(0, Math.max(0, at)).reverse()].find((d) => d.ids.length);
  return (near && guide.cityOf(near.ids[0]!)?.cityId) ?? guide.guide.cities[0]!.cityId;
}

/** The private file, another file, a pause and the way to erase everything. */
function Copies({ plan, importing }: { plan: Plan; importing: boolean }) {
  const { t } = useWords();
  const act = useAct();
  const [asking, setAsking] = useState<'copy' | 'erase' | null>(null);
  const [bring, setBring] = useState(importing);
  useEffect(() => {
    if (importing) setBring(true);
  }, [importing]);
  const save = async () => {
    setAsking(null);
    const { name, text } = writePrivate(await readJournal());
    const handed = await handFile(name, text, 'application/json');
    if (handed === 'cancelled') return;
    noteDone('copy');
    if (handed === 'saved') say(t('jg_privateSaved', { name }));
  };
  return (
    <section aria-labelledby="private" className="jg-copies">
      <h2 id="private" tabIndex={-1}>
        {t('jg_copies')}
      </h2>
      <p className="muted">{t('jg_generalBackup')}</p>
      <div className="jg-ways">
        {asking === 'copy' ? (
          <div className="jg-ask" role="group" aria-label={t('jg_privateCopy')}>
            <p>{t('jg_privateCopyText')}</p>
            <button type="button" className="btn btn-primary" onClick={() => void save()}>
              <Icon of={Download} size={20} /> {t('jg_privateCopyAsk')}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setAsking(null)}>
              {t('doCancel')}
            </button>
          </div>
        ) : (
          <button type="button" className="btn" onClick={() => setAsking('copy')}>
            <Icon of={Download} size={20} /> {t('jg_privateCopy')}
          </button>
        )}
        {!plan.paused && (
          <button type="button" className="btn" onClick={() => void act(editPlan((p) => ({ ...p, paused: true })), t('jg_paused'))}>
            <Icon of={Pause} size={20} /> {t('jg_pause')}
          </button>
        )}
      </div>
      <details className="jg-more" open={bring} onToggle={(e) => setBring(e.currentTarget.open)}>
        <summary id="import">{t('jg_import')}</summary>
        <p>{t('jg_importText')}</p>
        <ImportTrip now={plan} onDone={() => setBring(false)} />
      </details>
      {asking === 'erase' ? (
        <div className="jg-ask" role="group" aria-label={t('jg_eraseTrip')}>
          <p>{t('jg_eraseAsk')}</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setAsking(null);
              void act(eraseTrip(), t('jg_erased'));
            }}
          >
            <Icon of={Trash2} size={20} /> {t('jg_eraseYes')}
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => setAsking(null)}>
            {t('doCancel')}
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn-quiet" onClick={() => setAsking('erase')}>
          <Icon of={Trash2} size={20} /> {t('jg_eraseTrip')}
        </button>
      )}
    </section>
  );
}
