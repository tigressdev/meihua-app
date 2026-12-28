import { ArrowRight, CircleAlert, CloudCheck, CloudDownload, Download, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ListenButton } from '../audio/ListenButton';
import { ArtSlot } from '../components/ArtSlot';
import { Icon, type IconName } from '../components/Icon';
import { Reading } from '../components/Reading';
import { holdStill } from '../components/stillness';
import { useContent } from '../content/ContentProvider';
import type { Entry, JourneyStop } from '../content/schemas';
import { daysBetween } from '../journeyGuide/core/chinaTime';
import { byMood, type MoodId, type Place } from '../journeyGuide/core/guide';
import { isBase, staysAround, visitsIn, type Block } from '../journeyGuide/core/trip';
import { guide } from '../journeyGuide/data';
import { chooseDay, useJournal } from '../journeyGuide/store/journal';
import { themeOf, wordsOf } from '../journeyGuide/words';
import { moodIcon } from '../journeyGuide/ui/moodIcon';
import { usePanel } from '../journeyGuide/ui/panelContext';
import { Panels } from '../journeyGuide/ui/panels';
import { useWide, useWords } from '../journeyGuide/ui/parts';
import { PlaceCard } from '../journeyGuide/ui/Place';
import { PickFace } from '../journeyGuide/ui/PlaceName';
import { TripStrip, useCityDays, WHOLE, type CityDays } from '../journeyGuide/ui/TripStrip';
import { dropVisit, visitAt, type Visit } from '../meihuaJourney/visit';
import { packManager, type PackView } from '../offline/packManager';
import { formatBytes } from '../offline/packs';
import { noteOnDevice, usePacks, wasOnDevice } from '../offline/usePacks';
import { favorites, useCollection } from '../persistence/collection';
import { SaveButton } from '../pocket/SaveButton';
import { noteBookmark } from '../pocket/saved';
import { useOrderedStops } from '../state/stops';
import { CityReading, CitySteps, StampControl } from './cityParts';

/** A stop of the journey: where she is, what to do next and every place of the guide, opened where it stands. */
export function City() {
  const { id = '' } = useParams();
  const c = useContent();
  const { t } = useWords();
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
  // Another city is another page: filter, open card and measurements of this one do not follow her there.
  return (
    <Panels key={id}>
      <CityPage stop={stop} city={city} stops={stops} />
    </Panels>
  );
}

/** Brings something under the bars that stay and gives it the focus, without a long ride. */
function bring(el: HTMLElement | null | undefined) {
  if (!el) return;
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
  el.scrollIntoView({ block: 'start', behavior: 'instant' });
  el.focus({ preventScroll: true });
}

function CityPage({ stop, city, stops }: { stop: JourneyStop; city: Entry; stops: JourneyStop[] }) {
  const id = stop.city;
  const wide = useWide();
  const d = useCityDays(id);
  const page = useRef<HTMLElement>(null);
  const idx = stops.indexOf(stop);
  const toStamp = () => bring(document.getElementById('stamp-h'));
  const toDay = () => bring(document.getElementById('jg-trip'));
  // Back from the words of a place: the card, the filter and the day are the ones that were left.
  const { key } = useLocation();
  const [left] = useState(() => visitAt(key));
  useLayoutEffect(() => {
    if (!left) return;
    dropVisit();
    if (left.day) chooseDay(left.day);
  }, [left]);
  const { open, openPlace } = useOpenPlace(page, left);
  const summary = <CitySummary stop={stop} />;
  return (
    <article className="page city jg-city" ref={page}>
      <CityBar stop={stop} stops={stops}>
        <Shortcuts cityId={id} d={d} onToday={toDay} />
      </CityBar>
      <div className="jg-cols">
        <div className="jg-side">
          <Cover stop={stop} city={city} n={idx + 1} of={stops.length} />
          {wide && summary}
        </div>
        <div className="jg-main">
          {(!d.ready || d.stored) && <TripStrip cityId={id} d={d} onOpen={openPlace} onStamp={toStamp} />}
          <Places cityId={id} d={d} open={open} left={left} />
          {!wide && summary}
          <div className="jg-reading-part">
            <CityReading stop={stop} ways />
          </div>
        </div>
      </div>
      <CitySteps prev={stops[idx - 1]} next={stops[idx + 1]} />
    </article>
  );
}

// ------------------------------------------------------------------ the bar that stays

/** Way back, the other cities and what is needed on the street. It stays under the app's own bar. */
function CityBar({ stop, stops, children }: { stop: JourneyStop; stops: JourneyStop[]; children: ReactNode }) {
  const c = useContent();
  const { t, pick, locale } = useWords();
  const navigate = useNavigate();
  const nameOf = (s: JourneyStop) => c.entries.get(s.city)!;
  return (
    <div className="jg-bar">
      <Link to="/journey" className="ib" aria-label={`${t('back')}: ${t('trip')}`}>
        <Icon of="back" />
      </Link>
      <label className="jg-pick">
        <span className="sr-only">{t('jg_city')}</span>
        <PickFace city={nameOf(stop)} />
        <select value={stop.city} onChange={(e) => navigate(`/journey/${e.target.value}`)}>
          {stops.map((s, i) => (
            <option key={s.city} value={s.city}>
              {i + 1} · {nameOf(s).text['zh-CN']}
              {locale !== 'zh-CN' && ` · ${pick(nameOf(s).text)}`}
            </option>
          ))}
        </select>
      </label>
      {children}
    </div>
  );
}

/**
 * The city's download, where the city is. The list of downloads comes after the page, so the button has its room from
 * the first moment, as wide as it gets: nothing under it moves when it arrives, nor from one city to the next.
 */
function PackChip({ stop }: { stop: JourneyStop }) {
  const { t, locale } = useWords();
  const { state, views } = usePacks();
  const id = `city-${stop.city}`;
  const v = state === 'ready' ? views.find((x) => x.pack.packageId === id) : undefined;
  const stored = !!v && (v.status === 'installed' || (v.status === 'absent' && v.haveFiles === v.pack.files.length));
  const known = !!v;
  useEffect(() => {
    if (known) noteOnDevice(id, stored);
  }, [id, known, stored]);
  if (state === 'unsupported' || state === 'none') return null;
  const on = v ? stored : wasOnDevice(id);
  return (
    <span className="jg-pack-room">
      <span className="jg-pack-held" data-on={on || undefined} aria-hidden="true">
        <Icon of={on ? CloudCheck : CloudDownload} size={20} />{' '}
        {on ? (
          <span>{t('jg_packOn')}</span>
        ) : (
          <span>
            <span className="jg-pack-verb">{t('doDownload')} </span>
            {formatBytes(88_800_000, locale)}
          </span>
        )}
      </span>
      {v && <PackButton stop={stop} v={v} stored={stored} />}
    </span>
  );
}

/** Anything out of the ordinary leads to the page of downloads. */
function PackButton({ stop, v, stored }: { stop: JourneyStop; v: PackView; stored: boolean }) {
  const c = useContent();
  const { t, pick, locale } = useWords();
  const id = v.pack.packageId;
  const name = pick(c.entries.get(stop.city)!.text);
  const to = `/offline#${id}`;
  if (stored)
    return (
      <Link className="jg-pack" data-on to={to}>
        <Icon of={CloudCheck} size={20} /> <span>{t('jg_packOn')}</span>
        <span className="sr-only">: {t('jg_packOnLong', { city: name })}</span>
      </Link>
    );
  if (v.status === 'downloading' || v.status === 'checking')
    return (
      <Link className="jg-pack" to={to}>
        <Icon of={Loader2} size={20} className="spin" /> <span>{Math.floor((100 * v.haveBytes) / Math.max(1, v.pack.totalBytes))}%</span>
        <span className="sr-only">
          : {t(`st_${v.status}`)}, {name}
        </span>
      </Link>
    );
  if (v.trouble || v.status === 'damaged')
    return (
      <Link className="jg-pack" to={to}>
        <Icon of={CircleAlert} size={20} /> <span>{t('jg_packFix')}</span>
        <span className="sr-only">: {name}</span>
      </Link>
    );
  const half = v.status === 'paused' || v.status === 'partial';
  const size = formatBytes(v.missingBytes, locale);
  return (
    <button type="button" className="jg-pack" onClick={() => void packManager().download(id)}>
      <Icon of={half ? Download : CloudDownload} size={20} />{' '}
      {half ? (
        <span>{t('jg_packHalf')}</span>
      ) : (
        <span>
          <span className="jg-pack-verb">{t('doDownload')} </span>
          {size}
        </span>
      )}
      <span className="sr-only">: {t('jg_packWhat', { city: name })}</span>
    </button>
  );
}

// ------------------------------------------------------------------ cover and shortcuts

function Cover({ stop, city, n, of }: { stop: JourneyStop; city: Entry; n: number; of: number }) {
  const { t, pick, locale } = useWords();
  const zh = city.text['zh-CN'];
  const its = guide.city(stop.city);
  const theme = its && themeOf(its, locale);
  return (
    <header className="jg-cover">
      <ArtSlot id={stop.art} className="city-hero-art" />
      <div className="jg-cover-in">
        <p className="eyebrow">
          {t('stop')} {n} {t('of')} {of}
        </p>
        <h1>
          <Reading zh={zh} guide={city.guide} tones={city.tone} size="xl" />
        </h1>
        {locale !== 'zh-CN' && (
          <p className="gloss" lang={locale}>
            {pick(city.text)}
          </p>
        )}
      </div>
      <span className="jg-cover-acts">
        <ListenButton refId={city.id} label={zh} />
        <SaveButton id={`city:${stop.city}`} label={zh} />
      </span>
      <div className="jg-cover-foot">
        {theme && locale !== 'zh-CN' && (
          <p className="jg-theme" lang={theme.lang}>
            {theme.text}
          </p>
        )}
        <PackChip stop={stop} />
      </div>
    </header>
  );
}

/** Three things for the street, as signs: today, the hotel, the way back to it. The name of each says where it stands. */
function Shortcuts({ cityId, d, onToday }: { cityId: string; d: CityDays; onToday: () => void }) {
  const { t, day, count } = useWords();
  const show = usePanel();
  const navigate = useNavigate();
  const { pins } = useJournal();
  const { stored, plan, today, phase } = d;
  const date = d.day ?? (d.days.includes(today) ? today : null);
  const stays = stored?.stays ?? [];
  const around = date ? staysAround(stays, date) : { from: null, to: null };
  const here = stays.filter((s) => s.cityId === cityId);
  const stay = around.to ?? around.from ?? here.find(isBase) ?? here[0] ?? null;
  const first = plan?.days[0]?.date;
  const marked = stay && isBase(stay) ? pins.has(`stay:${stay.id}`) : pins.has(`city:${cityId}`);
  const todayState = !d.ready ? '' : !plan ? t(stored ? 'jg_pausedShort' : 'jg_noPlanShort') : phase === 'before' && first ? count('jg_toGo', daysBetween(today, first)) : phase === 'after' ? t('jg_over') : day(today, { day: 'numeric', month: 'short' });
  const goToday = () => {
    // Without a plan the calendar is where one begins: reading a file in, or starting with nothing but dates.
    if (!stored) return void navigate('/journey/plan');
    chooseDay(null);
    const now = plan?.days.find((x) => x.date === today);
    const city = now && !d.days.includes(today) ? (now.ids[0] ? guide.cityOf(now.ids[0])?.cityId : staysAround(stays, today).to?.cityId) : undefined;
    if (city && city !== cityId) navigate(`/journey/${city}`);
    else onToday();
  };
  const stayState = !d.ready ? '' : !stay ? t('jg_addShort') : !stay.address || !stay.zh ? t('jg_addressShort') : stay.status !== 'confirmed' ? t('jg_confirmShort') : stay.title || stay.zh;
  const open = !!stay && !isBase(stay);
  const items: { icon: IconName; label: string; state: string; warn?: boolean; run: () => void }[] = [
    { icon: 'calendar', label: t('jg_today'), state: todayState, run: goToday },
    { icon: 'hotel', label: t(stay ? 'jg_myHotel' : 'jg_myBase'), state: stayState, warn: open, run: () => show({ kind: 'hotel', cityId, date }) },
    { icon: 'locate', label: t('jg_locate'), state: d.ready ? t(marked ? 'jg_markedShort' : 'jg_markShort') : '', run: () => show({ kind: 'locate', cityId, date }) },
  ];
  return (
    <div className="jg-tools">
      {items.map((x) => {
        const name = x.state ? `${x.label}: ${x.state}` : x.label;
        return (
          <button key={x.label} type="button" title={name} aria-label={name} data-warn={x.warn || undefined} onClick={x.run}>
            <Icon of={x.icon} />
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------ the places

/** Which place is open is written in the address (?poi=), so that a link, a reload and a favourite all lead to it. */
function useOpenPlace(page: RefObject<HTMLElement | null>, left: Visit | null) {
  const [params, setParams] = useSearchParams();
  const open = params.get('poi');
  const held = useRef<{ button: HTMLElement; top: number } | null>(null);
  /** A place somebody asked for from elsewhere: a link, the strip of the day. The page goes to it once it is there. */
  const wanted = useRef<string | null>(open);

  // The title under the finger stays where it was while the card before it closes.
  useLayoutEffect(() => {
    const h = held.current;
    held.current = null;
    if (h) holdStill(h.button, h.top);
  }, [open]);

  const set = useCallback(
    (id: string | null) =>
      setParams(
        (p) => {
          const q = new URLSearchParams(p);
          if (id) q.set('poi', id);
          else q.delete('poi');
          return q;
        },
        { replace: true, preventScrollReset: true },
      ),
    [setParams],
  );
  const arrive = useCallback(() => {
    const card = wanted.current ? page.current?.querySelector<HTMLElement>(`[data-poi="${CSS.escape(wanted.current)}"]`) : null;
    if (!card) return;
    const words = left?.poi === wanted.current ? card.querySelector<HTMLElement>('.mh-words') : null;
    wanted.current = null;
    if (!left || !words) return bring(card);
    holdStill(words, left.top);
    words.focus({ preventScroll: true });
  }, [page, left]);
  const toggle = (id: string, button: HTMLElement) => {
    // Closed from its end, the card's own title may be far above: it comes back to just under the bar.
    const bar = page.current?.querySelector('.jg-bar')?.getBoundingClientRect().bottom ?? 0;
    held.current = { button, top: Math.max(button.getBoundingClientRect().top, bar + 8) };
    set(open === id ? null : id);
    if (open === id) button.focus({ preventScroll: true });
  };
  const openPlace = (id: string) => {
    wanted.current = id;
    if (open === id) arrive();
    else set(id);
  };
  return { open: { id: open, toggle, close: () => set(null), arrive, wanted }, openPlace };
}
type OpenPlace = ReturnType<typeof useOpenPlace>['open'];

/** The filter of each city, for the time of this visit to the app: a word opened in full and back finds the same list. */
type Filter = MoodId | 'saved';
const lastMood = new Map<string, Filter>();
const isFilter = (x: unknown): x is Filter => x === 'saved' || guide.guide.moods.some((m) => m.id === x);

function Places({ cityId, d, open, left }: { cityId: string; d: CityDays; open: OpenPlace; left: Visit | null }) {
  const { t, pick, count } = useWords();
  const city = guide.city(cityId)!;
  const { view, now } = d;
  const [mood, setMood] = useState<Filter | null>(() => lastMood.get(cityId) ?? (isFilter(left?.mood) ? left.mood : null));
  const [extras, setExtras] = useState(false);
  const asked = open.id ? guide.place(open.id) : undefined;
  const mine = !!asked && guide.cityOf(asked.id)?.cityId === cityId;
  const saved = useCollection(favorites);
  // What was saved when the filter was chosen stays listed until it changes: taking a mark off does not pull the card away.
  const [kept, setKept] = useState<ReadonlySet<string>>(() => new Set());
  const isSaved = (p: Place) => saved.has(`poi:${p.id}`);
  const savedHere = city.places.filter(isSaved).length;
  const shown = mood === 'saved' ? pinnedFirst(city.places.filter((p) => isSaved(p) || kept.has(p.id)), (p) => !view && !!saved.get(`poi:${p.id}`)?.pinned) : byMood(city.places, mood);
  const fixed = view ? view.commitments.flatMap((b) => b.ids) : [];
  const optional = view ? view.optional.flatMap((b) => b.ids) : [];
  const choose = (m: Filter | null) => {
    setKept(new Set(m === 'saved' ? city.places.filter(isSaved).map((p) => p.id) : []));
    if (m) lastMood.set(cityId, m);
    else lastMood.delete(cityId);
    setMood(m);
  };

  const others = view ? shown.filter((p) => !fixed.includes(p.id) && !optional.includes(p.id)) : shown;
  const askedId = mine ? asked.id : null;
  const listed = !askedId || fixed.includes(askedId) || ((!view || !!mood) && others.some((p) => p.id === askedId));
  const extra = !!askedId && optional.includes(askedId);
  const onDay = !!view;
  const { wanted, arrive } = open;
  // A link may lead to a place that the filter or the day in view leaves out: the list opens up to show it, once.
  useEffect(() => {
    if (!d.ready || !askedId || wanted.current !== askedId) return;
    if (extra) setExtras(true);
    else if (!listed) {
      if (onDay) chooseDay(WHOLE);
      else setMood(null);
    }
    const frame = requestAnimationFrame(arrive);
    return () => cancelAnimationFrame(frame);
  }, [d.ready, askedId, extra, extras, listed, onDay, wanted, arrive]);

  const card = (p: Place, more: { ordered?: boolean; lead?: ReactNode } = {}) => <PlaceCard key={p.id} place={p} open={open.id === p.id} onToggle={open.toggle} mood={mood} {...more} />;
  const list = (blocks: Block[]) =>
    blocks.map((b) =>
      b.kind === 'choice' ? (
        <li key={b.id} className="jg-choice">
          <p className="jg-choice-h">{t('jg_toChoose')}</p>
          {b.ids.map((x) => card(guide.place(x)!, { ordered: true }))}
        </li>
      ) : (
        <li key={b.id} className={b.steps.length ? 'jg-block' : undefined}>
          {guide.cityOf(b.id)?.cityId === cityId ? card(guide.place(b.id)!, { ordered: true }) : <AwayPlace id={b.id} />}
          {b.steps.length > 0 && <div className="jg-steps">{b.steps.map((x) => card(guide.place(x)!, { ordered: true }))}</div>}
        </li>
      ),
    );
  // In the whole city, what is already settled for today stays in sight even when the filter would leave it out.
  const pinned = !view && mood && now ? now.commitments.flatMap((b) => b.ids).filter((x) => !shown.some((p) => p.id === x) && guide.cityOf(x)?.cityId === cityId) : [];
  return (
    <section className="jg-places" aria-labelledby="jg-explore">
      <h2 id="jg-explore" className="jg-explore">
        {t('jg_explore')}
      </h2>
      <ul className="jg-moods" aria-label={t('filter')}>
        <li>
          <button type="button" aria-pressed={!mood} onClick={() => choose(null)}>
            {t('jg_all')}
          </button>
        </li>
        <li>
          <button type="button" aria-pressed={mood === 'saved'} onClick={() => choose(mood === 'saved' ? null : 'saved')}>
            <Icon of="saved" size={20} filled={mood === 'saved'} /> {t('jg_savedOnes')}
            {savedHere > 0 && <span className="jg-n">{savedHere}</span>}
          </button>
        </li>
        {guide.guide.moods.map((m) => (
          <li key={m.id}>
            <button type="button" aria-pressed={mood === m.id} onClick={() => choose(mood === m.id ? null : m.id)}>
              <Icon of={moodIcon(m.icon)} size={20} /> {pick(m.label)}
            </button>
          </li>
        ))}
      </ul>
      {/* With nothing chosen the list speaks for itself; the number is still said to who listens. */}
      <div className="jg-count" data-plain={(!mood && !view) || undefined}>
        <p role="status">
          {mood
            ? t('jg_placesOf', { n: shown.length, m: city.places.length })
            : view
              ? [view.commitments.length ? count('jg_visitsOnDay', visitsIn(view.commitments)) : t('jg_free'), view.optional.length ? count('jg_optionalN', visitsIn(view.optional)) : ''].filter(Boolean).join(' · ')
              : count('jg_places', city.places.length)}
        </p>
        {mood && (
          <button type="button" className="link-btn" onClick={() => choose(null)}>
            {t('jg_showAll')}
          </button>
        )}
      </div>
      {mood === 'slow' && <p className="small muted">{t('jg_slowNote')}</p>}
      {open.id && !mine && <LostPlace id={open.id} onClose={open.close} />}

      {view && view.commitments.length > 0 && (
        <>
          <h3 className="jg-list-h">{t('jg_theDay')}</h3>
          <ol className="jg-list">{list(view.commitments)}</ol>
        </>
      )}
      {view && view.optional.length > 0 && (
        <div className="jg-extras" data-open={extras || undefined}>
          <button type="button" className="jg-extras-btn" aria-expanded={extras} aria-controls="jg-extras" onClick={() => setExtras((x) => !x)}>
            {t('jg_optional')} <span className="jg-n">{visitsIn(view.optional)}</span>
            <Icon of="next" size={20} className="jg-chev" />
          </button>
          <ul id="jg-extras" className="jg-list" hidden={!extras}>
            {extras && list(view.optional)}
          </ul>
        </div>
      )}
      {pinned.length > 0 && (
        <>
          <h3 className="jg-list-h">{t('jg_pinned')}</h3>
          <ul className="jg-list">
            {pinned.map((x) => (
              <li key={x}>{card(guide.place(x)!)}</li>
            ))}
          </ul>
        </>
      )}
      {(!view || mood) && (
        <>
          {view && others.length > 0 && <h3 className="jg-list-h">{t('jg_alsoHere')}</h3>}
          {shown.length === 0 && <p>{t(mood === 'saved' ? 'jg_noSaved' : 'jg_noMatch')}</p>}
          {mood === 'saved' && saved.size > 0 && (
            <p>
              <Link to="/pocket?group=places">{t('jg_allSaved')} →</Link>
            </p>
          )}
          <ul className="jg-list">
            {others.map((p) => (
              <li key={p.id}>{card(p)}</li>
            ))}
          </ul>
        </>
      )}
      {view && !mood && (
        <button type="button" className="btn btn-quiet jg-all" onClick={() => chooseDay(WHOLE)}>
          <Icon of="list" size={20} /> {t('jg_seeAllOf', { n: city.places.length })}
        </button>
      )}
    </section>
  );
}

const pinnedFirst = (list: Place[], pinned: (p: Place) => boolean) => [...list.filter(pinned), ...list.filter((p) => !pinned(p))];

/** A place of the day that is in the other city: named here, opened there. */
function AwayPlace({ id }: { id: string }) {
  const c = useContent();
  const { t, pick, locale } = useWords();
  const place = guide.place(id)!;
  const to = guide.cityOf(id)!.cityId;
  return (
    <p className="jg-away">
      <span lang="zh-CN">{place.name['zh-CN']}</span>
      {locale !== 'zh-CN' && <span lang={locale}>{wordsOf(place, locale).name}</span>}
      <Link to={`/journey/${to}?poi=${id}`}>{t('jg_goToCity', { city: pick(c.entries.get(to)!.text) })}</Link>
    </p>
  );
}

/** An address that points at a place of another city, or at none. */
function LostPlace({ id, onClose }: { id: string; onClose: () => void }) {
  const c = useContent();
  const { t, pick } = useWords();
  const there = guide.cityOf(id)?.cityId;
  const name = there ? pick(c.entries.get(there)!.text) : '';
  return (
    <div className="jg-lost" role="alert">
      <p>{there ? t('jg_placeElsewhere', { city: name }) : t('jg_noSuchPlace')}</p>
      {there ? (
        <Link className="btn btn-small" to={`/journey/${there}?poi=${id}`} replace>
          {t('jg_goToCity', { city: name })}
        </Link>
      ) : (
        <button type="button" className="btn btn-small" onClick={onClose}>
          {t('jg_dismiss')}
        </button>
      )}
    </div>
  );
}

/** What was seen here and the stamp, side by side: two different decisions. */
function CitySummary({ stop }: { stop: JourneyStop }) {
  const { t } = useWords();
  const { seen, ready } = useJournal();
  const places = guide.city(stop.city)!.places;
  const n = places.filter((p) => seen(p.id)).length;
  return (
    <section className="stamp-box jg-summary" aria-labelledby="stamp-h">
      <h2 id="stamp-h" tabIndex={-1}>
        {t('jg_summary')}
      </h2>
      <p className="jg-seen-n">{ready ? t('jg_seenOf', { n, m: places.length }) : ''}</p>
      <StampControl stop={stop} />
      <p className="muted small">{t('jg_stampNote')}</p>
      <Link to="/passport" className="jg-quiet-link">
        <Icon of="passport" /> {t('passport')} <Icon of={ArrowRight} size={18} />
      </Link>
    </section>
  );
}
