import { ClipboardCopy, CloudOff, ExternalLink, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/Sheet';
import { Sentence } from '../../components/ShowCard';
import { useContent } from '../../content/ContentProvider';
import { useOnline } from '../../offline/online';
import { ensureGlyphs } from '../../styles/fullFonts';
import { deviceOf, mapLinks, type MapSearch } from '../core/maps';
import { addPlace, dayOf, dayView, moveCheck, movePlace, phaseOf, takeOut, visitsIn, type MoveCheck } from '../core/trip';
import { guide } from '../data';
import { editPlan, useJournal, useToday } from '../store/journal';
import { nameIn } from '../words';
import { PanelContext, type Panel } from './panelContext';
import { cityLine, copyText, useAct, useShut, useWords } from './parts';
import { ReturnSheet } from './returnPoint';
import { HotelSheet, StaySheet } from './stays';

/** Holds the panels of a page. One may open another, and each gives the focus back to what opened it. */
export function Panels({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<{ n: number; panel: Panel }[]>([]);
  const next = useRef(1);
  const open = useCallback((panel: Panel) => setStack((s) => [...s, { n: next.current++, panel }]), []);
  return (
    <PanelContext.Provider value={open}>
      {children}
      {stack.map(({ n, panel }) => (
        <OnePanel key={n} panel={panel} onClose={() => setStack((s) => s.filter((x) => x.n !== n))} />
      ))}
    </PanelContext.Provider>
  );
}

function OnePanel({ panel, onClose }: { panel: Panel; onClose: () => void }) {
  switch (panel.kind) {
    case 'card':
      return <DriverCard zh={panel.zh} address={panel.address} onClose={onClose} />;
    case 'map':
      return <MapSheet search={panel.search} hotel={panel.hotel} address={panel.address} onClose={onClose} />;
    case 'hotel':
      return <HotelSheet cityId={panel.cityId} date={panel.date} onClose={onClose} />;
    case 'stay':
      return <StaySheet draft={panel.draft} onClose={onClose} />;
    case 'locate':
      return <ReturnSheet cityId={panel.cityId} date={panel.date} onClose={onClose} />;
    case 'day':
      return <DaySheet id={panel.id} onClose={onClose} />;
  }
}

/** To hold up to a driver: the name, the address she confirmed, and the way out. Nothing else belongs here. */
function DriverCard({ zh, address, onClose }: { zh: string; address?: string; onClose: () => void }) {
  const { t } = useWords();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
    void ensureGlyphs(`${zh}${address ?? ''}`);
  }, [zh, address]);
  const close = () => (ref.current?.open && ref.current.close ? ref.current.close() : onClose());
  return (
    <dialog ref={ref} className="showcard jg-driver" aria-label={zh} onClose={onClose}>
      <button type="button" className="icon-btn showcard-close" onClick={close}>
        <X size={24} strokeWidth={1.7} aria-hidden="true" />
        <span className="sr-only">{t('close')}</span>
      </button>
      <div className="showcard-main">
        <Sentence zh={zh} name />
        {address && (
          <p className="jg-driver-address" lang="zh-CN">
            {address}
          </p>
        )}
      </div>
    </dialog>
  );
}

/** Out of the app, on purpose: what is sent is said first, and copying does the same without sending anything. */
function MapSheet({ search, hotel = false, address, onClose }: { search: MapSearch; hotel?: boolean; address?: string; onClose: () => void }) {
  const { t } = useWords();
  const online = useOnline();
  const [said, setSaid] = useState('');
  useEffect(() => void ensureGlyphs(`${search.zh}${address ?? ''}`), [search.zh, address]);
  const copy = async (text: string) => setSaid(t((await copyText(text)) ? 'jg_copied' : 'jg_notCopied'));
  return (
    <Sheet title={t('jg_mapTitle')} onClose={onClose}>
      <p className="jg-pick-name" lang="zh-CN">
        {search.zh}
      </p>
      {address && (
        <p className="jg-pick-address" lang="zh-CN">
          {address}
        </p>
      )}
      <p className="small muted">{t(hotel ? 'jg_mapHotel' : 'jg_mapNote')}</p>
      {!online && (
        <p className="jg-notice">
          <Icon of={CloudOff} size={20} /> {t('jg_mapOffline')}
        </p>
      )}
      <div className="jg-ways">
        {mapLinks(search, deviceOf(navigator)).map((l) => (
          <a key={l.app} className="btn" href={l.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
            <Icon of="map" size={20} /> {t('jg_mapOpen', { app: l.name })} <Icon of={ExternalLink} size={16} className="jg-end" />
          </a>
        ))}
        <button type="button" className="btn" onClick={() => void copy(hotel ? search.zh : search.full)}>
          <Icon of={ClipboardCopy} size={20} /> {t('jg_copyName')}
        </button>
        {address && (
          <button type="button" className="btn" onClick={() => void copy(address)}>
            <Icon of={ClipboardCopy} size={20} /> {t('jg_copyAddress')}
          </button>
        )}
      </div>
      <p role="status" className="jg-said">
        {said}
      </p>
      {!hotel && <p className="small muted">{t('jg_mapCheck')}</p>}
    </Sheet>
  );
}

/** Puts a place on a day, or takes it to another. Says what goes along, and what has to be looked at again. */
function DaySheet({ id, onClose }: { id: string; onClose: () => void }) {
  const c = useContent();
  const { t, count, day, pick, locale } = useWords();
  const act = useAct();
  const { stored } = useJournal();
  const today = useToday();
  const { ref, shut } = useShut(onClose);
  const [asking, setAsking] = useState<{ date: string; check: MoveCheck } | null>(null);
  const place = guide.place(id);
  const now = stored ? dayOf(stored, id)?.date : undefined;
  const views = useMemo(() => {
    if (!stored) return [];
    const from = phaseOf(stored, today) === 'during' ? today : '';
    return stored.days.filter((d) => d.date >= from || d.date === now).map((d) => dayView(stored, guide, d.date));
  }, [stored, today, now]);
  if (!stored || !place) return null;
  const nameOf = (city: string) => {
    const e = c.entries.get(city);
    return e ? pick(e.text) : '';
  };

  const put = (date: string, clear: string[] = []) => {
    shut();
    void act(
      editPlan((p) => {
        const moved = dayOf(p, id) ? movePlace(p, guide, id, date) : addPlace(p, guide, id, date);
        return clear.reduce((q, x) => takeOut(q, guide, x), moved);
      }),
      t('jg_moved', { day: day(date) }),
    );
  };
  const choose = (date: string) => {
    const check = moveCheck(stored, guide, id, date);
    if (check.transfer || check.optional.length) setAsking({ date, check });
    else put(date);
  };
  const along = now ? moveCheck(stored, guide, id, now).group.filter((x) => x !== id) : [];
  return (
    <Sheet title={asking ? day(asking.date, { weekday: 'long', day: 'numeric', month: 'long' }) : t('jg_whichDay')} onClose={onClose}>
      <div ref={ref}>
        <p className="jg-pick-name" lang="zh-CN">
          {place.name['zh-CN']}
        </p>
        {along.length > 0 && !asking && (
          <p className="small muted">
            {t('jg_goesAlong', { names: along.map((x) => nameIn(guide.place(x)!, locale)).join(', ') })}
          </p>
        )}
        {asking ? (
          <>
            {asking.check.transfer && <p>{t(asking.check.transfer === 'hotel-change' ? 'jg_moveHotel' : 'jg_moveCity')}</p>}
            {asking.check.optional.length > 0 && (
              <>
                <p>{t('jg_moveBusy')}</p>
                <ul className="jg-names" lang={locale}>
                  {asking.check.optional.map((x) => (
                    <li key={x}>{nameIn(guide.place(x)!, locale)}</li>
                  ))}
                </ul>
              </>
            )}
            <div className="jg-ways">
              <button type="button" className="btn btn-primary" onClick={() => put(asking.date)}>
                {t('jg_moveOnly')}
              </button>
              {asking.check.optional.length > 0 && (
                <button type="button" className="btn" onClick={() => put(asking.date, asking.check.optional)}>
                  {t('jg_moveAndClear')}
                </button>
              )}
              <button type="button" className="btn btn-quiet" onClick={() => setAsking(null)}>
                <Icon of="back" size={20} /> {t('jg_whichDay')}
              </button>
            </div>
          </>
        ) : (
          <ul className="jg-daylist">
            {views.map((v) => {
              const [n, extra] = [visitsIn(v.commitments), visitsIn(v.optional)];
              return (
                <li key={v.date}>
                  <button type="button" disabled={v.date === now} aria-pressed={v.date === now} onClick={() => choose(v.date)}>
                    <span className="jg-daylist-date">{day(v.date)}</span>
                    <span className="jg-daylist-in">
                      {cityLine(v, nameOf)}
                      <small>
                        {[v.date === today ? t('jg_today') : '', n ? count('jg_visitsOnDay', n) : t('jg_free'), extra ? count('jg_optionalN', extra) : ''].filter(Boolean).join(' · ')}
                      </small>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
