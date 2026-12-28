import { existsSync, readFileSync } from 'node:fs';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { resolveReturn } from '../components/ReturnBar';
import { ContentProvider } from '../content/ContentProvider';
import { LocaleProvider } from '../i18n/locale';
import { guide } from '../journeyGuide/data';
import { StampControl } from '../routes/cityParts';
import { Dictionary } from '../routes/Dictionary';
import { Passport } from '../routes/Journey';
import { currentProgress, EMPTY, setProgress, updateProgress, withStamp } from '../state/progress';
import { realContent, realStore } from '../test/content';
import { inkOf, passportState } from './passport';
import places from './places.json';
import stamps from './stamps.json';
import { cameFrom, dropVisit, fromPlace, keepVisit, visitAt } from './visit';
import waves from './waves.json';
import { forPlace, HILL, inName } from './words';

const c = await realContent();
const cities = c.journey.map((s) => s.city);

describe('the stamps of the passport', () => {
  it('has a drawing in the app for each city of the itinerary, and one for the award', () => {
    expect(stamps.flatMap((s) => s.cityId ?? []).sort()).toEqual([...cities].sort());
    expect(stamps.filter((s) => s.cityId === null)).toHaveLength(1);
    for (const s of c.journey) expect(inkOf(s.city)?.zh, s.city).toBe(s.stamp);
    for (const s of stamps) {
      expect(existsSync(`public/meihua/${s.file}`), s.file).toBe(true);
      expect(existsSync(`art/stamps/${s.slug}.png`), s.slug).toBe(true);
    }
    // Shanghai keeps its number and its place: the third id, the last stop.
    expect(inkOf('W0003')?.slug).toBe('shanghai');
    expect(cities.at(-1)).toBe('W0003');
  });
  it('counts each city once, and gives the award only for all of them', () => {
    const of = (...ids: string[]) => passportState(new Set(ids));
    expect(of()).toEqual({ count: 0, total: 11, bonus: false });
    expect(of(...cities.slice(0, 10))).toEqual({ count: 10, total: 11, bonus: false });
    expect(of(...cities)).toEqual({ count: 11, total: 11, bonus: true });
    expect(of(...[...cities].reverse())).toEqual({ count: 11, total: 11, bonus: true });
    // Neither a repeated city nor a word that is no stop makes up for a missing one.
    expect(of(...cities.slice(0, 10), cities[0]!, 'W0106')).toEqual({ count: 10, total: 11, bonus: false });
  });
});

const show = (page: React.ReactNode, at = '/') =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <ContentProvider store={realStore()}>
        <LocaleProvider>{page}</LocaleProvider>
      </ContentProvider>
    </MemoryRouter>,
  );
const ink = (el: ParentNode, slug: string) => el.querySelector<HTMLImageElement>(`img[src$="stamps/${slug}.webp"]`);

describe('on the page', () => {
  beforeEach(async () => {
    await setProgress(EMPTY);
  });
  it('shows what is stamped and what is not in words, in the order of the reader', async () => {
    await setProgress({ ...withStamp(EMPTY, 'W0002', true, '2031-05-02'), order: ['W0003', ...cities.filter((x) => x !== 'W0003')] });
    const { container } = show(<Passport />);
    const links = await screen.findAllByRole('link', { name: /Visita (não )?registrada/ });
    expect(links).toHaveLength(11);
    expect(links[0]!.textContent).toContain('上海');
    expect(links.map((a) => a.getAttribute('href')).sort()).toEqual(cities.map((x) => `/journey/${x}`).sort());
    const nanjing = links.find((a) => a.getAttribute('href') === '/journey/W0002')!;
    expect(nanjing.textContent).toMatch(/南京.*Nanjing.*Visita registrada.*02\/05\/2031/);
    expect(ink(nanjing, 'nanjing')?.dataset).toMatchObject({ earned: 'true', fresh: 'false' });
    expect(ink(links[0]!, 'shanghai')?.dataset.earned).toBe('false');
    expect(container.textContent).toContain('1 / 11');
    expect(ink(container, 'meihua')?.dataset.earned).toBe('false');
    expect(screen.getByText('Colecione os 11 carimbos das cidades.')).toBeTruthy();
  });
  it('gives the award with the eleventh stamp, never as a stop, and takes it back with any of them', async () => {
    await setProgress(cities.reduce((p, x, i) => withStamp(p, x, true, `2031-05-${String(i + 1).padStart(2, '0')}`), EMPTY));
    const { container } = show(<Passport />);
    await screen.findByText('Os 11 carimbos das cidades estão no seu passaporte.');
    // Only shown, not pressed: nothing moves when the page opens or a backup comes back.
    expect(ink(container, 'meihua')?.dataset).toMatchObject({ earned: 'true', fresh: 'false' });
    expect(container.querySelectorAll('.passport-grid > li')).toHaveLength(11);
    expect(container.textContent).toContain('11 / 11');
    updateProgress((p) => withStamp(p, 'W0007', false));
    await screen.findByText('Colecione os 11 carimbos das cidades.');
    expect(ink(container, 'meihua')?.dataset.earned).toBe('false');
    expect(container.textContent).toContain('10 / 11');
  });
  it('comes down on the paper only when it is pressed', async () => {
    const user = userEvent.setup();
    await setProgress(cities.slice(0, 10).reduce((p, x) => withStamp(p, x, true, '2031-05-01'), EMPTY));
    const last = c.journey[10]!;
    const { container } = show(<StampControl stop={last} />);
    const press = await screen.findByRole('button', { name: 'Carimbar visita' });
    expect(ink(container, 'shanghai')?.dataset).toMatchObject({ earned: 'false', fresh: 'false' });
    expect(ink(container, 'meihua')).toBeNull();
    await user.click(press);
    expect(ink(container, 'shanghai')?.dataset).toMatchObject({ earned: 'true', fresh: 'true' });
    expect(ink(container, 'meihua')?.dataset).toMatchObject({ earned: 'true', fresh: 'true' });
    expect(screen.getByRole('status').textContent).toContain('Carimbo especial Meihua');
    await user.click(screen.getByRole('button', { name: 'Desfazer carimbo' }));
    expect(ink(container, 'meihua')).toBeNull();
    expect(currentProgress().stamps).toHaveLength(10);
  });
  it('is set in type when the drawing cannot be read', async () => {
    await setProgress(withStamp(EMPTY, 'W0002', true, '2031-05-02'));
    const { container } = show(<Passport />);
    await screen.findAllByRole('link', { name: /Visita registrada/ });
    fireEvent.error(ink(container, 'nanjing')!);
    expect(ink(container, 'nanjing')).toBeNull();
    expect(container.querySelector('.pstamp-text')?.textContent).toBe('南京');
    fireEvent.error(ink(container, 'meihua')!);
    expect([...container.querySelectorAll('.pstamp-text')].at(-1)?.textContent).toBe('梅花');
  });
});

describe('the words of a place', () => {
  const all = guide.guide.cities.flatMap((x) => x.places.map((p) => ({ ...p, cityId: x.cityId })));
  it('knows the 61 places by the name and the city of the guide, and nothing else', () => {
    expect(Object.keys(places).sort()).toEqual(all.map((p) => p.id).sort());
    for (const p of all) expect(places[p.id as keyof typeof places], p.id).toMatchObject({ cityId: p.cityId, zh: p.name['zh-CN'] });
    for (const id of ['', 'W0002', 'W0002-poi-99', '__proto__', 'constructor']) expect(forPlace(id, c.entries), id).toBeNull();
  });
  it('has every word it names, always with something to say', () => {
    for (const p of all) {
      const view = forPlace(p.id, c.entries)!;
      expect(view.items.map((e) => e.id), p.id).toEqual(places[p.id as keyof typeof places].refs);
      expect(view.items.some((e) => e.id.startsWith('E')), p.id).toBe(true);
      expect(view.toWords).toBe(`/dictionary?fromPoi=${p.id}`);
      expect(view.toPlace).toBe(`/journey/${p.cityId}?poi=${p.id}`);
    }
  });
  it('reads the hill character by character, and keeps the flower a word of its own', () => {
    const { meta, items } = forPlace('W0002-poi-05', c.entries)!;
    expect(meta.zh).toBe('梅花山');
    expect(items.map((e) => e.text['zh-CN'])).toEqual(['梅花', '梅', '花', '山', '入口', '出口', '可以拍照吗？']);
  });
  it('leaves out what only an attendant says and what is kept back', () => {
    const [first, second, third] = places['W0002-poi-05'].refs as [string, string, string];
    const marked = new Map(c.entries);
    marked.set(first, { ...marked.get(first)!, heard: true });
    marked.set(second, { ...marked.get(second)!, neverAutoShow: true });
    marked.set(third, { ...marked.get(third)!, personalExample: true });
    expect(forPlace('W0002-poi-05', marked)!.items.map((e) => e.id)).toEqual(places['W0002-poi-05'].refs.slice(3));
  });
  it('finds the longest of them inside the name, and never the whole name', () => {
    const words = (...zh: string[]) => zh.map((x) => ({ text: { 'zh-CN': x } }));
    expect(inName('梅花山', words('梅', '梅花', '山'))).toBe('梅花');
    expect(inName('梅花山', words('梅花山', '入口'))).toBeUndefined();
  });
  it('draws the sound of every name that has a recording, and of no other', () => {
    const index = JSON.parse(readFileSync('public/content/audio-index.json', 'utf8')) as { clips: [string, number, number, string[]][] };
    const recorded = new Set(index.clips.filter((x) => x[2] === 0).flatMap((x) => x[3]));
    const names = all.map((p) => c.words.find((e) => e.text['zh-CN'] === p.name['zh-CN'])?.id ?? `poi:${p.id}`);
    // After new names are approved: node tools/media/voice_waves.mjs
    expect(Object.keys(waves).sort()).toEqual([...new Set(names)].filter((x) => recorded.has(x)).sort());
    for (const [ref, [from, to, bars]] of Object.entries(waves) as [string, [number, number, string]][]) {
      expect(bars, ref).toMatch(/^\d{44}$/);
      expect(bars, ref).toContain('9');
      expect(from >= 0 && to > from, ref).toBe(true);
    }
  });
});

describe('the way back to a place', () => {
  const visit = { at: 'k1', poi: HILL, mood: 'nature', day: '2031-05-02', top: 412.5 };
  beforeEach(() => sessionStorage.clear());
  it('is kept for one step of the history, until the card is back on the screen', () => {
    keepVisit(visit);
    expect(visitAt('another')).toBeNull();
    // A page that waits for its content is drawn again from nothing: the second drawing reads the same.
    expect([visitAt('k1'), visitAt('k1')]).toEqual([visit, visit]);
    dropVisit();
    expect(visitAt('k1')).toBeNull();
    expect(sessionStorage).toHaveLength(0);
  });
  it('is found again after a restart, and only what makes sense of it', () => {
    const store = (x: unknown) => sessionStorage.setItem('meihua.words.visit', typeof x === 'string' ? x : JSON.stringify(x));
    store(visit);
    expect(visitAt('k1')).toEqual(visit);
    store({ ...visit, day: 'whole', mood: null });
    expect(visitAt('k1')).toEqual({ ...visit, day: 'whole', mood: null });
    store({ ...visit, day: '2031-13-40', mood: 7 });
    expect(visitAt('k1')).toEqual({ ...visit, day: null, mood: null });
    for (const bad of ['', '{', 'null', '[]', { ...visit, top: 'x' }, { ...visit, poi: 3 }]) {
      sessionStorage.clear();
      store(bad);
      expect(visitAt('k1'), JSON.stringify(bad)).toBeNull();
    }
  });
  it('is one step long only when that step is the card of the very same place', () => {
    expect(cameFrom(fromPlace(HILL), HILL)).toBe(true);
    for (const state of [null, undefined, 'x', {}, fromPlace('W0002-poi-01'), { fromPlace: 'https://example.com' }]) expect(cameFrom(state, HILL)).toBe(false);
  });
  it('has a name of its own from a full card, and leads nowhere else', () => {
    const at = (token: string) => resolveReturn(token, c, (k) => k, (x) => x['pt-BR']);
    expect(at(`poi:${HILL}`)).toEqual({ to: `/dictionary?fromPoi=${HILL}`, label: 'returnTo 梅花山' });
    for (const x of ['poi:', 'poi:W0002-poi-99', 'poi:__proto__', 'poi:https://example.com']) expect(at(x), x).toBeNull();
  });
});

describe('the card file open at a place', () => {
  const At = () => <output>{useLocation().search}</output>;
  const open = (search: string) => {
    show(
      <>
        <Dictionary />
        <At />
      </>,
      `/dictionary${search}`,
    );
    return screen.findByRole('list', { name: 'Palavras deste lugar' });
  };
  const ids = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>('.lexeme')].map((x) => x.dataset.id);
  it('has everything in sight: reading, translation, and a button for the sound', async () => {
    const list = await open(`?fromPoi=${HILL}`);
    expect(ids(list)).toEqual(places[HILL].refs);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Fichário');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('梅花山');
    const first = within(list).getAllByRole('listitem')[0]!;
    expect(first.textContent).toMatch(/梅花.*mêi huá.*flor de ameixeira/);
    expect(list.querySelectorAll('[aria-expanded]')).toHaveLength(0);
    // The three characters of the name stand side by side; the words do not.
    expect([...list.querySelectorAll('.lexemes-cell')].map((x) => x.querySelector('.lexeme-zh')!.textContent)).toEqual(['梅', '花', '山']);
    expect(screen.getByRole('link', { name: 'Voltar à colina' }).getAttribute('href')).toBe(`/journey/W0002?poi=${HILL}`);
  });
  it('narrows only what belongs to the place, and is left with one button', async () => {
    const user = userEvent.setup();
    const list = await open(`?fromPoi=${HILL}&q=${encodeURIComponent('花')}`);
    expect(ids(list)).toEqual(places[HILL].refs.slice(0, 1).concat(places[HILL].refs[2]!));
    await user.click(screen.getByRole('button', { name: 'Caracteres' }));
    await waitFor(() => expect(ids(screen.getByRole('list', { name: 'Palavras deste lugar' }))).toEqual([places[HILL].refs[2]]));
    await user.click(screen.getByRole('button', { name: 'Ver todo o dicionário' }));
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Palavras deste lugar' })).toBeNull());
    expect(document.querySelector('output')!.textContent).toBe(`?q=${encodeURIComponent('花')}`);
    expect(document.querySelectorAll('.results .lexeme').length).toBeGreaterThan(2);
  });
  it('is the usual dictionary for any other id, and the address says so', async () => {
    for (const id of ['W0002-poi-99', 'constructor', '//example.com']) {
      const { unmount } = show(
        <>
          <Dictionary />
          <At />
        </>,
        `/dictionary?fromPoi=${encodeURIComponent(id)}`,
      );
      await waitFor(() => expect(document.querySelector('output')!.textContent).toBe(''));
      expect(document.querySelectorAll('.results .lexeme'), id).toHaveLength(80);
      expect(document.querySelector('.mh-file')).toBeNull();
      unmount();
    }
  });
});
