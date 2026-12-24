/** Names shared by the service worker and the download manager. */
export const APP_CACHE = 'meihua-app-';
/** Files of the packs the reader downloaded. */
export const PACK_CACHE = 'meihua-packs-v1';
/** Pictures seen and clips heard while online: a limited convenience, not a promise. */
export const SEEN_CACHE = 'meihua-seen-v1';
/** The reader's own recording, opened from the device. Never uploaded, never part of a pack. */
export const PERSONAL_CACHE = 'meihua-personal-v1';
export const HASH_HEADER = 'x-meihua-hash';
/** Asks the worker to answer as if there were no network: the rehearsal in the downloads page. */
export const REHEARSAL_HEADER = 'x-meihua-offline';
/** Marks the download manager's own requests: straight to the network, not kept a second time as "seen". */
export const DIRECT_HEADER = 'x-meihua-direct';
export const SEEN_LIMIT = 300;

export type Route =
  /** A page of the app: the stored index.html, whatever the path. */
  | 'page'
  /** Part of the app itself, stored as one consistent version. */
  | 'app'
  /** Audio, pictures and long articles: from a pack if downloaded, otherwise from the network. */
  | 'media'
  /** Not ours to answer; the browser does what it always does. */
  | 'pass';

const hasExtension = (path: string) => /\.[a-z0-9]+$/i.test(path);

export function routeFor(req: { url: string; method: string; mode: string }, origin: string, appFiles: ReadonlySet<string>): Route {
  const url = new URL(req.url);
  if (url.origin !== origin || (req.method !== 'GET' && req.method !== 'HEAD')) return 'pass';
  const path = url.pathname;
  if (appFiles.has(path)) return req.mode === 'navigate' && path === '/index.html' ? 'page' : 'app';
  if (hasExtension(path)) return /^\/(audio|art|culture|media|content\/articles)\//.test(path) ? 'media' : 'pass';
  // A missing sound, picture or data file must stay missing; only real page addresses get the app.
  return req.mode === 'navigate' ? 'page' : 'pass';
}

/** Other sizes of the same picture, nearest first, for when the exact one was not stored. */
export function otherSizes(path: string): string[] {
  const m = /^\/culture\/(?:(card|thumb)\/)?([^/]+\.webp)$/.exec(path);
  if (!m) return [];
  const [, size, name] = m;
  const all = { reading: `/culture/${name}`, card: `/culture/card/${name}`, thumb: `/culture/thumb/${name}` };
  return size === 'thumb' ? [all.card, all.reading] : size === 'card' ? [all.reading, all.thumb] : [all.card, all.thumb];
}

export async function sha256Short(data: ArrayBuffer): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(d.subarray(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A complete answer worth keeping. A page of HTML in place of a file is not one. */
export function isGoodFile(path: string, res: Response): boolean {
  if (res.status !== 200) return false;
  const type = res.headers.get('content-type') ?? '';
  return path.endsWith('.html') || !type.includes('text/html');
}
