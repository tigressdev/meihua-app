import { PERSONAL_CACHE } from '../sw/routing';
import { forgetProbe } from './clips';
import { parseWordLrc } from './karaoke';

/**
 * The reader's own copy of the song. The published app has the timing but not the recording, so she can
 * bring hers from the device: it is stored there, answered by the service worker (also without a network)
 * and never uploaded. The player then works exactly as it does with the file in place.
 */
export interface SongTiming {
  url: string;
  credit: string;
  /** End of the last sung line: a recording that stops before it is not the one that was timed. */
  sungUntilMs: number;
}

const DIR = `${import.meta.env.BASE_URL}media/song/`;

export async function songTiming(): Promise<SongTiming | null> {
  try {
    const text = async (name: string) => {
      const r = await fetch(DIR + name);
      return r.ok ? r.text() : '';
    };
    const man = JSON.parse(await text('manifest.json')) as { audio?: string; words?: string; credit?: string };
    if (!/^[\w.-]+$/.test(man.audio ?? '') || !/^[\w.-]+$/.test(man.words ?? '')) return null;
    const last = parseWordLrc(await text(man.words!)).at(-1);
    return last ? { url: DIR + man.audio!, credit: man.credit ?? '', sungUntilMs: last.startMs } : null;
  } catch {
    return null;
  }
}

function secondsOf(file: Blob): Promise<number | null> {
  return new Promise((done) => {
    const url = URL.createObjectURL(file);
    const a = new Audio();
    const end = (v: number | null) => {
      clearTimeout(timer);
      a.removeAttribute('src');
      URL.revokeObjectURL(url);
      done(v);
    };
    const timer = setTimeout(() => end(null), 15_000);
    a.preload = 'metadata';
    a.onloadedmetadata = () => end(Number.isFinite(a.duration) ? a.duration : null);
    a.onerror = () => end(null);
    a.src = url;
  });
}

export type Kept = 'kept' | 'short' | 'unreadable' | 'noRoom';

export async function keepRecording(file: File, timing: SongTiming): Promise<Kept> {
  const seconds = await secondsOf(file);
  if (seconds === null) return 'unreadable';
  if (seconds * 1000 < timing.sungUntilMs) return 'short';
  try {
    const headers = { 'content-type': file.type.startsWith('audio/') ? file.type : 'audio/mpeg', 'content-length': String(file.size) };
    await (await caches.open(PERSONAL_CACHE)).put(timing.url, new Response(file, { headers }));
  } catch {
    return 'noRoom';
  }
  forgetProbe(timing.url);
  return 'kept';
}

/** The stored recording, if there is one. */
export async function ownRecording(): Promise<{ url: string; bytes: number } | null> {
  if (typeof caches === 'undefined' || !(await caches.has(PERSONAL_CACHE))) return null;
  const cache = await caches.open(PERSONAL_CACHE);
  const [req] = await cache.keys();
  const res = req && (await cache.match(req));
  return req && res ? { url: new URL(req.url).pathname, bytes: Number(res.headers.get('content-length') ?? 0) } : null;
}

export async function forgetRecording(): Promise<void> {
  const own = await ownRecording();
  await caches.delete(PERSONAL_CACHE);
  if (own) forgetProbe(own.url);
}
