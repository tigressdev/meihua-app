import { ArrowDown, ArrowUp, CalendarDays, CircleAlert, CircleMinus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { useContent } from '../../content/ContentProvider';
import { ItemMenu } from '../../pocket/SaveButton';
import { addDays } from '../core/chinaTime';
import { addDay, addPlace, dayOf, dayView, dropDay, freeDay, MAX_TEXT, moveCheck, setNote, settleDay, shift, takeOut, visitsIn, type Block, type DayView, type Finding, type MoveCheck, type Plan } from '../core/trip';
import { guide } from '../data';
import { chooseDay, editPlan, useJournal } from '../store/journal';
import { nameIn, wordsOf } from '../words';
import { usePanel } from './panelContext';
import { cityLine, useAct, useWords } from './parts';
import { Options } from './TripStrip';

/** The name of a place in the language of the page, with the Chinese one always there. */
function PlaceName({ id }: { id: string }) {
  const { locale } = useWords();
  const p = guide.place(id)!;
  return (
    <span className="jg-pname">
      <span lang="zh-CN">{p.name['zh-CN']}</span>
      {locale !== 'zh-CN' && <small lang={locale}>{wordsOf(p, locale).name}</small>}
    </span>
  );
}

/** The calendar, a day per row. Days gone by are kept together at the top, folded. */
export function Calendar({ plan, today, findings, open, onOpen }: { plan: Plan; today: string; findings: Finding[]; open: string | null; onOpen: (date: string | null) => void }) {
  const { t, count } = useWords();
  const act = useAct();
  const past = plan.days.filter((d) => d.date < today);
  const coming = plan.days.filter((d) => d.date >= today);
  // A trip that is over is read from its beginning, not hidden in a fold.
  const folded = coming.length > 0 ? past : [];
  const rows = coming.length > 0 ? coming : past;
  const [showPast, setShowPast] = useState(false);
  const openPast = folded.some((d) => d.date === open);
  const pastOpen = showPast || openPast;
  const togglePast = () => {
    setShowPast(!pastOpen);
    if (pastOpen && openPast) onOpen(null);
  };
  const next = plan.days.length ? addDays(plan.days.at(-1)!.date, 1) : today;
  const row = (date: string) => (
    <DayRow key={date} plan={plan} view={dayView(plan, guide, date)} today={today} findings={findings.filter((f) => 'date' in f && f.date === date)} open={open === date} onToggle={() => onOpen(open === date ? null : date)} />
  );
  return (
    <section aria-labelledby="calendar">
      <h2 id="calendar" tabIndex={-1}>
        {t('jg_calendar')}
      </h2>
      {folded.length > 0 && (
        <>
          <button type="button" className="jg-extras-btn" aria-expanded={pastOpen} aria-controls="jg-past" onClick={togglePast}>
            {t('jg_pastDays')} <span className="jg-n">{folded.length}</span>
            <Icon of="next" size={20} className="jg-chev" />
          </button>
          <ol id="jg-past" className="jg-cal" hidden={!pastOpen}>
            {pastOpen && folded.map((d) => row(d.date))}
          </ol>
        </>
      )}
      <ol className="jg-cal">{rows.map((d) => row(d.date))}</ol>
      <button type="button" className="btn btn-quiet" onClick={() => void act(editPlan((p) => addDay(p, next))).then((ok) => ok && onOpen(next))}>
        <Icon of={Plus} size={20} /> {t('jg_addDay')}
        <span className="sr-only">: {count('jg_places', plan.days.length)}</span>
      </button>
    </section>
  );
}

function DayRow({ plan, view, today, findings, open, onToggle }: { plan: Plan; view: DayView; today: string; findings: Finding[]; open: boolean; onToggle: () => void }) {
  const c = useContent();
  const { t, count, day, pick, locale } = useWords();
  const { seen } = useJournal();
  const id = useId();
  const ids = view.commitments.flatMap((b) => b.ids);
  const visits = visitsIn(view.commitments);
  const visited = ids.filter(seen).length;
  const extras = visitsIn(view.optional);
  const now = view.date === today;
  return (
    <li className="jg-cal-day" id={`dia-${view.date}`} data-open={open || undefined} data-today={now || undefined}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={onToggle}>
          <span className="jg-cal-date" aria-hidden="true">
            <small>{day(view.date, { weekday: 'short' }).replace('.', '')}</small>
            <b>{day(view.date, { day: 'numeric' }).replace(/\D/g, '')}</b>
            <small>{day(view.date, { month: 'short' }).replace('.', '')}</small>
          </span>
          <span className="jg-cal-in">
            <span className="sr-only">{day(view.date, { weekday: 'long', day: 'numeric', month: 'long' })}. </span>
            <span className="jg-cal-city">
              {now && <em>{t('jg_today')}</em>}
              {view.cities.length ? cityLine(view, (x) => pick(c.entries.get(x)!.text)) : t('jg_free')}
            </span>
            <small>
              {[visits ? count('jg_visitsOnDay', visits) : view.cities.length ? t('jg_free') : '', extras ? count('jg_optionalN', extras) : '', visited ? t('jg_seenOf', { n: visited, m: visits }) : ''].filter(Boolean).join(' · ')}
            </small>
            {findings.map((f, i) => (
              <small key={i} className="jg-pend">
                <Icon of={CircleAlert} size={15} /> {t(`jg_f_${f.kind.replaceAll('-', '_')}`)}
              </small>
            ))}
          </span>
          <Icon of="next" size={20} className="jg-chev" />
        </button>
      </h3>
      <div id={id} hidden={!open}>
        {open && <DayBody plan={plan} view={view} locale={locale} />}
      </div>
    </li>
  );
}

function DayBody({ plan, view, locale }: { plan: Plan; view: DayView; locale: string }) {
  const c = useContent();
  const { t, pick } = useWords();
  const act = useAct();
  const show = usePanel();
  const { date, day } = view;
  const both = view.from && view.to && view.from.id !== view.to.id;
  const ends = both ? ([['jg_from', view.from!], ['jg_to', view.to!]] as const) : view.to || view.from ? ([['jg_to', (view.to ?? view.from)!]] as const) : [];
  return (
    <div className="jg-cal-body">
      {day?.review && (
        <div className="jg-ask">
          <p>
            <strong>{t('jg_transfer')}.</strong> {t('jg_transferText')}
          </p>
          <button type="button" className="btn btn-small" onClick={() => void act(editPlan((p) => settleDay(p, date)), t('jg_kept'))}>
            <Icon of="check" size={18} /> {t('jg_transferDone')}
          </button>
        </div>
      )}
      {view.commitments.length + view.optional.length === 0 && <p className="muted">{t('jg_freeBare')}</p>}
      {view.commitments.length > 0 && <Blocks blocks={view.commitments} />}
      {view.optional.length > 0 && (
        <>
          <h4>{t('jg_optional')}</h4>
          <Blocks blocks={view.optional} />
        </>
      )}
      <AddPlace plan={plan} view={view} />
      {ends.length > 0 && (
        <dl className="jg-dayinfo">
          {ends.map(([key, stay]) => (
            <div key={key}>
              <dt>{t(key)}</dt>
              <dd>
                <button type="button" className="link-btn" onClick={() => show({ kind: 'hotel', cityId: stay.cityId, date })}>
                  {locale === 'zh-CN' ? stay.zh || stay.title : stay.title || stay.zh}
                </button>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <Note date={date} value={day?.note ?? ''} />
      <div className="jg-cal-foot">
        {view.cities.map((x) => (
          <Link key={x} className="btn btn-small" to={`/journey/${x}`} onClick={() => chooseDay(date)}>
            <Icon of="map" size={18} /> {t('jg_openInCity', { city: pick(c.entries.get(x)!.text) })}
          </Link>
        ))}
        {(day?.ids.length ?? 0) > 0 ? (
          <button type="button" className="btn btn-small btn-quiet" onClick={() => void act(editPlan((p) => freeDay(p, date)), t('jg_madeFree'))}>
            <Icon of="leaf" size={18} /> {t('jg_makeFree')}
          </button>
        ) : (
          <button type="button" className="btn btn-small btn-quiet" onClick={() => void act(editPlan((p) => dropDay(p, date)), t('jg_dayDropped'))}>
            <Icon of={Trash2} size={18} /> {t('jg_dropDay')}
          </button>
        )}
      </div>
    </div>
  );
}

function Blocks({ blocks }: { blocks: Block[] }) {
  const { t } = useWords();
  const act = useAct();
  return (
    <ol className="jg-visits">
      {blocks.map((b, i) =>
        b.kind === 'choice' ? (
          <li key={b.id} className="jg-choice">
            <p className="jg-choice-h">{t('jg_toChoose')}</p>
            <Options ids={b.ids} />
          </li>
        ) : (
          <li key={b.id}>
            <Visit id={b.id} first={i === 0} last={i === blocks.length - 1} />
            {b.steps.length + b.skipped.length > 0 && (
              <ul className="jg-visit-steps">
                {b.steps.map((x) => (
                  <li key={x}>
                    <Visit id={x} step />
                  </li>
                ))}
                {b.skipped.map((x) => (
                  <li key={x} className="jg-skipped">
                    <span className="jg-visit">
                      <PlaceName id={x} />
                      <button type="button" className="btn btn-small btn-quiet" onClick={() => void act(editPlan((p) => addPlace(p, guide, x, dayOf(p, b.id)!.date)))}>
                        <Icon of={Plus} size={18} /> {t('jg_include')}
                        <span className="sr-only" lang="zh-CN">
                          : {guide.place(x)!.name['zh-CN']}
                        </span>
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ),
      )}
    </ol>
  );
}

/** One line of the day. Everything it can do is behind one button, so a finger never lands on the wrong one. */
function Visit({ id, step = false, first = false, last = false }: { id: string; step?: boolean; first?: boolean; last?: boolean }) {
  const { t, locale } = useWords();
  const act = useAct();
  const show = usePanel();
  const { seen } = useJournal();
  const place = guide.place(id)!;
  const words = wordsOf(place, locale);
  const city = guide.cityOf(id)!.cityId;
  const run = (close: () => void, fn: () => void) => () => {
    close();
    fn();
  };
  return (
    <span className="jg-visit">
      <Link to={`/journey/${city}?poi=${id}`} onClick={() => chooseDay(null)}>
        <PlaceName id={id} />
        <small>
          <span lang={words.lang}>{words.duration}</span>
          {seen(id) && (
            <span className="jg-seen">
              <Icon of="check" size={15} /> {t('jg_visited')}
            </span>
          )}
        </small>
      </Link>
      <ItemMenu label={place.name['zh-CN']}>
        {(close) => (
          <>
            {!step && !first && (
              <button type="button" onClick={run(close, () => void act(editPlan((p) => shift(p, guide, id, -1))))}>
                <Icon of={ArrowUp} size={20} /> {t('jg_earlier')}
              </button>
            )}
            {!step && !last && (
              <button type="button" onClick={run(close, () => void act(editPlan((p) => shift(p, guide, id, 1))))}>
                <Icon of={ArrowDown} size={20} /> {t('jg_later')}
              </button>
            )}
            <button type="button" onClick={run(close, () => show({ kind: 'day', id }))}>
              <Icon of={CalendarDays} size={20} /> {t('jg_changeDay')}
            </button>
            <button type="button" onClick={run(close, () => void act(editPlan((p) => takeOut(p, guide, id)), t('jg_removed')))}>
              <Icon of={CircleMinus} size={20} /> {t(step ? 'jg_skip' : 'jg_takeOut')}
            </button>
          </>
        )}
      </ItemMenu>
    </span>
  );
}

/** The places the plan does not have yet, those of the day's own cities first. */
function AddPlace({ plan, view }: { plan: Plan; view: DayView }) {
  const c = useContent();
  const { t, pick, locale } = useWords();
  const act = useAct();
  const id = useId();
  const [value, setValue] = useState('');
  const [asking, setAsking] = useState<MoveCheck | null>(null);
  const cities = [...view.cities, ...c.journey.map((s) => s.city).filter((x) => !view.cities.includes(x))];
  const groups = cities.map((x) => ({ x, places: (guide.city(x)?.places ?? []).filter((p) => !dayOf(plan, p.id)) })).filter((g) => g.places.length);
  if (!groups.length) return null;
  const put = (clear: string[] = []) => {
    const chosen = value;
    setValue('');
    setAsking(null);
    void act(editPlan((p) => clear.reduce((q, x) => takeOut(q, guide, x), addPlace(p, guide, chosen, view.date))));
  };
  const add = () => {
    if (!value) return document.getElementById(id)?.focus();
    const check = moveCheck(plan, guide, value, view.date);
    if (check.transfer || check.optional.length) setAsking(check);
    else put();
  };
  return (
    <div className="jg-addplace">
      <label htmlFor={id}>{t('jg_addPlace')}</label>
      <div>
        <select
          id={id}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setAsking(null);
          }}
        >
          <option value="">{t('jg_choosePlace')}</option>
          {groups.map((g) => (
            <optgroup key={g.x} label={pick(c.entries.get(g.x)!.text)}>
              {g.places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name['zh-CN']}
                  {locale !== 'zh-CN' && ` · ${wordsOf(p, locale).name}`}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button type="button" className="btn" onClick={add}>
          {t('jg_add')}
        </button>
      </div>
      {asking && (
        <div className="jg-ask" role="group" aria-label={t('jg_add')}>
          {asking.transfer && <p>{t(asking.transfer === 'hotel-change' ? 'jg_moveHotel' : 'jg_moveCity')}</p>}
          {asking.optional.length > 0 && (
            <p>
              {t('jg_moveBusy')} <span lang={locale}>{asking.optional.map((x) => nameIn(guide.place(x)!, locale)).join(', ')}.</span>
            </p>
          )}
          <button type="button" className="btn btn-small" onClick={() => put()}>
            {t('jg_moveOnly')}
          </button>
          {asking.optional.length > 0 && (
            <button type="button" className="btn btn-small" onClick={() => put(asking.optional)}>
              {t('jg_moveAndClear')}
            </button>
          )}
          <button type="button" className="btn btn-small btn-quiet" onClick={() => setAsking(null)}>
            {t('doCancel')}
          </button>
        </div>
      )}
    </div>
  );
}

/** Saved as she writes, after a short pause, and at once when she leaves the field or the app. */
function Note({ date, value }: { date: string; value: string }) {
  const { t } = useWords();
  const act = useAct();
  const id = useId();
  const [text, setText] = useState(value);
  const kept = useRef(value);
  const latest = useRef(text);
  useEffect(() => {
    latest.current = text;
  }, [text]);
  useEffect(() => {
    const save = () => {
      if (latest.current === kept.current) return;
      kept.current = latest.current;
      const note = latest.current;
      void act(editPlan((p) => setNote(p, date, note)));
    };
    const timer = window.setInterval(save, 1200);
    const hide = () => document.hidden && save();
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', hide);
      save();
    };
  }, [act, date]);
  return (
    <div className="jg-note">
      <label htmlFor={id}>{t('jg_note')}</label>
      <textarea id={id} rows={2} maxLength={MAX_TEXT} value={text} onChange={(e) => setText(e.target.value)} />
    </div>
  );
}
