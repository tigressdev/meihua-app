import { describe, expect, it } from 'vitest';
import { realContent, fsFetcher, sources } from '../test/content';
import { ContentError, componentsOf, loadContent, occurrencesOf } from './store';
import { componentRouteHops, songCityPath } from './slice';
import { search, fold } from './search';
import { contourFor } from '../components/ToneContour';
import { resolveReturn } from '../components/ReturnBar';
import { macroFor, visibleChildren } from './nav';
import { activeLine, cuesToLines, firstStart, formatLrc, parseLrc, parseSections, sectionAt } from '../audio/lrc';
import { clipFor, indexAudio, probeClip, resetProbes } from '../audio/clips';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { isAutoHidden } from './store';
import { capTails, parseWordLrc, rowAt } from '../audio/karaoke';

describe('content contracts', () => {
  it('parses the delivered kit with the Zod schemas', async () => {
    const c = await realContent();
    expect(c.characters).toHaveLength(350);
    expect(c.words).toHaveLength(sources().words);
    expect(c.expressions).toHaveLength(sources().expressions);
    expect(c.radicalList).toHaveLength(214);
    expect(c.journey).toHaveLength(11);
    expect(c.scenes).toHaveLength(15);
    expect(c.culture).toHaveLength(12);
    expect(c.review.filter((r) => r.detail.startsWith('missing'))).toEqual([]);
  });

  it('keeps the guide verbatim (北风 → bêi fâng)', async () => {
    const c = await realContent();
    expect(c.byGlyph.get('北风')!.guide['pt-BR']).toBe('bêi fâng');
  });

  it('reports a network failure and bad JSON as ContentError', async () => {
    const down = (u: string) => (u.endsWith('graph.json') ? Promise.resolve(new Response('', { status: 503 })) : fsFetcher(u));
    await expect(loadContent('/', down)).rejects.toMatchObject({ file: 'graph.json', reason: 'network' });
    const bad = (u: string) => (u.endsWith('ui.json') ? Promise.resolve(new Response('{"home":', { status: 200 })) : fsFetcher(u));
    await expect(loadContent('/', bad)).rejects.toBeInstanceOf(ContentError);
    const wrong = (u: string) => (u.endsWith('scenes.json') ? Promise.resolve(new Response('[{"id":1}]', { status: 200 })) : fsFetcher(u));
    await expect(loadContent('/', wrong)).rejects.toMatchObject({ reason: 'schema' });
  });

  it('treats script-like text as plain data', async () => {
    const c = await realContent();
    const all = [...c.entries.values()].map((e) => JSON.stringify(e.text)).join('');
    expect(all).not.toMatch(/<script|javascript:/i);
  });
});

describe('first vertical slice', () => {
  it('finds the 北风 → 北京 → 南京 → 北京南站 path', async () => {
    const c = await realContent();
    const i = songCityPath(c);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(c.graph.paths[i]!.slice(0, 4).map((id) => c.entries.get(id)!.text['zh-CN'])).toEqual(['北风', '北京', '南京', '北京南站']);
    expect(c.music.lines.find((l) => l.text['zh-CN'].startsWith('北风'))!.vocab).toContain(c.graph.paths[i]![0]);
  });

  it('justifies 梅 → 每 → 海 → 上海 with component edges and an occurrence', async () => {
    const c = await realContent();
    expect(componentsOf(c, '梅')).toContain('每');
    expect(componentRouteHops(c)).toEqual([
      { from: '梅', to: '每', via: 'component-of' },
      { from: '每', to: '海', via: 'component-in' },
      { from: '海', to: '上海', via: 'occurrence' },
    ]);
  });

  it('hides personal and medical examples from automatic lists', async () => {
    const c = await realContent();
    const ids = occurrencesOf(c, '海').map((e) => e.id);
    expect(ids).toContain('W0003');
    expect(ids).not.toContain('E0012');
    expect(occurrencesOf(c, '花').map((e) => e.id)).not.toContain('E0150');
  });

  it('resolves return tokens and ignores unknown ones', async () => {
    const c = await realContent();
    const t = (k: string) => k;
    const pick = (x: { en: string }) => x.en;
    expect(resolveReturn('song:2', c, t, pick)?.to).toBe('/song?line=2#line-2');
    expect(resolveReturn('song:99', c, t, pick)).toBeNull();
    expect(resolveReturn('city:W0001', c, t, pick)?.to).toBe('/journey/W0001');
    expect(resolveReturn('javascript:alert(1)', c, t, pick)).toBeNull();
  });
});

describe('phase 2 adapters', () => {
  it('separates the 350 lessons from other glyphs and indexes by radical', async () => {
    const c = await realContent();
    const lessons = new Set(c.characters.map((e) => e.text['zh-CN']));
    expect(c.otherGlyphs.length).toBeGreaterThan(0);
    expect(c.otherGlyphs.every((g) => !lessons.has(g.glyph))).toBe(true);
    expect([...c.lessonsByRadical.values()].flat()).toHaveLength(350);
    expect(c.lessonsByRadical.get('R085')!.map((e) => e.text['zh-CN'])).toContain('海');
  });
  it('drops syllable keys and keeps examples that resolve', async () => {
    const c = await realContent();
    expect(c.syllables).toHaveLength(325);
    expect(c.syllables.every((s) => !('key' in s))).toBe(true);
    expect(c.syllables.flatMap((s) => s.examples).every((id) => c.entries.has(id) || c.radicals.has(id))).toBe(true);
  });
  it('has stroke data for all 8 writing glyphs', async () => {
    const c = await realContent();
    expect(c.writing.glyphs.every((g) => c.strokes.has(g))).toBe(true);
    expect(c.strokes.get('中')!.strokes).toHaveLength(4);
  });
  it('reads approvals from art/approved.csv without touching the kit', async () => {
    const c = await realContent();
    expect([...c.artApproved].sort()).toEqual(['bird', 'city-01', 'city-02', 'city-03', 'city-04', 'city-05', 'city-06', 'city-07', 'city-08', 'city-09', 'city-10', 'city-11', 'hero', 'music', 'scene-airport', 'scene-food', 'scene-hotel', 'scene-tea', 'xiaomei']);
  });
});

describe('search', () => {
  it('matches glyph, accent-insensitive guide, PT and EN gloss, radical id', async () => {
    const c = await realContent();
    const zh = (q: string) => search(c, q).map((h) => (h.kind === 'entry' ? h.entry.text['zh-CN'] : h.radical.text['zh-CN']));
    expect(zh('北')).toContain('北');
    expect(zh('shiue')).toContain('雪');
    expect(zh('janela')).toContain('窗');
    expect(zh('shanghai')[0]).toBe('上海');
    expect(zh('R061')[0]).toBe('心');
  });
  it('never indexes internal pinyin', async () => {
    const c = await realContent();
    expect(search(c, 'xue3')).toEqual([]);
    expect(search(c, 'bei3')).toEqual([]);
  });
  it('folds accents and diaeresis', () => {
    expect(fold('Shiüê')).toBe('shiue');
  });
});

describe('tone drawings', () => {
  const levels = { '1': [5, 5], '2': [3, 5], '3': [2, 1, 4], half3: [2, 1], '4': [5, 1], '0': [] };
  it('draws a non-final third tone low and a final one with the rise', () => {
    expect(contourFor([3, 1], 0, 'lexical', levels)).toEqual([2, 1]);
    expect(contourFor([4, 3], 1, 'lexical', levels)).toEqual([2, 1, 4]);
  });
  it('applies 2 + 3 only in connected view for a short 3 + 3 word', () => {
    expect(contourFor([3, 3], 0, 'lexical', levels)).toEqual([2, 1]);
    expect(contourFor([3, 3], 0, 'connected', levels)).toEqual([3, 5]);
    expect(contourFor([3, 3, 3], 0, 'connected', levels)).toEqual([2, 1]);
  });
  it('uses no line for the neutral tone', () => {
    expect(contourFor([3, 0], 1, 'lexical', levels)).toEqual([]);
  });
});

describe('phase 4 complement', () => {
  it('merges the extension without ID collisions and joins every reference', async () => {
    const c = await realContent();
    expect(c.version.extension).toBe('4.0-complement-1');
    expect(c.entries.get('W1027')).toBeDefined();
    expect(c.entries.get('E0232')).toBeDefined();
    expect(c.cityExt.size).toBe(11);
    expect(c.sceneExt.size).toBe(15);
    const all = sources();
    expect(all.base.articles).toHaveLength(25);
    expect(c.articles.map((a) => a.id)).toEqual(all.articles.map((a) => a.id));
    expect(c.dialogues).toHaveLength(4);
    expect([...c.sources.keys()]).toEqual(all.sources.map((s) => s.id));
    expect([...c.media.keys()]).toEqual(all.media.map((m) => m.id));
    for (const s of c.scenes) expect(c.sceneExt.get(s.id)!.entryIds).toEqual(s.anchors);
    expect(c.review.filter((r) => r.detail.startsWith('missing'))).toEqual([]);
  });

  it('keeps staff answers out of automatic lists and never allows a card for a dialogue turn', async () => {
    const c = await realContent();
    for (let n = 225; n <= 232; n++) expect(isAutoHidden(c.entries.get(`E0${n}`)!)).toBe(true);
    expect(c.dialogues.flatMap((d) => d.turns).every((t) => t.showCardAllowed === false)).toBe(true);
    expect(search(c, '站台').some((h) => h.kind === 'entry' && isAutoHidden(h.entry))).toBe(false);
  });

  it('ships no pinyin, no internal block and no sandhi hints in public content', () => {
    const dir = join(process.cwd(), 'public', 'content');
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
      const text = readFileSync(join(dir, f), 'utf8');
      expect(text, f).not.toMatch(/"internal"|"pinyin"|"sandhiHints"/);
      expect(text, f).not.toMatch(/"(?:[bpmfdtnlgkhjqxzcsrwy]|zh|ch|sh)?[aeiouv]{1,3}(?:ng|n|r)?[1-5]"/);
    }
  });

  it('maps paths onto the five macros, offers practice inside the dictionary and keeps search outside them', async () => {
    const c = await realContent();
    expect(c.nav.primary.map((m) => m.id)).toEqual(['home', 'dictionary', 'music', 'journey', 'culture']);
    const m = (p: string) => macroFor(c.nav, p);
    expect(m('/')).toBe('home');
    expect(m('/hanzi')).toBe('dictionary');
    expect(m('/e/W0001')).toBe('dictionary');
    expect(m('/radical/R061')).toBe('dictionary');
    expect(m('/routes')).toBe('music');
    expect(m('/travel/scene-hotel')).toBe('journey');
    expect(m('/passport')).toBe('journey');
    expect(m('/culture/history/north-south')).toBe('culture');
    expect(m('/search')).toBeNull();
    expect(m('/review')).toBeNull();
    const dict = c.nav.primary.find((x) => x.id === 'dictionary')!;
    expect(visibleChildren(c.nav, dict).map((x) => x.route)).toEqual(['/dictionary', '/hanzi', '/radicals', '/pronunciation', '/dictionary/review']);
    expect(visibleChildren(c.nav, dict).at(-1)!.label['pt-BR']).toBe('Praticar');
    expect(m('/dictionary/review')).toBe('dictionary');
    expect(c.nav.flags.writingEnabled).toBe(false);
  });

  it('chooses audio by (ref, voice) and offers only approved clips', async () => {
    const c = await realContent();
    const plan = {
      a: { refs: ['E1'], source: 'x', voice: 'zh-CN-XiaoxiaoNeural', rate: '+0%', path: 'public/audio/0000000000000001.mp3', check: '', status: 'verified' },
      b: { refs: ['E1'], source: 'x', voice: 'zh-CN-YunxiNeural', rate: '+0%', path: 'public/audio/0000000000000002.mp3', check: '', status: 'planned' },
    };
    const idx = indexAudio(plan);
    expect(clipFor(idx, 'E1')?.path).toMatch(/1\.mp3$/);
    expect(clipFor(idx, 'E1', 'zh-CN-YunxiNeural')).toBeUndefined();
    // Only generated clips ship, and each points to a static MP3 under public/audio.
    expect([...c.audio.values()].every((j) => j.status === 'verified' && /^public\/audio\//.test(j.path))).toBe(true);
  });

  it('rejects the SPA fallback page as a clip', async () => {
    resetProbes();
    const html = () => Promise.resolve(new Response('<!doctype html>', { status: 200, headers: { 'content-type': 'text/html' } }));
    expect(await probeClip('/audio/x.mp3', html)).toBe(false);
    const mp3 = () => Promise.resolve(new Response('', { status: 200, headers: { 'content-type': 'audio/mpeg' } }));
    expect(await probeClip('/audio/y.mp3', mp3)).toBe(true);
  });

  it('parses a synthetic LRC like kit/tools/sync.py and follows time minus offset', () => {
    const cues = parseLrc('\uFEFF[ti:test]\n[00:12.50]line two\n[00:01.00]line one\n[01:02.345]line three');
    expect(cues.map((x) => x.startMs)).toEqual([1000, 12500, 62345]);
    expect(() => parseLrc('[00:61.00]bad')).toThrow();
    expect(() => parseLrc('[00:01.00]a\n[00:01.00]b')).toThrow();
    expect(() => parseLrc('no cues')).toThrow();
    // Shape of an aligned file: repeats as extra stamps, a pause row, word tags ignored.
    const lines = ['雪花飘飘', '北风萧萧'];
    const lc = cuesToLines(parseLrc('[re:x]\n[01:21.800][02:36.450]雪花飘飘\n[01:25.280][02:40.060]北风萧萧\n[01:27.741][02:42.521]\n[00:26.93]<00:26.93>真<00:27.45>情'), lines);
    expect(activeLine(lc, 20000)).toBe(-1);
    expect(activeLine(lc, 30000)).toBe(-1); // a line the kit does not have is a pause
    expect(activeLine(lc, 82000)).toBe(0);
    expect(activeLine(lc, 86000)).toBe(1);
    expect(activeLine(lc, 88000)).toBe(-1); // tail capped
    expect(activeLine(lc, 157000)).toBe(0); // chorus repeat
    expect(activeLine(lc, 86000, 1000)).toBe(0);
    expect(activeLine(lc, 85000, -1000)).toBe(1);
    expect(firstStart(lc, 1)).toBe(85280);
    expect(() => cuesToLines(parseLrc('[01:21.80]雪花飄飄北風蕭蕭'), lines)).toThrow(/kit lines/);
    const secSrc = '[00:26.930]#verse\n[01:21.800][02:36.450]#chorus\n[02:07.241]#instrumental\n[03:21.901]#end\n[01:21.800]雪花飘飘';
    expect(parseLrc(secSrc)).toHaveLength(1); // section rows are not cues
    const marks = parseSections(secSrc);
    expect(sectionAt(marks, 10000)).toBeNull();
    expect(sectionAt(marks, 30000)).toBe('verse');
    expect(sectionAt(marks, 90000)).toBe('chorus');
    expect(sectionAt(marks, 140000)).toBe('instrumental');
    expect(sectionAt(marks, 160000)).toBe('chorus');
    expect(sectionAt(marks, 210000)).toBeNull();
    expect(formatLrc(lc, lines, marks)).toContain('[02:07.24]#instrumental');
    expect(formatLrc(lc, lines)).toBe('[01:21.80][02:36.45]雪花飘飘\n[01:25.28][02:40.06]北风萧萧\n[00:26.93][01:27.74][02:42.52]');
  });

  it('resolves a culture return token', async () => {
    const c = await realContent();
    const t = (k: string) => k;
    expect(resolveReturn('culture:north-south', c, t, (x) => x['pt-BR'])?.to).toBe('/culture/history/north-south');
    expect(resolveReturn('culture:history', c, t, (x) => x['pt-BR'])?.to).toBe('/culture/history');
  });
});

describe('word-by-word lyrics', () => {
  it('ends each word at the next one and caps line-final words at the average word length', () => {
    const rows = parseWordLrc('[00:10.00]<00:10.00>甲<00:11.00>乙<00:12.00>丙\n[01:00.00]<01:00.00>丁<01:01.00>戊');
    expect(rows).toHaveLength(2);
    expect(rows[0]!.words.map((w) => w.endMs)).toEqual([11000, 12000, 13000]); // avg 1000, not 60 s of instrumental
    expect(rows[1]!.endMs).toBe(62000);
    expect(rowAt(rows, 11500)).toEqual({ row: 0, word: 1 });
    expect(rowAt(rows, 30000)).toEqual({ row: -1, word: -1 });
    expect(capTails([[{ startMs: 0, text: 'a' }], [{ startMs: 300, text: 'b' }]])[0]!.endMs).toBe(300);
  });
});
