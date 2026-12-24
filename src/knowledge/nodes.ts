import type { Domain } from '../content/domains';
import { isAutoHidden, type Content } from '../content/store';
import type { Entry } from '../content/schemas';
import type { KnowledgeNode, NodeType } from './types';

/**
 * Identities. Content ids stay as they are (C0041, W0001, E0087, R085); everything else gets a typed prefix.
 * A city is one node: its dictionary word, which the journey also uses.
 */
export const PREFIX: Record<string, NodeType> = {
  glyph: 'glyph',
  component: 'component',
  variant: 'variant',
  syllable: 'syllable',
  tone: 'tone',
  song: 'song',
  line: 'songLine',
  token: 'songToken',
  landmark: 'landmark',
  scene: 'scene',
  dialogue: 'dialogue',
  turn: 'dialogueTurn',
  topic: 'cultureTopic',
  article: 'cultureArticle',
  media: 'media',
  audio: 'audio',
  period: 'historicalPeriod',
};
export const isEntryId = (id: string) => /^[CWE]\d{4}$/.test(id);
export const split = (id: string): [string, string] => {
  const i = id.indexOf(':');
  return i < 0 ? ['', id] : [id.slice(0, i), id.slice(i + 1)];
};

const cached = new WeakMap<object, Map<string, string>>();
/** Lesson characters by glyph. (Content.byGlyph also holds words, and a word may be one character long.) */
function lessons(c: Pick<Content, 'characters'>): Map<string, string> {
  let m = cached.get(c.characters);
  if (!m) cached.set(c.characters, (m = new Map(c.characters.map((e) => [e.text['zh-CN'], e.id]))));
  return m;
}

/** The node that stands for one written character: its lesson, a registered traditional form, or just the glyph. */
export function glyphNode(c: Pick<Content, 'characters'> & Partial<Pick<Content, 'variants'>>, glyph: string, has: (d: Domain) => boolean): string {
  const lesson = lessons(c).get(glyph);
  if (lesson) return lesson;
  return has('KNOWLEDGE') && c.variants?.some((v) => v.traditional === glyph) ? `variant:${glyph}` : `glyph:${glyph}`;
}
export const lessonOf = (c: Pick<Content, 'characters'>, glyph: string) => lessons(c).get(glyph);

/** Accepts what the rest of the app writes ("city:W0001", "entry:W0053", "song:v03") and returns the node id. */
export function canonicalId(id: string): string {
  const [kind, ref] = split(id);
  if (isEntryId(ref) && (kind === 'entry' || kind === 'city' || kind === 'word' || kind === 'character' || kind === 'expression')) return ref;
  if (kind === 'radical') return ref;
  if (kind === 'song' && /^v\d+$/.test(ref)) return `line:${ref}`;
  return id;
}

export const isVisible = (e: Entry | undefined): e is Entry => !!e && !isAutoHidden(e);

export function nodeOf(c: Content, has: (d: Domain) => boolean, raw: string): KnowledgeNode | null {
  const id = canonicalId(raw);
  const [kind, ref] = split(id);
  if (!kind) {
    if (/^R\d{3}$/.test(ref)) {
      const r = has('KNOWLEDGE') ? c.radicals.get(ref) : undefined;
      return r ? { id, type: 'radical', zh: r.text['zh-CN'], text: r.text, path: `/radical/${ref}` } : null;
    }
    const e = c.entries.get(ref);
    if (!isVisible(e)) return null;
    const type: NodeType = c.cityIds.has(ref) ? 'city' : ref[0] === 'C' ? 'character' : ref[0] === 'W' ? 'word' : 'expression';
    return { id, type, zh: e.text['zh-CN'], text: e.text, path: `/e/${ref}` };
  }
  const type = PREFIX[kind];
  if (!type) return null;
  const node = (zh: string, more: Partial<KnowledgeNode> = {}): KnowledgeNode => ({ id, type, zh, ...more });
  switch (type) {
    case 'glyph':
    case 'component':
    case 'variant':
      return node(ref, { path: `/g/${encodeURIComponent(ref)}` });
    case 'landmark':
      if (has('JOURNEY'))
        for (const [cityId, city] of c.cityExt) {
          const h = city.highlights.find((x) => x.id === ref);
          if (h) return node(h.title['zh-CN'], { text: h.title, path: `/journey/${cityId}#hl-${ref}` });
        }
      return null;
    case 'scene': {
      const s = has('TRAVEL') ? c.scenes.find((x) => x.id === ref) : undefined;
      return s ? node(s.title['zh-CN'], { text: s.title, path: `/travel/${ref}` }) : null;
    }
    case 'dialogue': {
      const d = has('TRAVEL') ? c.dialogues.find((x) => x.id === ref) : undefined;
      return d ? node(d.title['zh-CN'], { text: d.title, path: `/travel/${d.sceneId}#${ref}` }) : null;
    }
    case 'cultureTopic': {
      const x = has('CULTURE') ? c.culture.find((y) => y.key === ref) : undefined;
      return x ? node(x.title['zh-CN'], { text: x.title, path: `/culture/${ref}` }) : null;
    }
    case 'cultureArticle': {
      const a = has('CULTURE') ? c.articles.find((y) => y.id === ref) : undefined;
      return a ? node(a.title['zh-CN'], { text: a.title, path: `/culture/${a.topicKey}/${ref}` }) : null;
    }
    case 'historicalPeriod': {
      const x = has('CULTURE') ? c.periods.get(ref) : undefined;
      return x ? node(x.title['zh-CN'], { text: x.title }) : null;
    }
    case 'media': {
      const m = has('CULTURE') || has('JOURNEY') ? c.media.get(ref) : undefined;
      return m ? node(m.caption['zh-CN'], { text: m.caption }) : null;
    }
    case 'song': {
      const e = has('MUSIC') ? c.entries.get(c.music.title) : undefined;
      return e ? node(e.text['zh-CN'], { text: e.text, path: '/song' }) : null;
    }
    case 'songLine': {
      const v = has('MUSIC') ? c.songVerses.find((x) => x.id === ref) : undefined;
      return v ? node(v.zh, { path: `/song?verse=${ref}` }) : null;
    }
    case 'songToken': {
      const t = has('MUSIC') ? c.songVerses.flatMap((v) => v.tokens).find((x) => x.id === ref) : undefined;
      return t ? node(t.zh, { path: `/song?verse=${ref.split('-')[0]}` }) : null;
    }
    case 'dialogueTurn': {
      const [d, n] = ref.split('/');
      const turn = has('TRAVEL') ? c.dialogues.find((x) => x.id === d)?.turns[Number(n)] : undefined;
      const e = turn && c.entries.get(turn.ref);
      return e ? node(e.text['zh-CN'], { text: e.text }) : null;
    }
    default:
      return node('');
  }
}
