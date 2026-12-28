import { existsSync } from 'node:fs';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { ContentProvider } from '../content/ContentProvider';
import { LocaleProvider } from '../i18n/locale';
import { guide } from '../journeyGuide/data';
import { StampControl } from '../routes/cityParts';
import { Passport } from '../routes/Journey';
import { currentProgress, EMPTY, setProgress, updateProgress, withStamp } from '../state/progress';
import { realContent, realStore } from '../test/content';
import { inkOf, passportState } from './passport';
import places from './places.json';
import stamps from './stamps.json';
import { forPlace } from './words';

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

const show = (page: React.ReactNode) =>
  render(
    <MemoryRouter>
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
});
