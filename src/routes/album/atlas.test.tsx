import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes } from '../../App';
import { ContentProvider } from '../../content/ContentProvider';
import { fold } from '../../content/search';
import { LocaleProvider } from '../../i18n/locale';
import { realStore } from '../../test/content';
import { art, TRIM } from './art';
import { atlasText } from './Atlas';
import entries from './atlas.json';

const LANGS = ['pt-BR', 'en', 'ru', 'zh-CN'] as const;
/** As the poets left them. */
const POEMS = {
  梅花: '墙角数枝梅 凌寒独自开 遥知不是雪 为有暗香来',
  静夜思: '床前明月光 疑是地上霜 举头望明月 低头思故乡',
  登鹳雀楼: '白日依山尽 黄河入海流 欲穷千里目 更上一层楼',
  春望: '国破山河在 城春草木深 感时花溅泪 恨别鸟惊心 烽火连三月 家书抵万金 白头搔更短 浑欲不胜簪',
};

const at = (path: string) =>
  render(
    <ContentProvider store={realStore()}>
      <LocaleProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </LocaleProvider>
    </ContentProvider>,
  );

beforeEach(() => localStorage.clear());

describe('the readings of Culture', () => {
  it('are 4 poems, 12 tables, 7 steps of history and 9 symbols, whole in the four languages', () => {
    const count = (topic: string) => entries.filter((e) => e.topic === topic).length;
    expect([count('poetry'), count('food'), count('history'), count('symbols'), entries.length]).toEqual([4, 12, 7, 9, 32]);
    expect(new Set(entries.map((e) => `${e.topic} ${e.zh}`)).size).toBe(32);
    for (const e of entries) {
      for (const l of LANGS) {
        for (const text of [e.title[l], e.body[l], ...e.lines.map((x) => x.gloss[l])]) expect(text.trim(), `${e.zh} ${l}`).not.toBe('');
        expect(!!e.symbols[l], `${e.zh} ${l}`).toBe(e.topic === 'poetry' || e.topic === 'symbols');
      }
      expect(e.sources.length, e.zh).toBeGreaterThan(0);
      for (const url of e.sources) expect(new URL(url).protocol, url).toMatch(/^https?:$/);
    }
  });
  it('keep every verse as the poet wrote it, in order', () => {
    expect(Object.fromEntries(entries.filter((e) => e.lines.length).map((e) => [e.zh, e.lines.map((l) => l.zh).join(' ')]))).toEqual(POEMS);
  });
  it('have a drawing each, but for the steps of history, and no drawing is left over', () => {
    const drawn = entries.flatMap((e) => ('art' in e && e.art ? [e.art] : []));
    expect(drawn.slice().sort()).toEqual(Object.keys(art).sort());
    expect(new Set(drawn).size).toBe(25);
    for (const e of entries) expect('art' in e, e.zh).toBe(e.topic !== 'history');
    // The drawings of one topic have one size, and are named after it.
    for (const e of entries) if ('art' in e) expect(e.art).toMatch({ poetry: /^poem\d$/, food: /^food\d+$/, symbols: /^symbol\d$/ }[e.topic as 'poetry']);
    for (const name of Object.keys(TRIM)) expect(drawn).toContain(name);
  });
  it.each([
    ['/culture/poetry', 'Leitura verso a verso', 4],
    ['/culture/food', 'Cozinhas da China', 12],
    ['/culture/history', 'Percurso imperial', 7],
    ['/culture/history/north-south', 'Percurso imperial', 7],
    // The album is a closed card, with its nine symbols folded inside.
    ['/culture', 'Símbolos', 10],
  ])('stand folded in %s, each with its source', async (path, title, n) => {
    at(path);
    const list = await screen.findByRole('region', { name: title });
    expect(list.querySelectorAll('details')).toHaveLength(n);
    expect(list.querySelectorAll('details[open]')).toHaveLength(0);
    for (const d of list.querySelectorAll('details')) expect(d.querySelectorAll('a[target=_blank][rel~=noopener]').length).toBeGreaterThan(0);
  });
  it('are nowhere else', async () => {
    const { unmount } = at('/culture/painting');
    await screen.findByRole('heading', { level: 1 });
    expect(document.querySelector('.mh-atlas')).toBeNull();
    unmount();
    at('/culture/history/court-ritual');
    await screen.findByRole('heading', { level: 1 });
    expect(document.querySelector('.mh-atlas')).toBeNull();
  });
  it('put each verse beside its reading, and both beside what they evoke', async () => {
    at('/culture/poetry');
    const plum = (await screen.findByText('Flor de ameixeira')).closest('details')!;
    const verses = [...plum.querySelectorAll('.mh-verses > li')].map((li) => [...li.children].map((x) => [x.getAttribute('lang'), x.textContent]));
    expect(verses).toHaveLength(4);
    expect(verses[2]).toEqual([['zh-CN', '遥知不是雪'], ['pt-BR', 'De longe sei que não é neve.']]);
    expect(within(plum).getByText('Símbolos e leitura').nextElementSibling).toHaveTextContent('暗香');
  });
  it('tell the old tale apart from the question for who reads it now', async () => {
    at('/culture');
    const thread = (await screen.findByText('O fio vermelho')).closest('details')!;
    const told = thread.querySelector(':scope > p')!;
    expect(told).toHaveTextContent('conto da época Tang');
    expect(told).not.toHaveTextContent('Na nossa fita');
    expect(within(thread).getByText('Para pensar hoje').nextElementSibling).toHaveTextContent('Na nossa fita');
    expect(told.querySelector('[lang="zh-Latn-pinyin"]')).toHaveTextContent('Yuè Lǎo');
    // A line of Confucius is quoted whole, with its marks, and not in pieces.
    const pine = (await screen.findByText('Confúcio · Quando chega o frio')).closest('details')!;
    expect(pine.querySelector(':scope > p > [lang="zh-CN"]')).toHaveTextContent('《论语·子罕》「岁寒，然后知松柏之后凋也。」');
  });
  it('give a drawing no name of its own: the name beside it says what it is', async () => {
    at('/culture');
    const album = await screen.findByRole('region', { name: 'Símbolos' });
    const drawings = [...album.querySelectorAll('img')];
    expect(drawings).toHaveLength(10);
    for (const img of drawings) expect([img.alt, img.getAttribute('width'), img.getAttribute('height')]).toEqual(['', '418', '418']);
  });
  it('lead from the plum blossom to its poem, already open', async () => {
    const user = userEvent.setup();
    at('/culture');
    await user.click(await screen.findByRole('link', { name: /^Leitura verso a verso · 王安石/, hidden: true }));
    const poems = await screen.findByRole('region', { name: 'Leitura verso a verso' });
    expect([...poems.querySelectorAll('details[open]')].map((d) => d.querySelector('[lang="zh-CN"]')!.textContent)).toEqual(['梅花']);
  });
  it('answer the search of the index in any language', async () => {
    for (const [topic, words] of Object.entries({ poetry: ['梅花', '杜甫', 'ameixeira', 'plum', 'сливы'], food: ['盐水鸭', 'Sichuan', 'Сычуань', '麻婆豆腐'], history: ['1421', '明孝陵'], symbols: ['红绳', 'Yuè Lǎo', 'pinheiro', 'лотос', 'méihuā'] }))
      for (const w of words) expect(fold(atlasText(topic)), w).toContain(fold(w));
    expect(atlasText('painting')).toBe('');
    const user = userEvent.setup();
    at('/culture');
    const field = await screen.findByLabelText('Filtrar temas e artigos');
    for (const [word, topic] of [['梅花', 'Poesia'], ['杜甫', 'Poesia'], ['盐水鸭', 'Gastronomia'], ['1421', 'História imperial']] as const) {
      await user.clear(field);
      await user.type(field, word);
      await waitFor(() => expect(document.querySelectorAll('.topic-tile').length).toBeLessThan(12));
      expect(screen.getByRole('link', { name: new RegExp(topic) }), word).toBeInTheDocument();
    }
  });
  it('open the album on what was searched, and close it again after', async () => {
    const user = userEvent.setup();
    at('/culture');
    const field = await screen.findByLabelText('Filtrar temas e artigos');
    const shown = () => [...document.querySelectorAll('.mh-album details[open] details')].map((d) => d.querySelector('[lang="zh-CN"]')!.textContent);
    expect(shown()).toEqual([]);
    for (const [word, symbols, topics] of [
      ['红绳', ['红绳'], 0],
      ['yue lao', ['红绳'], 0],
      ['Pinheiro', ['梅花', '竹', '松柏'], 1],
      ['лотос', ['莲花', '菊花'], 0],
      // The name of the album itself brings all of it.
      ['símbolos', ['红绳', '梅花', '莲花', '牡丹', '菊花', '兰花', '竹', '鹤', '松柏'], 0],
      ['麻婆豆腐', [], 1],
      ['zzz', [], 0],
    ] as const) {
      await user.clear(field);
      await user.type(field, word);
      await waitFor(() => expect(shown(), word).toEqual(symbols));
      expect(document.querySelectorAll('.topic-tile').length >= topics, word).toBe(true);
      expect(!!screen.queryByText('Nenhum resultado', { exact: false }), word).toBe(word === 'zzz');
      if (word === 'zzz') expect(document.querySelector('.mh-album')).toBeNull();
    }
    await user.clear(field);
    expect(shown()).toEqual([]);
    expect(document.querySelectorAll('.mh-album details')).toHaveLength(10);
  });
});
