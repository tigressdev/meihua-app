import { Link } from 'react-router-dom';
import type { Situation } from '../content/schemas';
import { useLocale } from '../i18n/locale';

/** The way from a city or a search to study situations: each opens its scene with those phrases in
 * view, at the one named in `at` (by situation) when the search found it there. */
export function SituationLinks({ list, city, at }: { list: Situation[]; city: string | null; at?: ReadonlyMap<string, string> }) {
  const { t, pick, locale } = useLocale();
  if (!list.length) return null;
  return (
    <ul className="situations" aria-label={t('sc_situations')}>
      {list.map((s) => (
        <li key={s.id}>
          <Link to={`/travel/${s.sceneId}?${city ? `city=${city}&` : ''}s=${s.id}${at?.has(s.id) ? `&p=${at.get(s.id)}` : ''}`} lang={locale}>
            {pick(s.title)}
          </Link>
        </li>
      ))}
    </ul>
  );
}
