import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { Zh } from '../components/Zh';

/** The 350 lesson characters, kept apart from other glyphs met inside words and phrases. No prerequisites. */
export function HanziLab() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const [showAll, setShowAll] = useState(false);
  const others = showAll ? c.otherGlyphs : c.otherGlyphs.slice(0, 120);
  return (
    <div className="page">
      <h1>{t('hanziLab')}</h1>
      <section aria-labelledby="lessons">
        <h2 id="lessons">{t('lessons')}</h2>
        <ol className="glyph-grid">
          {c.characters.map((ch, i) => (
            <li key={ch.id}>
              <Link to={`/e/${ch.id}`} className="glyph-cell">
                <span className="glyph-n" aria-hidden="true">
                  {i + 1}
                </span>
                <Zh className="glyph-cell-zh">{ch.text['zh-CN']}</Zh>
                {locale !== 'zh-CN' && (
                  <span className="glyph-cell-gloss" lang={locale}>
                    {pick(ch.text)}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="others">
        <h2 id="others">{t('otherGlyphs')}</h2>
        <p className="muted">
          {t('otherGlyphsNote')} ({c.otherGlyphs.length})
        </p>
        <ul className="glyph-grid glyph-grid-plain">
          {others.map(({ glyph, count }) => (
            <li key={glyph}>
              <Link to={`/g/${encodeURIComponent(glyph)}`} className="glyph-cell glyph-cell-other">
                <Zh className="glyph-cell-zh">{glyph}</Zh>
                <span className="glyph-cell-gloss muted">×{count}</span>
              </Link>
            </li>
          ))}
        </ul>
        {!showAll && c.otherGlyphs.length > others.length && (
          <button type="button" className="btn" onClick={() => setShowAll(true)}>
            {t('more')}
          </button>
        )}
      </section>
    </div>
  );
}
