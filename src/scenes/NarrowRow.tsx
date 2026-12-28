import { Zh } from '../components/Zh';
import type { Situation } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import type { useNarrow } from './useNarrow';

/** What the useful phrases are narrowed to, and the way back to all of them. */
export function NarrowRow({ n, situations }: { n: ReturnType<typeof useNarrow>; situations: Situation[] }) {
  const { t, pick, locale } = useLocale();
  if (!situations.length && !n.signed) return null;
  return (
    <ul className="narrow" aria-label={t('filter')}>
      <li>
        <button type="button" aria-pressed={!n.narrowed} onClick={() => n.narrow(null)}>
          {t('sc_allPhrases')}
        </button>
      </li>
      {n.signed && (
        <li>
          <button type="button" aria-pressed onClick={() => n.narrow(null)}>
            <Zh>{n.signed.text['zh-CN']}</Zh>
          </button>
        </li>
      )}
      {situations.map((s) => (
        <li key={s.id}>
          <button type="button" aria-pressed={n.only === s.id} onClick={() => n.narrow(n.only === s.id ? null : s.id)} lang={locale}>
            {pick(s.title)}
          </button>
        </li>
      ))}
    </ul>
  );
}
