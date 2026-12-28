/// <reference lib="webworker" />
/**
 * Meihua without a network.
 *
 * The app (page, code, fonts, texts) is stored as one version and always served from there, so that code and
 * content never mix versions. A new version is fetched beside the old one, reusing every file that did not
 * change; the old one keeps working until the new one is complete and the reader accepts it.
 * Audio and pictures come from the downloaded packs first, then from the network.
 */
import { answerFrom } from './range';
import { APP_CACHE, DIRECT_HEADER, HASH_HEADER, isGoodFile, otherSizes, PACK_CACHE, PERSONAL_CACHE, REHEARSAL_HEADER, routeFor, SEEN_CACHE, SEEN_LIMIT, sha256Short } from './routing';

declare const self: ServiceWorkerGlobalScope;
/** Filled in by scripts/build-pwa.mjs. */
declare const __APP__: { build: string; entry: string; files: [path: string, hash: string][] };

const CACHE = APP_CACHE + __APP__.build;
const FILES = new Map(__APP__.files);
const PATHS: ReadonlySet<string> = new Set(FILES.keys());

// ---------------------------------------------------------------- install

async function stored(cache: Cache, path: string, hash: string): Promise<Response | null> {
  const hit = await cache.match(path);
  return hit?.headers.get(HASH_HEADER) === hash ? hit : null;
}

async function fetchFile(path: string, hash: string): Promise<Response> {
  const res = await fetch(new Request(path, { cache: 'reload', credentials: 'same-origin' }));
  if (!isGoodFile(path, res)) throw new Error(`${path}: HTTP ${res.status} ${res.headers.get('content-type') ?? ''}`);
  const body = await res.arrayBuffer();
  if (path.endsWith('.html')) {
    // Hosts may add to a page (Vercel's preview toolbar), so its bytes vary; it must still open this build.
    if (!new TextDecoder().decode(body).includes(__APP__.entry)) throw new Error(`${path}: belongs to another version`);
  } else if ((await sha256Short(body)) !== hash) throw new Error(`${path}: belongs to another version`);
  const headers = new Headers({ 'content-type': res.headers.get('content-type') ?? 'application/octet-stream', 'content-length': String(body.byteLength), [HASH_HEADER]: hash });
  return new Response(body, { headers });
}

/** Stores the complete app or fails. What already arrived stays, so the next attempt continues from there. */
async function install() {
  const cache = await caches.open(CACHE);
  const older = await Promise.all((await caches.keys()).filter((k) => k.startsWith(APP_CACHE) && k !== CACHE).map((k) => caches.open(k)));
  const queue = [...FILES];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [path, hash] = next;
      if (await stored(cache, path, hash)) continue;
      let res: Response | null = null;
      if (!path.endsWith('.html')) for (const o of older) res ??= await stored(o, path, hash);
      await cache.put(path, res ?? (await fetchFile(path, hash)));
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

self.addEventListener('install', (e) => e.waitUntil(install()));

self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith(APP_CACHE) && k !== CACHE) await caches.delete(k);
      await trimSeen();
      await self.clients.claim();
    })(),
  ),
);

self.addEventListener('message', (e) => {
  const type = (e.data as { type?: string } | null)?.type;
  if (type === 'ACTIVATE') void self.skipWaiting();
  if (type === 'STATUS') {
    e.waitUntil(
      (async () => {
        const cache = await caches.open(CACHE);
        const missing: string[] = [];
        for (const [path, hash] of FILES) if (!(await stored(cache, path, hash))) missing.push(path);
        e.ports[0]?.postMessage({ build: __APP__.build, files: FILES.size, missing });
      })(),
    );
  }
});

// ---------------------------------------------------------------- answers

const offline = () => new Response(null, { status: 504, statusText: 'Offline' });

let sinceTrim = 0;
async function trimSeen() {
  const cache = await caches.open(SEEN_CACHE);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - SEEN_LIMIT)).map((k) => cache.delete(k)));
}
async function remember(path: string, res: Response) {
  try {
    const cache = await caches.open(SEEN_CACHE);
    await cache.put(path, res);
    if (++sinceTrim >= 25) {
      sinceTrim = 0;
      await trimSeen();
    }
  } catch {
    /* no room: seeing it once is all that was promised */
  }
}

async function page(req: Request, only: boolean): Promise<Response> {
  const hit = await (await caches.open(CACHE)).match('/index.html');
  if (hit) return hit;
  if (!only) {
    try {
      return await fetch(req);
    } catch {
      /* below */
    }
  }
  return new Response(
    '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Meihua</title><body style="font:18px/1.6 sans-serif;background:#F7F6F2;color:#292828;margin:15vh auto;max-width:34rem;padding:0 24px"><p>O Meihua precisa de internet uma vez para se guardar neste aparelho. Conecte e abra de novo.</p><p lang="en">Meihua needs the internet once to save itself on this device. Connect and open it again.</p><p lang="ru">Meihua нужен интернет один раз, чтобы сохраниться на этом устройстве. Подключитесь и откройте снова.</p>',
    { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } },
  );
}

async function app(req: Request, path: string, only: boolean): Promise<Response> {
  const hit = await (await caches.open(CACHE)).match(path);
  if (hit) return req.method === 'HEAD' ? new Response(null, { headers: hit.headers }) : hit;
  if (only) return offline();
  try {
    return await fetch(req);
  } catch {
    return offline();
  }
}

async function media(req: Request, path: string, only: boolean, keep: (p: Promise<void>) => void): Promise<Response> {
  const asked = { method: req.method, range: req.headers.get('range') };
  for (const name of [PERSONAL_CACHE, PACK_CACHE, SEEN_CACHE]) {
    const hit = await (await caches.open(name)).match(path);
    if (hit) return answerFrom(hit, asked);
  }
  if (!only) {
    // Clips are small: fetch the whole one, play from it, and have it again without a network.
    const whole = req.method === 'GET' && !path.startsWith('/media/');
    try {
      const res = await fetch(whole && asked.range ? new Request(path, { credentials: 'same-origin' }) : req);
      if (!whole || !isGoodFile(path, res)) return res;
      keep(remember(path, res.clone()));
      return asked.range ? await answerFrom(res, asked) : res;
    } catch {
      /* below */
    }
  }
  for (const other of otherSizes(path)) {
    for (const name of [PACK_CACHE, SEEN_CACHE]) {
      const hit = await (await caches.open(name)).match(other);
      if (hit) return answerFrom(hit, asked);
    }
  }
  return offline();
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const route = routeFor(req, self.location.origin, PATHS);
  if (route === 'pass' || req.headers.has(DIRECT_HEADER)) return;
  const only = req.headers.has(REHEARSAL_HEADER);
  const path = decodeURI(new URL(req.url).pathname);
  if (route === 'page') e.respondWith(page(req, only));
  else if (route === 'app') e.respondWith(app(req, path, only));
  else e.respondWith(media(req, path, only, (p) => e.waitUntil(p)));
});
