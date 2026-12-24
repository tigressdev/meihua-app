import { Link, useSearchParams } from 'react-router-dom';
import { LexemeList } from '../components/InlineLexeme';
import { useLocale } from '../i18n/locale';
import type { PracticeContext } from '../learning/generators';
import { firstAnswerAt } from '../learning/persistence/record';
import { summarise } from '../learning/sessions/session';
import type { SavedSession } from '../learning/types';
import { learningState, useCollection } from '../persistence/collection';
import { useWishName } from './Hub';
import { whenKey } from './when';

/** Page of what was practised, so that the reader can go back to it. */
const PLACE: Record<string, (id: string) => string> = {
  entry: (id) => `/e/${id}`,
  radical: (id) => `/radical/${id}`,
  city: (id) => `/journey/${id}`,
  scene: (id) => `/travel/${id}`,
};

/** What happened, in plain words. No points, no streaks: what was right, what comes back, and when. */
export function Result({ x, session, onAgain, onOther }: { x: PracticeContext; session: SavedSession; onAgain: () => void; onOther: () => void }) {
  const { t, locale } = useLocale();
  const [params] = useSearchParams();
  const name = useWishName(x);
  const states = useCollection(learningState);
  const s = summarise(session, states, firstAnswerAt);
  const when = s.nextReviewAt === null ? null : whenKey(s.nextReviewAt);
  const { mode, id } = session.plan;
  const place = id && PLACE[mode]?.(id);
  const ret = params.get('ret');
  return (
    <div className="px-result">
      <h1 data-focus tabIndex={-1}>
        {t('px_done')}
      </h1>
      <p className="lead">{s.answers ? t(s.practised.length === 1 ? 'px_doneLeadOne' : 'px_doneLead', { n: s.practised.length, ok: s.independent, all: s.answers }) : t('px_doneEmpty')}</p>
      <Items title={t('px_toReview')} ids={s.toReview} ret={session.id} />
      <Items title={t('px_discovered')} ids={s.discovered.filter((e) => !s.toReview.includes(e))} ret={session.id} />
      {when && (
        <p className="px-when">
          <strong>{t('px_nextReview')}:</strong> {t(when.key, when.date ? { date: when.date.toLocaleDateString(locale, { day: 'numeric', month: 'long' }) } : undefined)}
        </p>
      )}
      <div className="px-actions">
        <button type="button" className="btn btn-primary" onClick={onAgain}>
          {t('px_again')}
        </button>
        <button type="button" className="btn" onClick={onOther}>
          {t('px_other')}
        </button>
        {place && (
          <Link className="btn btn-quiet" to={ret ? `${place}?ret=${encodeURIComponent(ret)}` : place}>
            ← <span>{t('px_backTo')} {name({ mode, id })}</span>
          </Link>
        )}
      </div>
    </div>
  );
}

/** Only here, after the last answer, are the words of a practice open to consultation. */
function Items({ title, ids, ret }: { title: string; ids: string[]; ret: string }) {
  if (!ids.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <LexemeList ids={ids} label={title} ret={`practice:${ret}`} study />
    </section>
  );
}
