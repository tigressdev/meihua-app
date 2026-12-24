import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Content } from '../content/store';
import { fsFetcher, realStore } from '../test/content';
import { UX_TRIPLES } from './edges';
import { canonicalId } from './nodes';
import { knowledgeOf, type Knowledge } from './registry';
import { canExpand, findContextPath, MAX_DEPTH, neighbours } from './traversal';
import { graphStats, validateGraph } from './validation';

let c: Content;
let k: Knowledge;
const id = (zh: string) => c.characters.find((e) => e.text['zh-CN'] === zh)?.id ?? c.byGlyph.get(zh)!.id;
/** Is there a relation between these two, read in either direction? */
const joined = (a: string, b: string) => neighbours(k, a).filter((s) => s.to === canonicalId(b));

beforeAll(async () => {
  c = await realStore().loadAll();
  k = knowledgeOf(c);
});

describe('the whole graph', () => {
  it('has no broken, duplicated, unexplained or guessed relation, and no cycle', () => {
    expect(validateGraph(k).filter((i) => i.level !== 'info')).toEqual([]);
  });
  it('keeps each relation once, however many files tell it, and never multiplies words by words', () => {
    const s = graphStats(k);
    expect(s.uxTriples).toBe(UX_TRIPLES);
    expect(UX_TRIPLES).toBe(252);
    expect(s.toldMoreThanOnce).toBeGreaterThan(200);
    expect(s.edges).toBeLessThan(15_000);
    expect(Object.keys(s.byType)).not.toContain('sharesCharacter');
    expect(s.byStatus.pending).toBeUndefined();
  });
  it('never lets hidden entries surface', () => {
    for (const hidden of ['E0012', 'E0197', 'E0150', ...c.staffOnly]) {
      expect(k.getNode(hidden), hidden).toBeNull();
      expect(neighbours(k, hidden), hidden).toEqual([]);
    }
    for (const e of c.characters.slice(0, 120)) for (const w of k.getRelatedWords(e.id)) expect(w).not.toHaveProperty('neverAutoShow', true);
  });
  it('gives cities one identity', () => {
    for (const x of ['W0001', 'city:W0001', 'entry:W0001', 'word:W0001']) expect(k.getNode(x)).toMatchObject({ id: 'W0001', type: 'city', zh: '北京' });
    expect(k.getNode('song:v03')).toMatchObject({ id: 'line:v03', type: 'songLine', path: '/song?verse=v03' });
    expect(k.getNode('landmark:nowhere')).toBeNull();
    expect(k.getNode('anything:else')).toBeNull();
  });
});

describe('the five routes of the brief', () => {
  it('A: 北 → 北风 → 北京 → 南京 → 南', () => {
    const route = ['北', '北风', '北京', '南京', '南'].map(id);
    const how = route.slice(1).map((to, i) => joined(route[i]!, to)[0]);
    expect(how.map((s) => s?.edge.type)).toEqual(['containsCharacter', 'contextualAssociation', 'contextualAssociation', 'containsCharacter']);
    expect(how[1]!.edge).toMatchObject({ origin: 'editorial', sourceReference: 'graph.json#paths[1]' });
    expect(k.findContextPath(id('北'), id('南'))!.length).toBeLessThanOrEqual(4);
  });
  it('B: 梅 → 梅花 → its place in the song', () => {
    expect(k.getRelatedWords(id('梅')).map((e) => e.text['zh-CN'])).toContain('梅花');
    const [first] = k.getSongOccurrences(id('梅花'));
    expect(first).toMatchObject({ path: '/song?verse=v05', tokens: ['梅花'] });
    // Asked about the character, the song answers with each of its words.
    expect(k.getSongOccurrences(id('梅')).map((s) => [s.verse.id, s.via?.text['zh-CN']])).toEqual([['v05', '梅花'], ['v11', '寒梅']]);
  });
  it('C: 故宫 → 北京, 入口, 出口', () => {
    expect(k.getRelatedCities(id('故宫')).map((p) => p.node.zh)[0]).toBe('北京');
    const signs = k.getRelations(id('故宫'), 'contextualAssociation').map((e) => k.getNode(e.target)?.zh);
    expect(signs).toEqual(expect.arrayContaining(['入口', '出口']));
    expect(joined(id('入口'), id('出口'))[0]!.edge.origin).toBe('editorial');
  });
  it('D: 河 and 海 → the registered water radical', () => {
    for (const g of ['河', '海']) expect(k.getRelations(id(g), 'hasRadical').map((e) => [e.target, e.origin])).toEqual([['R085', 'source']]);
    expect(k.getNode('R085')).toMatchObject({ type: 'radical', zh: '水' });
    expect(k.getRelations('component:氵', 'formOf')).toMatchObject([{ target: 'R085', origin: 'derived', ruleId: 'radical-lists-form' }]);
    // 每 is a visible part, and the content registers no radical for it: none is invented.
    expect(k.getRelations('component:每', 'formOf')).toEqual([]);
    expect(k.getWordsByRadical('R085').map((x) => x.character.text['zh-CN'])).toEqual(expect.arrayContaining(['河', '海']));
  });
  it('E: 爱 ↔ 愛', () => {
    expect(k.getIncomingRelations(id('爱'), 'traditionalOf')).toMatchObject([{ source: 'variant:愛', sourceReference: 'variants.json#愛' }]);
    expect(k.findContextPath(id('爱'), 'variant:愛')).toHaveLength(1);
    expect(k.findContextPath('variant:愛', id('爱'))).toHaveLength(1);
    // The song prints the traditional form; the lesson character still finds it.
    expect(k.getSongOccurrences(id('爱')).map((s) => s.verse.id)).toEqual(['v13']);
  });
});

describe('looking things up', () => {
  it('puts the words of the approved routes among the first', () => {
    const first = (zh: string) => k.getRelatedWords(id(zh), 6).map((e) => e.text['zh-CN']);
    expect(first('北')).toEqual(expect.arrayContaining(['北京', '北风', '北京南站']));
    expect(first('南')).toEqual(expect.arrayContaining(['南京', '南京南站']));
    expect(first('口')).toEqual(expect.arrayContaining(['入口', '出口', '人口', '窗口', '登机口']));
    expect(first('花')).toEqual(expect.arrayContaining(['梅花', '雪花', '花灯']));
    expect(first('海')).toContain('上海');
  });
  it('sends a character to the places where its words are', () => {
    const o = k.getOccurrences(id('宫'));
    expect(o.landmarks[0]).toMatchObject({ node: { id: 'landmark:forbidden' }, via: { id: id('故宫') } });
    expect(k.getOccurrences(id('故宫')).landmarks[0]!.via).toBeUndefined();
  });
  it('answers for cities, scenes and articles from both sides', () => {
    expect(k.getRelatedScenes('W0001').map((p) => p.node.id)).toContain('scene:scene-hotel');
    expect(k.getRelatedArticles('W0001').map((p) => p.node.id)).toContain('article:north-south');
    expect(k.getRelatedArticles(id('故宫')).map((p) => p.node.path)).toContain('/culture/history/north-south');
    expect(k.getRelatedCities('W0001').map((p) => p.node.zh)).toContain('南京');
  });
  it('suggests few things, each once, each with its reason, always the same', () => {
    for (const zh of ['北', '梅', '故宫', '北京', '入口', '出口', '休', '雪花', '北京南站']) {
      const list = k.getLearningConnections(id(zh));
      expect(list.length, zh).toBeGreaterThan(1);
      expect(list.length, zh).toBeLessThanOrEqual(8);
      expect(new Set(list.map((x) => x.entry.id)).size, zh).toBe(list.length);
      expect(list.map((x) => x.entry.id)).not.toContain(id(zh));
      expect(knowledgeOf(c).getLearningConnections(id(zh))).toEqual(list);
    }
    expect(k.getLearningConnections(id('休')).find((x) => x.reason === 'cue')).toBeUndefined();
    expect(k.getLearningConnections(id('口')).filter((x) => x.reason === 'cue').map((x) => x.entry.text['zh-CN'])).toEqual(expect.arrayContaining(['入口', '出口']));
    expect(k.getLearningConnections('E0012')).toEqual([]);
    expect(k.getLearningConnections('nothing')).toEqual([]);
  });
  it('walks in circles without getting lost', () => {
    // 北京 → 南京 → 北京南站 → 北京 is a real circle in the content.
    expect(joined('W0001', 'W0002').length && joined('W0002', id('北京南站')).length && joined(id('北京南站'), 'W0001').length).toBeTruthy();
    expect(findContextPath(k, 'W0001', 'W0001')).toEqual([]);
    expect(findContextPath(k, 'W0001', 'E0012')).toBeNull();
    expect(findContextPath(k, 'C0041', 'nothing', 3)).toBeNull();
    expect(canExpand(['W0001'], 'W0002')).toBe(true);
    expect(canExpand(['W0001', 'W0002'], 'city:W0001')).toBe(false);
    expect(canExpand(Array.from({ length: MAX_DEPTH }, (_, i) => `x${i}`), 'W0002')).toBe(false);
  });
});

describe('with part of the content', () => {
  it('answers from what has arrived and asks for nothing', async () => {
    const fetcher = vi.fn(fsFetcher);
    const store = realStore(fetcher);
    await store.loadAll(['CORE', 'DICTIONARY']);
    const asked = fetcher.mock.calls.length;
    const small = knowledgeOf(store.snapshot, (d) => store.has(d));
    expect(small.getNode('landmark:forbidden')).toBeNull();
    expect(small.getOccurrences('W0053')).toEqual({ song: [], scenes: [], dialogues: [], landmarks: [], articles: [], topics: [] });
    expect(small.getRelations('W0053', 'containsCharacter').map((e) => e.target)).toEqual(['glyph:故', 'C0328']);
    expect(fetcher.mock.calls.length).toBe(asked);
    await store.load('MUSIC');
    expect(knowledgeOf(store.snapshot, (d) => store.has(d)).getSongOccurrences('W0106')).toHaveLength(1);
  });
});
