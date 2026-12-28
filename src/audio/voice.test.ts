import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { clipProblem, placesPlan, planProblems, planVoice, sha256, withVoice } from '../../scripts/lib/voice.mjs';
import { AudioIndex, AudioJob } from '../content/schemas';
import { loadView } from './AlignedLine';

const mp3 = (fill: number) => Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2000, fill)]);
const id = 'b04ad998204c1ddb';
const file = `audio/zh-CN/viagem-seis/${id}.mp3`;
const clip = { id, text: '人工通道', voice: 'zh-CN-XiaoxiaoNeural', rate: '+0%', refs: ['W1028'], sections: ['travel'], batch: 'v6-01', status: 'generated', file, provider: 'edge-tts', sha256: sha256(mp3(1)) };
const entries = new Map([['W1028', { text: { 'zh-CN': '人工通道' } }]]);
const base = { entries, manifest: {}, source: () => mp3(1), target: () => null };
const plan = (x: object = {}, more: object = {}) => planVoice({ [id]: { ...clip, ...x } }, { ...base, ...more });

describe('clips of an editorial kit', () => {
  it('takes a valid clip once and never replaces what disagrees', () => {
    expect(plan().add).toHaveLength(1);
    const { items } = withVoice({ meta: {}, items: {} }, plan().add);
    expect(plan({}, { manifest: items, target: () => mp3(1) })).toMatchObject({ add: [], equal: [id], bad: [] });
    expect(plan({}, { target: () => mp3(2) }).bad[0]!.why).toMatch(/already in its place/);
    expect(plan({}, { manifest: { ...items, [id]: { ...items[id], sha256: 'x' } } }).bad).toHaveLength(1);
  });
  it('refuses what is damaged, absent, of another text, provider or folder', () => {
    for (const [x, more] of [[{ sha256: 'x' }, {}], [{}, { source: () => null }], [{}, { source: () => Buffer.from('<html>') }], [{ text: '自助通道' }, {}], [{ refs: ['W9999'] }, {}], [{ provider: 'azure' }, {}], [{ file: `audio/../${id}.mp3` }, {}], [{ status: 'failed' }, {}]] as const) {
      const r = plan(x, more);
      expect(r.add, JSON.stringify(x)).toHaveLength(0);
      expect(r.bad, JSON.stringify(x)).toHaveLength(1);
    }
  });
  it('keeps the older batch as it was and counts from the items', () => {
    const old = JSON.parse(readFileSync('src/data/audio-manifest.json', 'utf8'));
    const next = withVoice(old, plan().add);
    for (const [k, v] of Object.entries(old.items)) if (k !== id) expect(next.items[k]).toBe(v);
    const isNew = !old.items[id];
    expect(next.meta).toMatchObject({ engine: old.meta.engine, generated: old.meta.generated, withAudio: old.meta.withAudio + Number(isNew) });
    expect(next.meta.others['edge-tts']).toBeGreaterThan(0);
  });
  it('is offered only for its planned job, with the same text, voice, speed and hash', () => {
    const job = { source: clip.text, voice: clip.voice, rate: clip.rate, refs: clip.refs, path: `public/${file}`, check: 'listening', status: 'planned' };
    const known = { audio: {}, entries };
    expect(AudioJob.safeParse(job).success).toBe(true);
    expect(planProblems({ [id]: job }, known)).toEqual([]);
    expect(planProblems({ [id]: job }, { audio: {}, entries: new Map([['W1028', { text: { 'zh-CN': '通道' } }]]) })).toHaveLength(1);
    expect(planProblems({ [id]: job }, { audio: { [id]: job }, entries }).length).toBeGreaterThan(0);
    // The folder of kit 6.0 has a digit, which the app has never accepted.
    for (const path of [`public/audio/zh-CN/viagem6/${id}.mp3`, `public/audio/../${id}.mp3`, `src/${id}.mp3`]) expect(planProblems({ [id]: { ...job, path } }, known), path).toHaveLength(1);
    const item = plan().add[0]!;
    expect(clipProblem(item, job, mp3(1))).toBeNull();
    for (const [x, bytes] of [[item, null], [item, mp3(2)], [{ ...item, text: '通道' }, mp3(1)], [{ ...item, rate: '-25%' }, mp3(1)], [{ ...item, status: 'review-hold' }, mp3(1)]] as const) expect(clipProblem(x, job, bytes)).toBeTruthy();
    expect(AudioIndex.safeParse({ voices: ['v'], folders: ['public/audio/zh-CN/viagem-seis/'], clips: [[id, 0, 0, ['W1028']]] }).success).toBe(true);
  });
});

describe('the plan supplied with the situations', () => {
  const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
  const planned = read('editorial/complements/meihua-viagem-6/audio-plan.json') as Record<string, { refs: string[]; path: string }>;
  const manifest = read('src/data/audio-manifest.json').items as Record<string, { provider?: string; status: string; refs: string[]; file: string | null }>;
  const index = read('public/content/audio-index.json') as { folders: string[]; clips: [string, number, number, string[]][] };
  it('covers the 176 new entries; the app offers exactly those already recorded', () => {
    expect(Object.keys(planned)).toHaveLength(176);
    expect(new Set(Object.values(planned).flatMap((x) => x.refs)).size).toBe(176);
    const offered = index.clips.filter(([k]) => planned[k]);
    expect(offered.map(([k]) => k).sort()).toEqual(Object.keys(planned).filter((k) => manifest[k]?.status === 'generated').sort());
    for (const [k, folder, , refs] of offered) {
      expect(index.folders[folder] + k + '.mp3').toBe(planned[k]!.path);
      expect(refs).toEqual(planned[k]!.refs);
      expect(manifest[k]!.provider).toBe('edge-tts');
    }
  });
});

describe('the names of the places', () => {
  const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
  const guide = read('src/journeyGuide/data/guide.json');
  const words = read('public/content/dictionary.json').words as { text: Record<string, string> }[];
  const plan = placesPlan(guide, words);
  const index = read('public/content/audio-index.json') as { clips: [string, number, number, string[]][] };
  it('are clips of their own, unless a word of the dictionary is exactly the name', () => {
    const refs = Object.values(plan).flatMap((j) => j.refs);
    expect(refs).toHaveLength(55);
    expect(refs.every((r) => /^poi:W\d{4}-poi-\d{2}$/.test(r))).toBe(true);
  });
  it('are offered only after the doubtful readings were set apart', () => {
    const offered = new Set(index.clips.flatMap(([, , , refs]) => refs).filter((r) => r.startsWith('poi:')));
    expect(offered.size).toBe(46);
    for (const id of ['W0001-poi-05', 'W0003-poi-14', 'W0011-poi-07']) expect(offered.has(`poi:${id}`), id).toBe(false);
  });
});

describe('reading layer of the song', () => {
  beforeEach(() => localStorage.clear());
  it('starts with her own phonetics and keeps whatever was chosen', () => {
    expect(loadView().reading).toBe('customPt');
    for (const reading of ['pinyin', 'customPt'] as const) {
      localStorage.setItem('meihua.song.view.v1', JSON.stringify({ reading, tr: 'ru' }));
      expect(loadView()).toEqual({ reading, tr: 'ru' });
    }
    localStorage.setItem('meihua.song.view.v1', '{broken');
    expect(loadView().reading).toBe('customPt');
  });
});
