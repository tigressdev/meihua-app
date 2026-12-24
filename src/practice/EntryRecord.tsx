import { useLocale } from '../i18n/locale';
import { masteryOf } from '../learning/mastery';
import { learningState, useCollection } from '../persistence/collection';
import { whenKey } from './when';

/** What the plan knows about one entry, skill by skill. Only there once something was answered. */
export function EntryRecord({ id }: { id: string }) {
  const { t, locale } = useLocale();
  const now = Date.now();
  const mine = [...useCollection(learningState).values()].filter((s) => s.entityId === id);
  if (!mine.length) return null;
  return (
    <details className="px-record">
      <summary>{t('px_history')}</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('px_skill')}</th>
            <th scope="col">{t('px_state')}</th>
            <th scope="col">{t('px_score')}</th>
            <th scope="col">{t('px_nextReview')}</th>
          </tr>
        </thead>
        <tbody>
          {mine.map((s) => {
            const when = s.dueAt === null ? null : whenKey(s.dueAt, now);
            return (
              <tr key={s.key}>
                <th scope="row">{t(`skill_${s.skill}`)}</th>
                <td>{t(`mastery_${masteryOf(s, true, now)}`)}</td>
                <td>
                  {s.correct}/{s.attempts}
                </td>
                <td>{when ? t(when.key, when.date ? { date: when.date.toLocaleDateString(locale, { day: 'numeric', month: 'short' }) } : undefined) : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </details>
  );
}
