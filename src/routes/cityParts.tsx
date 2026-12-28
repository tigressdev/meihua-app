import { Signpost, Stamp } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { LexemeList } from '../components/InlineLexeme';
import { PassportStamp } from '../components/PassportStamp';
import { MediaCredits, SourceList } from '../components/Refs';
import { say } from '../components/Toaster';
import { Zh } from '../components/Zh';
import { useContent, useSoft } from '../content/ContentProvider';
import type { JourneyStop } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { dayLabel } from '../journeyGuide/core/chinaTime';
import { passportState } from '../meihuaJourney/passport';
import { MediaVisuals, cityArt } from '../meihuaUX/integration';
import { SaveButton } from '../pocket/SaveButton';
import { PracticeLink } from '../practice/PracticeLink';
import { SituationLinks } from '../scenes/SituationLinks';
import { currentProgress, updateProgress, useProgress, withStamp } from '../state/progress';

/** What to read about a city: its introduction, sights, words, scenes and topics. `ways` adds the ways on to practice and to travel mode. */
export function CityReading({ stop, ways = false }: { stop: JourneyStop; ways?: boolean }) {
  const id = stop.city;
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const more = useSoft('SITUATIONS');
  const ext = c.cityExt.get(id);
  const topicKeys = [...new Set([...(ext?.cultureKeys ?? []), ...c.culture.filter((x) => x.links.includes(id)).map((x) => x.key)])];
  const topics = topicKeys.map((k) => c.culture.find((x) => x.key === k)).filter((x) => !!x);
  const scenes = (ext?.sceneIds ?? []).map((sid) => c.scenes.find((x) => x.id === sid)).filter((x) => !!x);
  const situations = more ? c.situations.filter((x) => x.cityIds.includes(id)) : [];
  return (
    <>
      {ext && (
        <p className="lead" lang={locale}>
          {pick(ext.intro)}
        </p>
      )}
      {ext && ext.highlights.length > 0 && (
        <section aria-labelledby="hl">
          <h2 id="hl">{t('cityHighlights')}</h2>
          {ext.highlights.map((h) => (
            <article key={h.id} className="highlight" aria-labelledby={`hl-${h.id}`}>
              <div className="highlight-head">
                <h3 id={`hl-${h.id}`}>
                  <Zh>{h.title['zh-CN']}</Zh>
                  {locale !== 'zh-CN' && (
                    <span className="h-sub" lang={locale}>
                      {' '}
                      · {pick(h.title)}
                    </span>
                  )}
                </h3>
                <SaveButton id={`landmark:${h.id}`} label={h.title['zh-CN']} />
              </div>
              <MediaVisuals ids={h.mediaIds} fallback={cityArt(c, id)} />
              <p lang={locale}>{pick(h.body)}</p>
              <p className="observe" lang={locale}>
                <strong>{t('cultureObserve')}:</strong> {pick(h.observe)}
              </p>
              <LexemeList ids={h.entryIds} ret={`city:${id}`} label={`${t('cityWords')}: ${h.title['zh-CN']}`} />
              <MediaCredits ids={h.mediaIds} />
              <SourceList ids={h.sourceIds} />
            </article>
          ))}
        </section>
      )}
      <section aria-labelledby="here">
        <h2 id="here">{t('cityWords')}</h2>
        <LexemeList ids={stop.links} ret={`city:${id}`} study />
        {ways && <PracticeLink mode="city" id={id} />}
      </section>
      {scenes.length > 0 && (
        <section aria-labelledby="useful">
          <h2 id="useful">{t('cityUseful')}</h2>
          <ul className="chips">
            {scenes.map((sc) => (
              <li key={sc.id}>
                <Link className="entry-link" to={`/travel/${sc.id}?city=${id}`}>
                  <Zh className="entry-link-zh">{sc.title['zh-CN']}</Zh>
                  {locale !== 'zh-CN' && (
                    <span className="entry-link-gloss" lang={locale}>
                      {pick(sc.title)}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          {more && situations.length > 0 && (
            <>
              <h3>{t('sc_situations')}</h3>
              <SituationLinks list={situations} city={id} />
            </>
          )}
          {ways && (
            <Link className="btn btn-small" to={`/travel?city=${id}`}>
              <Signpost size={20} strokeWidth={1.7} aria-hidden="true" /> {t('travel')}
            </Link>
          )}
        </section>
      )}
      {topics.length > 0 && (
        <section aria-labelledby="ctopics">
          <h2 id="ctopics">{t('relatedTopics')}</h2>
          <ul className="chips">
            {topics.map((x) => (
              <li key={x.key}>
                <Link className="btn" to={`/culture/${x.key}`} lang={locale}>
                  {pick(x.title)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** The stamp of a city: only ever pressed by the reader. */
export function StampControl({ stop }: { stop: JourneyStop }) {
  const { t, locale } = useLocale();
  const progress = useProgress();
  const stamped = progress.stamps.includes(stop.city);
  const day = progress.stampedOn?.[stop.city];
  const { bonus } = passportState(new Set(progress.stamps));
  // Pressed just now, on this page: only then does the stamp come down on the paper, and the award with the last one.
  const [pressed, setPressed] = useState<{ city: string; award: boolean }>();
  const fresh = stamped && pressed?.city === stop.city;
  const award = fresh && bonus && pressed.award;
  const press = () => {
    updateProgress((q) => withStamp(q, stop.city, !stamped));
    setPressed(stamped ? undefined : { city: stop.city, award: !bonus && passportState(new Set(currentProgress().stamps)).bonus });
    // Taking a stamp back would lose its day: it can be put back as it was.
    if (stamped) say(t('tripNotVisited'), { label: t('undo'), run: () => updateProgress((q) => withStamp(q, stop.city, true, day)) });
  };
  return (
    <>
      <div className="stamp-set">
        <PassportStamp key={stop.city} text={stop.stamp} city={stop.city} day={day} faded={!stamped} fresh={fresh} />
        <div className="stamp-words">
          <p className="stamp-state">
            {stamped ? t('tripStamped') : t('tripNotVisited')}
            {stamped && day && `, ${dayLabel(day, locale, { day: 'numeric', month: 'long', year: 'numeric' })}`}
          </p>
          <button type="button" className={`btn ${stamped ? '' : 'btn-primary'}`} onClick={press}>
            <Stamp size={24} strokeWidth={1.7} aria-hidden="true" /> {stamped ? t('tripUnstamp') : t('tripStamp')}
          </button>
        </div>
      </div>
      {award && <StampAward earned fresh />}
      <p role="status" className="sr-only">
        {stamped ? t('tripStamped') : ''}
        {award && `. ${t('stampAward')}. ${t('stampAll')}`}
      </p>
    </>
  );
}

/** The award for the eleven cities. It is worked out from their stamps: it adds no stop, and no stamp to the count. */
export function StampAward({ earned, fresh, as: Heading = 'h3' }: { earned: boolean; fresh?: boolean; as?: 'h2' | 'h3' }) {
  const { t } = useLocale();
  return (
    <section className="stamp-award" data-earned={earned} aria-labelledby="award-h">
      <PassportStamp text="梅花" city={null} faded={!earned} fresh={fresh} />
      <div>
        <Heading id="award-h">
          <Icon of="plum" /> {t('stampAward')}
        </Heading>
        <p>{t(earned ? 'stampAll' : 'stampHint')}</p>
      </div>
    </section>
  );
}

/** The stops before and after this one, in the reader's own order. */
export function CitySteps({ prev, next }: { prev?: JourneyStop; next?: JourneyStop }) {
  const { t } = useLocale();
  return (
    <nav className="stepper-buttons" aria-label={t('trip')}>
      {prev && (
        <Link className="btn" to={`/journey/${prev.city}`} rel="prev">
          ← <Zh>{prev.stamp}</Zh>
        </Link>
      )}
      {next && (
        <Link className="btn btn-primary" to={`/journey/${next.city}`} rel="next">
          <Zh>{next.stamp}</Zh> →
        </Link>
      )}
    </nav>
  );
}
