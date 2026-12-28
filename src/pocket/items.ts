import { isAutoHidden, isHeard, type Content } from '../content/store';
import type { Entry, Trilingual } from '../content/schemas';

/** What can be saved. The id only points at existing content: nothing of the content is copied. */
export const SAVED_KINDS = ['entry', 'city', 'landmark', 'poi', 'scene', 'dialogue', 'article', 'song'] as const;
export type SavedKind = (typeof SAVED_KINDS)[number];

export function parseSaved(id: string): { kind: SavedKind; ref: string } | null {
  const i = id.indexOf(':');
  const kind = id.slice(0, i) as SavedKind;
  const ref = id.slice(i + 1);
  return i > 0 && ref && SAVED_KINDS.includes(kind) ? { kind, ref } : null;
}

/** A city saved from its entry and from its journey page is the same city. */
export const savedIdOf = (c: Pick<Content, 'cityIds'>, e: Entry) => (c.cityIds.has(e.id) ? `city:${e.id}` : `entry:${e.id}`);

/** Groups of the pocket, taken from the topics the content already has. */
export const GROUPS = ['travel', 'transport', 'hotel', 'food', 'shops', 'health', 'culture', 'music', 'characters'] as const;
export type Group = (typeof GROUPS)[number];

const BY_TOPIC: Record<string, Group[]> = {
  airport: ['transport', 'travel'],
  rail: ['transport', 'travel'],
  street: ['transport', 'travel'],
  hotel: ['hotel', 'travel'],
  food: ['food', 'travel'],
  shops: ['shops', 'travel'],
  health: ['health', 'travel'],
  help: ['health', 'travel'],
  location: ['travel'],
  journey: ['travel'],
  social: ['travel'],
  heritage: ['culture', 'travel'],
  art: ['culture'],
  culture: ['culture'],
  music: ['music'],
};
const BY_SCENE: Record<string, Group[]> = {
  'scene-airport': ['transport'],
  'scene-rail': ['transport'],
  'scene-metro': ['transport'],
  'scene-ride': ['transport'],
  'scene-return': ['transport'],
  'scene-public': ['transport'],
  'scene-hotel': ['hotel'],
  'scene-food': ['food'],
  'scene-tea': ['food'],
  'scene-market': ['food', 'shops'],
  'scene-shopping': ['shops'],
  'scene-pay': ['shops'],
  'scene-care': ['health'],
  'scene-spa': ['health'],
  'scene-tour': ['culture'],
};

export function groupsOfEntry(e: Entry): Group[] {
  const own = BY_TOPIC[e.topic] ?? [];
  return e.id.startsWith('C') ? ['characters', ...own] : own;
}

/**
 * May this be held up to somebody? Only what the traveller says: a word or a phrase, never a staff answer,
 * a personal sample or a medical claim (neverAutoShow, personalExample), nor what somebody may answer (heard).
 */
export const canShow = (e: Entry | undefined): e is Entry => !!e && !e.id.startsWith('C') && !isAutoHidden(e) && !isHeard(e);

export interface SavedView {
  id: string;
  kind: SavedKind;
  zh: string;
  text: Trilingual;
  /** Set when the name beside the Chinese one exists in this language only, whatever the reader's. */
  lang?: 'pt-BR';
  to: string;
  groups: Group[];
  /** The entry behind it, when there is one: reading guide, audio, card. */
  entry?: Entry;
}

/** A place of the journey guide, as a list outside the journey needs it. */
export interface PlaceName {
  cityId: string;
  zh: string;
  pt: string;
}

/** Fields that may not have arrived yet; a saved item they describe is simply not listed until then. */
export type Names = Pick<Content, 'entries' | 'cityIds'> & Partial<Pick<Content, 'cityExt' | 'scenes' | 'dialogues' | 'articles' | 'music'>> & { places?: ReadonlyMap<string, PlaceName> };

/** Null when the content no longer has it (or has not loaded it yet). */
export function viewOf(c: Names, id: string): SavedView | null {
  const p = parseSaved(id);
  if (!p) return null;
  const of = (text: Trilingual, to: string, groups: Group[], entry?: Entry): SavedView => ({ id, kind: p.kind, zh: text['zh-CN'], text, to, groups, ...(entry ? { entry } : {}) });
  switch (p.kind) {
    case 'entry': {
      const e = c.entries.get(p.ref);
      return e && !isAutoHidden(e) ? of(e.text, `/e/${e.id}`, groupsOfEntry(e), e) : null;
    }
    case 'city': {
      const e = c.cityIds.has(p.ref) ? c.entries.get(p.ref) : undefined;
      return e ? of(e.text, `/journey/${e.id}`, ['travel'], e) : null;
    }
    case 'landmark':
      for (const [cityId, city] of c.cityExt ?? []) {
        const h = city.highlights.find((x) => x.id === p.ref);
        if (h) return of(h.title, `/journey/${cityId}#hl-${h.id}`, ['travel', 'culture']);
      }
      return null;
    case 'poi': {
      const x = c.places?.get(p.ref);
      return x ? { ...of({ 'pt-BR': x.pt, en: x.pt, 'zh-CN': x.zh }, `/journey/${x.cityId}?poi=${p.ref}`, ['travel']), lang: 'pt-BR' } : null;
    }
    case 'scene': {
      const s = c.scenes?.find((x) => x.id === p.ref);
      return s ? of(s.title, `/travel/${s.id}`, ['travel', ...(BY_SCENE[s.id] ?? [])]) : null;
    }
    case 'dialogue': {
      const d = c.dialogues?.find((x) => x.id === p.ref);
      return d ? of(d.title, `/travel/${d.sceneId}#${d.id}`, ['travel', ...(BY_SCENE[d.sceneId] ?? [])]) : null;
    }
    case 'article': {
      const a = c.articles?.find((x) => x.id === p.ref);
      return a ? of(a.title, `/culture/${a.topicKey}/${a.id}`, ['culture']) : null;
    }
    case 'song': {
      const title = c.music ? c.entries.get(c.music.title) : undefined;
      return title && /^v\d+$/.test(p.ref) ? of(title.text, `/song?verse=${p.ref}`, ['music']) : null;
    }
  }
}

export type Order = 'recent' | 'name';

/** Pinned first, then the chosen order. */
export function arrange<T extends { view: SavedView; pinned: boolean; addedAt: number }>(rows: T[], order: Order, label: (v: SavedView) => string, locale: string): T[] {
  const byName = new Intl.Collator(locale).compare;
  return [...rows].sort((a, b) => Number(b.pinned) - Number(a.pinned) || (order === 'name' ? byName(label(a.view), label(b.view)) : b.addedAt - a.addedAt) || a.view.id.localeCompare(b.view.id));
}
