import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { occurrencesOf } from '../content/store';
import { useLocale } from '../i18n/locale';
import { ReturnBar } from '../components/ReturnBar';
import { Zh } from '../components/Zh';
import { Occurrences } from './EntryPage';
import { useCarry } from '../components/EntryLink';

/** A glyph or component. Lessons redirect to their card; others show occurrences, never a broken link. */
export function GlyphPage() {
  const { glyph = '' } = useParams();
  const [params] = useSearchParams();
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const carry = useCarry();
  const entry = c.byGlyph.get(glyph);
  if (entry) {
    const q = params.toString();
    return <Navigate to={`/e/${entry.id}${q ? `?${q}` : ''}`} replace />;
  }
  const radical = c.radicalList.find((r) => r.text['zh-CN'] === glyph || r.forms.includes(glyph));
  const partOf = c.graph.components[glyph] ?? [];
  const occ = occurrencesOf(c, glyph);
  return (
    <article className="page entry">
      <ReturnBar />
      <header className="entry-head">
        <h1 className="entry-title">
          <Zh className="hanzi-xl">{glyph}</Zh>
        </h1>
        {radical && (
          <p>
            {t('radicals')}:{' '}
            <Link to={`/radical/${radical.id}`}>
              <Zh className="hanzi-sm">{radical.text['zh-CN']}</Zh> <span className="muted">{radical.id}</span>
            </Link>
            {locale !== 'zh-CN' && <span lang={locale}> · {pick(radical.text)}</span>}
          </p>
        )}
      </header>
      {partOf.length > 0 && (
        <section aria-labelledby="partof">
          <h2 id="partof">{t('components')}</h2>
          <ul className="chips">
            {partOf.map((p) => (
              <li key={p}>
                <Link className="glyph-link" to={carry(`/g/${encodeURIComponent(p)}`)}>
                  <Zh className="glyph-link-zh">{p}</Zh>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {occ.length ? <Occurrences list={occ} /> : !partOf.length && <p>{t('noResults')}</p>}
    </article>
  );
}
