import { CircleAlert, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { handFile } from '../../components/handFile';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/Sheet';
import { useContent } from '../../content/ContentProvider';
import { distance, FIX_MAX_AGE, FIX_TIMEOUT, GeoError, gpx, locate, type Distance, type Fix, type GeoProblem } from '../core/geo';
import type { Pin } from '../core/privateFile';
import { isBase, staysAround, type Stay } from '../core/trip';
import { guide } from '../data';
import { dropPin, savePin, useJournal } from '../store/journal';
import { usePanel } from './panelContext';
import { metres, useAct, useWords } from './parts';

interface Base {
  /** The name of its mark: stay:<id>, or city:<id> while no hotel is confirmed. */
  id: string;
  label: string;
  stay: Stay | null;
  role?: 'jg_from' | 'jg_to';
}

/**
 * The point to come back to. A confirmed hotel is a base of its own; without one, the city has a single point. On a day
 * of changing hotels both are offered, and each keeps its own mark.
 */
export function ReturnSheet({ cityId, date, onClose }: { cityId: string; date: string | null; onClose: () => void }) {
  const c = useContent();
  const { t, pick } = useWords();
  const { stored, pins } = useJournal();
  const city = c.entries.get(cityId);
  const stays = stored?.stays ?? [];
  const { from, to } = date ? staysAround(stays, date) : { from: null, to: null };
  const bases: Base[] = [];
  const add = (s: Stay | null, role?: Base['role']) => {
    if (s && isBase(s) && !bases.some((b) => b.stay?.id === s.id)) bases.push({ id: `stay:${s.id}`, label: s.title || s.zh, stay: s, ...(role ? { role } : {}) });
  };
  const turning = !!from && !!to && from.id !== to.id;
  add(to, turning ? 'jg_to' : undefined);
  add(from, turning ? 'jg_from' : undefined);
  if (!bases.length) stays.filter((s) => s.cityId === cityId).forEach((s) => add(s));
  const own = `city:${cityId}`;
  if (!bases.length || pins.has(own)) bases.push({ id: own, label: t('jg_returnPoint', { city: city ? pick(city.text) : '' }), stay: null });
  const [chosen, setChosen] = useState<string | null>(null);
  const base = bases.find((b) => b.id === chosen) ?? bases[0]!;
  const waiting = base.id === own && stays.some((s) => s.cityId === cityId && !isBase(s));
  return (
    <Sheet title={t('jg_locate')} onClose={onClose}>
      {bases.length > 1 && (
        <div className="jg-either" role="group" aria-label={t('jg_backTo')}>
          {bases.map((b) => (
            <button key={b.id} type="button" aria-pressed={b.id === base.id} onClick={() => setChosen(b.id)}>
              {b.role && <small>{t(b.role)}</small>}
              {b.label}
            </button>
          ))}
        </div>
      )}
      {waiting && <p className="small muted">{t('jg_baseMissing')}</p>}
      <ReturnPanel key={base.id} base={base} pin={pins.get(base.id) ?? null} />
    </Sheet>
  );
}

type Why = 'mark' | 'measure';
type State =
  | { kind: 'idle' }
  | { kind: 'busy'; why: Why; long: boolean }
  | { kind: 'read'; why: Why; fix: Fix; far: Distance | null }
  | { kind: 'error'; why: Why; problem: GeoProblem }
  | { kind: 'expired'; why: Why };

/**
 * One base and its mark. The device is asked on a tap, never on opening, and the reading is thrown away when it gets
 * old, when the app goes to the background and when the panel closes. Only what she decides to keep is stored.
 */
export function ReturnPanel({ base, pin }: { base: Base; pin: Pin | null }) {
  const { t, moment, locale } = useWords();
  const open = usePanel();
  const act = useAct();
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [asking, setAsking] = useState<'replace' | 'erase' | null>(null);
  const [said, setSaid] = useState('');
  const turn = useRef(0);

  useEffect(() => {
    const counter = turn;
    const leave = () => {
      if (!document.hidden) return;
      counter.current++;
      setAsking(null);
      setState((s) => (s.kind === 'idle' || s.kind === 'error' ? s : { kind: 'expired', why: s.why }));
    };
    document.addEventListener('visibilitychange', leave);
    return () => {
      counter.current++;
      document.removeEventListener('visibilitychange', leave);
    };
  }, []);
  useEffect(() => {
    if (state.kind === 'busy' && !state.long) {
      // The device has its own time limit. Past it without a word, the permission request probably never appeared.
      const timer = window.setTimeout(() => setState((s) => (s.kind === 'busy' ? { ...s, long: true } : s)), FIX_TIMEOUT + 4000);
      return () => window.clearTimeout(timer);
    }
    if (state.kind !== 'read') return;
    const timer = window.setTimeout(
      () => {
        setAsking(null);
        setState({ kind: 'expired', why: state.why });
      },
      Math.max(0, state.fix.at + FIX_MAX_AGE - Date.now()),
    );
    return () => window.clearTimeout(timer);
  }, [state]);

  const ask = async (why: Why) => {
    const mine = ++turn.current;
    setSaid('');
    setAsking(null);
    setState({ kind: 'busy', why, long: false });
    try {
      const fix = await locate();
      if (mine === turn.current) setState({ kind: 'read', why, fix, far: why === 'measure' && pin ? distance(fix, pin) : null });
    } catch (e) {
      if (mine === turn.current) setState({ kind: 'error', why, problem: e instanceof GeoError ? e.problem : 'unavailable' });
    }
  };
  const cancel = () => {
    turn.current++;
    setState({ kind: 'idle' });
  };
  const keep = async (fix: Fix) => {
    setAsking(null);
    setState({ kind: 'idle' });
    const mark: Pin = { id: base.id, lat: fix.lat, lon: fix.lon, crs: 'WGS84', accuracy: fix.accuracy, verification: 'user-pin', label: base.label, at: fix.at };
    const r = await savePin(mark);
    setSaid(t(r.kept === 'failed' ? 'jg_notKept' : r.kept === 'memory' ? 'jg_memory' : 'jg_pointKept'));
  };
  const erase = async () => {
    setAsking(null);
    setState({ kind: 'idle' });
    await act(dropPin(base.id));
    setSaid(t('jg_pointErased'));
  };
  const stay = base.stay;
  const address = () => stay && open({ kind: 'card', zh: stay.zh, address: stay.address! });
  const busy = state.kind === 'busy';
  return (
    <section className="jg-return" aria-label={base.label}>
      <h3>
        {stay?.zh && (
          <span className="jg-stay-zh" lang="zh-CN">
            {stay.zh}
          </span>
        )}
        <span className="jg-stay-title">{base.label}</span>
      </h3>
      <p className="small muted">{pin ? t('jg_markedAt', { when: moment(pin.at), n: Math.ceil(pin.accuracy) }) : t('jg_markHow')}</p>

      <div className="jg-reading" role="status" aria-busy={busy}>
        {busy && <p>{t(state.long ? 'jg_lookingLong' : 'jg_looking')}</p>}
        {state.kind === 'read' && state.why === 'mark' && <p>{t('jg_readingNow', { n: Math.ceil(state.fix.accuracy) })}</p>}
        {state.kind === 'read' && state.why === 'measure' && state.far && !state.far.indeterminate && (
          <>
            <p className="jg-far">
              <strong>{metres(state.far.meters, locale)}</strong> {t('jg_straight')}
            </p>
            <p className="small muted">{t('jg_margin', { n: state.far.uncertainty })}</p>
          </>
        )}
        {state.kind === 'read' && state.why === 'measure' && state.far?.indeterminate && <p>{t('jg_near', { n: state.far.uncertainty })}</p>}
        {state.kind === 'expired' && <p>{t('jg_expired')}</p>}
        {state.kind === 'error' && (
          <>
            <p className="jg-pend">
              <Icon of={CircleAlert} size={18} /> {t(`jg_geo_${state.problem}`)}
            </p>
            {state.problem === 'denied' && <p className="small muted">{t('jg_geo_deniedHow')}</p>}
          </>
        )}
        {said && state.kind === 'idle' && <p>{said}</p>}
      </div>

      {asking === 'replace' && state.kind === 'read' && pin && (
        <div className="pack-ask" role="group" aria-label={t('jg_replaceYes')}>
          <p>{t('jg_replaceAsk', { when: moment(pin.at) })}</p>
          <button type="button" className="btn" onClick={() => void keep(state.fix)}>
            {t('jg_replaceYes')}
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => setAsking(null)}>
            {t('doCancel')}
          </button>
        </div>
      )}
      <div className="jg-ways">
        {busy ? (
          <button type="button" className="btn" onClick={cancel}>
            {t('doCancel')}
          </button>
        ) : state.kind === 'read' && state.why === 'mark' ? (
          asking !== 'replace' && (
            <button type="button" className="btn btn-primary" onClick={() => (pin ? setAsking('replace') : void keep(state.fix))}>
              <Icon of="pin" size={20} /> {t('jg_keepPoint')}
            </button>
          )
        ) : state.kind === 'error' ? (
          <>
            {stay && (
              <button type="button" className={`btn ${state.problem === 'denied' ? 'btn-primary' : ''}`} onClick={address}>
                <Icon of="expand" size={20} /> {t('jg_showAddress')}
              </button>
            )}
            <button type="button" className={`btn ${state.problem === 'denied' && stay ? '' : 'btn-primary'}`} onClick={() => void ask(state.why)}>
              <Icon of="locate" size={20} /> {t('jg_tryAgain')}
            </button>
          </>
        ) : pin ? (
          <button type="button" className="btn btn-primary" onClick={() => void ask('measure')}>
            <Icon of="locate" size={20} /> {t(state.kind === 'idle' ? 'jg_measure' : 'jg_measureAgain')}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" onClick={() => void ask('mark')}>
            <Icon of="pin" size={20} /> {t('jg_markHere')}
          </button>
        )}
        {stay && state.kind !== 'error' && (
          <button type="button" className="btn" onClick={address}>
            <Icon of="expand" size={20} /> {t('jg_showAddress')}
          </button>
        )}
        {stay && !busy && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              const area = guide.city(stay.cityId)?.searchArea ?? '';
              open({ kind: 'map', hotel: true, search: { zh: stay.zh, area, full: `${area} ${stay.zh}` }, address: stay.address! });
            }}
          >
            <Icon of="map" size={20} /> {t('jg_mapTitle')}
          </button>
        )}
      </div>
      {pin && !busy && (
        <details className="jg-more">
          <summary>{t('moreActions')}</summary>
          <div className="jg-ways">
            <button type="button" className="btn" onClick={() => void ask('mark')}>
              <Icon of="pin" size={20} /> {t('jg_markHere')}
            </button>
            <button type="button" className="btn" onClick={() => void handFile('ponto-pessoal.gpx', gpx([pin]), 'application/gpx+xml')}>
              <Icon of="map" size={20} /> {t('jg_gpx')}
            </button>
            {asking === 'erase' ? (
              <div className="pack-ask" role="group" aria-label={t('jg_pointErase')}>
                <button type="button" className="btn" onClick={() => void erase()}>
                  <Icon of={Trash2} size={18} /> {t('jg_pointErase')}
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => setAsking(null)}>
                  {t('doCancel')}
                </button>
              </div>
            ) : (
              <button type="button" className="btn btn-quiet" onClick={() => setAsking('erase')}>
                <Icon of={Trash2} size={18} /> {t('jg_pointErase')}
              </button>
            )}
          </div>
          <p className="small muted">{t('jg_gpxNote')}</p>
        </details>
      )}
      <p className="small muted">{t('jg_whyAsk')}</p>
    </section>
  );
}
