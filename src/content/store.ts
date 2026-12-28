import type { z } from 'zod';
import { indexAudio, indexClips, type Clip } from '../audio/clips';
import {
  ArtManifest,
  ArtProduction,
  AudioIndex,
  AudioPlan,
  ContentVersion,
  CoreIndex,
  Culture,
  CultureExtension,
  DialogueExtension,
  Dictionary,
  Graph,
  Journey,
  JourneyExtension,
  LocalMediaList,
  MediaRefs,
  Music,
  Navigation,
  Notes,
  Periods,
  Phonetics,
  Radicals,
  Scenes,
  SceneSigns,
  Situations,
  SongIndex,
  Sources,
  Strokes,
  Syllables,
  Tones,
  TravelExtension,
  UiStrings,
  Variants,
  Writing,
  type ArtItem,
  type Article,
  type CityExtension,
  type CultureTopic,
  type Dialogue,
  type Entry,
  type JourneyStop,
  type LocalMedia,
  type MediaRef,
  type Note,
  type Period,
  type Radical,
  type Scene,
  type SceneExtension,
  type SceneSign,
  type Situation,
  type SongVerse,
  type Source,
  type StrokeData,
  type SyllableGroup,
  type Trilingual,
  type Variant,
} from './schemas';

export type EntryKind = 'character' | 'word' | 'expression';
export type Category = 'city' | 'landmark' | 'general';
export type ArtRef = Pick<ArtItem, 'id' | 'path' | 'ratio' | 'alt'>;

export interface ReviewIssue {
  area: string;
  ref: string;
  detail: string;
}

export interface Content {
  /* CORE */
  version: z.infer<typeof ContentVersion>;
  ui: Record<string, Trilingual>;
  nav: Navigation;
  journey: JourneyStop[];
  cityIds: Set<string>;
  /** Staff answers (neverAutoShow) that exist only inside a sample dialogue. */
  staffOnly: Set<string>;
  pitchLevels: Record<string, number[]>;
  thirdToneNote: Trilingual;
  fontGap: string;
  chinese: Readonly<Record<string, string>>;
  art: Map<string, ArtRef>;
  artApproved: Set<string>;
  /* DICTIONARY */
  entries: Map<string, Entry>;
  characters: Entry[];
  words: Entry[];
  expressions: Entry[];
  byGlyph: Map<string, Entry>;
  lessonsByRadical: Map<string, Entry[]>;
  /** CJK glyphs that appear in words or phrases but have no lesson card. */
  otherGlyphs: { glyph: string; count: number }[];
  /* AUDIO: clips keyed `${ref}|${voice}`; see audio/clips.ts. */
  audio: Map<string, Clip>;
  /* KNOWLEDGE */
  radicals: Map<string, Radical>;
  radicalList: Radical[];
  graph: z.infer<typeof Graph>;
  notes: Note[];
  variants: Variant[];
  /* TRAVEL */
  scenes: Scene[];
  sceneExt: Map<string, SceneExtension>;
  dialogues: Dialogue[];
  /* SITUATIONS: study situations, each in one scene and some cities. */
  situations: Situation[];
  /** What each sign suggests, by `sceneId signId`. */
  sceneSigns: Map<string, SceneSign>;
  /* JOURNEY and CULTURE: joined by cityId and topicKey. */
  cityExt: Map<string, CityExtension>;
  culture: CultureTopic[];
  articles: Article[];
  articlesByTopic: Map<string, Article[]>;
  periods: Map<string, Period>;
  sources: Map<string, Source>;
  media: Map<string, MediaRef>;
  /** Documentary images that are saved in the app (public/culture). */
  localMedia: Map<string, LocalMedia>;
  /* MUSIC */
  music: z.infer<typeof Music>;
  songVerses: SongVerse[];
  /* PRONUNCIATION */
  tones: z.infer<typeof Tones>;
  /** Syllable listening groups with keys dropped: only respellings and example IDs. */
  syllables: SyllableGroup[];
  reference: Trilingual;
  /* WRITING */
  writing: z.infer<typeof Writing>;
  strokes: Map<string, StrokeData>;
  /** Editorial checks across all files; empty until every domain is loaded. */
  review: ReviewIssue[];
}

export const kindOf = (id: string): EntryKind => (id.startsWith('C') ? 'character' : id.startsWith('W') ? 'word' : 'expression');

export class ContentError extends Error {
  constructor(
    public file: string,
    public reason: 'network' | 'json' | 'schema',
    detail: string,
  ) {
    super(`${file}: ${reason} – ${detail}`);
    this.name = 'ContentError';
  }
}

/** Every file the app can read. core, audioIndex and localMedia are derived by scripts/sync-content.mjs. */
export const FILES = {
  core: ['core.json', CoreIndex],
  version: ['version.json', ContentVersion],
  dictionary: ['dictionary.json', Dictionary],
  radicals: ['radicals.json', Radicals],
  graph: ['graph.json', Graph],
  journey: ['journey.json', Journey],
  scenes: ['scenes.json', Scenes],
  music: ['music.json', Music],
  songIndex: ['song-index.json', SongIndex],
  culture: ['culture.json', Culture],
  notes: ['notes.json', Notes],
  variants: ['variants.json', Variants],
  ui: ['ui.json', UiStrings],
  tones: ['tones.json', Tones],
  writing: ['writing.json', Writing],
  audio: ['audio.json', AudioPlan],
  audioIndex: ['audio-index.json', AudioIndex],
  art: ['art-manifest.json', ArtManifest],
  production: ['art-production.json', ArtProduction],
  syllables: ['syllables.json', Syllables],
  phonetics: ['phonetics.json', Phonetics],
  strokes: ['strokes.json', Strokes],
  journeyExt: ['journey-extension.json', JourneyExtension],
  travelExt: ['travel-extension.json', TravelExtension],
  cultureExt: ['culture-extension.json', CultureExtension],
  periods: ['periods.json', Periods],
  dialogues: ['dialogue-extension.json', DialogueExtension],
  situations: ['situations.json', Situations],
  sceneSigns: ['scene-signs.json', SceneSigns],
  sources: ['sources.json', Sources],
  media: ['media.json', MediaRefs],
  localMedia: ['media-local.json', LocalMediaList],
  nav: ['navigation.json', Navigation],
} as const;

type Files = typeof FILES;
export type FileKey = keyof Files;
export type Raw = { [K in FileKey]: z.infer<Files[K][1]> };

export type Fetcher = (url: string) => Promise<Response>;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One file: fetched, parsed and checked. Network trouble is tried again (`pauses` ms apart); bad data is not. */
export async function loadFile<K extends FileKey>(key: K, base: string, fetcher: Fetcher, pauses: number[] = []): Promise<Raw[K]> {
  const [file, schema] = FILES[key];
  return readJson(file, schema as unknown as z.ZodType<Raw[K]>, base, fetcher, pauses);
}
export async function readJson<T>(file: string, schema: z.ZodType<T>, base: string, fetcher: Fetcher, pauses: number[] = []): Promise<T> {
  const read = async (attempt = 0): Promise<string> => {
    try {
      const res = await fetcher(`${base}content/${file}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      const pause = pauses[attempt];
      if (pause === undefined) throw new ContentError(file, 'network', String(e instanceof Error ? e.message : e));
      await wait(pause);
      return read(attempt + 1);
    }
  };
  const text = await read();
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new ContentError(file, 'json', String(e));
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new ContentError(file, 'schema', parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  return parsed.data;
}

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/g;
const approvedFlag = /^(yes|sim|true|x|1|approved)$/i;

/* ------------------------------------------------------------------ one builder per file */

const byOrder = <T extends { order: number }>(list: readonly T[]) => [...list].sort((a, b) => a.order - b.order);

/** What each file adds to Content. Domains (content/domains.ts) are sets of these files. */
export const PARTS = {
  core: (r: Raw['core']) => ({
    version: r.version,
    ui: r.ui,
    nav: r.nav,
    journey: byOrder(r.journey),
    cityIds: new Set(r.journey.map((x) => x.city)),
    staffOnly: new Set(r.staffOnly),
    pitchLevels: r.pitchLevels,
    thirdToneNote: r.thirdToneNote,
    fontGap: r.fontGap,
    chinese: r.chinese,
    art: new Map<string, ArtRef>(r.art.map((a) => [a.id, a])),
    artApproved: new Set(r.art.filter((a) => a.approved).map((a) => a.id)),
  }),
  dictionary: ({ characters, words, expressions }: Raw['dictionary']) => {
    const all: Entry[] = [...characters, ...words, ...expressions];
    const lessonsByRadical = new Map<string, Entry[]>();
    for (const ch of characters) lessonsByRadical.set(ch.radical, [...(lessonsByRadical.get(ch.radical) ?? []), ch]);
    const lessonGlyphs = new Set(characters.map((ch) => ch.text['zh-CN']));
    const counts = new Map<string, number>();
    for (const e of [...words, ...expressions]) for (const g of e.text['zh-CN'].match(CJK) ?? []) if (!lessonGlyphs.has(g)) counts.set(g, (counts.get(g) ?? 0) + 1);
    return {
      entries: new Map(all.map((e) => [e.id, e])),
      characters: characters as Entry[],
      words: words as Entry[],
      expressions: expressions as Entry[],
      byGlyph: new Map(all.map((e) => [e.text['zh-CN'], e])),
      lessonsByRadical,
      otherGlyphs: [...counts].map(([glyph, count]) => ({ glyph, count })).sort((a, b) => b.count - a.count || a.glyph.localeCompare(b.glyph)),
    };
  },
  audioIndex: (r: Raw['audioIndex']) => ({ audio: indexClips(r) }),
  radicals: (r: Raw['radicals']) => ({ radicals: new Map(r.map((x) => [x.id, x])), radicalList: r }),
  graph: (r: Raw['graph']) => ({ graph: r }),
  notes: (r: Raw['notes']) => ({ notes: r }),
  variants: (r: Raw['variants']) => ({ variants: r }),
  scenes: (r: Raw['scenes']) => ({ scenes: r }),
  travelExt: (r: Raw['travelExt']) => ({ sceneExt: new Map(r.map((x) => [x.sceneId, x])) }),
  dialogues: (r: Raw['dialogues']) => ({ dialogues: r }),
  situations: (r: Raw['situations']) => ({ situations: r }),
  sceneSigns: (r: Raw['sceneSigns']) => ({ sceneSigns: new Map(r.map((x) => [`${x.sceneId} ${x.signId}`, x])) }),
  journeyExt: (r: Raw['journeyExt']) => ({ cityExt: new Map(r.map((x) => [x.cityId, x])) }),
  culture: (r: Raw['culture']) => ({ culture: byOrder(r) }),
  cultureExt: (r: Raw['cultureExt']) => {
    const articlesByTopic = new Map<string, Article[]>();
    for (const a of r) for (const k of new Set([a.topicKey, ...(a.topicKeys ?? [])])) articlesByTopic.set(k, [...(articlesByTopic.get(k) ?? []), a]);
    return { articles: r, articlesByTopic };
  },
  periods: (r: Raw['periods']) => ({ periods: new Map(r.map((x) => [x.id, x])) }),
  sources: (r: Raw['sources']) => ({ sources: new Map(r.map((x) => [x.id, x])) }),
  media: (r: Raw['media']) => ({ media: new Map(r.map((x) => [x.id, x])) }),
  localMedia: (r: Raw['localMedia']) => ({ localMedia: new Map(r.map((x) => [x.id, x])) }),
  music: (r: Raw['music']) => ({ music: r }),
  songIndex: (r: Raw['songIndex']) => ({ songVerses: r }),
  tones: (r: Raw['tones']) => ({ tones: r }),
  syllables: (r: Raw['syllables']) => ({ syllables: r.map((v) => ({ guide: { 'pt-BR': v['pt-BR'], en: v.en }, examples: v.examples })) }),
  phonetics: (r: Raw['phonetics']) => ({ reference: r.reference }),
  writing: (r: Raw['writing']) => ({ writing: r }),
  strokes: (r: Raw['strokes']) => ({ strokes: new Map(Object.entries(r)) }),
} satisfies { [K in FileKey]?: (raw: Raw[K]) => Partial<Content> };

export type PartKey = keyof typeof PARTS;

/** Which file provides a Content field. Checked against PARTS in contentStore.test.ts. */
export const FIELD_FILE: Record<Exclude<keyof Content, 'review'>, PartKey> = {
  version: 'core', ui: 'core', nav: 'core', journey: 'core', cityIds: 'core', staffOnly: 'core', pitchLevels: 'core', thirdToneNote: 'core', fontGap: 'core', chinese: 'core', art: 'core', artApproved: 'core',
  entries: 'dictionary', characters: 'dictionary', words: 'dictionary', expressions: 'dictionary', byGlyph: 'dictionary', lessonsByRadical: 'dictionary', otherGlyphs: 'dictionary',
  audio: 'audioIndex',
  radicals: 'radicals', radicalList: 'radicals', graph: 'graph', notes: 'notes', variants: 'variants',
  scenes: 'scenes', sceneExt: 'travelExt', dialogues: 'dialogues', situations: 'situations', sceneSigns: 'sceneSigns',
  cityExt: 'journeyExt', culture: 'culture', articles: 'cultureExt', articlesByTopic: 'cultureExt', periods: 'periods', sources: 'sources', media: 'media', localMedia: 'localMedia',
  music: 'music', songVerses: 'songIndex', tones: 'tones', syllables: 'syllables', reference: 'phonetics', writing: 'writing', strokes: 'strokes',
};

/* ------------------------------------------------------------------ everything at once (tests, /review) */

type FullRaw = Omit<Raw, 'core' | 'audioIndex'>;
const FULL = (Object.keys(FILES) as FileKey[]).filter((k): k is keyof FullRaw => k !== 'core' && k !== 'audioIndex');

/** Reads the original files, not the derived ones, so tests can compare both. */
export async function loadContent(base = import.meta.env.BASE_URL, fetcher: Fetcher = (u) => fetch(u)): Promise<Content> {
  const values = await Promise.all(FULL.map((k) => loadFile(k, base, fetcher)));
  return buildContent(Object.fromEntries(FULL.map((k, i) => [k, values[i]])) as unknown as FullRaw);
}

/** The same facts core.json carries, taken from the original files. */
export function coreFromFiles(raw: FullRaw): CoreIndex {
  const entries = new Map(Object.values(raw.dictionary).flat().map((e) => [e.id, e as Entry]));
  const approved = new Set(raw.production.filter((p) => approvedFlag.test(p.approved ?? '')).map((p) => p.id));
  const staff = raw.dialogues.flatMap((d) => d.turns.filter((t) => t.role === 'staff').map((t) => t.ref));
  return {
    version: raw.version,
    ui: raw.ui,
    nav: raw.nav,
    journey: raw.journey,
    staffOnly: [...new Set(staff)].filter((id) => {
      const e = entries.get(id);
      return !!e && isAutoHidden(e);
    }),
    pitchLevels: raw.tones.pitchLevels,
    thirdToneNote: raw.tones.connected[0]!,
    fontGap: '',
    chinese: {},
    art: raw.art.map(({ id, path, ratio, alt }) => ({ id, path, ratio, alt, approved: approved.has(id) })),
  };
}

export function buildContent(raw: FullRaw): Content {
  const { characters, words, expressions } = raw.dictionary;
  const content = {
    ...PARTS.core(coreFromFiles(raw)),
    ...PARTS.dictionary(raw.dictionary),
    audio: indexAudio(raw.audio) as Map<string, Clip>,
    ...PARTS.radicals(raw.radicals),
    ...PARTS.graph(raw.graph),
    ...PARTS.notes(raw.notes),
    ...PARTS.variants(raw.variants),
    ...PARTS.scenes(raw.scenes),
    ...PARTS.travelExt(raw.travelExt),
    ...PARTS.dialogues(raw.dialogues),
    ...PARTS.situations(raw.situations),
    ...PARTS.sceneSigns(raw.sceneSigns),
    ...PARTS.journeyExt(raw.journeyExt),
    ...PARTS.culture(raw.culture),
    ...PARTS.cultureExt(raw.cultureExt),
    ...PARTS.periods(raw.periods),
    ...PARTS.sources(raw.sources),
    ...PARTS.media(raw.media),
    ...PARTS.localMedia(raw.localMedia),
    ...PARTS.music(raw.music),
    ...PARTS.songIndex(raw.songIndex),
    ...PARTS.tones(raw.tones),
    ...PARTS.syllables(raw.syllables),
    ...PARTS.phonetics(raw.phonetics),
    ...PARTS.writing(raw.writing),
    ...PARTS.strokes(raw.strokes),
  };
  const audio = { total: raw.version.audio?.total ?? 0, verified: Object.values(raw.audio).filter((j) => j.status === 'verified').length };
  return { ...content, review: reviewOf(content, audio, [...characters, ...words, ...expressions]) };
}

/** Editorial checks that need every file: missing references, tone counts, media still waiting. */
export function reviewOf(c: Omit<Content, 'review'>, audio: { total: number; verified: number }, all: Entry[] = [...c.entries.values()]): ReviewIssue[] {
  const review: ReviewIssue[] = [];
  const check = (area: string, ids: string[]) => {
    for (const id of ids) if (!c.entries.has(id)) review.push({ area, ref: id, detail: 'missing entry' });
  };
  const refs = (area: string, ids: string[], known: { has(id: string): boolean }, what: string) => {
    for (const id of ids) if (!known.has(id)) review.push({ area, ref: id, detail: `missing ${what}` });
  };
  c.graph.paths.forEach((p, i) => check(`graph.paths[${i}]`, p));
  c.journey.forEach((s) => check(`journey ${s.order}`, [s.city, ...s.links]));
  c.scenes.forEach((s) => check(s.id, [...s.anchors, s.showCard]));
  c.music.lines.forEach((l) => check(`music line ${l.id}`, l.vocab));
  c.culture.forEach((x) => check(`culture ${x.key}`, x.links));
  for (const e of all) {
    const hanzi = e.text['zh-CN'].match(CJK)?.length ?? 0;
    if (hanzi !== e.tone.length) review.push({ area: 'tone contour', ref: e.id, detail: 'tone count differs from glyph count; contour hidden' });
  }
  // The browser gets playable clips only; the size of the plan comes from version.json.
  if (audio.total - audio.verified) review.push({ area: 'audio', ref: 'audio.json', detail: `${audio.total - audio.verified} clips not yet produced or approved; playback controls hidden` });
  const unsynced = c.music.lines.filter((l) => l.startMs === null).length;
  if (unsynced) review.push({ area: 'music', ref: 'music.json', detail: `${unsynced} lines have no timestamp; line sync waits for a listener-supplied LRC` });
  if (c.artApproved.size < c.art.size)
    review.push({ area: 'art', ref: 'production.csv + art/approved.csv', detail: `${c.artApproved.size} of ${c.art.size} images approved; the rest show text placeholders` });
  for (const g of c.writing.glyphs) if (!c.strokes.has(g)) review.push({ area: 'writing', ref: g, detail: 'no stroke data; writing hidden for this glyph' });

  const sceneIds = new Set(c.scenes.map((x) => x.id));
  const topicKeys = new Set(c.culture.map((x) => x.key));
  for (const ce of c.cityExt.values()) {
    refs('journey-extension', [ce.cityId], c.cityIds, 'city');
    refs(`journey-extension ${ce.cityId}`, ce.sceneIds, sceneIds, 'scene');
    refs(`journey-extension ${ce.cityId}`, ce.cultureKeys, topicKeys, 'culture topic');
    for (const h of ce.highlights) {
      check(`journey-extension ${ce.cityId}/${h.id}`, h.entryIds);
      refs(`journey-extension ${ce.cityId}/${h.id}`, h.sourceIds, c.sources, 'source');
      refs(`journey-extension ${ce.cityId}/${h.id}`, h.mediaIds, c.media, 'media');
    }
  }
  for (const se of c.sceneExt.values()) {
    refs('travel-extension', [se.sceneId, ...se.relatedSceneIds], sceneIds, 'scene');
    check(`travel-extension ${se.sceneId}`, [...se.entryIds, ...se.groups.flatMap((g) => g.expressionIds)]);
  }
  const articleIds = new Set(c.articles.map((a) => a.id));
  for (const a of c.articles) {
    refs(`culture-extension ${a.id}`, [a.topicKey], topicKeys, 'culture topic');
    check(`culture-extension ${a.id}`, a.entryIds);
    refs(`culture-extension ${a.id}`, a.cityIds, c.cityIds, 'city');
    refs(`culture-extension ${a.id}`, [...a.sourceIds, ...(a.calendarNote?.sourceIds ?? [])], c.sources, 'source');
    refs(`culture-extension ${a.id}`, a.mediaIds, c.media, 'media');
    check(`culture-extension ${a.id}`, a.characterIds ?? []);
    refs(`culture-extension ${a.id}`, a.topicKeys ?? [], topicKeys, 'culture topic');
    refs(`culture-extension ${a.id}`, a.sceneIds ?? [], sceneIds, 'scene');
    refs(`culture-extension ${a.id}`, a.historicalPeriodIds ?? [], c.periods, 'period');
    refs(`culture-extension ${a.id}`, a.relatedArticleIds ?? [], articleIds, 'article');
  }
  for (const d of c.dialogues) {
    refs(`dialogue ${d.id}`, [d.sceneId], sceneIds, 'scene');
    check(`dialogue ${d.id}`, d.turns.map((t) => t.ref));
  }
  for (const s of c.situations) {
    refs(`situation ${s.id}`, [s.sceneId], sceneIds, 'scene');
    refs(`situation ${s.id}`, s.cityIds, c.cityIds, 'city');
    check(`situation ${s.id}`, [...s.entryIds, ...s.exchanges.flatMap((x) => [x.traveller, x.reply])]);
  }
  for (const s of c.sceneSigns.values()) {
    refs(`sign ${s.signId}`, [s.sceneId], sceneIds, 'scene');
    check(`sign ${s.signId}`, [s.signId, ...s.phrases]);
  }
  for (const [id] of c.media) if (!c.localMedia.has(id)) review.push({ area: 'image', ref: id, detail: 'not saved in the app; Meihua illustration shown instead' });
  return review;
}

/* ------------------------------------------------------------------ small lookups */

/** City names, landmarks and general terms are labelled differently in the UI. */
export function categoryOf(c: Pick<Content, 'cityIds'>, e: Entry): Category {
  // Only itinerary stops are badged as cities: topic "location" also holds languages,
  // countries and directions (中文, 巴西, 北方), so it is not a reliable city marker.
  if (c.cityIds.has(e.id)) return 'city';
  if (e.topic === 'heritage') return 'landmark';
  return 'general';
}

/** Component keys (graph.components) whose example list contains this glyph. */
export function componentsOf(c: Pick<Content, 'graph'>, glyph: string): string[] {
  return Object.entries(c.graph.components)
    .filter(([, list]) => list.includes(glyph))
    .map(([k]) => k);
}

/** Every distinct CJK glyph in the entry, in order. */
export function glyphsOf(e: Entry): string[] {
  return [...new Set(e.text['zh-CN'].match(CJK) ?? [])];
}

/** Paths in graph.json that include this id, with the index of the id. */
export function pathsThrough(c: Pick<Content, 'graph'>, id: string): { path: number; step: number }[] {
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

/** Something the reader may hear in a study situation: listed and searchable, but not a phrase of their own. */
export const isHeard = (e: Entry): boolean => 'heard' in e && !!e.heard;

export function occurrencesOf(c: Pick<Content, 'graph' | 'entries'>, glyph: string, excludeId?: string): Entry[] {
  return (c.graph.occurrences[glyph] ?? [])
    .filter((id) => id !== excludeId)
    .map((id) => c.entries.get(id))
    .filter((e): e is Entry => !!e && !isAutoHidden(e));
}

export function notesFor(c: Pick<Content, 'notes'>, zh: string): Note[] {
  return c.notes.filter((n) => n.anchor === zh);
}

export function variantFor(c: Pick<Content, 'variants'>, zh: string): Variant | undefined {
  return c.variants.find((v) => v.simple === zh || v.focus === zh);
}
