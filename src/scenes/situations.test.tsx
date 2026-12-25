import { readFileSync } from 'node:fs';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { problemsOf, readComplements, situationsOf, type Complement } from '../../scripts/lib/travel-modules.mjs';
import { AppRoutes } from '../App';
import { clipFor } from '../audio/clips';
import { ShowCard } from '../components/ShowCard';
import { ContentProvider } from '../content/ContentProvider';
import type { Content } from '../content/store';
import { search } from '../content/search';
import { LocaleProvider } from '../i18n/locale';
import { knowledgeOf } from '../knowledge/registry';
import { canShow } from '../pocket/items';
import { fsFetcher, realContent, realStore } from '../test/content';
import { forgetPlaces } from './memory';
import { suggestedBy } from './situations';

vi.mock('../state/usePhone', () => ({ usePhone: () => true }));
let c: Content;
beforeAll(async () => void (c = await realContent()));
const played: string[] = [];
beforeEach(() => {
  played.length = 0;
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
    played.push(this.src);
    return Promise.resolve();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  localStorage.clear();
  sessionStorage.clear();
  forgetPlaces();
});
const at = (path: string, store = realStore()) =>
  render(
    <ContentProvider store={store}>
      <LocaleProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </LocaleProvider>
    </ContentProvider>,
  );
const zh = (id: string) => c.entries.get(id)!.text['zh-CN'];
const deck = () => document.querySelector('.deck')!;
const said = () => deck().querySelector('.deck-text')!.textContent!.replace(/\s+/g, '');
const count = () => /de (\d+)/.exec(deck().querySelector('.deck-count .sr-only')?.textContent ?? 'de 1')![1];

describe('the supplied situations', () => {
  const [complement] = readComplements('editorial/complements');
  const pack = JSON.parse(readFileSync('editorial/packs/meihua-viagem-6.json', 'utf8'));
  const known = () => ({
    entries: c.entries,
    sceneIds: new Set(c.scenes.map((s) => s.id)),
    cityIds: c.cityIds,
    shown: new Set([...c.scenes.map((s) => s.showCard), ...[...c.sceneExt.values()].flatMap((x) => x.groups.flatMap((g) => g.expressionIds))]),
    scenes: new Map([...c.sceneExt].map(([id, x]) => [id, { signs: x.entryIds, phrases: x.groups.flatMap((g) => g.expressionIds) }])),
    pack,
  });
  it('are whole: 24 situations, 48 exchanges, 96 lines, 80 new terms and 16 known ones', () => {
    const s = c.situations;
    expect(problemsOf(complement!, known())).toEqual([]);
    expect(s).toEqual(situationsOf([complement!]));
    expect(s).toHaveLength(24);
    const pairs = s.flatMap((x) => x.exchanges);
    expect(pairs).toHaveLength(48);
    expect(new Set(pairs.flatMap((x) => [x.traveller, x.reply])).size).toBe(96);
    const terms = new Set(s.flatMap((x) => x.entryIds));
    const fresh = new Set((pack.words as { id: string }[]).map((w) => w.id));
    expect([terms.size, [...terms].filter((t) => fresh.has(t)).length]).toEqual([96, 80]);
    expect(new Set(s.map((x) => x.sceneId)).size).toBe(15);
    expect(new Set(s.flatMap((x) => x.cityIds)).size).toBe(11);
  });
  it('stop the build when something is wrong', () => {
    const broken = (change: (x: Complement) => void) => {
      const x = structuredClone(complement!);
      change(x);
      return problemsOf(x, known()).join('\n');
    };
    expect(broken((x) => (x.modules[0]!.sceneId = 'scene-moon'))).toMatch(/unknown scene/);
    expect(broken((x) => x.modules[0]!.entryIds.pop())).toMatch(/four different terms/);
    expect(broken((x) => (x.modules[0]!.groups[0]!.expressionIds = ['E0233', 'E0234']))).toMatch(/nothing else/);
    expect(broken((x) => (x.modules[0]!.exchanges[0]!.reply = 'E9999'))).toMatch(/unknown entry/);
    expect(broken((x) => x.links.push({ term: 'W1029', example: 'E0233', module: 'v6-01', role: 'traveller' }))).toMatch(/does not contain/);
    expect(broken((x) => x.signs[0]!.priorityIds.push('E0234'))).toMatch(/not a phrase of the scene/);
    expect(broken((x) => x.signs.pop())).toMatch(/sign without an entry/);
    expect(broken((x) => x.modules.pop())).toMatch(/without a situation/);
  });
  it('never turn an answer into a phrase of the traveller, on any page', () => {
    const replies = c.situations.flatMap((s) => s.exchanges.map((x) => x.reply));
    for (const id of replies) {
      expect(canShow(c.entries.get(id)), id).toBe(false);
      expect(search(c, zh(id)).some((h) => h.kind === 'entry' && h.entry.id === id), id).toBe(true);
    }
    for (const x of c.situations.flatMap((s) => s.exchanges)) expect(canShow(c.entries.get(x.traveller)), x.traveller).toBe(true);
  });
  it('join the graph: words and questions to the scene, each answer to its question', () => {
    const k = knowledgeOf(c, () => true);
    expect(k.getRelations('W1028', 'usedInScene').map((e) => e.target)).toContain('scene:scene-airport');
    expect(k.getRelations('E0234', 'usedInScene')).toEqual([]);
    expect(k.getRelations('E0233', 'relatedExpression').map((e) => e.target)).toContain('E0234');
  });
});

describe('useful phrases of a scene', () => {
  it('keep the original phrases first and in order, then the new ones, and no answers', async () => {
    const user = userEvent.setup();
    at('/travel/scene-airport');
    await screen.findByRole('button', { name: 'Controle de entrada' });
    const own = c.sceneExt.get('scene-airport')!.groups.flatMap((g) => g.expressionIds).filter((id) => canShow(c.entries.get(id)));
    const want = [...own, 'E0233', 'E0235', 'E0237', 'E0239'];
    expect(count()).toBe(String(want.length));
    for (const id of want) {
      expect(said()).toContain(zh(id));
      await user.click(screen.getByRole('button', { name: 'Próxima frase' }));
    }
  });
  it('narrow to a sign that has phrases, and clear', async () => {
    const user = userEvent.setup();
    at('/travel/scene-airport');
    await screen.findByRole('button', { name: 'Controle de entrada' });
    const all = count();
    const deckOf = c.situations.filter((s) => s.sceneId === 'scene-airport');
    const airport = [...c.sceneExt.get('scene-airport')!.groups.flatMap((g) => g.expressionIds), ...deckOf.flatMap((s) => s.exchanges.map((x) => x.traveller))].map((id) => c.entries.get(id)!);
    for (const b of [...document.querySelectorAll<HTMLElement>('.signs-row button')]) {
      const linked = suggestedBy(c.sceneSigns.get(`scene-airport ${b.dataset.id}`), airport);
      await user.click(b);
      expect(count(), b.dataset.id).toBe(linked.length ? String(linked.length) : all);
      expect(!!within(document.querySelector('.narrow')!).queryByRole('button', { name: zh(b.dataset.id!) }), b.dataset.id).toBe(linked.length > 0);
      if (linked.length) expect(said()).toContain(linked[0]!.text['zh-CN'].replace(/\s+/g, ''));
    }
    const passport = screen.getByRole('button', { name: /护照/, expanded: false });
    await user.click(passport);
    await user.click(screen.getByRole('button', { name: 'Todas as frases' }));
    expect(count()).toBe(all);
    expect(passport).toHaveAttribute('aria-expanded', 'true');
  });
  it('come back to the phrase that was in view when a sign is closed or cleared', async () => {
    const user = userEvent.setup();
    at('/travel/scene-airport');
    await screen.findByRole('button', { name: 'Controle de entrada' });
    const next = () => user.click(screen.getByRole('button', { name: 'Próxima frase' }));
    const sign = (word: string) => document.querySelector<HTMLElement>(`.signs-row [data-id="${c.words.find((w) => w.text['zh-CN'] === word)!.id}"]`)!;
    for (let i = 0; i < 4; i++) await next();
    const was = said();
    await user.click(sign('护照'));
    expect(said()).toContain(zh('E0024'));
    await next();
    expect(said()).toContain(zh('E0233'));
    // From one sign to another, the phrase to come back to stays the first one.
    await user.click(sign('行李'));
    expect(said()).toContain(zh('E0030'));
    await user.click(sign('行李'));
    expect(said()).toBe(was);
    await user.click(sign('护照'));
    await user.click(screen.getByRole('button', { name: 'Todas as frases' }));
    expect(said()).toBe(was);
    // 海关 suggests nothing: every phrase stays, and nothing claims a link.
    await user.click(sign('海关'));
    expect(said()).toBe(was);
    expect(within(document.querySelector('.narrow')!).queryByRole('button', { name: '海关' })).toBeNull();
  });
  it('open at the situation a link names, with its four words', async () => {
    at('/travel/scene-hotel?city=W0003&s=v6-08');
    const chip = await screen.findByRole('button', { name: 'Vista para o rio' });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    expect(count()).toBe('2');
    expect(document.querySelectorAll('.scene-phone > .lexemes .lexeme')).toHaveLength(4);
  });
  it('work without the situations when that file fails', async () => {
    at('/travel/scene-airport', realStore((u) => (u.endsWith('situations.json') ? Promise.resolve(new Response('', { status: 503 })) : fsFetcher(u))));
    expect(await screen.findByRole('button', { name: /^Mostrar/ })).toBeInTheDocument();
    expect(document.querySelector('.narrow')).toBeNull();
    expect(screen.queryByRole('button', { name: 'O que posso ouvir?' })).toBeNull();
  });
});

describe('what may be answered', () => {
  it('plays the answer with the first tap, and only then', async () => {
    at('/travel/scene-airport?s=v6-01');
    await waitFor(() => expect(document.querySelector('.deck .act-main')).toBeTruthy());
    expect(played).toEqual([]);
    await userEvent.click(document.querySelector('.reply-ask')!);
    const clip = clipFor(c.audio, 'E0234')!;
    expect(played).toEqual([expect.stringContaining(clip.path.split('/').pop()!)]);
    await userEvent.click(document.querySelector('.reply-ask')!);
    expect(played).toHaveLength(1);
  });
  const open = async (settings?: object) => {
    if (settings) localStorage.setItem('meihua.locale.v1', JSON.stringify(settings));
    at('/travel/scene-airport?s=v6-01');
    await waitFor(() => expect(document.querySelector('.reply-ask')).toBeTruthy());
    await userEvent.click(document.querySelector('.reply-ask')!);
    return document.querySelector<HTMLElement>('.reply')!;
  };
  it('gives the sound first, then the writing with its translation, on request', async () => {
    const e = c.entries.get('E0234')!;
    const box = await open();
    // Nothing on the page, not even a hidden label, says the answer before it is asked for.
    expect(deck().textContent!.replace(/\s+/g, '')).not.toContain(zh('E0234'));
    expect(box.querySelector('.act-main, .act-none')).toBeTruthy();
    await userEvent.click(within(box).getByRole('button', { name: 'Revelar resposta' }));
    expect(box.textContent!.replace(/\s+/g, '')).toContain(zh('E0234'));
    expect(box).toHaveTextContent(e.text['pt-BR']);
    // The card and the pocket stay with the traveller's phrase.
    expect(within(box).queryByRole('button', { name: /^Mostrar:|bolso/ })).toBeNull();
    await userEvent.click(within(deck() as HTMLElement).getByRole('button', { name: /^Mostrar: / }));
    expect(document.querySelector('dialog.showcard')).toHaveAttribute('aria-label', zh('E0233'));
    await userEvent.click(screen.getByRole('button', { name: 'Próxima frase' }));
    expect(document.querySelector('.reply-box:not([hidden])')).toBeNull();
  });
  it.each([
    ['pt-BR', 'pt-BR'],
    ['en', 'en'],
    ['none', 'pt-BR'],
  ] as const)('in Chinese with help in %s, translates into %s', async (zhHelp, lang) => {
    const e = c.entries.get('E0234')!;
    const box = await open({ locale: 'zh-CN', zhHelp });
    expect(document.querySelector('.reply-ask')).toHaveTextContent('对方可能怎么说？');
    expect(box.querySelector('.reply-gloss')).toBeNull();
    await userEvent.click(within(box).getByRole('button', { name: '显示回答' }));
    const words = () => box.textContent!.replace(/\s+/g, '');
    const guide = (l: 'pt-BR' | 'en') => e.guide[l].replace(/\s+/g, '');
    expect(words().includes(guide('pt-BR'))).toBe(zhHelp === 'pt-BR');
    expect(words().includes(guide('en'))).toBe(zhHelp === 'en');
    expect(box.querySelector('.reply-gloss')).toHaveTextContent(e.text[lang]);
  });
});

describe('an answer reached from elsewhere', () => {
  it('is studied and heard on its page, and cannot be shown to anybody nor put in the pocket', async () => {
    at('/e/E0234');
    await waitFor(() => expect(document.querySelector('#entry-title')).toBeTruthy());
    expect(document.querySelector('main')!.textContent).toContain('O que você pode ouvir');
    expect(screen.queryByRole('button', { name: /^Mostrar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /bolso/i })).toBeNull();
  });
  it('is not turned into a card by the shared card, even when asked to', () => {
    const list = c.situations.flatMap((s) => s.exchanges.map((x) => c.entries.get(x.reply)!));
    render(
      <ContentProvider store={realStore()}>
        <LocaleProvider>
          <MemoryRouter>
            <ShowCard cards={list} start="E0234" onClose={() => {}} />
          </MemoryRouter>
        </LocaleProvider>
      </ContentProvider>,
    );
    expect(document.querySelector('dialog')).toBeNull();
  });
});

describe('finding a situation', () => {
  it('from the scenes, by a word that is only inside it', async () => {
    at('/travel');
    await userEvent.type(await screen.findByLabelText('Procurar uma situação'), 'teleférico');
    expect(await screen.findByRole('link', { name: 'Neblina e teleférico' })).toHaveAttribute('href', expect.stringMatching(/^\/travel\/scene-tour\?s=v6-18(&p=E0\d{3})?$/));
  });
  it.each([
    ['subsolo', 'v6-06'],
    ['segunda mala', 'v6-22'],
  ])('by what is said in it (%s), at the phrase of the traveller', async (q, id) => {
    const s = c.situations.find((x) => x.id === id)!;
    at('/travel');
    await userEvent.type(await screen.findByLabelText('Procurar uma situação'), q);
    const link = await screen.findByRole('link', { name: s.title['pt-BR'] });
    expect(s.exchanges.map((x) => `/travel/${s.sceneId}?s=${id}&p=${x.traveller}`)).toContain(link.getAttribute('href'));
  });
  it('by an answer or its reading, without offering the answer itself', async () => {
    const e = c.entries.get('E0258')!;
    for (const q of [zh('E0258'), e.guide['pt-BR'], e.text.en]) {
      const { unmount } = at('/travel');
      await userEvent.type(await screen.findByLabelText('Procurar uma situação'), q);
      const s = c.situations.find((x) => x.exchanges.some((y) => y.reply === 'E0258'))!;
      const link = await screen.findByRole('link', { name: s.title['pt-BR'] });
      expect(link, q).toHaveAttribute('href', `/travel/${s.sceneId}?s=${s.id}&p=E0257`);
      unmount();
    }
    at(`/travel/scene-hotel?s=${c.situations.find((x) => x.exchanges.some((y) => y.reply === 'E0258'))!.id}&p=E0257`);
    await waitFor(() => expect(said()).toContain(zh('E0257')));
  });
  it('from the chosen city and from its page', async () => {
    const { unmount } = at('/travel?city=W0010');
    expect(await screen.findByRole('link', { name: 'Termas de Conghua' })).toHaveAttribute('href', '/travel/scene-spa?city=W0010&s=v6-20');
    unmount();
    at('/journey/W0010');
    expect(await screen.findByRole('link', { name: 'Termas de Conghua' })).toBeInTheDocument();
  });
});
