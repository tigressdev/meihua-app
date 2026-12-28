import { Undo2 } from 'lucide-react';
import { useId, type MouseEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Voice, type Loudness } from '../audio/Voice';
import { Icon } from '../components/Icon';
import { LexemeList, type Lexeme } from '../components/InlineLexeme';
import { Zh } from '../components/Zh';
import { useContent } from '../content/ContentProvider';
import { guide } from '../journeyGuide/data';
import { PickFace, PlaceBookmark, useNameClip } from '../journeyGuide/ui/PlaceName';
import { useWords } from '../journeyGuide/ui/parts';
import { nameIn, wordsOf } from '../journeyGuide/words';
import { artUrl } from '../meihuaUX/integration';
import { useOrderedStops } from '../state/stops';
import { cameFrom } from './visit';
import waves from './waves.json';
import { HILL, wordsPath, type PlaceView } from './words';

const loudness = waves as unknown as Readonly<Record<string, Loudness>>;

interface Props {
  poi: string;
  view: PlaceView;
  /** The filters of the dictionary, and the words that they leave. */
  filters: ReactNode;
  items: Lexeme[];
  /** Leaves the place and stays in the dictionary. */
  onAll: () => void;
}

/**
 * The dictionary open at one place of the journey: which place, its name and its sound, the words to meet there and
 * the way back to it.
 */
export default function PlaceFile({ poi, view, filters, items, onAll }: Props) {
  const c = useContent();
  const { t, locale } = useWords();
  const { state } = useLocation();
  const navigate = useNavigate();
  const title = useId();
  const place = guide.place(poi)!;
  const w = wordsOf(place, locale);
  const clip = useNameClip(place);
  const zh = place.name['zh-CN'];
  // The hill has the plum tree on the mountain; any other place, the drawing of its city.
  const art = artUrl(c, poi === HILL ? 'music' : c.journey.find((s) => s.city === view.meta.cityId)?.art);
  /** From its card, the way back is the browser's own, and finds the card as it was. Otherwise the card takes the place of this page. */
  const back = (e: MouseEvent) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !cameFrom(state, poi)) return;
    e.preventDefault();
    navigate(-1);
  };
  const foot = (turn: ReactNode) => (
    <>
      <Link className="mh-file-back" to={view.toPlace} replace onClick={back}>
        <Icon of={Undo2} size={22} /> {t(poi === HILL ? 'backHill' : 'backPlace')}
      </Link>
      <div className="mh-file-more">
        {turn}
        <button type="button" className="text-btn" onClick={onAll}>
          <Icon of="folders" size={18} /> {t('allWords')}
        </button>
      </div>
    </>
  );
  return (
    <>
      <header className="mh-file-head">
        <h1 lang={locale}>{t('cardFile')}</h1>
        <PlacePick poi={poi} cityId={view.meta.cityId} />
      </header>
      {filters}
      <section className="mh-file" aria-labelledby={title}>
        <div className="mh-file-name">
          <h2 id={title} data-long={zh.length > 8 || undefined}>
            <Zh>{zh}</Zh>
          </h2>
          {locale !== 'zh-CN' && <p lang={w.lang}>{w.name}</p>}
          <PlaceBookmark place={place} />
        </div>
        <Voice key={clip} refId={clip} label={zh} loudness={loudness[clip]} />
        {items.length ? (
          <LexemeList told study items={items} label={t('placeWords')} ret={`poi:${poi}`} foot={foot} />
        ) : (
          <>
            <p>{t('noResults')}</p>
            {foot(null)}
          </>
        )}
      </section>
      {art && <img className="mh-file-art" src={art} alt="" loading="lazy" decoding="async" onError={(e) => (e.currentTarget.hidden = true)} />}
    </>
  );
}

/** Any other place, city by city. It takes the place of this one: the way back stays one step long. */
function PlacePick({ poi, cityId }: { poi: string; cityId: string }) {
  const c = useContent();
  const { t, pick, locale } = useWords();
  const navigate = useNavigate();
  const stops = useOrderedStops();
  const nameOf = (id: string) => c.entries.get(id)!;
  return (
    <label className="jg-pick">
      <span className="sr-only">{t('filePlace')}</span>
      <PickFace city={nameOf(cityId)} />
      <select value={poi} onChange={(e) => navigate(wordsPath(e.target.value), { replace: true })}>
        {stops.map((s) => (
          <optgroup key={s.city} label={[nameOf(s.city).text['zh-CN'], locale !== 'zh-CN' && pick(nameOf(s.city).text)].filter(Boolean).join(' · ')}>
            {guide.city(s.city)?.places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name['zh-CN']}
                {locale !== 'zh-CN' && ` · ${nameIn(p, locale)}`}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}
