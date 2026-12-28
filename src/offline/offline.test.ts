import 'fake-indexeddb/auto';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CONTENT, buildPacks, PACK_IDS, refsIn } from '../../scripts/pwa-packs.mjs';
import { DOMAINS } from '../content/domains';
import { FILES, PARTS, type PartKey } from '../content/store';
import { downloadPackages, favorites } from '../persistence/collection';
import { closeDb, DB_NAME } from '../persistence/db';
import { answerFrom, parseRange } from '../sw/range';
import { HASH_HEADER, isGoodFile, otherSizes, PACK_CACHE, routeFor } from '../sw/routing';
import { PackManager, type Env } from './packManager';
import { formatBytes, parsePackList, type PackList } from './packs';
import { noteOnDevice, wasOnDevice } from './usePacks';

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 16);

// ------------------------------------------------------------------ what a page knows before the files are looked at

describe('the packs that were on the device', () => {
  beforeEach(() => localStorage.clear());
  it('are known at once the next time, until one is no longer there', () => {
    expect(wasOnDevice('city-W0002')).toBe(false);
    noteOnDevice('city-W0002', true);
    noteOnDevice('city-W0003', true);
    noteOnDevice('city-W0003', true);
    expect([wasOnDevice('city-W0002'), wasOnDevice('city-W0003'), wasOnDevice('city-W000')]).toEqual([true, true, false]);
    noteOnDevice('city-W0002', false);
    expect([wasOnDevice('city-W0002'), wasOnDevice('city-W0003')]).toEqual([false, true]);
    noteOnDevice('city-W0003', false);
    expect(localStorage).toHaveLength(0);
  });
});

// ------------------------------------------------------------------ service worker rules

describe('what the service worker answers', () => {
  const app = new Set(['/index.html', '/content/core.json', '/assets/index-1.js']);
  const ask = (path: string, mode = 'no-cors', method = 'GET') => routeFor({ url: `https://meihua.test${path}`, mode, method }, 'https://meihua.test', app);

  it('gives the app for page addresses only', () => {
    for (const p of ['/', '/dictionary', '/e/W0001', '/g/%E7%88%B1', '/culture/history/north-south', '/offline', '/travel/scene-hotel?from=x']) expect(ask(p, 'navigate'), p).toBe('page');
    expect(ask('/dictionary', 'cors')).toBe('pass');
  });
  it('never turns a missing file into a page', () => {
    for (const p of ['/audio/zh-CN/words/x.mp3', '/culture/photo-x.webp', '/media/song/song.mp3', '/art/x.webp']) {
      expect(ask(p), p).toBe('media');
      expect(ask(p, 'navigate'), p).toBe('media');
    }
    expect(ask('/content/audio.json', 'cors')).toBe('pass');
    expect(ask('/content/core.json', 'cors')).toBe('app');
    expect(ask('/sw.js')).toBe('pass');
  });
  it('leaves other sites and writes alone', () => {
    expect(routeFor({ url: 'https://elsewhere.test/audio/x.mp3', mode: 'cors', method: 'GET' }, 'https://meihua.test', app)).toBe('pass');
    expect(ask('/content/core.json', 'cors', 'POST')).toBe('pass');
  });
  it('recognises an error page in place of a file', () => {
    const html = new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
    expect(isGoodFile('/audio/x.mp3', html)).toBe(false);
    expect(isGoodFile('/index.html', html)).toBe(true);
    expect(isGoodFile('/audio/x.mp3', new Response('', { status: 503 }))).toBe(false);
    expect(isGoodFile('/audio/x.mp3', new Response('x', { status: 206 }))).toBe(false);
  });
  it('offers another size of the same picture', () => {
    expect(otherSizes('/culture/photo-a.webp')).toEqual(['/culture/card/photo-a.webp', '/culture/thumb/photo-a.webp']);
    expect(otherSizes('/culture/thumb/photo-a.webp')[0]).toBe('/culture/card/photo-a.webp');
    expect(otherSizes('/art/x.webp')).toEqual([]);
  });
});

describe('ranges, for seeking in stored audio', () => {
  it('reads the header', () => {
    expect(parseRange('bytes=0-1', 100)).toEqual({ start: 0, end: 1 });
    expect(parseRange('bytes=10-', 100)).toEqual({ start: 10, end: 99 });
    expect(parseRange('bytes=-20', 100)).toEqual({ start: 80, end: 99 });
    expect(parseRange('bytes=90-500', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=100-', 100)).toBe('unsatisfiable');
    for (const bad of [null, '', 'bytes=-', 'bytes=5-2', 'items=0-1', 'bytes=0-1,5-6']) expect(parseRange(bad, 100), String(bad)).toBeNull();
  });
  it('answers 206 with exactly the bytes asked for', async () => {
    const full = () => new Response('0123456789', { headers: { 'content-type': 'audio/mpeg', [HASH_HEADER]: 'h' } });
    const part = await answerFrom(full(), { method: 'GET', range: 'bytes=2-5' });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe('bytes 2-5/10');
    expect(part.headers.get('content-length')).toBe('4');
    expect(part.headers.get('content-type')).toBe('audio/mpeg');
    expect(await part.text()).toBe('2345');
    const whole = await answerFrom(full(), { method: 'GET', range: null });
    expect([whole.status, await whole.text(), whole.headers.get('accept-ranges')]).toEqual([200, '0123456789', 'bytes']);
    expect((await answerFrom(full(), { method: 'GET', range: 'bytes=50-' })).status).toBe(416);
    const head = await answerFrom(full(), { method: 'HEAD', range: null });
    expect([head.status, head.headers.get('content-length'), await head.text()]).toEqual([200, '10', '']);
  });
});

// ------------------------------------------------------------------ packs of the real content

describe('packs', () => {
  const read = (f: string) => JSON.parse(readFileSync(`public/content/${f}`, 'utf8'));
  const content = { ...Object.fromEntries(APP_CONTENT.map((f) => [f.replace('.json', ''), read(f)])), song: JSON.parse(readFileSync('public/media/song/pinyin.json', 'utf8')), relations: JSON.parse(readFileSync('src/meihuaUX/relations.json', 'utf8')), guide: JSON.parse(readFileSync('src/journeyGuide/data/guide.json', 'utf8')), placePhotos: JSON.parse(readFileSync('src/journeyGuide/data/photos.json', 'utf8')), placeScenes: JSON.parse(readFileSync('src/journeyGuide/data/scenic.json', 'utf8')), placeWords: JSON.parse(readFileSync('src/meihuaJourney/places.json', 'utf8')) } as Record<string, unknown>;
  const clips = read('audio-index.json') as { folders: string[]; clips: [string, number, number, string[]][] };
  const files = new Map<string, { bytes: number; hash: string }>();
  for (const [id, f] of clips.clips) files.set(`/${clips.folders[f]!.replace('public/', '')}${id}.mp3`, { bytes: 1000, hash: hash(id) });
  for (const m of read('media-local.json') as { thumbnailSrc: string; cardSrc: string; readingSrc: string }[]) for (const u of [m.thumbnailSrc, m.cardSrc, m.readingSrc]) files.set(u, { bytes: 500, hash: hash(u) });
  files.set('/index.html', { bytes: 10, hash: hash('i') });
  files.set('/media/song/song.mp3', { bytes: 9000, hash: hash('song') });
  const make = (f = files) => buildPacks({ files: f, content, appFiles: ['/index.html'], contentVersion: 'c1', createdAt: '2026-01-01T00:00:00.000Z' });

  it('stores exactly the content files the app reads', () => {
    const used = (Object.keys(PARTS) as PartKey[]).filter((k) => !(DOMAINS.WRITING as readonly string[]).includes(k)).map((k) => FILES[k][0]);
    expect([...APP_CONTENT].sort()).toEqual([...new Set(used)].sort());
  });
  it('lists the eight packs and one per city, with true sizes', () => {
    const list = parsePackList(JSON.parse(JSON.stringify(make())));
    expect(list.packs.filter((p) => p.kind !== 'city').map((p) => p.packageId)).toEqual(PACK_IDS);
    expect(list.packs.filter((p) => p.kind === 'city')).toHaveLength(11);
    for (const p of list.packs) {
      expect(p.totalBytes, p.packageId).toBe(p.files.reduce((n, f) => n + f.bytes, 0));
      expect(new Set(p.files.map((f) => f.url)).size, p.packageId).toBe(p.files.length);
      expect(p.files.length, p.packageId).toBeGreaterThan(p.packageId === 'dictionary' ? -1 : 0);
    }
    const all = new Set(list.packs.find((p) => p.packageId === 'all')!.files.map((f) => f.url));
    for (const p of list.packs) if (p.kind !== 'app') for (const f of p.files) expect(all.has(f.url), f.url).toBe(true);
    expect(list.packs.find((p) => p.packageId === 'audio')!.files).toHaveLength((JSON.parse(readFileSync('src/data/audio-manifest.json', 'utf8')) as { meta: { withAudio: number } }).meta.withAudio);
  });
  it('has a voice for every travel phrase that has audio', () => {
    const list = make();
    const travel = new Set(list.packs.find((p) => p.packageId === 'travel')!.files.map((i) => list.files[i]![0]));
    const wanted = refsIn([read('scenes.json'), read('travel-extension.json')]);
    for (const [id, f, , refs] of clips.clips) if (refs.some((r) => wanted.has(r))) expect(travel.has(`/${clips.folders[f]!.replace('public/', '')}${id}.mp3`), refs.join()).toBe(true);
  });
  it('takes the recordings the guide offers beside a place, with the city and with the journey', () => {
    const list = make();
    const inside = (id: string) => new Set(list.packs.find((p) => p.packageId === id)!.files.map((i) => list.files[i]![0]));
    const words = new Map((read('dictionary.json') as { words: { id: string; text: { 'zh-CN': string } }[] }).words.map((e) => [e.text['zh-CN'], e.id]));
    const guide = content.guide as { cities: { cityId: string; places: { id: string; name: { 'zh-CN': string } }[] }[] };
    const heard: string[] = [];
    for (const city of guide.cities)
      for (const p of city.places) {
        const clip = clips.clips.find(([, , , refs]) => refs.includes(words.get(p.name['zh-CN']) ?? 'none'));
        if (!clip) continue;
        const url = `/${clips.folders[clip[1]]!.replace('public/', '')}${clip[0]}.mp3`;
        for (const pack of [`city-${city.cityId}`, 'journey']) expect(inside(pack).has(url), `${p.id} in ${pack}`).toBe(true);
        heard.push(p.id);
      }
    expect(heard.sort()).toEqual(['W0001-poi-06', 'W0002-poi-03', 'W0002-poi-07', 'W0003-poi-01', 'W0003-poi-02', 'W0003-poi-08']);
  });
  it('takes the recordings of the words of a place, with the city and with the journey', () => {
    const list = make();
    const inside = (id: string) => new Set(list.packs.find((p) => p.packageId === id)!.files.map((i) => list.files[i]![0]));
    const journey = inside('journey');
    const places = Object.entries(content.placeWords as Record<string, { cityId: string; refs: string[] }>);
    expect(places).toHaveLength(61);
    for (const [place, { cityId, refs }] of places)
      for (const ref of refs) {
        const found = clips.clips.filter(([, , , heard]) => heard.includes(ref));
        expect(found.length, `${ref} has a recording`).toBeGreaterThan(0);
        for (const [id, f] of found) for (const pack of [journey, inside(`city-${cityId}`)]) expect(pack.has(`/${clips.folders[f]!.replace('public/', '')}${id}.mp3`), `${ref} of ${place}`).toBe(true);
      }
  });
  it('takes the photographs of the places, with the city and with the journey', () => {
    const list = make();
    const inside = (id: string) => new Set(list.packs.find((p) => p.packageId === id)!.files.map((i) => list.files[i]![0]));
    const journey = inside('journey');
    const photos = Object.entries(content.placePhotos as Record<string, { media: string }>);
    expect(photos).toHaveLength(59);
    for (const [place, { media }] of photos)
      for (const url of [`/culture/thumb/${media}.webp`, `/culture/card/${media}.webp`, `/culture/${media}.webp`]) {
        expect(journey.has(url), url).toBe(true);
        expect(inside(`city-${place.slice(0, 5)}`).has(url), `${url} in ${place}`).toBe(true);
      }
  });
  it('changes only the packs a changed file belongs to', () => {
    const before = make();
    const song = new Map(files).set('/media/song/song.mp3', { bytes: 9001, hash: hash('other') });
    const after = make(song);
    const changed = after.packs.filter((p, i) => p.version !== before.packs[i]!.version).map((p) => p.packageId);
    expect(changed).toEqual(['music', 'all']);
  });
  it('leaves the recording out when the build has none', () => {
    const bare = new Map(files);
    bare.delete('/media/song/song.mp3');
    expect(JSON.stringify(make(bare))).not.toContain('song.mp3');
  });
  it('writes sizes the way the reader does', () => {
    expect(formatBytes(4_920_000, 'pt-BR')).toBe('4,9 MB');
    expect(formatBytes(4_920_000, 'en')).toBe('4.9 MB');
    expect(formatBytes(120, 'en')).toBe('120 B');
    expect(formatBytes(85_700_000_000, 'en')).toBe('85.7 GB');
  });
});

// ------------------------------------------------------------------ downloads

class FakeCache {
  items = new Map<string, Response>();
  room = Infinity;
  key = (r: RequestInfo | URL) => decodeURI(new URL(typeof r === 'string' ? r : r instanceof URL ? r.href : r.url, 'http://localhost').pathname);
  match = (r: RequestInfo) => Promise.resolve(this.items.get(this.key(r))?.clone());
  put = (r: RequestInfo, res: Response) => {
    if (this.items.size >= this.room) return Promise.reject(new DOMException('full', 'QuotaExceededError'));
    this.items.set(this.key(r), res);
    return Promise.resolve();
  };
  delete = (r: RequestInfo) => Promise.resolve(this.items.delete(this.key(r)));
  keys = () => Promise.resolve([...this.items.keys()].map((k) => new Request(`http://localhost${k}`)));
}

describe('download manager', () => {
  const body = (url: string, v = 1) => `${url} v${v}`;
  const listOf = (packs: Record<string, string[]>, v = 1): PackList => ({
    contentVersion: `c${v}`,
    createdAt: 'x',
    packs: Object.entries(packs).map(([packageId, urls]) => {
      const list = urls.map((url) => {
        const text = body(url, url.includes('news') ? v : 1);
        return { url, bytes: text.length, hash: hash(text) };
      });
      return { packageId, kind: 'section' as const, version: hash(list.map((f) => f.hash).join()), contentVersion: `c${v}`, createdAt: 'x', files: list, totalBytes: list.reduce((n, f) => n + f.bytes, 0), dependencies: ['essential'], checksum: 'x', counts: { audio: urls.length, images: 0, other: 0 } };
    }),
  });
  const LIST = { travel: ['/audio/a.mp3', '/audio/b.mp3', '/audio/news.mp3'], city: ['/audio/b.mp3', '/audio/c.mp3'], big: Array.from({ length: 40 }, (_, i) => `/audio/n${i}.mp3`) };

  let cache: FakeCache;
  let online: boolean;
  let version: number;
  let asked: string[];
  let gate: ((url: string) => Promise<Response | undefined>) | null;
  let estimate: StorageEstimate;
  const env = (): Env => ({
    caches: () => ({ open: (n: string) => Promise.resolve(n === PACK_CACHE ? cache : new FakeCache()) }) as unknown as CacheStorage,
    fetch: async (r, init) => {
      const url = String(r);
      if (init?.signal?.aborted) throw new DOMException('stop', 'AbortError');
      if (!online) throw new TypeError('Failed to fetch');
      asked.push(url);
      const special = await gate?.(url);
      if (init?.signal?.aborted) throw new DOMException('stop', 'AbortError');
      return special ?? new Response(body(url, url.includes('news') ? version : 1), { headers: { 'content-type': 'audio/mpeg' } });
    },
    storage: () => ({ estimate: () => Promise.resolve(estimate), persisted: () => Promise.resolve(false), persist: () => Promise.resolve(false) }) as unknown as StorageManager,
    online: () => online,
    probe: () => Promise.resolve(online),
    now: () => 1000,
    pause: () => Promise.resolve(),
    controlled: () => false,
  });
  const start = async (v = 1) => {
    const m = new PackManager(env());
    await m.open(listOf(LIST, v));
    return m;
  };
  /** The app was closed and opened again. */
  const reopen = async (v = 1) => {
    await closeDb();
    downloadPackages.forget();
    return start(v);
  };

  beforeEach(async () => {
    cache = new FakeCache();
    online = true;
    version = 1;
    asked = [];
    gate = null;
    estimate = { usage: 0, quota: 1e9 };
    await closeDb();
    await deleteDB(DB_NAME);
    downloadPackages.forget();
    favorites.forget();
  });
  afterEach(() => vi.restoreAllMocks());

  it('downloads, counts and remembers', async () => {
    const m = await start();
    expect(m.view('travel')).toMatchObject({ status: 'absent', haveFiles: 0 });
    const v = (await m.download('travel'))!;
    expect(v).toMatchObject({ status: 'installed', haveFiles: 3, missingBytes: 0, installedAt: 1000, verifiedAt: 1000 });
    expect((await reopen()).view('travel')).toMatchObject({ status: 'installed', haveFiles: 3 });
  });

  it('fetches a file two packs share only once, and keeps it when one of them goes', async () => {
    const m = await start();
    await Promise.all([m.download('travel'), m.download('city')]);
    expect(asked.filter((u) => u === '/audio/b.mp3')).toHaveLength(1);
    expect(m.freedBy('travel')).toBe(body('/audio/a.mp3').length + body('/audio/news.mp3').length);
    await m.remove('travel');
    expect([...cache.items.keys()].sort()).toEqual(['/audio/b.mp3', '/audio/c.mp3']);
    expect(m.view('city')!.status).toBe('installed');
    expect(m.view('travel')).toMatchObject({ status: 'absent', haveFiles: 1 });
  });

  it('keeps progress and favourites when media is removed', async () => {
    await favorites.put({ id: 'entry:W0001', addedAt: 1, updatedAt: 1, pinned: false });
    localStorage.setItem('meihua.progress', '{"v":1,"stamps":["W0001"]}');
    const m = await start();
    await m.download('big');
    await m.remove('big');
    expect(cache.items.size).toBe(0);
    expect(favorites.get('entry:W0001')).toBeTruthy();
    expect(localStorage.getItem('meihua.progress')).toContain('W0001');
  });

  it('pauses and goes on from the same place, also after the app was closed', async () => {
    let m = await start();
    let n = 0;
    gate = () => {
      if (++n === 10) m.pause('big');
      return Promise.resolve(undefined);
    };
    const v = (await m.download('big'))!;
    expect(v.status).toBe('paused');
    expect(v.haveFiles).toBeGreaterThan(0);
    expect(v.haveFiles).toBeLessThan(40);
    gate = null;
    m = await reopen();
    expect(m.view('big')).toMatchObject({ status: 'paused', haveFiles: v.haveFiles });
    asked = [];
    expect((await m.download('big'))!.status).toBe('installed');
    expect(asked).toHaveLength(40 - v.haveFiles);
  });

  it('shows a download cut by closing the app as incomplete', async () => {
    const m = await start();
    let n = 0;
    gate = () => (++n > 8 ? new Promise(() => {}) : Promise.resolve(undefined));
    void m.download('big');
    await vi.waitFor(() => expect(cache.items.size).toBeGreaterThan(5));
    expect((await reopen()).view('big')).toMatchObject({ status: 'partial', installedAt: null });
  });

  it('stops when the connection drops and goes on by itself when it is back', async () => {
    const m = await start();
    let n = 0;
    gate = () => {
      if (++n === 12) online = false;
      return Promise.resolve(undefined);
    };
    const v = (await m.download('big'))!;
    expect(v).toMatchObject({ status: 'paused', trouble: 'offline' });
    gate = null;
    online = true;
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(m.view('big')!.status).toBe('installed'));
    m.close();
  });

  it('tries again when a file fails, then names what is missing', async () => {
    const m = await start();
    let first = true;
    gate = (u) => {
      if (u !== '/audio/a.mp3' || !first) return Promise.resolve(undefined);
      first = false;
      return Promise.resolve(new Response('', { status: 503 }));
    };
    expect((await m.download('travel'))!.status).toBe('installed');
    gate = (u) => Promise.resolve(u === '/audio/c.mp3' ? new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }) : undefined);
    expect(await m.download('city')).toMatchObject({ status: 'partial', trouble: 'files', failed: ['/audio/c.mp3'], haveFiles: 1 });
    expect(cache.items.has('/audio/c.mp3')).toBe(false);
  });

  it('does not store a file that is not the announced one', async () => {
    const m = await start();
    gate = (u) => Promise.resolve(u === '/audio/a.mp3' ? new Response('something else', { headers: { 'content-type': 'audio/mpeg' } }) : undefined);
    expect(await m.download('travel')).toMatchObject({ status: 'partial', failed: ['/audio/a.mp3'] });
    expect(cache.items.has('/audio/a.mp3')).toBe(false);
  });

  it('says so before starting when there is no room, and copes when it runs out half way', async () => {
    estimate = { usage: 999, quota: 1000 };
    const m = await start();
    expect(await m.download('big')).toMatchObject({ trouble: 'no-space', haveFiles: 0 });
    expect(asked).toEqual([]);
    estimate = { usage: 0, quota: 1e9 };
    cache.room = 7;
    expect(await m.download('big')).toMatchObject({ trouble: 'no-space', status: 'partial' });
    expect(m.view('big')!.haveFiles).toBe(7);
  });

  it('updates only the files that changed, and the old ones serve meanwhile', async () => {
    await (await start()).download('travel');
    version = 2;
    const m = await reopen(2);
    expect(m.view('travel')).toMatchObject({ status: 'outdated', haveFiles: 2 });
    expect(await (await cache.match('/audio/news.mp3'))!.text()).toBe(body('/audio/news.mp3', 1));
    asked = [];
    expect((await m.download('travel'))!.status).toBe('installed');
    expect(asked).toEqual(['/audio/news.mp3']);
    expect(await (await cache.match('/audio/news.mp3'))!.text()).toBe(body('/audio/news.mp3', 2));
  });

  it('finds broken and missing files and repairs just those', async () => {
    const m = await start();
    await m.download('travel');
    cache.items.set('/audio/a.mp3', new Response('broken', { headers: { [HASH_HEADER]: hash(body('/audio/a.mp3')) } }));
    cache.items.delete('/audio/b.mp3');
    expect(await m.verify('travel')).toEqual({ packageId: 'travel', files: 3, missing: ['/audio/b.mp3'], damaged: ['/audio/a.mp3'] });
    expect(m.view('travel')!.status).toBe('damaged');
    asked = [];
    expect((await m.download('travel'))!.status).toBe('installed');
    expect(asked.sort()).toEqual(['/audio/a.mp3', '/audio/b.mp3']);
    expect(await m.verify('travel')).toMatchObject({ missing: [], damaged: [] });
  });

  it('notices files the browser deleted', async () => {
    await (await start()).download('travel');
    cache.items.clear();
    expect((await reopen()).view('travel')).toMatchObject({ status: 'damaged', haveFiles: 0 });
  });

  it('clears files no pack uses any more', async () => {
    cache.items.set('/audio/old.mp3', new Response('x', { headers: { [HASH_HEADER]: 'aa' } }));
    await start();
    expect(cache.items.has('/audio/old.mp3')).toBe(false);
  });
});
