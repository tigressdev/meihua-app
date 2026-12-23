/** Browser port of kit/tools/sync.py: timed LRC supplied by the listener, never shipped with the app. */
export interface Cue {
  startMs: number;
  text: string;
}

/** A cue mapped to a kit lyric line (index), or a pause (null) that ends the current line. */
export interface LineCue {
  startMs: number;
  line: number | null;
}

export const SECTIONS = ['verse', 'chorus', 'instrumental', 'end'] as const;
export type Section = (typeof SECTIONS)[number];
export interface SectionMark {
  startMs: number;
  section: Section;
}
const SECTION_ROW = /^#(verse|chorus|instrumental|end)$/;
const stampMs = (m: string, s: string) => Math.round(60000 * Number(m) + 1000 * Number(s));

/** Rows like "[00:26.93]#verse": song sections from the listener's own lyric sheet (timing markers, no lyrics). */
export function parseSections(source: string): SectionMark[] {
  const out: SectionMark[] = [];
  for (const line of source.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = SECTION_ROW.exec(line.replace(/\[.*?\]/g, '').trim());
    if (!m) continue;
    for (const [, a, b] of line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)) out.push({ startMs: stampMs(a!, b!), section: m[1] as Section });
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

export function sectionAt(marks: SectionMark[], timeMs: number, offsetMs = 0): Section | null {
  const t = timeMs - offsetMs;
  let best: SectionMark | null = null;
  for (const m of marks) if (m.startMs <= t) best = m;
  return best && best.section !== 'end' ? best.section : null;
}

export function parseLrc(source: string): Cue[] {
  const out: Cue[] = [];
  for (const line of source.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const stamps = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if (!stamps.length || SECTION_ROW.test(line.replace(/\[.*?\]/g, '').trim())) continue;
    // Word-level tags <mm:ss.xx> are dropped: only line starts are used.
    const text = line.replace(/\[.*?\]/g, '').replace(/<[^>]*>/g, '').trim();
    for (const [, m, s] of stamps) {
      if (Number(s) >= 60) throw new Error(`Invalid seconds: ${line}`);
      out.push({ startMs: Math.round(60000 * Number(m) + 1000 * Number(s)), text });
    }
  }
  out.sort((a, b) => a.startMs - b.startMs);
  if (!out.length || new Set(out.map((x) => x.startMs)).size !== out.length) throw new Error('No cues or overlapping cues');
  return out;
}

const norm = (s: string) => s.replace(/[\s\p{P}\p{S}]+/gu, '');

/**
 * Map cues to kit lines by their text (the kit text is authoritative). Empty cues are pauses.
 * Cues whose text is not a kit line also become pauses, so the highlight stops there.
 * Throws when no cue matches any kit line (e.g. a traditional-character file not yet aligned).
 */
export function cuesToLines(cues: Cue[], lines: string[]): LineCue[] {
  const keys = lines.map(norm);
  const out = cues.map((c) => {
    const k = norm(c.text);
    const i = k ? keys.indexOf(k) : -1;
    return { startMs: c.startMs, line: i >= 0 ? i : null };
  });
  if (!out.some((c) => c.line !== null)) throw new Error('No cue matches the kit lines');
  return out;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function formatStamp(ms: number): string {
  const v = Math.max(0, Math.round(ms / 10));
  return `[${pad(Math.floor(v / 6000))}:${pad(Math.floor((v % 6000) / 100))}.${pad(v % 100)}]`;
}

/** One LRC row per line (repeats as extra stamps), then a row of pause stamps. */
export function formatLrc(cues: LineCue[], lines: string[], sections: SectionMark[] = []): string {
  const sorted = [...cues].sort((a, b) => a.startMs - b.startMs);
  const rows: string[] = [];
  lines.forEach((text, i) => {
    const stamps = sorted.filter((c) => c.line === i).map((c) => formatStamp(c.startMs));
    if (stamps.length) rows.push(`${stamps.join('')}${text}`);
  });
  const pauses = sorted.filter((c) => c.line === null).map((c) => formatStamp(c.startMs));
  if (pauses.length) rows.push(pauses.join(''));
  for (const name of SECTIONS) {
    const st = sections.filter((x) => x.section === name).map((x) => formatStamp(x.startMs));
    if (st.length) rows.push(`${st.join('')}#${name}`);
  }
  return rows.join('\n');
}

/** Line index of the latest cue at or before (time − offset); −1 before the first cue or during a pause. */
export function activeLine(cues: LineCue[], timeMs: number, offsetMs = 0): number {
  const t = timeMs - offsetMs;
  let best: LineCue | null = null;
  for (const c of cues) if (c.startMs <= t && (!best || c.startMs >= best.startMs)) best = c;
  return best?.line ?? -1;
}

/** First start of a line, for "play from this line". */
export const firstStart = (cues: LineCue[], line: number) =>
  cues.filter((c) => c.line === line).reduce<number | null>((m, c) => (m === null || c.startMs < m ? c.startMs : m), null);
