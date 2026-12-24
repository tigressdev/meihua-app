import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it } from 'vitest';
import { installedPacks, overlay, textHash } from '../../scripts/lib/editorial.mjs';
import { ContentProvider } from '../content/ContentProvider';
import type { Article } from '../content/schemas';
import type { Content } from '../content/store';
import { LocaleProvider } from '../i18n/locale';
import { realStore, sources } from '../test/content';
import { Blocks } from './Blocks';
import { check, knownFrom, mergePack, type Known, type PackFile } from './check';
import { Block, BLOCK_TYPES, EditorialArticle, fromExtension, SECTIONS } from './schema';

const json = (p: string) => JSON.parse(readFileSync(p, 'utf8')) as never;
const example = json('editorial/templates/example.json') as PackFile & { articles: EditorialArticle[] };
const blank = json('editorial/templates/article.json') as Record<string, unknown> & { articles: Record<string, unknown>[] };
const extension = json('extension/data/culture-extension.json') as Article[];
const L = (s: string) => ({ 'pt-BR': s, en: s, 'zh-CN': s });

let c: Content;
let known: Known;
beforeAll(async () => {
  // The approved collection alone, whatever packs are installed at the moment.
  const { base } = sources();
  const topics = new Map(base.articles.map((a) => [a.topicKey, base.articles.filter((x) => x.topicKey === a.topicKey)]));
  c = Object.create(await realStore().loadAll(), { articles: { value: base.articles }, articlesByTopic: { value: topics }, periods: { value: new Map() } }) as Content;
  known = knownFrom(c, [], ['px_title']);
});

/** A small sound pack. Its texts are those of an approved article: tests bring no new Chinese either. */
const approved = extension.find((a) => a.id === 'court-ritual')!;
const article = (more: Record<string, unknown> = {}) => ({
  id: 'test-article',
  title: approved.title,
  body: approved.body,
  observation: approved.observe,
  topicKeys: ['history'],
  entryIds: ['W0053'],
  cityIds: ['W0001'],
  sourceIds: ['palace'],
  editorialStatus: 'approved',
  sourceKind: 'sourced',
  version: 1,
  ...more,
});
const pack = (more: Record<string, unknown> = {}): PackFile => ({ format: 1, packId: 'test-pack', version: 1, title: 'Teste', createdAt: '2026-12-23', mode: 'incremental', replaces: [], articles: [article()], ...more }) as unknown as PackFile;
const codes = (raw: unknown, previous: PackFile | null = null, removal = false) => check(raw, previous ? knownFrom(c, [previous]) : known, previous, removal).issues.filter((i) => i.level === 'error').map((i) => i.code);

describe('contracts', () => {
  it('accepts the 25 approved articles as they are, and gives them back unchanged', () => {
    expect(extension).toHaveLength(25);
    const upgraded = extension.map(fromExtension);
    const { articles } = overlay([{ packId: 'x', articles: upgraded }], { topics: [], sources: [], media: [], articles: [] });
    for (const [i, a] of extension.entries()) expect(articles[i]).toMatchObject(a);
    expect(articles.every((a) => a.bodySrc === undefined)).toBe(true);
  });

  it('has a blank model with every field and every block, which cannot be installed by accident', () => {
    expect(Object.keys(blank.articles[0]!).sort()).toEqual([...Object.keys(EditorialArticle.shape).filter((k) => k !== 'calendarNote')].sort());
    expect((blank.articles[0]!.blocks as Block[]).map((b) => b.type).sort()).toEqual([...BLOCK_TYPES].sort());
    for (const s of SECTIONS) expect(blank, s).toHaveProperty(s);
    expect(check(blank, known).ok).toBe(false);
    const named = check({ ...blank, packId: 'x', title: 'x', createdAt: '2026-12-23' }, known);
    expect(named.ok).toBe(false);
    expect(named.issues.length).toBeGreaterThan(30);
  });

  it('has an example that passes, made only of approved texts', () => {
    const r = check(example, known);
    expect(r.issues.filter((i) => i.level !== 'info')).toEqual([]);
    expect(r.changes).toEqual([{ item: 'article:north-south', change: 'replaces' }]);
    const house = JSON.stringify([extension, json('extension/data/journey-extension.json')]);
    const texts: unknown[] = [];
    JSON.stringify(example.articles, (_, v: unknown) => (v && typeof v === 'object' && 'zh-CN' in v ? (texts.push(v), v) : v));
    expect(texts.length).toBeGreaterThan(8);
    for (const x of texts) expect(house).toContain(JSON.stringify(x));
  });
});

describe('check', () => {
  it('lets a sound pack in', () => {
    const r = check(pack(), known);
    expect(r.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(r).toMatchObject({ ok: true, packId: 'test-pack', version: 1, previousVersion: null, counts: { articles: 1 }, changes: [{ item: 'article:test-article', change: 'added' }] });
  });

  const bad: [string, string, Record<string, unknown>][] = [
    ['an entry that does not exist', 'missing', { entryIds: ['W9999'] }],
    ['a city that is a word but not a stop', 'missing', { cityIds: ['W0053'] }],
    ['a topic nobody created', 'missing', { topicKeys: ['philosophy'] }],
    ['a sight, scene, period, source, picture or article that does not exist', 'missing', { landmarkIds: ['x'], sceneIds: ['x'], historicalPeriodIds: ['x'], sourceIds: ['x'], mediaIds: ['x'], relatedArticleIds: ['x'] }],
    ['a missing reference inside a block', 'missing', { blocks: [{ type: 'vocabulary', entryIds: ['W9999'] }] }],
    ['a reserved staff answer', 'hidden-entry', { entryIds: ['E0225'] }],
    ['a personal sample sentence', 'hidden-entry', { blocks: [{ type: 'vocabulary', entryIds: ['E0012'] }] }],
    ['pinyin with tone marks', 'pinyin', { subtitle: L('Gùgōng 故宫') }],
    ['markup', 'html', { subtitle: L('<b>故宫</b>') }],
    ['a text still to be written', 'placeholder', { subtitle: L('TODO 故宫') }],
    ['Chinese without Chinese characters', 'zh-without-han', { subtitle: L('A Cidade Proibida') }],
    ['an empty text', 'shape', { subtitle: { ...L('x'), en: '' } }],
    ['a missing language', 'shape', { subtitle: { 'pt-BR': 'x', en: 'x' } }],
    ['facts without a source', 'no-source', { sourceIds: [] }],
    ['a field with a typing mistake', 'shape', { subtittle: L('故宫') }],
    ['an unknown block', 'shape', { blocks: [{ type: 'video', src: 'x' }] }],
    ['a quotation without its source', 'shape', { blocks: [{ type: 'quote', text: approved.title, by: approved.title }] }],
    ['a sentence taken apart into characters', 'shape', { blocks: [{ type: 'characterBreakdown', entryId: 'E0001' }] }],
    ['practice without words', 'nothing-to-practise', { entryIds: [], cityIds: [], blocks: [{ type: 'practice' }] }],
    ['an article related to itself', 'itself', { relatedArticleIds: ['test-article'] }],
    ['an address that is taken', 'same-address', { slug: 'north-south' }],
  ];
  it.each(bad)('refuses %s', (_, code, more) => {
    expect(codes(pack({ articles: [article(more)] }))).toContain(code);
  });

  it('never takes over what exists without being told to', () => {
    expect(codes(pack({ articles: [article({ id: 'court-ritual' })] }))).toContain('collision');
    expect(codes(pack({ articles: [article({ id: 'court-ritual' })], replaces: ['article:court-ritual'] }))).toEqual([]);
    expect(codes(pack({ replaces: ['article:nothing'] }))).toEqual(['replaces-nothing']);
    expect(codes(pack({ replaces: ['article:court-ritual'] }))).toEqual(['replaces-nothing']);
    // The same approved article once more is not a conflict, and changes nothing.
    expect(check(pack({ articles: [extension[0]] }), known).issues.map((i) => i.code)).toEqual(['already-there']);
    const word = c.entries.get('W0053')!;
    expect(codes(pack({ words: [word] }))).toEqual(['collision']);
    expect(codes(pack({ words: [{ ...word, id: 'W2001' }] }))).toEqual(['same-word']);
    expect(codes(pack({ words: [{ ...word, id: 'W2001', tone: [4] }] }))).toContain('shape');
  });

  it('keeps packs out of each other’s way', () => {
    const other = pack({ packId: 'other-pack' });
    const withOther: Content = Object.create(c, { articles: { value: [...c.articles, ...overlay([other], { topics: [], sources: [], media: [], articles: [] }).articles] } });
    expect(check(pack(), knownFrom(withOther, [other])).issues.find((i) => i.code === 'collision')?.detail).toContain('other-pack');
  });

  it('takes Chinese only for interface strings that wait for it', () => {
    expect(codes(pack({ articles: [], ui: { px_title: { 'zh-CN': '练习' } } }))).toEqual([]);
    expect(codes(pack({ articles: [], ui: { culture: { 'zh-CN': '文化' } } }))).toEqual(['ui-not-waiting']);
    expect(codes(pack({ articles: [], ui: { px_title: '练习' } }))).toContain('shape');
  });

  it('answers calmly to things that are not a pack', () => {
    for (const x of [null, [], 'x', 3]) expect(codes(x)).toEqual(['not-a-pack']);
    expect(codes({})).toContain('head');
    expect(codes({ ...pack(), version: '1' })).toEqual(['head']);
    expect(codes(pack({ articles: [article(), article()] }))).toEqual(['twice']);
  });
});

describe('versions of a pack', () => {
  const v1 = () => check(pack({ articles: [article(), article({ id: 'second', title: extension[2]!.title })] }), known).pack!;

  it('adds and changes without touching the rest', () => {
    const before = v1();
    const r = check(pack({ version: 2, articles: [article({ id: 'second', title: extension[2]!.title, body: extension[2]!.body, version: 2 }), article({ id: 'third', title: extension[3]!.title })] }), knownFrom(c, [before]), before);
    expect(r.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(r.changes).toEqual([
      { item: 'article:test-article', change: 'unchanged' },
      { item: 'article:second', change: 'changed' },
      { item: 'article:third', change: 'added' },
    ]);
    expect(r.pack!.articles).toHaveLength(3);
    expect(mergePack(before, pack({ version: 2, articles: [] })).articles).toEqual(before.articles);
  });

  it('asks for a higher number when something changed, and says when nothing did', () => {
    const before = v1();
    expect(codes(pack({ articles: [article({ body: extension[2]!.body })] }), before)).toEqual(['version']);
    const again = check(pack({ version: 2 }), knownFrom(c, [before]), before);
    expect(again.ok).toBe(true);
    expect(again.issues.map((i) => i.code)).toContain('nothing-new');
  });

  it('drops an item only from a complete pack and only when allowed', () => {
    const before = v1();
    const complete = pack({ version: 2, mode: 'complete' });
    expect(codes(complete, before)).toEqual(['removal']);
    expect(codes(complete, before, true)).toEqual([]);
    // Something that still points at it is an error of its own.
    const pointing = pack({ version: 2, mode: 'complete', articles: [article({ relatedArticleIds: ['second'] })] });
    expect(codes(pointing, before, true)).toEqual(['missing']);
  });
});

describe('overlay', () => {
  const base = { topics: [], sources: [], media: [], articles: [] };
  const moment = { when: L('1420 年'), title: approved.title, sourceIds: ['palace'] };
  const long = (more: Record<string, unknown> = {}) => article({ blocks: [{ type: 'paragraph', text: approved.body }, { type: 'timeline', items: [{ periodId: 'yongle' }] }, { type: 'vocabulary', entryIds: ['W0001', 'W0053'] }], topicKeys: ['history', 'architecture'], ...more });
  const period = { id: 'yongle', kind: 'period', from: 1403, to: 1424, version: 1, ...moment };

  it('publishes approved articles only', () => {
    const { articles } = overlay([{ packId: 'x', articles: [article(), article({ id: 'b', editorialStatus: 'draft' }), article({ id: 'c', editorialStatus: 'review' })] }], base);
    expect(articles.map((a) => a.id)).toEqual(['test-article']);
  });

  it('keeps long texts in files of their own, named after what they say', () => {
    const one = overlay([{ packId: 'x', periods: [period], articles: [long()] }], base);
    const [a] = one.articles;
    expect(a!.bodySrc).toMatch(/^articles\/test-article\.[0-9a-f]{12}\.json$/);
    const body = JSON.parse(one.bodies.get(a!.bodySrc!)!) as { blocks: { items?: unknown[] }[] };
    // The period is written out, so the page needs no other file.
    expect(body.blocks[1]!.items).toEqual([moment]);
    expect(a).toMatchObject({ topicKey: 'history', topicKeys: ['history', 'architecture'], entryIds: ['W0053', 'W0001'], inText: ['W0001', 'W0053'], readingMinutes: 1, pack: 'x' });
    expect([...overlay([{ packId: 'x', periods: [period], articles: [long()] }], base).bodies.keys()]).toEqual([a!.bodySrc]);
    const edited = overlay([{ packId: 'x', periods: [period], articles: [long({ blocks: [{ type: 'paragraph', text: approved.observe }] })] }], base);
    expect(edited.articles[0]!.bodySrc).not.toBe(a!.bodySrc);
  });

  it('puts a replaced article in the place of the old one, without the original being touched', () => {
    const { articles } = overlay([example], { ...base, articles: extension });
    expect(articles).toHaveLength(25);
    expect(articles[0]).toMatchObject({ id: 'north-south', version: 2, pack: 'example' });
    expect(articles.slice(1)).toEqual(extension.slice(1));
  });
});

describe('blocks on screen', () => {
  const every: Block[] = [
    ...(example.articles[0]!.blocks ?? []),
    { type: 'heading', text: approved.title, level: 3 },
    { type: 'gallery', mediaIds: ['photo-beijing', 'met-robe'] },
    { type: 'timeline', items: [{ when: L('1420 年'), title: approved.title, text: approved.observe, sourceIds: ['palace'] }] },
    { type: 'quote', text: approved.observe, by: approved.title, sourceId: 'palace' },
  ];

  it('draws each of the thirteen kinds from the collection', async () => {
    expect(new Set(every.map((b) => Block.parse(b).type)).size).toBe(BLOCK_TYPES.length);
    const store = realStore();
    await store.loadAll();
    const a = store.snapshot.articles[0]!;
    const { container } = render(
      <ContentProvider store={store}>
        <LocaleProvider>
          <MemoryRouter>
            <Blocks blocks={every} article={a} />
          </MemoryRouter>
        </LocaleProvider>
      </ContentProvider>,
    );
    await waitFor(() => expect(container.querySelector('.breakdown')).not.toBeNull());
    const parts = [...container.querySelectorAll('.breakdown-zh')].map((x) => x.textContent);
    expect(parts).toEqual(['北', '京', '南', '京']);
    expect(container.querySelector('.breakdown')!.textContent).toContain(c.entries.get('C0044')!.text['pt-BR']);
    expect(container.querySelectorAll('figure.mh-photo').length).toBe(3);
    expect(within(container.querySelector('.timeline')!).getByText('1420 年')).toBeInTheDocument();
    const quote = container.querySelector<HTMLElement>('figure.quote')!;
    expect(quote.querySelector('blockquote')!.textContent).toBe(approved.observe['pt-BR']);
    expect(within(quote).getByRole('link').getAttribute('href')).toBe(c.sources.get('palace')!.url);
    expect(screen.getByRole('link', { name: /Praticar as palavras deste artigo/ })).toHaveAttribute('href', expect.stringContaining('modo=article&id=north-south'));
    expect(container.querySelector('a[href="/journey/W0001"]')).not.toBeNull();
    expect(container.querySelector('a[href="/travel/scene-tour"]')).not.toBeNull();
    expect(container.querySelector('a[href="/culture/history/court-ritual"]')).not.toBeNull();
    expect(container.querySelectorAll('.lexeme-word[aria-expanded]').length).toBe(3);
    // Headings step down one level at a time.
    expect([...container.querySelectorAll('h2,h3')].map((h) => h.tagName).join()).toBe('H2,H2,H3,H2');
  });
});

describe('import-editorial.mjs', () => {
  const run = promisify(execFile);
  const cli = async (dir: string, ...args: string[]) => {
    try {
      const { stdout } = await run(process.execPath, ['scripts/import-editorial.mjs', ...args, `--into=${join(dir, 'editorial')}`, `--report=${join(dir, 'report')}`], { encoding: 'utf8' });
      return { code: 0, out: stdout };
    } catch (e) {
      const x = e as { code: number; stdout: string; stderr: string };
      return { code: x.code, out: x.stdout + x.stderr };
    }
  };

  it('checks, installs, updates, protects and removes a pack, keeping every version', { timeout: 60_000 }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'meihua-editorial-'));
    try {
      const editorial = join(dir, 'editorial');
      const packs = join(editorial, 'packs', 'test-pack.json');
      const write = (name: string, x: unknown) => (writeFileSync(join(dir, name), JSON.stringify(x)), join(dir, name));

      const dry = await cli(dir, write('v1.json', pack()), '--dry-run');
      expect(dry).toMatchObject({ code: 0, out: expect.stringContaining('Simulação') as string });
      expect(existsSync(editorial)).toBe(false);
      const refused = await cli(dir, write('bad.json', pack({ articles: [article({ id: 'court-ritual' })] })));
      expect(refused).toMatchObject({ code: 1, out: expect.stringContaining('já existe em acervo') as string });
      expect(existsSync(editorial)).toBe(false);

      expect((await cli(dir, join(dir, 'v1.json'))).code).toBe(0);
      expect(installedPacks(editorial)).toEqual([JSON.parse(readFileSync(packs, 'utf8'))]);

      // A hand edit is noticed by the build, and goes in as a new version.
      const edited = { ...(JSON.parse(readFileSync(packs, 'utf8')) as PackFile), version: 2, articles: [article({ body: extension[2]!.body, version: 2 })] };
      writeFileSync(packs, JSON.stringify(edited));
      expect(() => installedPacks(editorial)).toThrow(/foi alterado depois de importado/);
      const second = await cli(dir, packs);
      expect(second.out).toContain('1 alterados: article:test-article');
      expect(installedPacks(editorial)[0]).toMatchObject({ version: 2 });

      expect((await cli(dir, '--list')).out).toContain('test-pack  versão 2');
      expect((await cli(dir, '--remove=test-pack')).code).toBe(0);
      expect(installedPacks(editorial)).toEqual([]);
      const kept = readdirSync(join(editorial, 'archive'));
      expect(kept).toEqual(expect.arrayContaining(['test-pack@1.json', 'test-pack@2.json']));
      expect(readdirSync(join(dir, 'report')).some((f) => f.endsWith('.md'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('hashes a pack the same way after git changed its line ends', () => {
    expect(textHash('{\r\n}\r\n')).toBe(textHash('{\n}\n'));
  });
});
