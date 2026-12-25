import { z } from 'zod';

/**
 * Zod contracts for the Meihua kit (schema 1.0, docs/DATA.md).
 * All content is untrusted plain text. Nothing here is ever rendered as HTML.
 */

export const LOCALES = ['pt-BR', 'en', 'zh-CN'] as const;
export type Locale = (typeof LOCALES)[number];

const text = z.string().min(1);
export const Trilingual = z.object({ 'pt-BR': text, en: text, 'zh-CN': text });
export type Trilingual = z.infer<typeof Trilingual>;

export const Guide = z.object({ 'pt-BR': text, en: text });
export type Guide = z.infer<typeof Guide>;

const Tone = z.number().int().min(0).max(4);

/**
 * Public payloads carry no internal.pinyin or sandhi rule names: the content build
 * strips them (scripts/sync-content.mjs). Tone lists are checked against the glyphs.
 */
const Reading = z.object({
  guide: Guide,
  tone: z.array(Tone),
});

const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/g;
const refine = <T extends { tone: number[]; text: { 'zh-CN': string } }>(x: T) =>
  (x.text['zh-CN'].match(CJK_RE)?.length ?? 0) === x.tone.length;

export const CharacterEntry = Reading.extend({
  id: z.string().regex(/^C\d{4}$/),
  topic: z.string(),
  text: Trilingual,
  strokes: z.number().int().positive(),
  radical: z.string().regex(/^R\d{3}$/),
  contextCheck: z.boolean().optional(),
}).refine(refine, 'tone/syllable length mismatch');

export const WordEntry = Reading.extend({
  id: z.string().regex(/^W\d{4}$/),
  topic: z.string(),
  text: Trilingual,
  pair: z.string().optional(),
}).refine(refine, 'tone/syllable length mismatch');

export const ExpressionEntry = Reading.extend({
  id: z.string().regex(/^E\d{4}$/),
  topic: z.string(),
  text: Trilingual,
  fusion: z.array(z.number().int()).optional(),
  personalExample: z.boolean().optional(),
  neverAutoShow: z.boolean().optional(),
  /** Said by somebody else in a study situation: to be understood, never offered as the reader's own phrase. */
  heard: z.boolean().optional(),
}).refine(refine, 'tone/syllable length mismatch');

export const Dictionary = z.object({
  characters: z.array(CharacterEntry),
  words: z.array(WordEntry),
  expressions: z.array(ExpressionEntry),
});
export type Dictionary = z.infer<typeof Dictionary>;
export type CharacterEntry = z.infer<typeof CharacterEntry>;
export type WordEntry = z.infer<typeof WordEntry>;
export type ExpressionEntry = z.infer<typeof ExpressionEntry>;
export type Entry = CharacterEntry | WordEntry | ExpressionEntry;

export const Radical = Reading.extend({
  id: z.string().regex(/^R\d{3}$/),
  n: z.number().int().min(1).max(214),
  text: Trilingual,
  forms: z.array(z.string()),
  strokes: z.number().int().positive(),
});
export type Radical = z.infer<typeof Radical>;
export const Radicals = z.array(Radical);

export const Graph = z.object({
  occurrences: z.record(z.string(), z.array(z.string())),
  components: z.record(z.string(), z.array(z.string())),
  paths: z.array(z.array(z.string())),
});
export type Graph = z.infer<typeof Graph>;

export const JourneyStop = z.object({
  order: z.number().int(),
  city: z.string(),
  links: z.array(z.string()),
  art: z.string(),
  stamp: z.string(),
});
export const Journey = z.array(JourneyStop);
export type JourneyStop = z.infer<typeof JourneyStop>;

export const Scene = z.object({
  id: z.string(),
  title: Trilingual,
  anchors: z.array(z.string()),
  showCard: z.string(),
});
export const Scenes = z.array(Scene);
export type Scene = z.infer<typeof Scene>;

export const MusicLine = Reading.extend({
  id: z.number().int(),
  text: Trilingual,
  vocab: z.array(z.string()),
  startMs: z.number().int().nonnegative().nullable(),
});
export const Music = z.object({
  title: z.string(),
  artist: z.string(),
  mode: z.string(),
  sync: z.string(),
  offsetMs: z.number().int(),
  lyricsPublic: z.boolean(),
  lines: z.array(MusicLine),
  themes: z.array(z.array(z.string())),
});
export type Music = z.infer<typeof Music>;
export type MusicLine = z.infer<typeof MusicLine>;

export const Culture = z.array(
  z.object({ key: z.string(), order: z.number().int(), title: Trilingual, body: Trilingual, links: z.array(z.string()) }),
);
export type CultureTopic = z.infer<typeof Culture>[number];

export const Notes = z.array(z.object({ anchor: z.string(), body: Trilingual }));
export type Note = z.infer<typeof Notes>[number];

export const Variants = z.array(z.object({ simple: z.string(), traditional: z.string(), focus: z.string() }));
export type Variant = z.infer<typeof Variants>[number];

export const UiStrings = z.record(z.string(), Trilingual);

export const AudioJob = z.object({
  refs: z.array(z.string()),
  source: z.string(),
  voice: z.string(),
  rate: z.string(),
  path: z.string().regex(/^public\/audio\/(?:zh-CN\/[a-z-]+\/)?[0-9a-f]{16}\.mp3$/),
  check: z.string(),
  status: z.string(),
});
export const AudioPlan = z.record(z.string(), AudioJob);
export type AudioJob = z.infer<typeof AudioJob>;

export const ArtItem = z.object({
  id: z.string(),
  path: z.string().regex(/^public\/art\/[a-z0-9-]+\.webp$/),
  ratio: z.string().regex(/^\d+:\d+$/),
  /** Empty alt marks purely decorative layers (hero, mist, paper). */
  alt: z.object({ 'pt-BR': z.string(), en: z.string(), 'zh-CN': z.string() }),
  placement: z.string(),
  prompt: z.string(),
  fallback: z.string(),
  generator: z.string(),
  status: z.string(),
});
export const ArtManifest = z.array(ArtItem);
export type ArtItem = z.infer<typeof ArtItem>;

export const ArtProduction = z.array(
  z.object({ id: z.string(), ratio: z.string(), path: z.string(), status: z.string(), approved: z.string().optional(), notes: z.string().optional() }),
);

const ToneTextItem = Trilingual;
export const Tones = z.object({
  orientation: z.array(ToneTextItem),
  tones: z.array(ToneTextItem),
  pairs: z.array(ToneTextItem),
  connected: z.array(ToneTextItem),
  practice: z.array(ToneTextItem),
  sounds: z.array(ToneTextItem),
  pitchLevels: z.record(z.string(), z.array(z.number().int().min(1).max(5))),
  minimalSet: z.array(Reading.extend({ text: Trilingual })),
});
export type Tones = z.infer<typeof Tones>;

export const Writing = z.object({
  optional: z.boolean(),
  scoring: z.boolean(),
  glyphs: z.array(z.string()),
  steps: z.array(Trilingual),
});

export const ContentVersion = z.object({
  kit: z.string(),
  extension: z.string().nullable().optional(),
  status: z.string(),
  content: z.string(),
  audio: z.object({ total: z.number().int(), verified: z.number().int() }).optional(),
});

/* ---------- Extension 4.0-complement-1 (extension/docs/CONTRATO.md) ---------- */
const Ids = z.array(z.string());
export const Highlight = z.object({ id: z.string(), title: Trilingual, body: Trilingual, observe: Trilingual, sourceIds: Ids, entryIds: Ids, mediaIds: Ids });
export const CityExtension = z.object({ cityId: z.string(), artId: z.string(), intro: Trilingual, sceneIds: Ids, cultureKeys: Ids, highlights: z.array(Highlight) });
export const JourneyExtension = z.array(CityExtension);
export type CityExtension = z.infer<typeof CityExtension>;
export type Highlight = z.infer<typeof Highlight>;

export const CalendarNote = z.object({ date: z.string(), title: Trilingual, body: Trilingual, sourceIds: Ids });
export const Article = z.object({
  topicKey: z.string(),
  id: z.string(),
  title: Trilingual,
  body: Trilingual,
  observe: Trilingual,
  sourceIds: Ids,
  entryIds: Ids,
  cityIds: Ids,
  mediaIds: Ids,
  calendarNote: CalendarNote.optional(),
  /* Articles that came in an editorial pack (src/editorial/schema.ts) may bring more; those of the extension have none of this. */
  slug: z.string().optional(),
  subtitle: Trilingual.optional(),
  summary: Trilingual.optional(),
  topicKeys: Ids.optional(),
  landmarkIds: Ids.optional(),
  sceneIds: Ids.optional(),
  historicalPeriodIds: Ids.optional(),
  characterIds: Ids.optional(),
  relatedArticleIds: Ids.optional(),
  learningObjectives: z.array(Trilingual).optional(),
  readingMinutes: z.number().int().positive().optional(),
  sourceKind: z.string().optional(),
  version: z.number().int().positive().optional(),
  pack: z.string().optional(),
  /** Words the text itself explains, so that the list at the end does not repeat them. */
  inText: Ids.optional(),
  /** The text has its own invitation to practise, so the one at the end is left out. */
  practiceInText: z.boolean().optional(),
  /** The rest of a long text, fetched when it is opened. Named after its content: a stored copy is never out of date. */
  bodySrc: z.string().regex(/^articles\/[a-z0-9-]+\.[0-9a-f]{12}\.json$/).optional(),
});
export const CultureExtension = z.array(Article);
/** periods.json: dynasties, periods and events of the editorial packs. Empty until one brings them. */
export const Periods = z.array(z.object({ id: z.string(), title: Trilingual, kind: z.enum(['dynasty', 'period', 'event']), from: z.number().int(), to: z.number().int().nullable(), when: Trilingual, text: Trilingual.optional(), sourceIds: Ids, version: z.number().int().positive() }));
export type Period = z.infer<typeof Periods>[number];
export type Article = z.infer<typeof Article>;

export const SceneGroup = z.object({ id: z.string(), title: Trilingual, expressionIds: Ids });
export const SceneExtension = z.object({
  sceneId: z.string(),
  intro: Trilingual,
  recognise: Trilingual,
  practicalNote: Trilingual,
  entryIds: Ids,
  groups: z.array(SceneGroup),
  relatedSceneIds: Ids,
  cityIds: Ids,
});
export const TravelExtension = z.array(SceneExtension);
export type SceneExtension = z.infer<typeof SceneExtension>;

/**
 * situations.json: small study situations inside the scenes (scripts/lib/travel-modules.mjs). `groups` holds only what
 * the traveller says; each `reply` is an example of what may be heard. `links` are the literal ones, term in phrase.
 */
export const Situation = z.object({
  id: z.string(),
  sceneId: z.string(),
  cityIds: Ids,
  title: Trilingual,
  entryIds: Ids,
  groups: z.array(SceneGroup),
  exchanges: z.array(z.object({ traveller: z.string(), reply: z.string() })),
  links: z.array(z.object({ term: z.string(), phrase: z.string(), role: z.enum(['traveller', 'reply']) })),
});
export const Situations = z.array(Situation);

/** scene-signs.json: the phrases each sign of a scene suggests, in order. `literal`: those in which it is written. */
export const SceneSign = z.object({ sceneId: z.string(), signId: z.string(), phrases: Ids, literal: Ids });
export const SceneSigns = z.array(SceneSign);
export type SceneSign = z.infer<typeof SceneSign>;
export type Situation = z.infer<typeof Situation>;

export const Dialogue = z.object({
  id: z.string(),
  sceneId: z.string(),
  title: Trilingual,
  turns: z.array(z.object({ ref: z.string(), role: z.enum(['traveller', 'staff']), voice: z.string(), showCardAllowed: z.literal(false) })),
});
export const DialogueExtension = z.array(Dialogue);
export type Dialogue = z.infer<typeof Dialogue>;

export const Source = z.object({ id: z.string(), title: z.string(), url: z.string().url().startsWith('https://'), publisher: z.string(), accessed: z.string(), purpose: z.string() });
export const Sources = z.array(Source);
export type Source = z.infer<typeof Source>;

export const MediaRef = z.object({
  id: z.string(),
  caption: Trilingual,
  url: z.string().startsWith('https://'),
  author: z.string(),
  license: z.string(),
  licenseUrl: z.string().startsWith('https://'),
  usage: z.string(),
  status: z.string(),
  creditRequired: z.boolean(),
});
export const MediaRefs = z.array(MediaRef);
export type MediaRef = z.infer<typeof MediaRef>;

const NavChild = z.object({ label: Trilingual, route: z.string(), availability: z.string().optional() });
export const Navigation = z.object({
  primary: z.array(z.object({ id: z.string(), label: Trilingual, route: z.string(), icon: z.string(), children: z.array(NavChild) })),
  global: z.object({ travelShortcut: z.object({ route: z.string(), label: Trilingual }) }).passthrough(),
  match: z.record(z.string(), z.string()),
  flags: z.object({
    writingEnabled: z.boolean(),
    learnerReviewEnabled: z.boolean(),
    editorialReviewNavEnabled: z.boolean(),
    personalExamplesAutoShow: z.boolean(),
    songPlaybackEnabled: z.union([z.boolean(), z.string()]),
  }),
  passport: z.object({ action: Trilingual, undo: Trilingual, description: Trilingual }).passthrough(),
});
export type Navigation = z.infer<typeof Navigation>;

/* ---------- Derived files (scripts/sync-content.mjs): same facts, smaller shape, no new content ---------- */

/** What ArtSlot needs to draw a picture; production fields (prompt, generator) stay out of the browser. */
export const ArtRef = ArtItem.pick({ id: true, path: true, ratio: true, alt: true }).extend({ approved: z.boolean() });

/** core.json: everything the shell needs before any page content arrives. */
export const CoreIndex = z.object({
  version: ContentVersion,
  ui: UiStrings,
  nav: Navigation,
  journey: Journey,
  /** Staff answers that may only appear inside an opened dialogue. */
  staffOnly: Ids,
  pitchLevels: Tones.shape.pitchLevels,
  /** tones.connected[0]: the documented rule for a short 3 + 3 word. */
  thirdToneNote: Trilingual,
  art: z.array(ArtRef),
  /** Characters in the content that the bundled font subsets lack; normally empty. */
  fontGap: z.string().default(''),
  /** Chinese for interface strings, approved in an editorial pack: key → text. */
  chinese: z.record(z.string(), z.string().min(1)).default({}),
});
export type CoreIndex = z.infer<typeof CoreIndex>;

/** audio-index.json: [clip id, folder, voice, refs] for every clip that may be played. */
export const AudioIndex = z.object({
  voices: z.array(z.string()),
  folders: z.array(z.string().regex(/^public\/audio\/(?:zh-CN\/[a-z-]+\/)?$/)),
  clips: z.array(z.tuple([z.string().regex(/^[0-9a-f]{16}$/), z.number().int().nonnegative(), z.number().int().nonnegative(), Ids])),
});
export type AudioIndex = z.infer<typeof AudioIndex>;

/** song-index.json: the entry behind each sung word; null where the dictionary has none. */
export const SongIndex = z.array(
  z.object({
    id: z.string().regex(/^v\d{2}$/),
    /** As sung and printed: traditional characters. */
    zh: z.string().min(1),
    tokens: z.array(z.object({ id: z.string(), zh: z.string().min(1), entry: z.string().regex(/^[CWE]\d{4}$/).nullable() })),
    occurrences: Ids,
  }),
);
export type SongVerse = z.infer<typeof SongIndex>[number];

const Src = z.string().regex(/^\/culture\/[a-z0-9/-]+\.(?:webp|avif)$/);
/** media-local.json: documentary images saved in public/culture (tools/media). */
export const LocalMedia = z.object({
  id: z.string(),
  kind: z.enum(['photograph', 'artwork']),
  origin: z.enum(['commons', 'met']),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  thumbnailSrc: Src,
  cardSrc: Src,
  readingSrc: Src,
  /** Real pixel widths of the three files, for srcset. */
  widths: z.tuple([z.number().int().positive(), z.number().int().positive(), z.number().int().positive()]),
  tint: z.string().nullable(),
  attribution: z.string(),
  transformation: z.string(),
});
export const LocalMediaList = z.array(LocalMedia);
export type LocalMedia = z.infer<typeof LocalMedia>;

/** syllables.json values only: the build drops the syllable keys, which are pinyin. */
export const Syllables = z.array(z.object({ 'pt-BR': z.string().min(1), en: z.string().min(1), examples: z.array(z.string()) }));
export type SyllableGroup = { guide: Guide; examples: string[] };

export const Phonetics = z.object({ reference: Trilingual });

/** Make Me a Hanzi stroke data (1024 grid, y up from baseline 900). */
export const Strokes = z.record(z.string(), z.object({ strokes: z.array(z.string()), medians: z.array(z.array(z.tuple([z.number(), z.number()]))) }));
export type StrokeData = z.infer<typeof Strokes>[string];
