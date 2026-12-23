import type { Guide } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { useContent } from '../content/ContentProvider';
import { ContourSvg, contourFor } from './ToneContour';

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;

/**
 * Chinese text with a relative pitch drawing above each syllable and the locale's
 * respelling below. Each glyph and its drawing share one cell so they stay aligned
 * when a line wraps. The respelling comes verbatim from guide[pt-BR|en]. Pinyin is never shown.
 */
export function Reading({ zh, guide, tones, size = 'md', showTones = true }: { zh: string; guide: Guide; tones: number[]; size?: 'sm' | 'md' | 'lg' | 'xl'; showTones?: boolean }) {
  const { readingHelp, t } = useLocale();
  const { tones: data } = useContent();
  const chars = [...zh];
  const cjkCount = chars.filter((ch) => CJK.test(ch)).length;
  const drawTones = showTones && cjkCount === tones.length && tones.length > 0;
  let k = -1;
  return (
    <span className={`reading reading-${size}`}>
      <span className="syllables" lang="zh-CN">
        {chars.map((ch, i) => {
          const isCjk = CJK.test(ch);
          if (isCjk) k++;
          return (
            <span key={i} className="syl">
              {drawTones && (isCjk ? <ContourSvg points={contourFor(tones, k, 'lexical', data.pitchLevels)} /> : <span className="contour" aria-hidden="true" />)}
              <span className="syl-zh">{ch}</span>
            </span>
          );
        })}
      </span>
      {drawTones && <span className="sr-only">{`${t('tone')}: ${tones.map((n) => (n === 0 ? '0' : n)).join(', ')}`}</span>}
      {readingHelp !== 'none' && (
        <span className="reading-guide" lang={readingHelp}>
          {guide[readingHelp]}
        </span>
      )}
    </span>
  );
}
