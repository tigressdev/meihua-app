import { ContentError, readJson, type Fetcher } from '../content/store';
import { ArticleBody } from './schema';

const kept = new Map<string, Promise<ArticleBody>>();

/** The rest of a long article. Asked for once; a failure is forgotten, so that trying again really tries. */
export function loadBody(src: string, base: string = import.meta.env.BASE_URL, fetcher: Fetcher = (u) => fetch(u), pauses = [350, 1100]): Promise<ArticleBody> {
  let p = kept.get(src);
  if (!p) {
    p = readJson(src, ArticleBody, base, fetcher, pauses).catch((e: unknown) => {
      kept.delete(src);
      throw e instanceof ContentError ? e : new ContentError(src, 'network', String(e));
    });
    kept.set(src, p);
  }
  return p;
}
