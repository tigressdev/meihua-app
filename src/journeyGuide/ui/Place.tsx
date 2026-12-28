import { ArrowDown, ArrowUp, CircleMinus, ExternalLink, Pin, PinOff } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ListenButton } from '../../audio/ListenButton';
import { fileUrl } from '../../components/DocPicture';
import { Icon } from '../../components/Icon';
import { LexemeList } from '../../components/InlineLexeme';
import { MediaCredits, SourceList } from '../../components/Refs';
import { withChinese } from '../../components/Zh';
import { useContent } from '../../content/ContentProvider';
import { fromPlace, keepVisit } from '../../meihuaJourney/visit';
import { forPlace, HILL, inName } from '../../meihuaJourney/words';
import { MediaVisuals, cityArt } from '../../meihuaUX/integration';
import { favorites, useCollection } from '../../persistence/collection';
import { ItemMenu } from '../../pocket/SaveButton';
import { setPinned } from '../../pocket/saved';
import { isSameSpot, type GuideCity, type Place } from '../core/guide';
import { dayOf, dayView, shift, takeOut, type Plan } from '../core/trip';
import { guide } from '../data';
import { gatesOf, photoOf, sceneOf } from '../photos';
import { editPlan, toggleVisit, useChosenDay, useJournal } from '../store/journal';
import { nameIn, wordsOf } from '../words';
import { TourHint } from '../../tour/parts';
import { moodIcon } from './moodIcon';
import { usePanel } from './panelContext';
import { useAct, useWords } from './parts';
import { PlaceArt, PlaceFigure, SceneFigure } from './PlaceFigure';
import { PlaceBookmark, useNameClip } from './PlaceName';
import { PortalThumb } from './PortalThumb';

export interface PlaceProps {
  place: Place;
  open: boolean;
  onToggle: (id: string, button: HTMLElement) => void;
  /** Set on the list of one day: this place can be moved up and down in it. */
  ordered?: boolean;
  /** Shown first when the card opens: the button that settles a choice. */
  lead?: ReactNode;
  /** The filter of the list that the card is in, to find the same list on the way back. */
  mood?: string | null;
}

/** One visit. Closed: its names, how long it takes and where it stands. Open: what to do with it, then what to know. */
export function PlaceCard({ place, open, onToggle, ordered, lead, mood: filter = null }: PlaceProps) {
  const { t, locale, day } = useWords();
  const { plan, seen } = useJournal();
  const c = useContent();
  const id = useId();
  const w = wordsOf(place, locale);
  const named = (p: Place) => nameIn(p, locale);
  const city = guide.cityOf(place.id)!;
  const mood = guide.guide.moods.find((m) => m.id === place.moods[0]);
  const date = plan && dayOf(plan, place.id)?.date;
  const visited = seen(place.id);
  const head = place.partOf ? guide.place(place.partOf) : undefined;
  const other = guide.options(place.id).filter((x) => x !== place.id).map((x) => guide.place(x)!);
  return (
    <article className="jg-place" data-poi={place.id} data-open={open || undefined} data-seen={visited || undefined}>
      <div className="jg-place-head">
        <h3 className="jg-place-h">
          <button type="button" className="jg-place-btn" aria-expanded={open} aria-controls={id} onClick={(e) => onToggle(place.id, e.currentTarget)}>
            <PortalThumb
              pictures={gatesOf(place, c).map((x) => ({ src: fileUrl(x.file.thumbnailSrc), focus: x.focus }))}
              fallback={
                <span className="jg-place-ic">
                  <Icon of={moodIcon(mood?.icon)} />
                </span>
              }
            />
            <span className="jg-place-names">
              <span className="jg-place-zh" lang="zh-CN">
                {place.name['zh-CN']}
              </span>
              {locale !== 'zh-CN' && (
                <span className="jg-place-pt" lang={w.lang}>
                  {w.name}
                </span>
              )}
              <span className="jg-place-meta">
                <span lang={w.lang}>{w.duration}</span>
                {ordered ? <span>{t(`jg_pr_${place.priorityPt}`)}</span> : <span>{date ? day(date) : t(`jg_pr_${place.priorityPt}`)}</span>}
                {visited && !open && (
                  <span className="jg-seen">
                    <Icon of="check" size={16} /> {t('jg_visited')}
                  </span>
                )}
              </span>
            </span>
          </button>
        </h3>
        <PlaceBookmark place={place} />
        {open && <PlaceSeen place={place} />}
      </div>
      <div id={id} hidden={!open}>
        {open && (
          <div className="jg-place-in">
            {lead}
            {head && (
              <p className="small muted">
                {t('jg_partOf')} <span lang={locale}>{named(head)}</span>
              </p>
            )}
            {other.length > 0 && !lead && (
              <p className="small muted">
                {t('jg_either')} <span lang={locale}>{other.map(named).join(', ')}</span>
              </p>
            )}
            <PlaceBody place={place} city={city} plan={plan} ordered={ordered} filter={filter} />
            <button
              type="button"
              className="btn btn-quiet jg-place-close"
              onClick={(e) => {
                const title = e.currentTarget.closest('.jg-place')?.querySelector<HTMLElement>('.jg-place-btn');
                if (title) onToggle(place.id, title);
              }}
            >
              <Icon of="close" size={18} /> {t('jg_closePlace')}
              <span className="sr-only" lang="zh-CN">
                : {place.name['zh-CN']}
              </span>
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

/** "I was here": beside the name, and a decision of its own, which neither saves the place nor stamps the city. */
function PlaceSeen({ place }: { place: Place }) {
  const { t } = useWords();
  const { seen } = useJournal();
  const act = useAct();
  const visited = seen(place.id);
  return (
    <button type="button" className="mh-seen" aria-pressed={visited} onClick={() => void act(toggleVisit(place.id))}>
      <span className="mh-seen-ic" aria-hidden="true">
        {visited && <Icon of="check" size={20} />}
      </span>
      {t('jg_visited')}
    </button>
  );
}

/** What to look at, and the way to the words of the place in the dictionary. */
function PlaceWords({ place, observe, filter }: { place: Place; observe?: string; filter: string | null }) {
  const c = useContent();
  const { t, locale } = useWords();
  const { key } = useLocation();
  const day = useChosenDay();
  const view = forPlace(place.id, c.entries);
  const part = view && inName(place.name['zh-CN'], view.items);
  return (
    <>
      {(observe || part) && (
        <h4>
          <span className="mh-marker">{t('cultureObserve')}</span>
        </h4>
      )}
      {observe && <p lang={locale}>{withChinese(observe)}</p>}
      {part && <p className="mh-inname">{withChinese(t(place.id === HILL ? 'jg_inHill' : 'jg_inName', { zh: part }))}</p>}
      {!!view?.items.length && (
        <Link
          className="mh-words"
          to={view.toWords}
          state={fromPlace(place.id)}
          onClick={(e) => keepVisit({ at: key, poi: place.id, mood: filter, day, top: e.currentTarget.getBoundingClientRect().top })}
        >
          <Icon of="book" size={24} /> <span>{t('placeWords')}</span>
          <Icon of="next" size={20} />
        </Link>
      )}
    </>
  );
}

function PlaceBody({ place, city, plan, ordered, filter }: { place: Place; city: GuideCity; plan: Plan | null; ordered?: boolean; filter: string | null }) {
  const c = useContent();
  const { t, pick, locale } = useWords();
  const show = usePanel();
  const zh = place.name['zh-CN'];
  const clip = useNameClip(place);
  const w = wordsOf(place, locale);
  const row = useCollection(favorites).get(`poi:${place.id}`);
  const h = c.cityExt.get(city.cityId)?.highlights.find((x) => x.id === place.relatedHighlightId);
  const same = !!h && isSameSpot(place, h.title);
  const title = h ? pick(h.title) : '';
  const photo = photoOf(place, c);
  const scene = sceneOf(place, c);
  const [lost, setLost] = useState(false);
  const figure = photo && <PlaceFigure key={photo.id} place={place} photo={photo} />;
  const landscape = scene && !lost && <SceneFigure key={scene.id} scene={scene} onLost={() => setLost(true)} />;
  /** The landscape of the gate opens the card, and the photograph of the place comes after it. */
  const inGate = !!landscape && scene.gate;
  // The same picture is not shown twice on one card.
  const pictures = h?.mediaIds.filter((x) => x !== photo?.id) ?? [];
  const words = h?.entryIds.length ? h.entryIds : [city.cityId];
  return (
    <>
      <div className="mh-actions">
        <div className="acts">
          <button type="button" className="act act-main" onClick={() => show({ kind: 'card', zh })}>
            <Icon of="expand" size={20} /> {t('jg_showZh')}
          </button>
          <ListenButton refId={clip} label={zh} wide />
          <button type="button" className="act" onClick={() => show({ kind: 'map', search: { zh, area: city.searchArea, full: place.queryZh } })}>
            <Icon of="map" size={20} /> <span className="act-word">{t('jg_map')}</span>
          </button>
        </div>
      </div>
      <TourHint placeId={place.id} />
      {row && (
        <button type="button" className="link-btn jg-pin" aria-pressed={row.pinned} onClick={() => setPinned(row, !row.pinned)}>
          <Icon of={row.pinned ? PinOff : Pin} size={18} /> {t(row.pinned ? 'unpin' : 'pin')}
        </button>
      )}
      {plan && <PlaceDay place={place} plan={plan} ordered={ordered} />}
      {/* The picture of the closed card opens it. The other one comes with what to do there: at the ferry, that is the door to look for. */}
      {inGate ? landscape : (figure ?? <PlaceArt src={cityArt(c, city.cityId)} />)}
      <PlaceWords place={place} observe={h && same ? pick(h.observe) : undefined} filter={filter} />
      <h4>
        <span className="mh-marker">{t('jg_do')}</span>
      </h4>
      <p lang={w.lang}>{w.visit}</p>
      {!inGate ? (
        landscape
      ) : figure && scene.fold ? (
        <details className="jg-more mh-otherview">
          <summary>{t('jg_otherView')}</summary>
          {figure}
        </details>
      ) : (
        figure
      )}
      <div className="jg-tips">
        <h4>
          <span className="mh-marker">{t('jg_tips')}</span>
        </h4>
        <p lang={w.lang}>{w.tip}</p>
        <p className="small muted">{t('jg_checkBefore')}</p>
      </div>
      <h4>
        <span className="mh-marker">{h ? t('jg_words', { title }) : t('jg_cityName')}</span>
      </h4>
      <LexemeList ids={words} ret={`city:${city.cityId}`} label={h ? t('jg_words', { title }) : t('jg_cityName')} />
      <h4>
        <span className="mh-marker">{t('jg_story')}</span>
      </h4>
      <p lang={w.lang}>{w.context}</p>
      {h && (
        <details className="jg-more">
          <summary>{same ? t('jg_aboutSpot') : t('jg_aboutArea', { title })}</summary>
          <MediaVisuals ids={pictures} fallback={cityArt(c, city.cityId)} />
          {!same && pictures.length > 0 && <p className="small muted">{t('jg_photoNear', { title })}</p>}
          <p lang={locale}>{pick(h.body)}</p>
          {!same && <p lang={locale}>{pick(h.observe)}</p>}
          <MediaCredits ids={pictures} />
          <SourceList ids={h.sourceIds} />
        </details>
      )}
      <details className="jg-more">
        <summary>{t('jg_sources')}</summary>
        <ul className="jg-sources">
          {[...new Set(place.sourceUrls)].map((url) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noopener noreferrer">
                {new URL(url).hostname.replace(/^www\./, '')} <Icon of={ExternalLink} size={16} />
              </a>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

/** Where the place stands in the calendar. The usual change is in sight; the others are one tap further. */
function PlaceDay({ place, plan, ordered }: { place: Place; plan: Plan; ordered?: boolean }) {
  const { t, day } = useWords();
  const show = usePanel();
  const act = useAct();
  const date = dayOf(plan, place.id)?.date;
  const step = !!place.partOf;
  const blocks = date ? dayView(plan, guide, date) : null;
  const mine = blocks && [blocks.commitments, blocks.optional].find((list) => list.some((b) => b.ids.includes(place.id)));
  const at = mine?.findIndex((b) => b.ids.includes(place.id)) ?? 0;
  const run = (close: () => void, work: () => Promise<unknown>) => () => {
    close();
    void work();
  };
  return (
    <div className="jg-inplan">
      <button type="button" className="jg-inplan-day" onClick={() => show({ kind: 'day', id: place.id })}>
        <Icon of="calendar" size={18} />
        <span>
          {date && <span className="sr-only">{t('jg_inPlan')}: </span>}
          {date ? day(date) : t('jg_notPlanned')}
        </span>
        <b>{t(date ? 'jg_changeDay' : 'jg_putOnDay')}</b>
      </button>
      {date && (
        <ItemMenu label={place.name['zh-CN']}>
          {(close) => (
            <>
              {ordered && !step && at > 0 && (
                <button type="button" onClick={run(close, () => act(editPlan((p) => shift(p, guide, place.id, -1))))}>
                  <Icon of={ArrowUp} size={20} /> {t('jg_earlier')}
                </button>
              )}
              {ordered && !step && at < (mine?.length ?? 0) - 1 && (
                <button type="button" onClick={run(close, () => act(editPlan((p) => shift(p, guide, place.id, 1))))}>
                  <Icon of={ArrowDown} size={20} /> {t('jg_later')}
                </button>
              )}
              <button type="button" onClick={run(close, () => act(editPlan((p) => takeOut(p, guide, place.id)), t('jg_removed')))}>
                <Icon of={CircleMinus} size={20} /> {t(step ? 'jg_skip' : 'jg_takeOut')}
              </button>
            </>
          )}
        </ItemMenu>
      )}
    </div>
  );
}
