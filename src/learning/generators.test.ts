import { beforeAll, describe, expect, it } from 'vitest';
import type { Content } from '../content/store';
import { glyphsOf } from '../content/store';
import { knowledgeOf, type Knowledge } from '../knowledge/registry';
import { realStore } from '../test/content';
import { clipFor } from '../audio/clips';
import { eligibilityTable, type EligibilityTable } from './eligibility';
import { isQuestion, isRight, make, unsteady, type PracticeContext, type Question } from './generators';
import { keyOf } from './generators/question';
import { senses, soundsAlike, tooClose } from './meaning';
import { rng, shuffle } from './rng';
import { EXERCISE_TYPES } from './types';

let c: Content;
let k: Knowledge;
let x: PracticeContext;
let table: EligibilityTable;
const id = (zh: string) => c.characters.find((e) => e.text['zh-CN'] === zh)?.id ?? c.byGlyph.get(zh)!.id;
const e = (i: string) => c.entries.get(i)!;
const ask = (key: string, seed = 1): Question => {
  const q = make(x, key, seed);
  if (!isQuestion(q)) throw new Error(`${key}: ${q}`);
  return q;
};
/** Every question the content allows, a few seeds each for the smaller types. */
let every: Question[];

beforeAll(async () => {
  c = await realStore().loadAll();
  k = knowledgeOf(c);
  x = { k, canHear: (i) => !!clipFor(c.audio, i) };
  table = eligibilityTable(x);
  every = EXERCISE_TYPES.flatMap((t) => table[t].eligible.flatMap((i) => (t === 'song' || t === 'signs' ? [1, 2, 3, 4] : [1]).map((seed) => make(x, keyOf(t, i), seed)).filter(isQuestion)));
}, 60_000);

describe('meanings', () => {
  it('compares translations sense by sense, without small words', () => {
    expect(senses('Fenghuang, fênix', 'pt-BR')).toEqual([['fenghuang'], ['fenix']]);
    expect(senses('Um ramo de ameixeira (canção)', 'pt-BR')).toEqual([['ramo', 'ameixeira']]);
    expect(senses('de', 'pt-BR')).toEqual([['de']]);
  });
  it('refuses two answers a reader could defend', () => {
    expect(tooClose(e(id('人')), e(id('人民')))).toBe(false);
    const [station, trainStation] = [c.words.find((w) => w.text['zh-CN'] === '车站'), c.words.find((w) => w.text['zh-CN'] === '火车站')];
    if (station && trainStation) expect(tooClose(station, trainStation)).toBe(true);
    expect(tooClose(e('W0305'), e('W0304'))).toBe(false);
    expect(tooClose(e('W0305'), e('W0305'))).toBe(true);
  });
});

describe('every question the content allows', () => {
  it('covers all ten kinds', () => {
    for (const t of EXERCISE_TYPES) expect(table[t].eligible.length, t).toBeGreaterThan(t === 'song' ? 20 : 40);
  });
  it('has exactly one right answer among different alternatives', () => {
    for (const q of every) {
      const ids = q.choices.map((o) => o.id);
      expect(new Set(ids).size, q.key).toBe(ids.length);
      if (q.type === 'assembly') continue;
      expect(q.answer, q.key).toHaveLength(1);
      expect(ids.filter((i) => i === q.answer[0]), q.key).toHaveLength(1);
      expect(ids.length, q.key).toBeGreaterThanOrEqual(3);
      const shown = q.choices.map((o) => JSON.stringify([o.zh, o.text?.['pt-BR'], o.tones, o.guide?.['pt-BR']]));
      expect(new Set(shown).size, q.key).toBe(shown.length);
    }
  });
  it('never uses hidden entries, invented text or the internal romanisation', () => {
    for (const q of every) {
      for (const o of [q.entityId, ...q.choices.map((v) => v.entry)]) {
        if (!o) continue;
        expect(k.getNode(o), `${q.key} ${o}`).not.toBeNull();
      }
      for (const o of q.choices) {
        if (o.entry && o.text) expect(o.text, q.key).toBe(e(o.entry).text);
        if (o.entry && o.guide) expect(o.guide, q.key).toBe(e(o.entry).guide);
        if (o.entry && o.zh && q.type !== 'song') expect(o.zh, q.key).toBe(e(o.entry).text['zh-CN']);
      }
      expect(JSON.stringify(q)).not.toMatch(/pinyin|phonetics|[āēīōūǖǎěǐǒǔǚǜ]/i);
    }
  });
  it('offers no alternative a reader could defend', () => {
    for (const q of every) {
      if (q.type === 'assembly' || q.type === 'radical' || q.type === 'commonCharacter' || q.type === 'tones') continue;
      const list = q.choices.flatMap((o) => (o.entry ? [e(o.entry)] : []));
      list.forEach((a, i) => list.slice(i + 1).forEach((b) => expect(tooClose(a, b), `${q.key}: ${a.text['pt-BR']} / ${b.text['pt-BR']}`).toBe(false)));
    }
  });
  it('is the same again with the same seed, and differs between seeds', () => {
    for (const q of every.filter((_, i) => i % 23 === 0)) expect(ask(q.key)).toEqual(ask(q.key));
    const orders = new Set(Array.from({ length: 12 }, (_, seed) => ask(`recognition|${id('北京')}`, seed).choices.map((o) => o.id).join()));
    expect(orders.size).toBeGreaterThan(6);
  });
  it('puts the right answer in every position about as often', () => {
    const at = [0, 0, 0, 0];
    for (const q of every) if (q.type !== 'assembly' && q.choices.length === 4) at[q.choices.findIndex((o) => o.id === q.answer[0])]!++;
    const total = at.reduce((a, b) => a + b);
    for (const n of at) expect(n / total).toBeGreaterThan(0.22);
    for (const n of at) expect(n / total).toBeLessThan(0.28);
  });
});

describe('each kind', () => {
  it('recognition and its reverse show one side and ask for the other', () => {
    const a = ask(`recognition|${id('出口')}`);
    expect(a.prompt).toEqual({ show: 'hanzi' });
    expect(a.choices.every((o) => o.text && !o.zh)).toBe(true);
    const b = ask(`reverse|${id('出口')}`);
    expect(b.prompt).toEqual({ show: 'meaning' });
    expect(b.choices.every((o) => o.zh && !o.text && !o.guide)).toBe(true);
  });
  it('listening needs an approved clip and never offers a word that sounds alike', () => {
    for (const q of every.filter((v) => v.type === 'listening')) {
      expect(clipFor(c.audio, q.entityId), q.key).toBeDefined();
      for (const o of q.choices) if (o.id !== q.entityId) expect(soundsAlike(e(o.id), e(q.entityId)), `${q.key} ${o.zh}`).toBe(false);
    }
    // Held for review: E0148, E0064, E0170, E0217 have no clip, so nobody is asked to hear them.
    for (const held of ['E0148', 'E0064', 'E0170', 'E0217']) expect(make(x, `listening|${held}`, 1)).toBe('no-clip');
    expect(make({ ...x, canHear: () => false }, 'listening|W0001', 1)).toBe('no-clip');
  });
  it('common character: one and only one character is in all three words', () => {
    for (const q of every.filter((v) => v.type === 'commonCharacter')) {
      if (q.prompt.show !== 'words') throw new Error(q.key);
      const words = q.prompt.entries.map((w) => glyphsOf(e(w)));
      expect(words).toHaveLength(3);
      for (const o of q.choices) expect(words.every((w) => w.includes(o.id)), `${q.key} ${o.id}`).toBe(o.id === q.answer[0]);
    }
  });
  it('assembly keeps every character, repeated ones too, and starts out of order', () => {
    for (const q of every.filter((v) => v.type === 'assembly')) {
      const right = [...e(q.entityId).text['zh-CN']].filter((g) => /[\u3400-\u9fff]/u.test(g));
      expect(q.answer, q.key).toEqual(right);
      expect(q.choices.map((o) => o.zh).sort(), q.key).toEqual([...right].sort());
      expect(q.choices.map((o) => o.zh).join(''), q.key).not.toBe(right.join(''));
      expect(q.choices.length).toBeLessThanOrEqual(8);
    }
    const twice = every.find((q) => q.type === 'assembly' && new Set(q.answer).size < q.answer.length)!;
    // Two equal tiles are one and the same to the reader: either may come first.
    const order = twice.answer.reduce<string[]>((ids, g) => [...ids, twice.choices.find((o) => o.zh === g && !ids.includes(o.id))!.id], []);
    const other = twice.answer.reduce<string[]>((ids, g) => [...ids, [...twice.choices].reverse().find((o) => o.zh === g && !ids.includes(o.id))!.id], []);
    expect(order).not.toEqual(other);
    expect(isRight(twice, order)).toBe(true);
    expect(isRight(twice, other)).toBe(true);
    expect(isRight(twice, [...order].reverse())).toBe(false);
    expect(isRight(twice, order.slice(1))).toBe(false);
    expect(make(x, `assembly|${id('谢谢')}`, 1)).toBe('one-tile');
  });
  it('radicals come from the registered link only', () => {
    for (const q of every.filter((v) => v.type === 'radical')) expect(q.answer[0], q.key).toBe((e(q.entityId) as { radical: string }).radical);
    expect(ask(`radical|${id('海')}`).answer).toEqual(['R085']);
    expect(make(x, `radical|${id('木')}`, 1)).toBe('is-radical');
    // 休 is filed under 人; its visible 木 is never a wrong answer.
    for (let seed = 0; seed < 60; seed++) expect(ask(`radical|${id('休')}`, seed).choices.map((o) => o.id)).not.toContain('R075');
  });
  it('situations offer only phrases that are certainly out of place', () => {
    for (const q of every.filter((v) => v.prompt.show === 'situation')) {
      const scene = c.sceneExt.get(q.prompt.show === 'situation' ? q.prompt.path.split('/').pop()! : '')!;
      const here = new Set(scene.groups.flatMap((g) => g.expressionIds));
      expect(here.has(q.entityId), q.key).toBe(true);
      for (const o of q.choices) if (o.id !== q.entityId) expect(here.has(o.id), `${q.key} ${o.zh}`).toBe(false);
    }
  });
  it('pictures are tied to the name by an approved relation', () => {
    const pictures = every.filter((v) => v.prompt.show === 'picture');
    expect(new Set(pictures.map((q) => q.entityId)).size).toBeGreaterThan(2);
    const gu = ask(`signs|${id('故宫')}`);
    expect(gu.prompt).toMatchObject({ show: 'picture', path: '/journey/W0001#hl-forbidden' });
    expect(gu.choices.every((o) => !o.text)).toBe(true);
  });
  it('the song asks from its own word map and never repeats a word of the verse as a wrong answer', () => {
    for (const q of every.filter((v) => v.type === 'song')) {
      if (q.prompt.show !== 'verse') throw new Error(q.key);
      const { verse, token, gap } = q.prompt;
      const v = c.songVerses.find((s) => s.id === verse)!;
      expect(v.tokens.find((t) => t.id === token)!.entry, q.key).toBe(q.entityId);
      if (gap) for (const o of q.choices) if (o.id !== q.answer[0]) expect(v.tokens.some((t) => t.zh === o.zh), `${q.key} ${o.zh}`).toBe(false);
    }
    expect(make(x, 'song|W0001', 1)).toBe('not-sung');
  });
  it('tones stay away from everything that changes in speech', () => {
    for (const q of every.filter((v) => v.type === 'tones')) {
      const w = e(q.entityId);
      expect(w.text['zh-CN'], q.key).not.toMatch(/[一不]/);
      expect(w.tone.join(), q.key).not.toBe('3,3');
      expect(q.answer[0]).toBe(w.tone.join('-'));
      expect(q.choices.map((o) => o.id)).not.toContain('3-3');
      expect('contextCheck' in w, q.key).toBe(false);
    }
    for (const g of ['一', '不']) expect(unsteady(k).has(g)).toBe(true);
    expect(make(x, `tones|${id('不能')}`, 1)).toBe('tone-in-context');
  });
  it('gives a reason, not a poor question', () => {
    expect(make(x, 'recognition|E0012', 1)).toBe('hidden');
    expect(make(x, 'recognition|E0225', 1)).toBe('hidden');
    expect(make(x, 'recognition|W9999', 1)).toBe('other-kind');
    expect(make(x, 'nonsense|W0001', 1)).toBe('other-kind');
    expect(make({ ...x, k: knowledgeOf(c, (d) => d !== 'MUSIC') }, `song|${id('梅花')}`, 1)).toBe('not-loaded');
  });
});

describe('chance', () => {
  it('shuffles evenly and repeatably', () => {
    const count = [0, 0, 0];
    for (let s = 0; s < 3000; s++) count[shuffle([0, 1, 2], rng(`s${s}`)).indexOf(0)]!++;
    for (const n of count) expect(Math.abs(n - 1000)).toBeLessThan(110);
    expect(shuffle([1, 2, 3, 4, 5], rng(7))).toEqual(shuffle([1, 2, 3, 4, 5], rng(7)));
  });
});
