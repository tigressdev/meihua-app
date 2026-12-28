import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { installedPacks, overlay } from '../../scripts/lib/editorial.mjs';
import { ContentStore } from '../content/contentStore';
import type { Article, CultureTopic, MediaRef, Source } from '../content/schemas';
import { loadContent, type Content } from '../content/store';

const dir = join(process.cwd(), 'public', 'content');
export const fsFetcher = async (url: string) => {
  const file = url.split('/content/')[1]!;
  return new Response(readFileSync(join(dir, file), 'utf8'), { status: 200 });
};
let cached: Promise<Content> | null = null;
/** Every original file at once: for tests about the content itself. */
export const realContent = () => (cached ??= loadContent('/', fsFetcher));

/**
 * What the sources add up to: the approved kit and extension, and whatever editorial packs are installed.
 * Tests count against this, so that a new pack never breaks them and a lost item always does.
 */
export function sources() {
  const read = (p: string) => JSON.parse(readFileSync(join(process.cwd(), p), 'utf8')) as unknown;
  const base = {
    topics: read('kit/data/culture.json') as CultureTopic[],
    articles: read('extension/data/culture-extension.json') as Article[],
    sources: read('extension/data/sources.json') as Source[],
    media: read('extension/data/media.json') as MediaRef[],
  };
  const packs = installedPacks(join(process.cwd(), 'editorial'));
  const all = overlay(packs, base);
  const dictionary = [read('kit/data/dictionary.json'), read('extension/data/dictionary-extension.json'), all.dictionary] as { words: object[]; expressions?: object[] }[];
  const words = dictionary.reduce((n, d) => n + d.words.length, 0);
  const expressions = dictionary.reduce((n, d) => n + (d.expressions?.length ?? 0), 0);
  return { ...all, words, expressions, base };
}

/** What the app uses: domains on demand, here reading public/content from disk. */
export const realStore = (fetcher = fsFetcher) => new ContentStore('/', fetcher, []);
