import { glyphsOf, variantFor, type Content } from '../content/store';
import type { Entry, SongVerse } from '../content/schemas';
import { canonicalId, isEntryId, isVisible } from './nodes';
import type { Knowledge } from './registry';
import type { KnowledgeEdge, KnowledgeNode } from './types';

const TRAVEL_TOPICS = new Set(['location', 'heritage', 'airport', 'rail', 'street', 'hotel', 'food', 'shops', 'health', 'journey', 'help', 'music', 'nationality']);

/**
 * Which entries come first in a short list: cities of the trip, then words an approved study route goes
 * through, words before sentences, travel before the rest, short before long, and the kit's own order.
 * Uses only what is there whenever such a list is, so it does not reorder itself while other content arrives.
 */
export function byUse(c: Pick<Content, 'cityIds' | 'journey'>, studied: ReadonlySet<string> = new Set()): (a: Entry, b: Entry) => number {
  const onTrip = new Set(c.journey.flatMap((s) => s.links));
  const weight = (e: Entry) =>
    (e.id[0] === 'E' ? 0 : 8) + (c.cityIds.has(e.id) ? 6 : 0) + (studied.has(e.id) ? 5 : 0) + (onTrip.has(e.id) ? 3 : 0) + (TRAVEL_TOPICS.has(e.topic) ? 1 : 0) - 0.5 * [...e.text['zh-CN']].length;
  return (a, b) => weight(b) - weight(a) || a.id.localeCompare(b.id);
}

const entry = (k: Knowledge, id: string): Entry | undefined => {
  const e = isEntryId(id) ? k.c.entries.get(id) : undefined;
  return isVisible(e) ? e : undefined;
};

/** Words and phrases written with this character, most useful first. */
export function wordsWithCharacter(k: Knowledge, raw: string): Entry[] {
  return k
    .getIncomingRelations(raw, 'containsCharacter')
    .map((e) => entry(k, e.source))
    .filter((e): e is Entry => !!e)
    .sort(byUse(k.c, new Set(k.has('KNOWLEDGE') ? k.c.graph.paths.flat() : [])));
}

/** Lesson characters filed under this radical, each with its words. The radical says how it is indexed, not what it means. */
export function wordsByRadical(k: Knowledge, radicalId: string): { character: Entry; words: Entry[] }[] {
  return k
    .getIncomingRelations(radicalId, 'hasRadical')
    .map((e) => entry(k, e.source))
    .filter((e): e is Entry => !!e)
    .map((character) => ({ character, words: wordsWithCharacter(k, character.id) }));
}

export interface Place {
  node: KnowledgeNode;
  edge: KnowledgeEdge;
  /** The word that stands there, when the question was about one of its characters. */
  via?: Entry;
}
export interface SongPlace {
  verse: SongVerse;
  /** The sung words concerned, as printed in the song. */
  tokens: string[];
  path: string;
  via?: Entry;
}
export interface Occurrences {
  song: SongPlace[];
  scenes: Place[];
  dialogues: Place[];
  landmarks: Place[];
  articles: Place[];
  topics: Place[];
}

/** Verses with this word; for a character, verses with one of its words or with the character itself. */
export function songOccurrences(k: Knowledge, raw: string): SongPlace[] {
  if (!k.has('MUSIC')) return [];
  const id = canonicalId(raw);
  const e = entry(k, id);
  if (!e) return [];
  const glyph = id[0] === 'C' ? e.text['zh-CN'] : null;
  const old = glyph && k.has('KNOWLEDGE') ? variantFor(k.c, glyph)?.traditional : undefined;
  const out: SongPlace[] = [];
  for (const verse of k.c.songVerses) {
    const hits = verse.tokens.filter((t) => {
      if (t.entry === id) return true;
      if (!glyph) return false;
      const word = t.entry ? k.c.entries.get(t.entry) : undefined;
      return (word && glyphsOf(word).includes(glyph)) || t.zh.includes(glyph) || (!!old && t.zh.includes(old));
    });
    if (!hits.length) continue;
    const via = glyph ? entry(k, hits.find((t) => t.entry && t.entry !== id)?.entry ?? '') : undefined;
    out.push({ verse, tokens: hits.map((t) => t.zh), path: `/song?verse=${verse.id}`, ...(via ? { via } : {}) });
  }
  return out;
}

function places(k: Knowledge, id: string, type: 'mentionedIn' | 'describedBy' | 'usedInScene' | 'appearsInDialogue', prefix: string, via?: Entry): Place[] {
  return k
    .getRelations(id, type)
    .filter((e) => e.target.startsWith(prefix))
    .map((e) => ({ edge: e, node: k.getNode(e.target), ...(via ? { via } : {}) }))
    .filter((p): p is Place => !!p.node);
}

/** Where the reader meets this entry in the app. A character is met through its words. */
export function occurrences(k: Knowledge, raw: string): Occurrences {
  const id = canonicalId(raw);
  const own = [{ id, via: undefined as Entry | undefined }];
  const asked = id[0] === 'C' ? [...own, ...wordsWithCharacter(k, id).map((e) => ({ id: e.id, via: e as Entry | undefined }))] : own;
  const gather = (find: (id: string, via?: Entry) => Place[]) => {
    const seen = new Map<string, Place>();
    for (const x of asked) for (const p of find(x.id, x.via)) if (!seen.has(p.node.id)) seen.set(p.node.id, p);
    return [...seen.values()];
  };
  return {
    song: songOccurrences(k, id),
    scenes: gather((x, via) => places(k, x, 'usedInScene', 'scene:', via)),
    dialogues: gather((x, via) => places(k, x, 'appearsInDialogue', 'dialogue:', via)),
    landmarks: gather((x, via) => [...places(k, x, 'describedBy', 'landmark:', via), ...places(k, x, 'mentionedIn', 'landmark:', via)]),
    articles: gather((x, via) => places(k, x, 'mentionedIn', 'article:', via)),
    topics: gather((x, via) => places(k, x, 'mentionedIn', 'topic:', via)),
  };
}

/** Cities the content ties to this entry: directly, through one of their sights, or by a study route between cities. */
export function relatedCities(k: Knowledge, raw: string): Place[] {
  const id = canonicalId(raw);
  const seen = new Map<string, Place>();
  const add = (e: KnowledgeEdge, city: string) => {
    const node = city !== id && !seen.has(city) && k.c.cityIds.has(city) ? k.getNode(city) : null;
    if (node) seen.set(city, { node, edge: e });
  };
  for (const e of k.getRelations(id, 'locatedIn', 'relatedCity')) add(e, e.target);
  for (const s of k.getRelations(id, 'describedBy', 'mentionedIn')) if (s.target.startsWith('landmark:')) for (const e of k.getRelations(s.target, 'locatedIn')) add(e, e.target);
  for (const e of k.getRelations(id, 'contextualAssociation')) add(e, e.target);
  for (const e of k.getIncomingRelations(id, 'contextualAssociation')) add(e, e.source);
  return [...seen.values()];
}

/** Travel scenes that use this entry; for a city, the scenes the content gives it. */
export function relatedScenes(k: Knowledge, raw: string): Place[] {
  const id = canonicalId(raw);
  const seen = new Map<string, Place>();
  const add = (e: KnowledgeEdge, scene: string) => {
    const node = scene.startsWith('scene:') && !seen.has(scene) ? k.getNode(scene) : null;
    if (node) seen.set(scene, { node, edge: e });
  };
  for (const e of k.getRelations(id, 'usedInScene')) add(e, e.target);
  if (k.c.cityIds.has(id)) for (const e of k.getIncomingRelations(id, 'relatedCity')) add(e, e.source);
  return [...seen.values()];
}

/** Articles that name this entry; for a city, also those about it. */
export function relatedArticles(k: Knowledge, raw: string): Place[] {
  const id = canonicalId(raw);
  const seen = new Map<string, Place>();
  const add = (e: KnowledgeEdge, article: string) => {
    const node = article.startsWith('article:') && !seen.has(article) ? k.getNode(article) : null;
    if (node) seen.set(article, { node, edge: e });
  };
  for (const e of k.getRelations(id, 'mentionedIn')) add(e, e.target);
  if (k.c.cityIds.has(id)) for (const e of k.getIncomingRelations(id, 'relatedCity')) add(e, e.source);
  return [...seen.values()];
}
