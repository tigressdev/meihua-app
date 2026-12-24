import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { LexemeList, StudySwitch } from '../components/InlineLexeme';
import { Zh } from '../components/Zh';

/** The 350 lesson characters, kept apart from other glyphs met inside words and phrases. No prerequisites. */
export function HanziLab() {
  const c = useContent();
  const { t } = useLocale();
  const [full, setFull] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const others = showAll ? c.otherGlyphs : c.otherGlyphs.slice(0, 120);
  return (
    <div className="page">
      <div className="page-head">
        <h1>{t('hanziLab')}</h1>
        <StudySwitch on={full} onChange={setFull} />
      </div>
      {full && <p className="muted">{t('lx_studyHint')}</p>}
      <section aria-labelledby="lessons">
        <h2 id="lessons">{t('lessons')}</h2>
        <LexemeList items={c.characters} grid study={full ? 'on' : 'off'} />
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
