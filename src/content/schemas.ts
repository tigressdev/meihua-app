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
});
export const CultureExtension = z.array(Article);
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

/** syllables.json values only: the build drops the syllable keys, which are pinyin. */
export const Syllables = z.array(z.object({ 'pt-BR': z.string().min(1), en: z.string().min(1), examples: z.array(z.string()) }));
export type SyllableGroup = { guide: Guide; examples: string[] };

export const Phonetics = z.object({ reference: Trilingual });

/** Make Me a Hanzi stroke data (1024 grid, y up from baseline 900). */
export const Strokes = z.record(z.string(), z.object({ strokes: z.array(z.string()), medians: z.array(z.array(z.tuple([z.number(), z.number()]))) }));
export type StrokeData = z.infer<typeof Strokes>[string];
