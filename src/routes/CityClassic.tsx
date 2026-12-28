import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AudioButton } from '../audio/AudioButton';
import { ListenButton } from '../audio/ListenButton';
import { ArtSlot } from '../components/ArtSlot';
import { Reading } from '../components/Reading';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { SaveButton } from '../pocket/SaveButton';
import { noteBookmark } from '../pocket/saved';
import { PracticeLink } from '../practice/PracticeLink';
import { useOrderedStops } from '../state/stops';
import { usePhone } from '../state/usePhone';
import { CityReading, CitySteps, StampControl } from './cityParts';

/** The city's page without the travel guide: what a build with VITE_JOURNEY_GUIDE=off shows. */
export function City() {
  const { id = '' } = useParams();
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const phone = usePhone();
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
  const idx = stops.indexOf(stop);
  const title = (
    <>
      <h1>
        <Reading zh={city.text['zh-CN']} guide={city.guide} tones={city.tone} size="xl" />
      </h1>
      <span className="title-actions">
        {phone ? <ListenButton refId={city.id} label={city.text['zh-CN']} /> : <AudioButton refId={city.id} label={city.text['zh-CN']} withSpeed />}
        <SaveButton id={`city:${id}`} label={city.text['zh-CN']} />
        <PracticeLink mode="city" id={id} />
      </span>
      {locale !== 'zh-CN' && (
        <p className="gloss" lang={locale}>
          {pick(city.text)}
        </p>
      )}
    </>
  );
  return (
    <article className="page city">
      <nav className="return-bar" aria-label={t('back')}>
        <Link to="/journey" className="btn btn-return">
          ← {t('trip')}
        </Link>
      </nav>
      <p className="eyebrow">
        {t('stop')} {idx + 1} {t('of')} {stops.length}
      </p>
      {c.artApproved.has(stop.art) ? (
        <header className="city-hero">
          <ArtSlot id={stop.art} className="city-hero-art" />
          <div className="city-hero-title">{title}</div>
        </header>
      ) : (
        <>
          {title}
          <ArtSlot id={stop.art} className="city-art" />
        </>
      )}
      <CityReading stop={stop} />
      <section className="stamp-box" aria-labelledby="stamp-h">
        <h2 id="stamp-h">{t('passport')}</h2>
        <p className="muted small" lang={locale}>
          {pick(c.nav.passport.description)}
        </p>
        <StampControl stop={stop} />
      </section>
      <CitySteps prev={stops[idx - 1]} next={stops[idx + 1]} />
    </article>
  );
}
