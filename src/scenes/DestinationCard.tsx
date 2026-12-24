import { Link } from 'react-router-dom';
import { ListenButton } from '../audio/ListenButton';
import { Icon } from '../components/Icon';
import { Zh } from '../components/Zh';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { artUrl } from '../meihuaUX/integration';
import { useHere } from '../pocket/here';
import { useProgress } from '../state/progress';
import { useOrderedStops } from '../state/stops';

/**
 * The destination at the top of the itinerary on a phone: the city chosen in "Estou em…", otherwise the first
 * one without a stamp. With every stop stamped and no city chosen there is nothing to announce, so no card.
 */
export function DestinationCard() {
  const c = useContent();
  const { t, pick, locale, readingHelp } = useLocale();
  const here = useHere();
  const { stamps } = useProgress();
  const stops = useOrderedStops();
  const at = stops.find((s) => s.city === here);
  const stop = at ?? stops.find((s) => !stamps.includes(s.city));
  const city = stop && c.entries.get(stop.city);
  if (!stop || !city) return null;
  const zh = city.text['zh-CN'];
  const src = artUrl(c, stop.art);
  return (
    <section className="dest" aria-labelledby="dest-h">
      {src && <img className="dest-art" src={src} alt="" decoding="async" />}
      <div className="dest-in">
        <p className="dest-where">
          <Icon of="pin" size={16} /> {t(at ? 'iAmIn' : 'tripNext')}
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
        <div className="acts">
          <Link className="act act-main" to={`/journey/${city.id}`}>
            <Icon of="map" size={19} /> {t('glossOpenStop')}
          </Link>
          <Link className="act" to={`/travel?city=${city.id}`}>
            <Icon of="list" size={19} /> {t('travel')}
          </Link>
        </div>
      </div>
    </section>
  );
}
