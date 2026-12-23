import type { z } from 'zod';
import { indexAudio } from '../audio/clips';
import {
  ArtManifest,
  ArtProduction,
  AudioPlan,
  ContentVersion,
  Culture,
  Dictionary,
  Graph,
  Journey,
  Music,
  Notes,
  Radicals,
  Scenes,
  Tones,
  UiStrings,
  Variants,
  Writing,
  Syllables,
  Phonetics,
  Strokes,
  JourneyExtension,
  TravelExtension,
  CultureExtension,
  DialogueExtension,
  Sources,
  MediaRefs,
  Navigation,
  type Article,
  type CityExtension,
  type Dialogue,
  type MediaRef,
  type SceneExtension,
  type Source,
  type StrokeData,
  type SyllableGroup,
  type ArtItem,
  type AudioJob,
  type CultureTopic,
  type Entry,
  type JourneyStop,
  type Note,
  type Radical,
  type Scene,
  type Trilingual,
  type Variant,
} from './schemas';

export type EntryKind = 'character' | 'word' | 'expression';
export type Category = 'city' | 'landmark' | 'general';

export interface ReviewIssue {
  area: string;
  ref: string;
  detail: string;
}

export interface Content {
  version: z.infer<typeof ContentVersion>;
  entries: Map<string, Entry>;
  characters: Entry[];
  words: Entry[];
  expressions: Entry[];
  byGlyph: Map<string, Entry>;
  radicals: Map<string, Radical>;
  radicalList: Radical[];
  graph: z.infer<typeof Graph>;
  journey: JourneyStop[];
  scenes: Scene[];
  music: z.infer<typeof Music>;
  culture: CultureTopic[];
  notes: Note[];
  variants: Variant[];
  ui: Record<string, Trilingual>;
  tones: z.infer<typeof Tones>;
  writing: z.infer<typeof Writing>;
  /** Syllable listening groups with keys dropped: only respellings and example IDs. */
  syllables: SyllableGroup[];
  reference: Trilingual;
  strokes: Map<string, StrokeData>;
  lessonsByRadical: Map<string, Entry[]>;
  /** CJK glyphs that appear in words or phrases but have no lesson card. */
  otherGlyphs: { glyph: string; count: number }[];
  audioByRef: Map<string, AudioJob>;
  /** Clips keyed `${ref}|${voice}`; see audio/clips.ts. */
  audio: Map<string, AudioJob>;
  art: Map<string, ArtItem>;
  artApproved: Set<string>;
  cityIds: Set<string>;
  review: ReviewIssue[];
  /** Phase-4 complement (extension/): joined by cityId, sceneId and topicKey. */
  cityExt: Map<string, CityExtension>;
  sceneExt: Map<string, SceneExtension>;
  articles: Article[];
  articlesByTopic: Map<string, Article[]>;
  dialogues: Dialogue[];
  sources: Map<string, Source>;
  media: Map<string, MediaRef>;
  nav: Navigation;
  /** Staff answers (neverAutoShow) that exist only inside a sample dialogue. */
  staffOnly: Set<string>;
}

export const kindOf = (id: string): EntryKind =>
  id.startsWith('C') ? 'character' : id.startsWith('W') ? 'word' : 'expression';

export class ContentError extends Error {
  constructor(
    public file: string,
    public reason: 'network' | 'json' | 'schema',
    detail: string,
  ) {
    super(`${file}: ${reason} – ${detail}`);
  }
}

const FILES = {
  version: ['version.json', ContentVersion],
  dictionary: ['dictionary.json', Dictionary],
  radicals: ['radicals.json', Radicals],
  graph: ['graph.json', Graph],
  journey: ['journey.json', Journey],
  scenes: ['scenes.json', Scenes],
  music: ['music.json', Music],
  culture: ['culture.json', Culture],
  notes: ['notes.json', Notes],
  variants: ['variants.json', Variants],
  ui: ['ui.json', UiStrings],
  tones: ['tones.json', Tones],
  writing: ['writing.json', Writing],
  audio: ['audio.json', AudioPlan],
  art: ['art-manifest.json', ArtManifest],
  production: ['art-production.json', ArtProduction],
  syllables: ['syllables.json', Syllables],
  phonetics: ['phonetics.json', Phonetics],
  strokes: ['strokes.json', Strokes],
  journeyExt: ['journey-extension.json', JourneyExtension],
  travelExt: ['travel-extension.json', TravelExtension],
  cultureExt: ['culture-extension.json', CultureExtension],
  dialogues: ['dialogue-extension.json', DialogueExtension],
  sources: ['sources.json', Sources],
  media: ['media.json', MediaRefs],
  nav: ['navigation.json', Navigation],
} as const;

type Files = typeof FILES;
type Raw = { [K in keyof Files]: z.infer<Files[K][1]> };

export type Fetcher = (url: string) => Promise<Response>;

async function loadOne<S extends z.ZodTypeAny>(base: string, file: string, schema: S, fetcher: Fetcher) {
  let res: Response;
  try {
    res = await fetcher(`${base}content/${file}`);
  } catch (e) {
    throw new ContentError(file, 'network', String(e));
  }
  if (!res.ok) throw new ContentError(file, 'network', `HTTP ${res.status}`);
  let data: unknown;
  try {
    data = JSON.parse(await res.text());
  } catch (e) {
    throw new ContentError(file, 'json', String(e));
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new ContentError(file, 'schema', parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  return parsed.data as z.infer<S>;
}

export async function loadContent(base = import.meta.env.BASE_URL, fetcher: Fetcher = (u) => fetch(u)): Promise<Content> {
  const keys = Object.keys(FILES) as (keyof Files)[];
  const values = await Promise.all(keys.map((k) => loadOne(base, FILES[k][0], FILES[k][1], fetcher)));
  const raw = Object.fromEntries(keys.map((k, i) => [k, values[i]])) as Raw;
  return buildContent(raw);
}

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/g;

export function buildContent(raw: Raw): Content {
  const review: ReviewIssue[] = [];
  const { characters, words, expressions } = raw.dictionary;
  const all: Entry[] = [...characters, ...words, ...expressions];
  const entries = new Map(all.map((e) => [e.id, e]));
  const byGlyph = new Map(all.map((e) => [e.text['zh-CN'], e]));
  const radicals = new Map(raw.radicals.map((r) => [r.id, r]));

  const check = (area: string, ids: string[]) => {
    for (const id of ids) if (!entries.has(id)) review.push({ area, ref: id, detail: 'missing entry' });
  };
  raw.graph.paths.forEach((p, i) => check(`graph.paths[${i}]`, p));
  raw.journey.forEach((s) => check(`journey ${s.order}`, [s.city, ...s.links]));
  raw.scenes.forEach((s) => check(s.id, [...s.anchors, s.showCard]));
  raw.music.lines.forEach((l) => check(`music line ${l.id}`, l.vocab));
  raw.culture.forEach((c) => check(`culture ${c.key}`, c.links));

  for (const e of all) {
    const hanzi = e.text['zh-CN'].match(CJK)?.length ?? 0;
    if (hanzi !== e.tone.length) review.push({ area: 'tone contour', ref: e.id, detail: 'tone count differs from glyph count; contour hidden' });
  }

  const audioByRef = new Map<string, AudioJob>();
  for (const job of Object.values(raw.audio)) for (const r of job.refs) if (!audioByRef.has(r)) audioByRef.set(r, job);
  // public audio.json carries approved clips only; the plan size comes from version.json.
  const planned = (raw.version.audio?.total ?? 0) - Object.values(raw.audio).filter((j) => j.status === 'verified').length;
  if (planned) review.push({ area: 'audio', ref: 'audio.json', detail: `${planned} clips not yet produced or approved; playback controls hidden` });

  const unsynced = raw.music.lines.filter((l) => l.startMs === null).length;
  if (unsynced) review.push({ area: 'music', ref: 'music.json', detail: `${unsynced} lines have no timestamp; line sync waits for a listener-supplied LRC` });

  const art = new Map(raw.art.map((a) => [a.id, a]));
  const artApproved = new Set(raw.production.filter((p) => /^(yes|sim|true|x|1|approved)$/i.test(p.approved ?? '')).map((p) => p.id));
  if (artApproved.size < art.size)
    review.push({ area: 'art', ref: 'production.csv + art/approved.csv', detail: `${artApproved.size} of ${art.size} images approved; the rest show text placeholders` });

  const lessonsByRadical = new Map<string, Entry[]>();
  for (const ch of characters) lessonsByRadical.set(ch.radical, [...(lessonsByRadical.get(ch.radical) ?? []), ch]);
  const lessonGlyphs = new Set(characters.map((ch) => ch.text['zh-CN']));
  const counts = new Map<string, number>();
  for (const e of [...words, ...expressions])
    for (const g of e.text['zh-CN'].match(CJK) ?? []) if (!lessonGlyphs.has(g)) counts.set(g, (counts.get(g) ?? 0) + 1);
  const otherGlyphs = [...counts].map(([glyph, count]) => ({ glyph, count })).sort((a, b) => b.count - a.count || a.glyph.localeCompare(b.glyph));

  for (const g of raw.writing.glyphs) if (!raw.strokes[g]) review.push({ area: 'writing', ref: g, detail: 'no stroke data; writing hidden for this glyph' });

  const sortedJourney = [...raw.journey].sort((a, b) => a.order - b.order);

  const sources = new Map(raw.sources.map((x) => [x.id, x]));
  const media = new Map(raw.media.map((x) => [x.id, x]));
  const sceneIds = new Set(raw.scenes.map((x) => x.id));
  const topicKeys = new Set(raw.culture.map((x) => x.key));
  const cityIdSet = new Set(sortedJourney.map((x) => x.city));
  const refs = (area: string, ids: string[], known: Set<string> | Map<string, unknown>, what: string) => {
    for (const id of ids) if (!known.has(id)) review.push({ area, ref: id, detail: `missing ${what}` });
  };
  for (const ce of raw.journeyExt) {
    refs('journey-extension', [ce.cityId], cityIdSet, 'city');
    refs(`journey-extension ${ce.cityId}`, ce.sceneIds, sceneIds, 'scene');
    refs(`journey-extension ${ce.cityId}`, ce.cultureKeys, topicKeys, 'culture topic');
    for (const h of ce.highlights) {
      check(`journey-extension ${ce.cityId}/${h.id}`, h.entryIds);
      refs(`journey-extension ${ce.cityId}/${h.id}`, h.sourceIds, sources, 'source');
      refs(`journey-extension ${ce.cityId}/${h.id}`, h.mediaIds, media, 'media');
    }
  }
  for (const se of raw.travelExt) {
    refs('travel-extension', [se.sceneId, ...se.relatedSceneIds], sceneIds, 'scene');
    check(`travel-extension ${se.sceneId}`, [...se.entryIds, ...se.groups.flatMap((g) => g.expressionIds)]);
  }
  for (const a of raw.cultureExt) {
    refs(`culture-extension ${a.id}`, [a.topicKey], topicKeys, 'culture topic');
    check(`culture-extension ${a.id}`, a.entryIds);
    refs(`culture-extension ${a.id}`, a.cityIds, cityIdSet, 'city');
    refs(`culture-extension ${a.id}`, [...a.sourceIds, ...(a.calendarNote?.sourceIds ?? [])], sources, 'source');
    refs(`culture-extension ${a.id}`, a.mediaIds, media, 'media');
  }
  for (const d of raw.dialogues) {
    refs(`dialogue ${d.id}`, [d.sceneId], sceneIds, 'scene');
    check(`dialogue ${d.id}`, d.turns.map((t) => t.ref));
  }
  const articlesByTopic = new Map<string, Article[]>();
  for (const a of raw.cultureExt) articlesByTopic.set(a.topicKey, [...(articlesByTopic.get(a.topicKey) ?? []), a]);

  return {
    version: raw.version,
    entries,
    characters,
    words,
    expressions,
    byGlyph,
    radicals,
    radicalList: raw.radicals,
    graph: raw.graph,
    journey: sortedJourney,
    scenes: raw.scenes,
    music: raw.music,
    culture: [...raw.culture].sort((a, b) => a.order - b.order),
    notes: raw.notes,
    variants: raw.variants,
    ui: raw.ui,
    tones: raw.tones,
    writing: raw.writing,
    syllables: raw.syllables.map((v) => ({ guide: { 'pt-BR': v['pt-BR'], en: v.en }, examples: v.examples })),
    reference: raw.phonetics.reference,
    strokes: new Map(Object.entries(raw.strokes)),
    lessonsByRadical,
    otherGlyphs,
    audioByRef,
    audio: indexAudio(raw.audio),
    art,
    artApproved,
    cityIds: cityIdSet,
    review,
    cityExt: new Map(raw.journeyExt.map((x) => [x.cityId, x])),
    sceneExt: new Map(raw.travelExt.map((x) => [x.sceneId, x])),
    articles: raw.cultureExt,
    articlesByTopic,
    dialogues: raw.dialogues,
    sources,
    media,
    nav: raw.nav,
    staffOnly: new Set(
      raw.dialogues.flatMap((d) => d.turns.filter((t) => t.role === 'staff').map((t) => t.ref)).filter((id) => {
        const e = entries.get(id);
        return !!e && isAutoHidden(e);
      }),
    ),
  };
}

/** City names, landmarks and general terms are labelled differently in the UI. */
export function categoryOf(c: Content, e: Entry): Category {
  // Only itinerary stops are badged as cities: topic "location" also holds languages,
  // countries and directions (中文, 巴西, 北方), so it is not a reliable city marker.
  if (c.cityIds.has(e.id)) return 'city';
  if (e.topic === 'heritage') return 'landmark';
  return 'general';
}

/** Component keys (graph.components) whose example list contains this glyph. */
export function componentsOf(c: Content, glyph: string): string[] {
  return Object.entries(c.graph.components)
    .filter(([, list]) => list.includes(glyph))
    .map(([k]) => k);
}

/** Every distinct CJK glyph in the entry, in order. */
export function glyphsOf(e: Entry): string[] {
  return [...new Set(e.text['zh-CN'].match(CJK) ?? [])];
}

/** Paths in graph.json that include this id, with the index of the id. */
export function pathsThrough(c: Content, id: string): { path: number; step: number }[] {
  const out: { path: number; step: number }[] = [];
  c.graph.paths.forEach((p, i) => {
    const step = p.indexOf(id);
    if (step >= 0) out.push({ path: i, step });
  });
  return out;
}

/** Entries that must not surface in automatic lists: medical claims and unreplaced personal samples. */
export function isAutoHidden(e: Entry): boolean {
  return ('neverAutoShow' in e && !!e.neverAutoShow) || ('personalExample' in e && !!e.personalExample);
}

export function occurrencesOf(c: Content, glyph: string, excludeId?: string): Entry[] {
  return (c.graph.occurrences[glyph] ?? [])
    .filter((id) => id !== excludeId)
    .map((id) => c.entries.get(id))
    .filter((e): e is Entry => !!e && !isAutoHidden(e));
}

export function notesFor(c: Content, zh: string): Note[] {
  return c.notes.filter((n) => n.anchor === zh);
}

export function variantFor(c: Content, zh: string): Variant | undefined {
  return c.variants.find((v) => v.simple === zh || v.focus === zh);
}
