import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { UI_LOCALES } from '../i18n/preferences';
import { GuideIndex, type Guide } from '../journeyGuide/core/guide';
import { guide } from '../journeyGuide/data';
import trip from '../journeyGuide/test/trip.json';
import type { Trip } from '../journeyGuide/core/trip';
import { label, LABELS, TOUR } from './copy';
import { hillOf, NAME, NANJING, onRoute } from './places';
import { parseTour } from './state';
import rows from './tour.json';

describe('the texts of the tour', () => {
  it('are complete and in the same places in the four languages', () => {
    expect(Object.keys(rows).sort()).toEqual([...UI_LOCALES].sort());
    for (const l of UI_LOCALES) {
      expect(rows[l].map((r) => r.length)).toEqual([4, 4, 6, 6]);
      expect(rows[l].flat().every((s) => s.trim() === s && s.length > 1 || s === '花')).toBe(true);
      const t = TOUR[l];
      expect([...t.steps.flatMap((p) => [p.title, p.body, p.go, p.back]), t.gloss.mei, t.gloss.hua, t.exit, t.again].sort()).toEqual(rows[l].flat().sort());
      expect(t.steps[3].body).toContain(NAME);
      expect(t.steps[3].body).toContain('山');
    }
  });
  it('has every label in the four languages, with the same gaps', () => {
    const gaps = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
    for (const [k, v] of Object.entries(LABELS)) for (const l of UI_LOCALES) expect([k, l, gaps(v[l])]).toEqual([k, l, gaps(v['pt-BR'])]);
    expect(label('step', 'ru', { n: 2, m: 4 })).toBe('Шаг 2 из 4');
  });
});

describe('where the tour leads', () => {
  it('finds the hill by its id, and by city and Chinese name if the ids change', () => {
    expect(hillOf(guide)?.name['zh-CN']).toBe('梅花山');
    expect(hillOf(guide)?.id).toBe('W0002-poi-05');
    const other = (change: (g: Guide) => void) => {
      const g = structuredClone(guide.guide);
      change(g);
      return hillOf(new GuideIndex(g));
    };
    const nanjing = (g: Guide) => g.cities.find((c) => c.cityId === NANJING)!;
    const hill = (g: Guide) => nanjing(g).places.find((p) => p.name['zh-CN'] === '梅花山')!;
    expect(other((g) => void (hill(g).id = 'W0002-poi-55'))?.id).toBe('W0002-poi-55');
    expect(other((g) => void (hill(g).name['zh-CN'] = '别的山'))).toBeUndefined();
  });
  it('knows whether a trip goes through Nanjing', () => {
    const t = trip as unknown as Trip;
    expect(onRoute(t, guide)).toBe(false);
    expect(onRoute({ ...t, days: [{ date: '2031-05-02', ids: ['W0002-poi-01'] }] }, guide)).toBe(true);
    expect(onRoute({ days: [], stays: [{ ...t.stays[0]!, cityId: NANJING }] }, guide)).toBe(true);
  });
  it('has the word, its reading and a recording in the dictionary', () => {
    const words = (JSON.parse(readFileSync('public/content/dictionary.json', 'utf8')) as { words: { id: string; text: Record<string, string> }[] }).words;
    const word = words.find((w) => w.text['zh-CN'] === NAME);
    const { clips } = JSON.parse(readFileSync('public/content/audio-index.json', 'utf8')) as { clips: [string, number, number, string[]][] };
    expect(word && clips.some(([, , voice, refs]) => voice === 0 && refs.includes(word.id))).toBe(true);
  });
});

describe('what is remembered', () => {
  it('reads only what it wrote', () => {
    expect(parseTour('{"status":"started","step":2}')).toEqual({ status: 'started', step: 2 });
    for (const raw of [null, '', '{', 'null', '7', '{"status":"x","step":1}', '{"status":"started","step":4}', '{"status":"started"}']) expect(parseTour(raw)).toBeNull();
  });
});
