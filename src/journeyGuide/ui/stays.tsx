import { CircleAlert, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/Sheet';
import { useContent } from '../../content/ContentProvider';
import { ensureGlyphs } from '../../styles/fullFonts';
import { addDays, daysBetween, isDay } from '../core/chinaTime';
import { dayView, dropStay, isBase, MAX_TEXT, missingIn, putStay, stayProblem, staysAround, type Stay, type StayDraft, type StayProblem, type Trip } from '../core/trip';
import { guide } from '../data';
import { editPlan, useJournal, useToday } from '../store/journal';
import { usePanel } from './panelContext';
import { useAct, useShut, useWords } from './parts';

const EMPTY: Trip = { days: [], stays: [] };

/** A stay to fill in, with the dates the calendar already has for this city. */
export function draftFor(plan: Trip | null, cityId: string, date: string | null, today: string): StayDraft {
  const here = (plan?.days ?? []).filter((d) => dayView(plan!, guide, d.date).cities.includes(cityId)).map((d) => d.date);
  const start = date ?? here[0] ?? today;
  const last = here.at(-1);
  return { cityId, start, end: last && last > start ? last : addDays(start, 1), title: '', zh: '', address: null, status: 'review' };
}

/** Where she sleeps. With a day, both ends of it: the hotel she leaves and the one she comes back to. */
export function HotelSheet({ cityId, date, onClose }: { cityId: string; date: string | null; onClose: () => void }) {
  const { t } = useWords();
  const open = usePanel();
  const { stored } = useJournal();
  const today = useToday();
  const { stays } = stored ?? EMPTY;
  const { from, to } = date ? staysAround(stays, date) : { from: null, to: null };
  const rows: { stay: Stay; role?: 'jg_from' | 'jg_to' }[] = [];
  const add = (stay: Stay | null, role?: 'jg_from' | 'jg_to') => stay && !rows.some((r) => r.stay.id === stay.id) && rows.push({ stay, ...(role ? { role } : {}) });
  add(to, from && from.id !== to?.id ? 'jg_to' : undefined);
  add(from, to && from?.id !== to.id ? 'jg_from' : undefined);
  stays.filter((s) => s.cityId === cityId).forEach((s) => add(s));
  return (
    <Sheet title={t(rows.length ? 'jg_myHotel' : 'jg_myBase')} onClose={onClose}>
      {rows.length === 0 && (
        <>
          <p>{t('jg_noStay')}</p>
          <p className="small muted">{t('jg_noStayText')}</p>
        </>
      )}
      {rows.map((r) => (
        <StayCard key={r.stay.id} {...r} date={date} />
      ))}
      <button type="button" className={`btn ${rows.length ? 'btn-quiet' : 'btn-primary'}`} onClick={() => open({ kind: 'stay', draft: draftFor(stored, cityId, date, today) })}>
        <Icon of={Plus} size={20} /> {t('jg_addStay')}
      </button>
    </Sheet>
  );
}

/** One stay, in the hotel's own writing, with what is still open said in words. */
export function StayCard({ stay, role, date }: { stay: Stay; role?: 'jg_from' | 'jg_to'; date?: string | null }) {
  const { t, count, day } = useWords();
  const open = usePanel();
  const base = isBase(stay);
  const missing = missingIn(stay);
  const area = guide.city(stay.cityId)?.searchArea ?? '';
  useEffect(() => void ensureGlyphs(`${stay.zh}${stay.address ?? ''}`), [stay.zh, stay.address]);
  return (
    <article className="jg-stay" data-status={stay.status}>
      <p className="eyebrow">
        {role && `${t(role)} · `}
        {day(stay.start, { day: 'numeric', month: 'short' })} – {day(stay.end, { day: 'numeric', month: 'short' })} · {count('jg_nights', daysBetween(stay.start, stay.end))}
      </p>
      <h3>
        {stay.zh && (
          <span className="jg-stay-zh" lang="zh-CN">
            {stay.zh}
          </span>
        )}
        {stay.title && <span className="jg-stay-title">{stay.title}</span>}
      </h3>
      {stay.address && (
        <p className="jg-stay-address" lang="zh-CN">
          {stay.address}
        </p>
      )}
      <p className={missing ? 'jg-pend' : 'jg-good'}>
        <Icon of={missing ? CircleAlert : 'check'} size={18} /> {missing === 'address' ? t('jg_stayNoAddress') : t(`jg_st_${stay.status}`)}
      </p>
      <div className="acts">
        {base ? (
          <>
            <button type="button" className="act act-main" onClick={() => open({ kind: 'card', zh: stay.zh, address: stay.address! })}>
              <Icon of="expand" size={19} /> {t('jg_showDriver')}
            </button>
            <button type="button" className="act" onClick={() => open({ kind: 'locate', cityId: stay.cityId, date: date ?? stay.start })}>
              <Icon of="locate" size={19} /> {t('jg_locate')}
            </button>
          </>
        ) : (
          <button type="button" className="act act-main" onClick={() => open({ kind: 'stay', draft: stay })}>
            <Icon of="check" size={19} /> {t('jg_stayFix')}
          </button>
        )}
        {stay.zh && (
          <button type="button" className="act" onClick={() => open({ kind: 'map', hotel: true, search: { zh: stay.zh, area, full: `${area} ${stay.zh}` }, ...(stay.address ? { address: stay.address } : {}) })}>
            <Icon of="map" size={19} /> {t('jg_map')}
          </button>
        )}
        {base && (
          <button type="button" className="act" onClick={() => open({ kind: 'stay', draft: stay })}>
            <Icon of={Pencil} size={18} /> {t('jg_editStay')}
          </button>
        )}
      </div>
    </article>
  );
}

/** Writing down a stay. Ticking the box is what turns it into a base, and that asks for the Chinese name and address. */
export function StaySheet({ draft, onClose }: { draft: StayDraft; onClose: () => void }) {
  const c = useContent();
  const { t, pick } = useWords();
  const act = useAct();
  const id = useId();
  const { ref, shut } = useShut(onClose);
  const [s, setS] = useState(draft);
  const [problem, setProblem] = useState<StayProblem | null>(null);
  const [asking, setAsking] = useState(false);
  const set = (part: Partial<StayDraft>) => {
    setProblem(null);
    setS((x) => ({ ...x, ...part }));
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const bad = stayProblem(s, guide);
    setProblem(bad);
    if (bad) {
      const field = { city: 'city', dates: 'end', name: 'title', zh: 'zh', address: 'address' }[bad];
      return document.getElementById(`${id}-${field}`)?.focus();
    }
    void ensureGlyphs(`${s.zh}${s.address ?? ''}`);
    shut();
    await act(editPlan((p) => putStay(p, s)), t('jg_kept'));
  };
  const erase = async () => {
    shut();
    await act(editPlan((p) => dropStay(p, draft.id!)), t('jg_stayDeleted'));
  };
  const said = (p: StayProblem) => problem === p && { 'aria-invalid': true as const, 'aria-describedby': `${id}-bad` };
  return (
    <Sheet title={t(draft.id ? 'jg_stayFix' : 'jg_addStay')} onClose={onClose}>
      <div ref={ref}>
        <form className="jg-form" onSubmit={(e) => void save(e)} noValidate autoComplete="off">
          <label htmlFor={`${id}-city`}>{t('jg_city')}</label>
          <select id={`${id}-city`} value={s.cityId} onChange={(e) => set({ cityId: e.target.value })} {...said('city')}>
            {c.journey.map((j) => (
              <option key={j.city} value={j.city}>
                {j.stamp} · {pick(c.entries.get(j.city)!.text)}
              </option>
            ))}
          </select>
          <div className="jg-two">
            <span>
              <label htmlFor={`${id}-start`}>{t('jg_firstNight')}</label>
              <input id={`${id}-start`} type="date" value={s.start} required onChange={(e) => set({ start: e.target.value, ...(isDay(e.target.value) && e.target.value >= s.end ? { end: addDays(e.target.value, 1) } : {}) })} />
            </span>
            <span>
              <label htmlFor={`${id}-end`}>{t('jg_leaving')}</label>
              <input id={`${id}-end`} type="date" value={s.end} min={s.start} required onChange={(e) => set({ end: e.target.value })} {...said('dates')} />
            </span>
          </div>
          <label htmlFor={`${id}-title`}>{t('jg_stayName')}</label>
          <input id={`${id}-title`} type="text" value={s.title} maxLength={MAX_TEXT} onChange={(e) => set({ title: e.target.value })} {...said('name')} />
          <label htmlFor={`${id}-zh`}>{t('jg_stayZh')}</label>
          <input id={`${id}-zh`} type="text" lang="zh-CN" value={s.zh} maxLength={MAX_TEXT} onChange={(e) => set({ zh: e.target.value })} aria-describedby={`${id}-hint`} {...said('zh')} />
          <label htmlFor={`${id}-address`}>{t('jg_stayAddress')}</label>
          <textarea id={`${id}-address`} lang="zh-CN" rows={2} value={s.address ?? ''} maxLength={MAX_TEXT} onChange={(e) => set({ address: e.target.value })} aria-describedby={`${id}-hint`} {...said('address')} />
          <p id={`${id}-hint`} className="small muted">
            {t('jg_stayCopyHint')} {t('jg_noSecrets')}
          </p>
          <label className="jg-tick">
            <input type="checkbox" checked={s.status === 'confirmed'} onChange={(e) => set({ status: e.target.checked ? 'confirmed' : draft.status === 'confirmed' ? 'review' : draft.status })} />
            <span>{t('jg_stayChecked')}</span>
          </label>
          {problem && (
            <p id={`${id}-bad`} role="alert" className="jg-pend">
              <Icon of={CircleAlert} size={18} /> {t(`jg_bad_${problem}`)}
            </p>
          )}
          <button type="submit" className="btn btn-primary">
            {t('jg_saveStay')}
          </button>
          {draft.id && !asking && (
            <button type="button" className="btn btn-quiet" onClick={() => setAsking(true)}>
              <Icon of={Trash2} size={18} /> {t('jg_deleteStay')}
            </button>
          )}
          {asking && (
            <div className="pack-ask" role="group" aria-label={t('jg_deleteStay')}>
              <button type="button" className="btn" onClick={() => void erase()}>
                <Icon of={Trash2} size={18} /> {t('jg_deleteStay')}
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setAsking(false)}>
                {t('doCancel')}
              </button>
            </div>
          )}
        </form>
      </div>
    </Sheet>
  );
}
