import type { Content } from './store';
import type { Entry, Radical } from './schemas';
import { allTexts, hasRussian } from '../i18n/russian';

/** Radicals join the results once KNOWLEDGE has loaded; the dictionary alone is enough to search. */
export type Searchable = Pick<Content, 'entries' | 'staffOnly'> & { radicals?: Content['radicals']; radicalList?: Radical[] };

/** Accent-free PT/EN glosses and guides, folded once per dictionary instead of on every keystroke. */
const foldedFields = new WeakMap<Content['entries'], { ru: boolean; m: Map<string, string[]> }>();
function fieldsOf(entries: Content['entries']): Map<string, string[]> {
  const kept = foldedFields.get(entries);
  // Once more when the Russian texts arrive.
  if (kept && kept.ru === hasRussian()) return kept.m;
  const m = new Map<string, string[]>();
  for (const e of entries.values()) m.set(e.id, [...allTexts(e.text), e.guide['pt-BR'], e.guide.en].map(fold));
  foldedFields.set(entries, { ru: hasRussian(), m });
  return m;
}

/** Lowercase, strip accents and diaeresis so "shiue" finds "shiüê". */
export const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .trim();

export type Hit = { kind: 'entry'; entry: Entry; score: number } | { kind: 'radical'; radical: Radical; score: number };

/**
 * Glyph, accent-insensitive PT/EN reading guide, and PT/EN gloss search.
 * internal.pinyin is deliberately not indexed. Entries marked neverAutoShow only
 * appear for an exact glyph or exact gloss match; staff answers from the sample dialogues never appear
 * (phase-4 contract: heard inside the dialogue only).
 */
export function search(c: Searchable, raw: string, limit = 60): Hit[] {
  const q = raw.trim();
  if (!q) return [];
  const hits: Hit[] = [];
  const rid = /^r\s*0*(\d{1,3})$/i.exec(q);
  if (rid) {
    const r = c.radicals?.get(`R${rid[1]!.padStart(3, '0')}`);
    if (r) hits.push({ kind: 'radical', radical: r, score: 0 });
  }
  const f = fold(q);
  const hasCjk = /[\u3400-\u9fff]/.test(q);
  const folded = hasCjk ? null : fieldsOf(c.entries);
  for (const e of c.entries.values()) {
    if (c.staffOnly.has(e.id)) continue;
    const zh = e.text['zh-CN'];
    let score = -1;
    if (hasCjk) {
      if (zh === q) score = 0;
      else if (zh.includes(q)) score = 2 + zh.length / 100;
    } else {
      const fields = folded!.get(e.id)!;
      if (fields.some((x) => x === f)) score = 1;
      else if (fields.some((x) => x.split(/[\s,;()/.?!]+/).includes(f))) score = 3;
      else if (f.length >= 3 && fields.some((x) => x.includes(f))) score = 5;
    }
    if (score > 1 && 'neverAutoShow' in e && e.neverAutoShow) score = -1;
    if (score >= 0) hits.push({ kind: 'entry', entry: e, score: score + (e.id[0] === 'C' ? 0 : e.id[0] === 'W' ? 0.1 : 0.2) });
  }
  for (const r of c.radicalList ?? []) {
    if (hasCjk ? r.text['zh-CN'] === q || r.forms.includes(q) : allTexts(r.text).some((x) => fold(x) === f))
      if (!hits.some((h) => h.kind === 'radical' && h.radical.id === r.id)) hits.push({ kind: 'radical', radical: r, score: 4 });
  }
  return hits.sort((a, b) => a.score - b.score).slice(0, limit);
}
