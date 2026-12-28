import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import places from '../journeyGuide/data/places.i18n.json';
import { guide } from '../journeyGuide/data';
import { JOURNEY_STRINGS } from '../journeyGuide/strings';
import { nameIn, themeOf, wordsOf } from '../journeyGuide/words';
import { APP_STRINGS } from './appStrings';
import { textIn } from './locale';
import { NEW_STRINGS, type NewString } from './newStrings';
import { readingHelpOf, readPreferences, resolveLocale } from './preferences';
import { loadRussian, russianPlurals, russianText } from './russian';
import uiRu from './ru/ui.json';

const ui = JSON.parse(readFileSync('public/content/ui.json', 'utf8')) as Record<string, NewString>;
const all: Record<string, NewString> = { ...APP_STRINGS, ...ui, ...JOURNEY_STRINGS, ...NEW_STRINGS };
const ru = uiRu as Record<string, string>;
const gaps = (s: string) => [...new Set([...s.matchAll(/\{(\w+)/g)].map((m) => m[1]))].sort().join();

describe('which language', () => {
  it('follows the choice, then the browser, then English', () => {
    expect(resolveLocale('ru', ['pt-BR'])).toBe('ru');
    expect(resolveLocale('auto', ['ru-RU', 'en'])).toBe('ru');
    expect(resolveLocale('auto', ['pt-PT'])).toBe('pt-BR');
    expect(resolveLocale('auto', ['zh-Hant-TW'])).toBe('zh-CN');
    expect(resolveLocale('auto', ['fr', 'de', 'en-GB'])).toBe('en');
    expect(resolveLocale('auto', ['fr'])).toBe('en');
    expect(resolveLocale('klingon', null, 'ru')).toBe('ru');
    expect(resolveLocale('auto', undefined)).toBe('en');
  });
  it('reads the new choice, then the old one, and survives damage', () => {
    const from = (v: Record<string, string>) => readPreferences((k) => v[k] ?? null);
    expect(from({})).toEqual({ mode: 'auto', zhHelp: 'none' });
    expect(from({ 'meihua.locale.v1': '{"locale":"en","zhHelp":"pt-BR"}' })).toEqual({ mode: 'en', zhHelp: 'pt-BR' });
    expect(from({ 'meihua.locale.v2': '{"mode":"ru","zhHelp":"en"}', 'meihua.locale.v1': '{"locale":"en"}' })).toEqual({ mode: 'ru', zhHelp: 'en' });
    expect(from({ 'meihua.locale.v2': '{oops', 'meihua.locale.v1': '{"locale":"zh-CN"}' })).toEqual({ mode: 'zh-CN', zhHelp: 'none' });
    expect(from({ 'meihua.locale.v2': '{"mode":"xx"}', 'meihua.locale.v1': '7' })).toEqual({ mode: 'auto', zhHelp: 'none' });
  });
  it('gives readers of Russian the English respelling until they choose', () => {
    expect(readingHelpOf('ru', { mode: 'ru', zhHelp: 'none' })).toBe('en');
    expect(readingHelpOf('ru', { mode: 'ru', zhHelp: 'none', help: 'pt-BR' })).toBe('pt-BR');
  });
});

describe('interface strings', () => {
  it('has every key in English and Russian, with the same gaps', () => {
    const bad: string[] = [];
    for (const [k, v] of Object.entries(all)) {
      const r = v.ru ?? ru[k];
      if (!v.en?.trim() || !r?.trim()) bad.push(`${k}: missing`);
      else if (gaps(v.en) !== gaps(v['pt-BR']) || gaps(r) !== gaps(v['pt-BR'])) bad.push(`${k}: gaps`);
    }
    expect(bad).toEqual([]);
    expect(Object.keys(ru).filter((k) => !all[k])).toEqual([]);
  });
  it('has no Portuguese in the English and no Latin sentence in the Russian', () => {
    expect(Object.entries(all).filter(([, v]) => /[ãõâêôáéíóúç]/i.test(v.en ?? '')).map(([k]) => k)).toEqual([]);
    expect(Object.entries(ru).filter(([, v]) => !/[а-яё]/i.test(v) && !/^\{\w+\}$/.test(v)).map(([k]) => k)).toEqual([]);
  });
  it('declines numbers in Russian', () => {
    const say = (n: number) => russianPlurals('{n} {n|место|места|мест}', { n }).replace('{n}', String(n));
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111].map(say)).toEqual(['1 место', '2 места', '5 мест', '11 мест', '12 мест', '21 место', '22 места', '25 мест', '111 мест']);
  });
});

describe('texts of the content', () => {
  beforeAll(loadRussian);
  /** The line of the song spelled out for English speakers: there is no Russian respelling, and none is made up. */
  const EXCEPT = new Set(['Shüeh hwah pyow pyow · Bay fung shyow shyow']);
  it('finds a Russian text for every text of the content', () => {
    const missing = new Set<string>();
    const walk = (x: unknown): void => {
      if (Array.isArray(x)) return x.forEach(walk);
      if (!x || typeof x !== 'object') return;
      const o = x as Record<string, unknown>;
      if (typeof o.en === 'string' && typeof o['zh-CN'] === 'string' && o['zh-CN'] && o.en) {
        if (!russianText(o as never) && !EXCEPT.has(o.en)) missing.add(o.en);
      }
      Object.values(o).forEach(walk);
    };
    for (const f of readdirSync('public/content').filter((f) => f.endsWith('.json'))) walk(JSON.parse(readFileSync(`public/content/${f}`, 'utf8')));
    expect([...missing]).toEqual([]);
  });
  it('never shows Portuguese where there is English', () => {
    expect(textIn({ 'pt-BR': 'flor', en: 'flower', 'zh-CN': '' }, 'zh-CN')).toBe('flower');
    expect(textIn({ 'pt-BR': 'algo', en: 'something nobody translated', 'zh-CN': '' }, 'ru')).toBe('something nobody translated');
  });
});

describe('the guide in the other languages', () => {
  const cities = guide.guide.cities;
  it('has all its places and themes, whole', () => {
    expect(Object.keys(places.places).sort()).toEqual(cities.flatMap((c) => c.places.map((p) => p.id)).sort());
    expect(Object.keys(places.themes).sort()).toEqual(cities.map((c) => c.cityId).sort());
    for (const c of cities) {
      expect(themeOf(c, 'ru').text).toMatch(/[а-яё]/i);
      for (const p of c.places) {
        const pt = wordsOf(p, 'pt-BR');
        for (const l of ['en', 'ru'] as const) {
          const w = wordsOf(p, l);
          expect(w.lang).toBe(l);
          for (const k of ['visit', 'tip', 'context'] as const) {
            // Shortened advice would leave a warning out.
            expect(w[k].length, `${p.id} ${l} ${k}`).toBeGreaterThan(pt[k].length * 0.55);
            // Chinese names and numbers are the ones of the original.
            const facts = (s: string) => [...new Set(s.match(/[\u4e00-\u9fff]+/g) ?? [])].sort().join();
            expect(facts(w[k]), `${p.id} ${l} ${k}`).toBe(facts(pt[k]));
          }
        }
      }
    }
  });
  it('names a place in Chinese on a Chinese page, and gives its long texts in English', () => {
    const p = cities[0]!.places[0]!;
    expect(nameIn(p, 'zh-CN')).toBe(p.name['zh-CN']);
    expect(wordsOf(p, 'zh-CN').lang).toBe('en');
  });
});
