import type { Guide } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { useContent } from '../content/ContentProvider';
import { ContourSvg, contourFor } from './ToneContour';

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;

/**
 * Chinese text with a relative pitch drawing above each syllable and the locale's
 * respelling below. Each glyph and its drawing share one cell so they stay aligned
 * when a line wraps, and punctuation stays with the glyph before it. The respelling comes verbatim from guide[pt-BR|en]. Pinyin is never shown.
 */
export function Reading({ zh, guide, tones, size = 'md', showTones = true }: { zh: string; guide: Guide; tones: number[]; size?: 'sm' | 'md' | 'lg' | 'xl'; showTones?: boolean }) {
  const { readingHelp, t } = useLocale();
  const { pitchLevels } = useContent();
  const chars = [...zh];
  // A mark never starts a line: it shares an unbreakable group with what it follows.
  const groups = chars.reduce<number[][]>((out, ch, i) => (i && !CJK.test(ch) ? out[out.length - 1]!.push(i) : out.push([i]), out), []);
  const cjkCount = chars.filter((ch) => CJK.test(ch)).length;
  const drawTones = showTones && cjkCount === tones.length && tones.length > 0;
  let k = -1;
  const cell = (i: number) => {
    const isCjk = CJK.test(chars[i]!);
    if (isCjk) k++;
    return (
      <span key={i} className="syl">
        {drawTones && (isCjk ? <ContourSvg points={contourFor(tones, k, 'lexical', pitchLevels)} /> : <span className="contour" aria-hidden="true" />)}
        <span className="syl-zh">{chars[i]}</span>
      </span>
    );
  };
  return (
    <span className={`reading reading-${size}`}>
      <span className="syllables" lang="zh-CN">
        {groups.map((g) =>
          // A long run without Chinese (a number, a name in letters) may still break.
          g.length === 1 || g.length > 3 ? (
            g.map(cell)
          ) : (
            <span key={g[0]} className="syl-end">
              {g.map(cell)}
            </span>
          ),
        )}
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
