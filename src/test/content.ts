import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadContent, type Content } from '../content/store';

const dir = join(process.cwd(), 'public', 'content');
export const fsFetcher = async (url: string) => {
  const file = url.split('/content/')[1]!;
  return new Response(readFileSync(join(dir, file), 'utf8'), { status: 200 });
};
let cached: Promise<Content> | null = null;
export const realContent = () => (cached ??= loadContent('/', fsFetcher));
