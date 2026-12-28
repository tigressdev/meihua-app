import { describe, expect, it, vi } from 'vitest';
import { fsFetcher, realContent, realStore, sources } from '../test/content';
import { ContentStore } from './contentStore';
import { ALL_DOMAINS, DOMAINS, domainOf, domainsForPath, domainsForReturn } from './domains';
import { FIELD_FILE, FILES, PARTS, ContentError, type Content, type PartKey } from './store';
import { missingGlyphs } from '../../scripts/font-coverage.mjs';

const file = (u: string) => u.split('/content/')[1]!;
const counting = (fetcher = fsFetcher) => {
  const seen: string[] = [];
  return { seen, fetcher: (u: string) => (seen.push(file(u)), fetcher(u)) };
};

describe('content by domain', () => {
  it('gives the same content as reading every original file', async () => {
    const full = await realContent();
    const c = await realStore().loadAll();
    const same = (k: keyof Content) => expect(c[k], k).toEqual(full[k]);
    for (const k of Object.keys(FIELD_FILE) as (keyof Content)[]) if (k !== 'audio' && k !== 'fontGap' && k !== 'chinese') same(k);
    // Chinese interface texts of editorial packs have no file of their own; they travel in core.json.
    expect(c.chinese).toEqual(sources().chinese);
    // The clip index keeps only what a player needs; every (ref, voice) must still lead to the same MP3.
    expect(c.audio.size).toBe(full.audio.size);
    for (const [key, clip] of full.audio) expect(c.audio.get(key)).toMatchObject({ path: clip.path, voice: clip.voice, status: clip.status });
    expect(c.review).toEqual(full.review);
  });

  it('names the right file for every field', async () => {
    const c = await realStore().loadAll();
    for (const [key, build] of Object.entries(PARTS) as [PartKey, (raw: unknown) => object][]) {
      const raw = FILES[key][1].parse(JSON.parse(await (await fsFetcher(`/content/${FILES[key][0]}`)).text()));
      for (const field of Object.keys(build(raw))) expect(FIELD_FILE[field as keyof typeof FIELD_FILE], field).toBe(key);
    }
    expect(Object.keys(c).sort()).toEqual([...Object.keys(FIELD_FILE), 'review'].sort());
    expect(Object.keys(PARTS).every((k) => domainOf(k as PartKey))).toBe(true);
  });

  it('opens the dictionary with three files and no writing data', async () => {
    const { seen, fetcher } = counting();
    const s = realStore(fetcher);
    await Promise.all([s.load('CORE'), ...domainsForPath('/dictionary').map((d) => s.load(d)), s.load('AUDIO')]);
    expect(seen.sort()).toEqual(['audio-index.json', 'core.json', 'dictionary.json']);
    expect(s.status('WRITING')).toBe('idle');
    const everyStart = ['/dictionary', '/song', '/journey', '/journey/W0001', '/travel', '/culture', '/e/W0001'].flatMap((p) => domainsForPath(p));
    expect(everyStart).not.toContain('WRITING');
  });

  it('shares one request between pages and domains', async () => {
    const { seen, fetcher } = counting();
    const s = realStore(fetcher);
    await Promise.all([s.load('JOURNEY'), s.load('CULTURE'), s.load('CULTURE'), s.load('TRAVEL')]);
    await s.load('JOURNEY');
    expect(new Set(seen).size).toBe(seen.length);
    expect(DOMAINS.JOURNEY.filter((f) => (DOMAINS.CULTURE as readonly string[]).includes(f)).length).toBeGreaterThan(2);
  });

  it('reads from an older object what came after it, and still waits for what did not', async () => {
    const s = realStore();
    await s.load('CORE');
    const older = s.snapshot;
    expect(() => older.words).toThrow();
    await s.load('DICTIONARY');
    expect(older.words).toBe(s.snapshot.words);
    expect(() => older.articles).toThrow();
  });

  it('keeps the dictionary working when culture fails, and recovers on retry', async () => {
    let down = true;
    const s = realStore((u) => (down && file(u) === 'culture-extension.json' ? Promise.resolve(new Response('', { status: 503 })) : fsFetcher(u)));
    await s.load('CORE');
    await s.load('DICTIONARY');
    await expect(s.load('CULTURE')).rejects.toBeInstanceOf(ContentError);
    expect(s.status('CULTURE')).toBe('error');
    expect(s.error('CULTURE')).toMatchObject({ file: 'culture-extension.json', reason: 'network' });
    expect(s.status('DICTIONARY')).toBe('ready');
    expect(s.snapshot.words).toHaveLength(sources().words);
    down = false;
    await s.load('CULTURE');
    expect(s.status('CULTURE')).toBe('ready');
    expect(s.snapshot.articles).toHaveLength(sources().articles.length);
  });

  it('tries a shaky connection again, but not bad data', async () => {
    let n = 0;
    const shaky = new ContentStore('/', (u) => (++n < 3 ? Promise.reject(new TypeError('offline')) : fsFetcher(u)), [0, 0]);
    await shaky.load('AUDIO');
    expect(n).toBe(3);
    let bad = 0;
    const broken = new ContentStore('/', () => (bad++, Promise.resolve(new Response('<!doctype html>', { status: 200 }))), [0, 0]);
    await expect(broken.load('AUDIO')).rejects.toMatchObject({ reason: 'json' });
    expect(bad).toBe(1);
  });

  it('starts the right domain when a page reads a field nobody asked for', async () => {
    const s = realStore();
    await s.load('CORE');
    let thrown: unknown;
    try {
      void s.snapshot.music;
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(Promise);
    await thrown;
    expect(s.snapshot.music.lines).toHaveLength(2);
  });

  it('tells React only when something arrived', async () => {
    const s = realStore();
    const fn = vi.fn();
    const stop = s.subscribe(fn);
    const before = s.getSnapshot();
    const p = s.load('CORE');
    expect(s.getSnapshot()).toBe(before);
    await p;
    expect(fn).toHaveBeenCalledTimes(1);
    expect(s.getSnapshot()).not.toBe(before);
    stop();
    await s.load('MUSIC');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('loads what the return bar has to name', () => {
    expect(domainsForReturn('song:2')).toEqual(['MUSIC']);
    expect(domainsForReturn('culture:north-south')).toEqual(['CULTURE']);
    expect(domainsForReturn('city:W0001')).toEqual([]);
    expect(domainsForReturn(null)).toEqual([]);
    expect(ALL_DOMAINS).toContain('WRITING');
  });
});

describe('fonts', () => {
  it('has every character of the content in the bundled subsets', () => {
    expect(missingGlyphs()).toEqual([]);
  });
});
