import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';

/**
 * Relative pitch drawings from tones.json (1 low … 5 high). Illustrations, not measurements.
 * Lexical tones by default. A third tone that is not last in the item is drawn as the
 * low half-third. The connected view applies only the documented short 3 + 3 word rule.
 */
export function contourFor(tones: number[], i: number, mode: 'lexical' | 'connected', levels: Record<string, number[]>): number[] {
  const tone = tones[i];
  if (tone === undefined) return [];
  if (tone === 3) {
    if (mode === 'connected' && isShortThirdPair(tones) && i === 0) return levels['2'] ?? [];
    if (i < tones.length - 1) return levels['half3'] ?? levels['3'] ?? [];
  }
  return levels[String(tone)] ?? [];
}

export function isShortThirdPair(tones: number[]) {
  return tones.length === 2 && tones[0] === 3 && tones[1] === 3;
}

const W = 40;
const H = 26;
const y = (lvl: number) => 3 + ((5 - lvl) / 4) * (H - 6);

export function ContourSvg({ points }: { points: number[] }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="contour" aria-hidden="true">
      <line x1="3" x2={W - 3} y1={H - 2} y2={H - 2} className="contour-base" />
      {points.length === 0 ? (
        <circle cx={W / 2} cy={y(3)} r="2.6" className="contour-dot" />
      ) : (
        <polyline points={points.map((lvl, k) => `${7 + (k * (W - 14)) / Math.max(1, points.length - 1)},${y(lvl)}`).join(' ')} className="contour-line" />
      )}
    </svg>
  );
}

/** Stand-alone row of drawings, used for the connected-speech comparison. */
export function ToneContour({ tones, mode = 'lexical' }: { tones: number[]; mode?: 'lexical' | 'connected' }) {
  const { tones: data } = useContent();
  const { t } = useLocale();
  return (
    <span className="contours" role="img" aria-label={`${t('tone')}: ${tones.join(', ')}`}>
      {tones.map((_, i) => (
        <ContourSvg key={i} points={contourFor(tones, i, mode, data.pitchLevels)} />
      ))}
    </span>
  );
}
