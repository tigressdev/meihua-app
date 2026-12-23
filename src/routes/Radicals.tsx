import { Link, useParams } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { Zh } from '../components/Zh';
import { EntryLink } from '../components/EntryLink';
import { ReturnBar } from '../components/ReturnBar';

/** 214 Kangxi index keys grouped by stroke count. Reference glyphs stay visible as supplied. */
export function Radicals() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const groups = new Map<number, typeof c.radicalList>();
  for (const r of c.radicalList) groups.set(r.strokes, [...(groups.get(r.strokes) ?? []), r]);
  return (
    <div className="page">
      <h1>{t('radicals')}</h1>
      <p className="muted">{t('kangxiNote')}</p>
      {[...groups].map(([n, list]) => (
        <section key={n} aria-labelledby={`rs-${n}`}>
          <h2 id={`rs-${n}`}>
            {n} {t('strokes')}
          </h2>
          <ul className="glyph-grid">
            {list.map((r) => (
              <li key={r.id}>
                <Link to={`/radical/${r.id}`} className={`glyph-cell ${c.lessonsByRadical.has(r.id) ? '' : 'glyph-cell-quiet'}`}>
                  <span className="glyph-n">{r.n}</span>
                  <Zh className="glyph-cell-zh">{r.text['zh-CN']}</Zh>
                  {locale !== 'zh-CN' && (
                    <span className="glyph-cell-gloss" lang={locale}>
                      {pick(r.text)}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function RadicalPage() {
  const { id = '' } = useParams();
  const c = useContent();
  const { t, pick, locale, readingHelp } = useLocale();
  const r = c.radicals.get(id);
  if (!r)
    return (
      <div className="page">
        <p role="alert">{t('notFound')}</p>
        <Link to="/radicals">{t('radicals')}</Link>
      </div>
    );
  const lessons = c.lessonsByRadical.get(r.id) ?? [];
  const shapes = [r.text['zh-CN'], ...r.forms];
  const componentKeys = shapes.filter((s) => c.graph.components[s]);
  const prev = c.radicalList[r.n - 2];
  const next = c.radicalList[r.n];
  return (
    <article className="page entry">
      <ReturnBar />
      <nav className="return-bar">
        <Link to="/radicals" className="btn btn-return">
          ← {t('radicals')}
        </Link>
      </nav>
      <header className="entry-head">
        <h1 className="entry-title">
          <Zh className="hanzi-xl">{r.text['zh-CN']}</Zh>
        </h1>
        <div className="entry-meta">
          <p className="eyebrow">
            {r.id} · {r.strokes} {t('strokes')}
          </p>
          {locale !== 'zh-CN' && (
            <p className="gloss" lang={locale}>
              {pick(r.text)}
            </p>
          )}
          {readingHelp !== 'none' && (
            <p className="muted small">
              <span lang={readingHelp}>{r.guide[readingHelp]}</span> · {t('radicalReading')}
            </p>
          )}
        </div>
      </header>
      {r.forms.length > 0 && (
        <section aria-labelledby="forms">
          <h2 id="forms">{t('variants')}</h2>
          <ul className="chips">
            {r.forms.map((f) => (
              <li key={f}>
                <Link className="glyph-link" to={`/g/${encodeURIComponent(f)}`}>
                  <Zh className="glyph-link-zh">{f}</Zh>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section aria-labelledby="indexed">
        <h2 id="indexed">{t('indexedHere')}</h2>
        {lessons.length ? (
          <ul className="chips">
            {lessons.map((e) => (
              <li key={e.id}>
                <EntryLink entry={e} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{t('noResults')}</p>
        )}
      </section>
      {componentKeys.map((k) => (
        <section key={k} aria-labelledby={`comp-${k}`}>
          <h2 id={`comp-${k}`}>
            {t('asComponent')}: <Zh>{k}</Zh>
          </h2>
          <ul className="chips">
            {c.graph.components[k]!.map((g) => (
              <li key={g}>
                <Link className="glyph-link" to={`/g/${encodeURIComponent(g)}`}>
                  <Zh className="glyph-link-zh">{g}</Zh>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <nav className="stepper-buttons" aria-label={t('radicals')}>
        {prev && (
          <Link className="btn" to={`/radical/${prev.id}`} rel="prev">
            ← <Zh>{prev.text['zh-CN']}</Zh>
          </Link>
        )}
        {next && (
          <Link className="btn btn-primary" to={`/radical/${next.id}`} rel="next">
            <Zh>{next.text['zh-CN']}</Zh> →
          </Link>
        )}
      </nav>
    </article>
  );
}
