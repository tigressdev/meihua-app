/**
 * Line breaks for the full-screen card. Words stay whole (the browser's own Chinese word splitter; without
 * it, any character may start a line) and closing marks never start a line. This only places breaks in a
 * sentence that is shown as it is: it says nothing about the words themselves.
 */
const CLOSING = /^[\p{Pe}\p{Pf}\p{Po}]+$/u;

/** `name`: the name of a place. There 门, 区 or 山 alone on a line would read as a word of its own, so it stays with what comes before. */
export function cardPieces(zh: string, name = false): string[] {
  const Segmenter = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  const parts = Segmenter ? [...new Segmenter('zh', { granularity: 'word' }).segment(zh)].map((s) => s.segment) : [...zh];
  const out: string[] = [];
  for (const p of parts) {
    if (out.length && (CLOSING.test(p) || (name && size(p) === 1))) out[out.length - 1] += p;
    else out.push(p);
  }
  return out;
}

/** A full stop or comma at the end of a line fills half its square: it may hang out of the line. */
export const hangs = (s: string) => /[。，、；：！？]$/u.test(s);
const size = (s: string) => [...s].length;
/** What the end of a line does not need: half a full stop, or the space between the two parts of a name. */
const spare = (s: string) => (hangs(s) ? 0.5 : /\s$/u.test(s) ? 1 : 0);
const measure = (s: string) => size(s) - spare(s);

/** The pieces over `lines` lines, the longest line as short as possible. */
export function splitInto(pieces: string[], lines: number): string[] {
  const n = pieces.length;
  const k = Math.min(lines, n);
  const at = [0];
  for (const p of pieces) at.push(at.at(-1)! + size(p));
  const span = (a: number, b: number) => at[b]! - at[a]! - spare(pieces[b - 1]!);
  // best[l][i]: shortest possible longest line for the first i pieces on l lines, and where the last one starts.
  const best: { w: number; from: number }[][] = [at.map((_, i) => ({ w: i ? Infinity : 0, from: 0 }))];
  for (let l = 1; l <= k; l++) {
    best.push(
      at.map((_, i) => {
        let pick = { w: Infinity, from: 0 };
        for (let j = l - 1; j < i; j++) {
          const w = Math.max(best[l - 1]![j]!.w, span(j, i));
          if (w <= pick.w) pick = { w, from: j };
        }
        return pick;
      }),
    );
  }
  const out: string[] = [];
  for (let l = k, i = n; l > 0; l--) {
    const from = best[l]![i]!.from;
    out.unshift(pieces.slice(from, i).join(''));
    i = from;
  }
  return out;
}

export interface CardLayout {
  lines: string[];
  /** CSS pixels. */
  fontSize: number;
}

/** The arrangement with the largest type that fits a box of this size (never under 40 px, nor over 176 px). */
export function layoutCard(zh: string, width: number, height: number, name = false): CardLayout {
  const pieces = cardPieces(zh, name);
  let best: CardLayout | null = null;
  for (let l = 1; l <= Math.min(6, pieces.length); l++) {
    const lines = splitInto(pieces, l);
    const longest = Math.max(...lines.map(measure));
    const fontSize = Math.min(width / (longest + 0.1), height / (lines.length * 1.3), 176);
    // A clearly larger type is worth another line; a hair is not.
    if (!best || fontSize > best.fontSize * 1.06) best = { lines, fontSize };
  }
  return best ? { ...best, fontSize: Math.max(40, Math.floor(best.fontSize)) } : { lines: [zh], fontSize: 40 };
}
