import relationsJson from '../meihuaUX/relations.json';
import { DEFAULT_VOICE } from '../audio/clips';
import type { Domain } from '../content/domains';
import { glyphsOf, type Content } from '../content/store';
import { glyphNode, isEntryId, lessonOf } from './nodes';
import { edge } from './provenance';
import type { KnowledgeEdge, RelationType } from './types';

export type Has = (d: Domain) => boolean;

/**
 * One source of relations. Small ones list all their edges, which are indexed on first use. Large ones
 * (`out`/`in`) answer for one node at a time from an index the content already has.
 */
export interface Family {
  id: string;
  domains: readonly Domain[];
  types: readonly RelationType[];
  all: (c: Content, has: Has) => Iterable<KnowledgeEdge>;
  out?: (c: Content, id: string, has: Has) => KnowledgeEdge[];
  in?: (c: Content, id: string, has: Has) => KnowledgeEdge[];
}

const RELATIONS = relationsJson as [string, string, string][];
const CJK_RUN = /[\u3400-\u9fff]+/g;

/** Notes that call themselves an image or a cue for memory. The others explain use or compare. */
export const CUE_NOTES: ReadonlySet<string> = new Set(['爱', '口', '晶', '休']);

const containing = (c: Content, id: string, has: Has): KnowledgeEdge[] => {
  const glyph = isEntryId(id) ? (id[0] === 'C' ? c.entries.get(id)?.text['zh-CN'] : undefined) : /^(?:glyph|variant):(.)$/u.exec(id)?.[1];
  if (!glyph || !has('KNOWLEDGE')) return [];
  return (c.graph.occurrences[glyph] ?? []).filter((e) => e[0] !== 'C').map((e) => edge(e, 'containsCharacter', id, 'graph.json#occurrences', { ruleId: 'text-contains-character' }));
};

export const FAMILIES: readonly Family[] = [
  {
    id: 'characters',
    domains: ['DICTIONARY'],
    types: ['containsCharacter'],
    *all(c, has) {
      for (const e of [...c.words, ...c.expressions]) yield* this.out!(c, e.id, has);
    },
    out: (c, id, has) => {
      const e = isEntryId(id) && id[0] !== 'C' ? c.entries.get(id) : undefined;
      return e ? glyphsOf(e).map((g) => edge(id, 'containsCharacter', glyphNode(c, g, has), 'graph.json#occurrences', { ruleId: 'text-contains-character' })) : [];
    },
    in: containing,
  },
  {
    id: 'radicals',
    domains: ['DICTIONARY'],
    types: ['hasRadical'],
    all: (c) => c.characters.map((e) => edge(e.id, 'hasRadical', (e as { radical: string }).radical, 'dictionary.json#characters.radical')),
    out: (c, id) => {
      const e = id[0] === 'C' ? c.entries.get(id) : undefined;
      return e && 'radical' in e ? [edge(id, 'hasRadical', e.radical, 'dictionary.json#characters.radical')] : [];
    },
    in: (c, id) => (c.lessonsByRadical.get(id) ?? []).map((e) => edge(e.id, 'hasRadical', id, 'dictionary.json#characters.radical')),
  },
  {
    id: 'components',
    domains: ['DICTIONARY', 'KNOWLEDGE'],
    types: ['containsComponent', 'formOf', 'sameGlyph'],
    *all(c, has) {
      for (const [part, wholes] of Object.entries(c.graph.components)) {
        for (const g of wholes) yield edge(glyphNode(c, g, has), 'containsComponent', `component:${part}`, `graph.json#components.${part}`);
        const r = c.radicalList.find((x) => x.text['zh-CN'] === part || x.forms.includes(part));
        if (r) yield edge(`component:${part}`, 'formOf', r.id, `radicals.json#${r.id}`, { ruleId: 'radical-lists-form' });
        const lesson = lessonOf(c, part);
        if (lesson) yield edge(`component:${part}`, 'sameGlyph', lesson, 'dictionary.json', { ruleId: 'same-glyph' });
      }
    },
  },
  {
    id: 'variants',
    domains: ['DICTIONARY', 'KNOWLEDGE'],
    types: ['traditionalOf', 'contextualAssociation'],
    *all(c, has) {
      for (const v of c.variants) {
        const ref = `variants.json#${v.traditional}`;
        yield edge(`variant:${v.traditional}`, 'traditionalOf', glyphNode(c, v.simple, has), ref);
        const focus = c.byGlyph.get(v.focus);
        if (focus) yield edge(`variant:${v.traditional}`, 'contextualAssociation', lessonOf(c, v.focus) ?? focus.id, ref, { origin: 'editorial' });
      }
    },
  },
  {
    id: 'routes',
    domains: ['KNOWLEDGE'],
    types: ['contextualAssociation'],
    *all(c) {
      for (const [i, p] of c.graph.paths.entries()) for (let k = 1; k < p.length; k++) yield edge(p[k - 1]!, 'contextualAssociation', p[k]!, `graph.json#paths[${i}]`, { origin: 'editorial' });
    },
  },
  {
    id: 'notes',
    domains: ['DICTIONARY', 'KNOWLEDGE'],
    types: ['contextualAssociation', 'mnemonicAssociation'],
    *all(c) {
      for (const n of c.notes) {
        const from = lessonOf(c, n.anchor) ?? c.byGlyph.get(n.anchor)?.id;
        if (!from) continue;
        // Whole runs of Chinese between other text: the note itself says where each word starts and ends.
        for (const run of new Set(n.body['pt-BR'].match(CJK_RUN) ?? [])) {
          const to = lessonOf(c, run) ?? c.byGlyph.get(run)?.id;
          if (to && to !== from) yield edge(from, CUE_NOTES.has(n.anchor) ? 'mnemonicAssociation' : 'contextualAssociation', to, `notes.json#${n.anchor}`, { ruleId: 'note-names-entry', origin: 'editorial' });
        }
      }
    },
  },
  {
    id: 'scenes',
    domains: ['TRAVEL'],
    types: ['usedInScene', 'relatedCity', 'contextualAssociation', 'appearsInDialogue'],
    *all(c) {
      for (const s of c.scenes) {
        const id = `scene:${s.id}`;
        for (const e of [...s.anchors, s.showCard]) yield edge(e, 'usedInScene', id, `scenes.json#${s.id}`);
        const x = c.sceneExt.get(s.id);
        if (!x) continue;
        const ref = `travel-extension.json#${s.id}`;
        for (const e of x.entryIds) yield edge(e, 'usedInScene', id, ref);
        for (const g of x.groups) for (const e of g.expressionIds) yield edge(e, 'usedInScene', id, `${ref}/${g.id}`);
        for (const city of x.cityIds) yield edge(id, 'relatedCity', city, ref);
        for (const other of x.relatedSceneIds) yield edge(id, 'contextualAssociation', `scene:${other}`, ref, { origin: 'editorial' });
      }
      for (const d of c.dialogues) {
        yield edge(`dialogue:${d.id}`, 'usedInScene', `scene:${d.sceneId}`, `dialogue-extension.json#${d.id}`);
        for (const [i, turn] of d.turns.entries()) yield edge(turn.ref, 'appearsInDialogue', `dialogue:${d.id}`, `dialogue-extension.json#${d.id}/${i}`);
      }
    },
  },
  {
    id: 'situations',
    domains: ['TRAVEL', 'SITUATIONS'],
    types: ['usedInScene', 'relatedExpression'],
    *all(c) {
      for (const s of c.situations) {
        const ref = `situations.json#${s.id}`;
        // The scene is the context of its words and of what the traveller says; an answer belongs to its question.
        for (const e of [...s.entryIds, ...s.exchanges.map((x) => x.traveller)]) yield edge(e, 'usedInScene', `scene:${s.sceneId}`, ref);
        for (const x of s.exchanges) yield edge(x.traveller, 'relatedExpression', x.reply, ref);
      }
    },
  },
  {
    id: 'stops',
    domains: ['CORE'],
    types: ['relatedCity'],
    *all(c) {
      for (const s of c.journey) for (const e of s.links) if (e !== s.city) yield edge(e, 'relatedCity', s.city, `journey.json#${s.order}`);
    },
  },
  {
    id: 'sights',
    domains: ['JOURNEY'],
    types: ['locatedIn', 'mentionedIn', 'illustratedBy', 'relatedCity'],
    *all(c) {
      for (const [city, x] of c.cityExt) {
        const ref = `journey-extension.json#${city}`;
        for (const s of x.sceneIds) yield edge(`scene:${s}`, 'relatedCity', city, ref);
        for (const k of x.cultureKeys) yield edge(`topic:${k}`, 'relatedCity', city, ref);
        for (const h of x.highlights) {
          yield edge(`landmark:${h.id}`, 'locatedIn', city, `${ref}/${h.id}`);
          for (const e of h.entryIds) yield edge(e, 'mentionedIn', `landmark:${h.id}`, `${ref}/${h.id}`);
          for (const m of h.mediaIds) yield edge(`landmark:${h.id}`, 'illustratedBy', `media:${m}`, `${ref}/${h.id}`);
        }
      }
    },
  },
  {
    id: 'articles',
    domains: ['CULTURE'],
    types: ['mentionedIn', 'relatedCity', 'illustratedBy', 'partOf', 'contextualAssociation', 'historicalAssociation'],
    *all(c) {
      for (const t of c.culture) for (const e of t.links) yield edge(e, 'mentionedIn', `topic:${t.key}`, `culture.json#${t.key}`);
      for (const a of c.articles) {
        const id = `article:${a.id}`;
        const ref = `culture-extension.json#${a.id}`;
        yield edge(id, 'partOf', `topic:${a.topicKey}`, ref);
        for (const e of a.entryIds) yield edge(e, 'mentionedIn', id, ref);
        for (const city of a.cityIds) yield edge(id, 'relatedCity', city, ref);
        for (const m of a.mediaIds) yield edge(id, 'illustratedBy', `media:${m}`, ref);
        // Only articles of editorial packs say the following, each by id and never by guess.
        for (const k of a.topicKeys ?? []) if (k !== a.topicKey) yield edge(id, 'partOf', `topic:${k}`, ref);
        for (const e of a.characterIds ?? []) yield edge(e, 'mentionedIn', id, ref);
        for (const h of a.landmarkIds ?? []) yield edge(`landmark:${h}`, 'mentionedIn', id, ref);
        for (const s of a.sceneIds ?? []) yield edge(id, 'contextualAssociation', `scene:${s}`, ref, { origin: 'editorial' });
        for (const b of a.relatedArticleIds ?? []) yield edge(id, 'contextualAssociation', `article:${b}`, ref, { origin: 'editorial' });
        for (const p of a.historicalPeriodIds ?? []) yield edge(id, 'historicalAssociation', `period:${p}`, ref, { origin: 'editorial' });
      }
    },
  },
  {
    // The approved UX pack repeats many relations of the files above; the same relation keeps one identity.
    id: 'ux',
    domains: ['DICTIONARY'],
    types: ['describedBy', 'mentionedIn', 'locatedIn', 'illustratedBy', 'relatedCity', 'contextualAssociation', 'relatedExpression', 'containsCharacter'],
    *all(c, has) {
      for (const [a, rel, b] of RELATIONS) {
        const e = uxEdge(c, has, a, rel, b);
        if (e) yield e;
      }
    },
  },
  {
    id: 'song',
    domains: ['MUSIC'],
    types: ['appearsInLine', 'appearsInSong', 'partOf'],
    *all(c) {
      const song = `song:${c.music.title}`;
      yield edge(c.music.title, 'appearsInSong', song, 'music.json#title');
      for (const e of c.music.themes.flat()) yield edge(e, 'appearsInSong', song, 'music.json#themes');
      for (const v of c.songVerses) {
        yield edge(`line:${v.id}`, 'partOf', song, `mapping.json#${v.id}`, { ruleId: 'verse-of-song' });
        for (const t of v.tokens) if (t.entry) yield edge(t.entry, 'appearsInLine', `line:${v.id}`, `mapping.json#${t.id}`);
      }
    },
  },
  {
    id: 'sounds',
    domains: ['DICTIONARY', 'AUDIO'],
    types: ['hasAudio'],
    *all(c, has) {
      for (const id of c.entries.keys()) yield* this.out!(c, id, has);
    },
    out: (c, id) => {
      const clip = isEntryId(id) ? c.audio.get(`${id}|${DEFAULT_VOICE}`) : undefined;
      return clip ? [edge(id, 'hasAudio', `audio:${/([0-9a-f]{16})\.mp3$/.exec(clip.path)?.[1] ?? clip.path}`, 'audio-index.json', { ruleId: 'clip-is-playable' })] : [];
    },
    in: () => [],
  },
  {
    id: 'tones',
    domains: ['DICTIONARY'],
    types: ['hasTone'],
    *all(c, has) {
      for (const id of c.entries.keys()) yield* this.out!(c, id, has);
    },
    out: (c, id) => [...new Set(isEntryId(id) ? (c.entries.get(id)?.tone ?? []) : [])].map((n) => edge(id, 'hasTone', `tone:${n}`, 'dictionary.json#tone', { ruleId: 'tone-list' })),
    // "Every word with a falling tone" is a filter, not a connection worth walking.
    in: () => [],
  },
  {
    id: 'syllables',
    domains: ['PRONUNCIATION'],
    types: ['hasPronunciation'],
    *all(c) {
      for (const [i, s] of c.syllables.entries()) for (const e of s.examples) yield edge(e, 'hasPronunciation', `syllable:${i}`, `syllables.json#${i}`);
    },
  },
];

function uxEdge(c: Content, has: Has, a: string, rel: string, b: string): KnowledgeEdge | null {
  const ref = `relations.json#${rel}`;
  const place = (id: string) => `landmark:${id}`;
  switch (rel) {
    case 'mentionedIn':
      return edge(a, 'mentionedIn', place(b), ref);
    case 'describedBy':
      return edge(a, 'describedBy', place(b), ref);
    case 'inCity':
      return edge(isEntryId(a) ? a : place(a), 'locatedIn', b, ref);
    case 'illustratedBy':
      // Only sights are certain here; articles list their pictures in culture-extension.json.
      return has('JOURNEY') && ![...c.cityExt.values()].some((x) => x.highlights.some((h) => h.id === a)) ? edge(`article:${a}`, 'illustratedBy', `media:${b}`, ref) : edge(place(a), 'illustratedBy', `media:${b}`, ref);
    case 'mentions':
      return edge(b, 'mentionedIn', `article:${a}`, ref);
    case 'city':
      return edge(`article:${a}`, 'relatedCity', b, ref);
    case 'sign':
      return edge(a, 'contextualAssociation', b, ref, { origin: 'editorial' });
    case 'phrase':
      return edge(a, 'relatedExpression', b, ref);
    case 'character':
      return edge(a, 'containsCharacter', glyphNode(c, b, has), ref, { ruleId: 'text-contains-character' });
    default:
      return null;
  }
}
export const UX_TRIPLES = RELATIONS.length;
