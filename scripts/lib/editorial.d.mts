import type { Article, MediaRef, Period, Source, CultureTopic } from '../../src/content/schemas';

export function textHash(text: string): string;
export function installedPacks(folder: string, options?: { restore?: boolean }): Record<string, unknown>[];
export function overlay(
  packs: readonly object[],
  base: { topics: CultureTopic[]; articles: Article[]; sources: Source[]; media: MediaRef[] },
): {
  topics: CultureTopic[];
  sources: Source[];
  media: MediaRef[];
  articles: Article[];
  periods: Period[];
  /** Address below content/ → text of the file. */
  bodies: Map<string, string>;
  chinese: Record<string, string>;
  dictionary: { characters: object[]; words: object[]; expressions: object[] };
};
