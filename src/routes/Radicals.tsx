import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { PracticeLink } from '../practice/PracticeLink';
import { Zh } from '../components/Zh';
import { GlyphList } from '../components/GlyphList';
import { LexemeList, StudySwitch, type Lexeme } from '../components/InlineLexeme';
import { ReturnBar } from '../components/ReturnBar';

const number = (r: Lexeme) => <span className="glyph-n">{Number(r.id.slice(1))}</span>;

/** 214 Kangxi index keys grouped by stroke count. Reference glyphs stay visible as supplied. */
export function Radicals() {
  const c = useContent();
  const { t } = useLocale();
  const [full, setFull] = useState(false);
  const groups = new Map<number, typeof c.radicalList>();
  for (const r of c.radicalList) groups.set(r.strokes, [...(groups.get(r.strokes) ?? []), r]);
  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('radicals')}</h1>
        <StudySwitch on={full} onChange={setFull} />
      </div>
      <p className="muted">{t(full ? 'lx_studyHint' : 'kangxiNote')}</p>
      {[...groups].map(([n, list]) => (
        <section key={n} aria-labelledby={`rs-${n}`}>
          <h2 id={`rs-${n}`}>
            {n} {t('strokes')}
          </h2>
          <LexemeList items={list} grid study={full ? 'on' : 'off'} mark={number} />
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
      <nav className="return-bar" aria-label={t('back')}>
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
          {lessons.length > 0 && <PracticeLink mode="radical" id={r.id} />}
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
          <LexemeList items={lessons} study />
        ) : (
          <p className="muted">{t('noResults')}</p>
        )}
      </section>
      {componentKeys.map((k) => (
        <section key={k} aria-labelledby={`comp-${k}`}>
          <h2 id={`comp-${k}`}>
            {t('asComponent')}: <Zh>{k}</Zh>
          </h2>
          <GlyphList glyphs={c.graph.components[k]!} />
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
