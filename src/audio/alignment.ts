import { z } from 'zod';
import type { TimedRow } from './karaoke';

/**
 * Multilingual layer for the song (Helen's meihua_yi_jian_mei_multilingual_mapping.json).
 * Separate identities: verse text (verseId), sung occurrence (occurrenceId), token (tokenId),
 * time (always the app's own timed rows: the JSON's timestamps are diagnostics only) and the
 * translations/glosses (many-to-many, never searched for inside the full translation).
 */
const Gloss = z.object({ en: z.string(), 'pt-BR': z.string().optional(), ru: z.string().optional() });
const Token = z.object({
  tokenId: z.string(),
  hanzi: z.string(),
  charRange: z.tuple([z.number().int(), z.number().int()]),
  phonetics: z.object({ pinyin: z.string(), customPt: z.string() }),
  semantic: Gloss.partial().optional(),
  alignmentType: z.string().optional(),
});
const Verse = z.object({
  verseId: z.string(),
  hanziTraditional: z.string(),
  phonetics: z.object({ pinyin: z.string(), customPt: z.string() }),
  translations: z.object({ en: z.string(), 'pt-BR': z.string().optional(), ru: z.string().optional() }),
  tokens: z.array(Token),
  editorialStatus: z.string().optional(),
});
const Occurrence = z.object({
  occurrenceId: z.string(),
  verseId: z.string(),
  section: z.string().optional(),
  characters: z.array(z.object({ hanzi: z.string(), startMs: z.number(), index: z.number().int() })).optional(),
});
export const SongMapping = z.object({
  schemaVersion: z.string(),
  verses: z.array(Verse),
  occurrences: z.array(Occurrence),
  quality: z.object({ status: z.string().optional(), notes: z.array(z.string()).optional() }).passthrough().optional(),
});
export type SongMapping = z.infer<typeof SongMapping>;
export type MappingVerse = z.infer<typeof Verse>;
export type MappingToken = z.infer<typeof Token>;

export type TranslationLang = 'en' | 'pt-BR' | 'ru';
/** English full lines are adapted from Helen's text; PT and RU are marked as new drafts in the file. */
export const DRAFT_LANGS: TranslationLang[] = ['pt-BR', 'ru'];

export interface AlignedToken {
  token: MappingToken;
  /** One syllable per character when the token's pinyin has exactly that many syllables, else null. */
  pinyinPerChar: string[] | null;
  startMs: number;
  endMs: number;
}
export interface AlignedRow {
  occurrenceId: string;
  verse: MappingVerse;
  tokens: AlignedToken[];
}
export interface Issue {
  level: 'error' | 'warn';
  where: string;
  detail: string;
}

const norm = (s: string) => s.replace(/[\s\p{P}\p{S}]+/gu, '');
const chars = (s: string) => [...s];

/** Static checks on the file itself: coverage, ranges, overlaps, syllables, glosses. */
export function validateMapping(m: SongMapping): Issue[] {
  const out: Issue[] = [];
  const ids = new Set<string>();
  for (const v of m.verses) {
    if (ids.has(v.verseId)) out.push({ level: 'error', where: v.verseId, detail: 'duplicate verseId' });
    ids.add(v.verseId);
    const text = chars(v.hanziTraditional);
    const covered = new Array<number>(text.length).fill(0);
    for (const t of v.tokens) {
      const [a, b] = t.charRange;
      if (a < 0 || b > text.length || a >= b) {
        out.push({ level: 'error', where: t.tokenId, detail: `invalid charRange [${a}, ${b}]` });
        continue;
      }
      if (text.slice(a, b).join('') !== t.hanzi) out.push({ level: 'error', where: t.tokenId, detail: `charRange gives ${text.slice(a, b).join('')}, token says ${t.hanzi}` });
      for (let i = a; i < b; i++) covered[i]!++;
      const syl = t.phonetics.pinyin.trim().split(/\s+/).filter(Boolean);
      if (syl.length !== b - a) out.push({ level: 'warn', where: t.tokenId, detail: `pinyin has ${syl.length} syllables for ${b - a} characters; shown under the whole token` });
      if (/\d/.test(t.phonetics.pinyin)) out.push({ level: 'error', where: t.tokenId, detail: 'pinyin carries tone numbers' });
      if (!t.phonetics.customPt.trim()) out.push({ level: 'warn', where: t.tokenId, detail: 'no custom phonetic' });
      if (!t.semantic?.en) out.push({ level: 'warn', where: t.tokenId, detail: 'no semantic gloss (English)' });
    }
    covered.forEach((n, i) => {
      if (n === 0) out.push({ level: 'error', where: v.verseId, detail: `character ${i} (${text[i]}) not covered by any token` });
      if (n > 1) out.push({ level: 'error', where: v.verseId, detail: `character ${i} (${text[i]}) covered by ${n} tokens` });
    });
    const joined = v.tokens.map((t) => t.phonetics.customPt).join(' ');
    if (norm(joined).toLowerCase() !== norm(v.phonetics.customPt).toLowerCase())
      out.push({ level: 'warn', where: v.verseId, detail: `token phonetics "${joined}" differ from the line "${v.phonetics.customPt}"` });
    if (!v.translations.en) out.push({ level: 'error', where: v.verseId, detail: 'no English line translation' });
  }
  for (const o of m.occurrences) if (!ids.has(o.verseId)) out.push({ level: 'error', where: o.occurrenceId, detail: `unknown verse ${o.verseId}` });
  return out;
}

/**
 * Attach occurrences to the app's timed rows by order and normalized text. Token times come from the
 * app's character timestamps (first character's start, last character's end). Nothing is interpolated.
 */
export function alignRows(m: SongMapping, rows: TimedRow[]): { rows: (AlignedRow | null)[]; issues: Issue[] } {
  const issues: Issue[] = [];
  const verses = new Map(m.verses.map((v) => [v.verseId, v]));
  if (m.occurrences.length !== rows.length)
    issues.push({ level: 'error', where: 'occurrences', detail: `${m.occurrences.length} occurrences for ${rows.length} timed rows` });
  const out = rows.map((r, i) => {
    const o = m.occurrences[i];
    const v = o ? verses.get(o.verseId) : undefined;
    const sung = r.words.map((w) => w.text);
    if (!o || !v) return null;
    if (norm(v.hanziTraditional) !== norm(sung.join(''))) {
      issues.push({ level: 'error', where: o.occurrenceId, detail: `text ${v.hanziTraditional} ≠ timed row ${sung.join('')}` });
      return null;
    }
    // Map verse character index → timed word index (words are single characters in the timing file).
    const perChar: number[] = [];
    sung.forEach((w, wi) => chars(norm(w)).forEach(() => perChar.push(wi)));
    const vChars = chars(v.hanziTraditional);
    const idx: number[] = [];
    let k = 0;
    vChars.forEach((ch) => idx.push(norm(ch) ? perChar[k++]! : -1));
    const tokens = v.tokens.map((t) => {
      const [a, b] = t.charRange;
      const ws = idx.slice(a, b).filter((x) => x >= 0);
      const syl = t.phonetics.pinyin.trim().split(/\s+/);
      return {
        token: t,
        pinyinPerChar: syl.length === b - a ? syl : null,
        startMs: r.words[ws[0]!]!.startMs,
        endMs: r.words[ws[ws.length - 1]!]!.endMs,
      };
    });
    return { occurrenceId: o.occurrenceId, verse: v, tokens };
  });
  return { rows: out, issues };
}

/** Token sung at time t within an aligned row (−1 if none). The player's clock is the only clock. */
export function tokenAt(row: AlignedRow, t: number): number {
  return row.tokens.findIndex((x) => x.startMs <= t && t < x.endMs);
}

/** Character offset of each token inside the verse, for rendering groups. */
export function tokenOfChar(row: AlignedRow, charIndex: number): number {
  return row.tokens.findIndex((x) => x.token.charRange[0] <= charIndex && charIndex < x.token.charRange[1]);
}
