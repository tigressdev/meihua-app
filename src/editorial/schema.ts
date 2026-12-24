import { z } from 'zod';
import { CalendarNote, Dictionary, MediaRef, Source, Trilingual, type Article } from '../content/schemas';

/**
 * Editorial packs (docs/EDITORIAL_IMPORT.md): how new articles, topics, periods, sources, pictures and words
 * reach the app without touching the locked kit/ and extension/. A pack is one JSON file of plain text; nothing
 * in it is ever rendered as HTML. An article of the extension is a valid article here (see `upgrade`).
 */
export const PACK_FORMAT = 1;

const Slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'só letras minúsculas sem acento, números e hífen');
const EntryId = z.string().regex(/^[CWE]\d{4}$/, 'código de verbete (C0001, W0001, E0001)');
const Ids = z.array(z.string().min(1)).default([]);
const L = Trilingual;

/* ------------------------------------------------------------------ blocks of an article */

const Moment = z.union([
  /** A period described once in `periods` and used by any article. */
  z.strictObject({ periodId: Slug }),
  z.strictObject({ when: L, title: L, text: L.optional(), sourceIds: Ids }),
]);

const BLOCKS = [
  z.strictObject({ type: z.literal('paragraph'), text: L }),
  z.strictObject({ type: z.literal('heading'), text: L, level: z.union([z.literal(2), z.literal(3)]).default(2) }),
  z.strictObject({ type: z.literal('figure'), mediaId: z.string().min(1), text: L.optional() }),
  z.strictObject({ type: z.literal('gallery'), mediaIds: z.array(z.string().min(1)).min(2).max(12), text: L.optional() }),
  z.strictObject({ type: z.literal('timeline'), title: L.optional(), items: z.array(Moment).min(1) }),
  /** Somebody's words: always with who said them and where that can be read. */
  z.strictObject({ type: z.literal('quote'), text: L, by: L, sourceId: z.string().min(1) }),
  z.strictObject({ type: z.literal('vocabulary'), entryIds: z.array(EntryId).min(1).max(24), text: L.optional() }),
  z.strictObject({ type: z.literal('characterBreakdown'), entryId: EntryId, text: L.optional() }),
  z.strictObject({ type: z.literal('contextualObservation'), text: L }),
  z.strictObject({ type: z.literal('linkedCity'), cityId: EntryId, text: L.optional() }),
  z.strictObject({ type: z.literal('linkedScene'), sceneId: z.string().min(1), text: L.optional() }),
  z.strictObject({ type: z.literal('relatedArticles'), articleIds: z.array(Slug).min(1).max(6) }),
  /** Practice with the words of the article. */
  z.strictObject({ type: z.literal('practice'), text: L.optional() }),
] as const;
export const Block = z.discriminatedUnion('type', BLOCKS);
export type Block = z.infer<typeof Block>;
export type BlockType = Block['type'];
export const BLOCK_TYPES = BLOCKS.map((b) => b.shape.type.value) as BlockType[];

/* ------------------------------------------------------------------ what a pack can carry */

/** draft: being written. review: waits for Helen. approved: the only state that reaches the app. */
export const EDITORIAL_STATUS = ['draft', 'review', 'approved'] as const;
/** sourced: every fact is in the listed sources. adapted: rewritten from one of them. editorial: an observation of the house. */
export const SOURCE_KINDS = ['sourced', 'adapted', 'editorial'] as const;

export const EditorialArticle = z.strictObject({
  id: Slug,
  /** Another address for the same article; the id never changes. */
  slug: Slug.optional(),
  title: L,
  subtitle: L.optional(),
  /** One or two sentences for lists. */
  summary: L.optional(),
  /** The opening paragraph. Longer texts go on in `blocks`. */
  body: L,
  blocks: z.array(Block).default([]),
  /** The first one is where the article lives; it is listed under the others too. */
  topicKeys: z.array(z.string().min(1)).min(1),
  cityIds: z.array(EntryId).default([]),
  landmarkIds: Ids,
  sceneIds: Ids,
  historicalPeriodIds: Ids,
  entryIds: z.array(EntryId).default([]),
  characterIds: z.array(EntryId).default([]),
  mediaIds: Ids,
  sourceIds: Ids,
  relatedArticleIds: Ids,
  learningObjectives: z.array(L).default([]),
  /** "O que observar". */
  observation: L,
  calendarNote: CalendarNote.optional(),
  readingMinutes: z.number().int().min(1).max(60).optional(),
  editorialStatus: z.enum(EDITORIAL_STATUS),
  sourceKind: z.enum(SOURCE_KINDS),
  version: z.number().int().min(1),
});
export type EditorialArticle = z.infer<typeof EditorialArticle>;

export const HistoricalPeriod = z.strictObject({
  id: Slug,
  title: L,
  kind: z.enum(['dynasty', 'period', 'event']),
  /** Years; negative before our era. `to` is null for a single year or something that goes on. */
  from: z.number().int(),
  to: z.number().int().nullable(),
  /** The dates as they should be read: "1368–1644". */
  when: L,
  text: L.optional(),
  sourceIds: z.array(z.string().min(1)).min(1),
  version: z.number().int().min(1),
});
export type HistoricalPeriod = z.infer<typeof HistoricalPeriod>;

/** Same shape as the twelve topics of the kit. */
export const EditorialTopic = z.strictObject({ key: Slug, order: z.number().int(), title: L, body: L, links: z.array(EntryId).default([]) });

const Han = z.string().min(1);
/** Translations asked for in reports/editorial/linguistic-backlog.csv: interface strings that exist in PT and EN only. */
export const UiChinese = z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/), z.strictObject({ 'zh-CN': Han }));

export const SECTIONS = ['topics', 'periods', 'sources', 'media', 'articles', 'characters', 'words', 'expressions', 'ui'] as const;
export type Section = (typeof SECTIONS)[number];

export const PackHead = z.strictObject({
  format: z.literal(PACK_FORMAT),
  packId: Slug,
  /** 1, 2, 3… A pack that changes needs a higher number. */
  version: z.number().int().min(1),
  title: z.string().min(1),
  createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'data no formato AAAA-MM-DD'),
  /** incremental: what is not mentioned stays as it was. complete: this file is the whole pack. */
  mode: z.enum(['incremental', 'complete']).default('incremental'),
  /** Approved items this pack may take the place of, named one by one: "article:north-south". */
  replaces: z.array(z.string().regex(/^(topic|source|media|article):.+/, 'use tipo:id, por exemplo article:north-south')).default([]),
});
export type PackHead = z.infer<typeof PackHead>;

/** One item of each section, checked one by one so that a bad item does not hide the others. */
export const ITEM = {
  topics: EditorialTopic,
  periods: HistoricalPeriod,
  sources: Source,
  media: MediaRef.extend({ apiUrl: z.string().startsWith('https://').optional(), kind: z.enum(['photograph', 'artwork']).optional() }),
  articles: EditorialArticle,
  /** Same contracts as the dictionary, tones checked against the characters. */
  characters: Dictionary.shape.characters.element,
  words: Dictionary.shape.words.element,
  expressions: Dictionary.shape.expressions.element,
} as const;

/* ------------------------------------------------------------------ the 25 articles that already exist */

/** Accepts the names used by the extension (topicKey, observe) and gives them the names of this contract. */
export function upgrade(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const { topicKey, observe, ...rest } = raw as Record<string, unknown>;
  const old = topicKey !== undefined || observe !== undefined;
  return {
    ...(old ? { editorialStatus: 'approved', sourceKind: Array.isArray(rest.sourceIds) && rest.sourceIds.length ? 'sourced' : 'editorial', version: 1 } : {}),
    ...(topicKey !== undefined ? { topicKeys: [topicKey] } : {}),
    ...(observe !== undefined ? { observation: observe } : {}),
    ...rest,
  };
}
export const fromExtension = (a: Article): EditorialArticle => EditorialArticle.parse(upgrade(a));

/* ------------------------------------------------------------------ what the app downloads for one article */

/** content/articles/<id>.<hash>.json. Periods are already written out, so the page needs nothing else. */
export const ArticleBody = z.object({ id: z.string(), version: z.number().int(), blocks: z.array(Block) });
export type ArticleBody = z.infer<typeof ArticleBody>;
