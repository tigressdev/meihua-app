/** Word-by-word lyric timing (enhanced LRC: [mm:ss.xx]<mm:ss.xx>word<mm:ss.xx>word…). */
export interface Word {
  startMs: number;
  endMs: number;
  text: string;
}
export interface TimedRow {
  startMs: number;
  endMs: number;
  words: Word[];
}

const ms = (m: string, s: string) => Math.round(60000 * Number(m) + 1000 * Number(s));

export function parseWordLrc(source: string): TimedRow[] {
  const raw: { startMs: number; text: string }[][] = [];
  for (const line of source.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const head = /^\s*\[(\d+):(\d+(?:\.\d+)?)\](.*)$/.exec(line);
    if (!head) continue;
    const body = head[3]!;
    const words = [...body.matchAll(/<(\d+):(\d+(?:\.\d+)?)>([^<]*)/g)].map(([, a, b, w]) => ({ startMs: ms(a!, b!), text: w!.trim() })).filter((w) => w.text);
    if (!words.length) {
      const text = body.replace(/<[^>]*>/g, '').trim();
      if (!text) continue;
      words.push({ startMs: ms(head[1]!, head[2]!), text });
    }
    raw.push(words);
  }
  raw.sort((a, b) => a[0]!.startMs - b[0]!.startMs);
  return capTails(raw);
}

/**
 * The timing tool folds instrumental stretches into a line's last word. Every word therefore ends at
 * the next word, and a line's last word lasts at most the song's average word length (Helen's rule).
 */
export function capTails(rows: { startMs: number; text: string }[][]): TimedRow[] {
  const inner: number[] = [];
  for (const r of rows) for (let i = 1; i < r.length; i++) inner.push(r[i]!.startMs - r[i - 1]!.startMs);
  const avg = inner.length ? Math.round(inner.reduce((a, b) => a + b, 0) / inner.length) : 800;
  return rows.map((r, ri) => {
    const nextRow = rows[ri + 1]?.[0]?.startMs ?? Infinity;
    const words = r.map((w, i) => {
      const next = r[i + 1]?.startMs;
      return { startMs: w.startMs, endMs: next ?? Math.min(w.startMs + avg, nextRow), text: w.text };
    });
    return { startMs: words[0]!.startMs, endMs: words[words.length - 1]!.endMs, words };
  });
}

/** Row sung at time t (−1 between rows), and the word within it (−1 if none). */
export function rowAt(rows: TimedRow[], t: number): { row: number; word: number } {
  const row = rows.findIndex((r) => r.startMs <= t && t < r.endMs);
  if (row < 0) return { row: -1, word: -1 };
  return { row, word: rows[row]!.words.findIndex((w) => w.startMs <= t && t < w.endMs) };
}

/** Index of the row that was sung last before t, for "next up" context. */
export function lastRowBefore(rows: TimedRow[], t: number): number {
  let i = -1;
  rows.forEach((r, k) => {
    if (r.startMs <= t) i = k;
  });
  return i;
}
