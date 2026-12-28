import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { setSpeed } from '../audio/speed';
import { ContentProvider } from '../content/ContentProvider';
import { LocaleProvider } from '../i18n/locale';
import { realContent, realStore } from '../test/content';
import { holdStill } from './stillness';

/** Every address and every kind of step the router has seen. */
const steps: string[] = [];
function Watch() {
  const { pathname, search, hash, key } = useLocation();
  const how = useNavigationType();
  useEffect(() => void steps.push(`${how} ${pathname}${search}${hash}`), [how, pathname, search, hash, key]);
  return null;
}
const at = (path: string) =>
  render(
    <ContentProvider store={realStore()}>
      <LocaleProvider>
        <MemoryRouter initialEntries={[path]}>
          <Watch />
          <AppRoutes />
        </MemoryRouter>
      </LocaleProvider>
    </ContentProvider>,
  );
const word = (id: string) => document.querySelector<HTMLElement>(`.lexeme[data-id="${id}"]`)!;
const face = (id: string) => word(id).querySelector<HTMLButtonElement>('.lexeme-word')!;

/** An audio element that only notes what was asked of it. */
const played: { src: string; rate: number }[] = [];
class FakeAudio extends EventTarget {
  playbackRate = 1;
  currentTime = 0;
  paused = true;
  preservesPitch = true;
  constructor(public src: string) {
    super();
  }
  play() {
    this.paused = false;
    played.push({ src: this.src, rate: this.playbackRate });
    this.dispatchEvent(new Event('playing'));
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.dispatchEvent(new Event('pause'));
  }
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  steps.length = 0;
  played.length = 0;
  vi.stubGlobal('Audio', FakeAudio);
  setSpeed(1);
});

describe('a word consulted in place', () => {
  it('shows only characters, phonetics and a chevron until it is tapped', async () => {
    const c = await realContent();
    at('/dictionary');
    await screen.findAllByRole('list');
    const e = c.entries.get('W0001')!;
    await waitFor(() => expect(word('W0001')).toBeTruthy());
    expect(word('W0001').textContent).toBe(e.text['zh-CN'] + e.guide['pt-BR']);
    expect(word('W0001').querySelectorAll('svg')).toHaveLength(1);
    expect(face('W0001')).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens and closes without touching the address or the history, and never by itself plays', async () => {
    const user = userEvent.setup();
    at('/dictionary');
    await waitFor(() => expect(word('W0001')).toBeTruthy());
    const before = [...steps];
    await user.click(face('W0001'));
    const panel = document.getElementById(face('W0001').getAttribute('aria-controls')!)!;
    expect(panel).toHaveTextContent('Pequim');
    // The sound and the translation, and nothing else.
    expect(within(panel).getAllByRole('button')).toHaveLength(1);
    expect(within(panel).queryAllByRole('link')).toHaveLength(0);
    expect(document.querySelector('dialog')).toBeNull();
    expect(played).toHaveLength(0);
    await user.click(face('W0001'));
    expect(face('W0001')).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(panel).toBeEmptyDOMElement());
    expect(steps).toEqual(before);
  });

  it('keeps one word open in a group, and groups apart', async () => {
    const user = userEvent.setup();
    at('/journey/W0001');
    await screen.findByRole('heading', { level: 2, name: 'Palavras desta cidade' }).catch(() => null);
    await waitFor(() => expect(document.querySelectorAll('.lexemes').length).toBeGreaterThan(1));
    const [one, two] = [...document.querySelectorAll<HTMLElement>('.lexemes')];
    const [a, b] = [...one!.querySelectorAll<HTMLButtonElement>('.lexeme-word')];
    const other = two!.querySelector<HTMLButtonElement>('.lexeme-word')!;
    await user.click(a!);
    await user.click(other);
    expect(a).toHaveAttribute('aria-expanded', 'true');
    await user.click(b!);
    expect(a).toHaveAttribute('aria-expanded', 'false');
    expect(b).toHaveAttribute('aria-expanded', 'true');
    expect(other).toHaveAttribute('aria-expanded', 'true');
  });

  it('plays the local file at the chosen speed and stays open', async () => {
    const user = userEvent.setup();
    setSpeed(0.75);
    at('/dictionary');
    await waitFor(() => expect(word('W0001')).toBeTruthy());
    await user.click(face('W0001'));
    const play = await within(word('W0001')).findByRole('button', { name: 'Ouvir: 北京' });
    await user.click(play);
    expect(face('W0001')).toHaveAttribute('aria-expanded', 'true');
    expect(played).toHaveLength(1);
    expect(played[0]!.src).toMatch(/audio\/zh-CN\/.+\.mp3$/);
    expect(played[0]!.rate).toBe(0.75);
    expect(await within(word('W0001')).findByRole('button', { name: 'Pausar: 北京' })).toHaveAttribute('data-state', 'playing');
  });

  it('still translates where there is no recording', async () => {
    const user = userEvent.setup();
    at('/radicals');
    // 丨 is an index key without a recording.
    await waitFor(() => expect(word('R002')).toBeTruthy());
    await user.click(face('R002'));
    expect(word('R002')).toHaveTextContent('vertical');
    const off = await within(word('R002')).findByRole('button', { name: /^Áudio ainda não disponível/ });
    expect(off).toBeDisabled();
  });

  it('answers in the language of the interface, with its own phonetics', async () => {
    const c = await realContent();
    const e = c.entries.get('W0001')!;
    localStorage.setItem('meihua.locale.v1', JSON.stringify({ locale: 'en', zhHelp: 'none' }));
    const { unmount } = at('/dictionary');
    await waitFor(() => expect(word('W0001')).toBeTruthy());
    expect(word('W0001')).toHaveTextContent(e.guide.en);
    fireEvent.click(face('W0001'));
    expect(word('W0001')).toHaveTextContent('Beijing');
    unmount();
    // In Chinese the reader chooses the help: none hides the phonetics, and the answer is still a translation.
    localStorage.setItem('meihua.locale.v1', JSON.stringify({ locale: 'zh-CN', zhHelp: 'none' }));
    at('/dictionary');
    await waitFor(() => expect(word('W0001')).toBeTruthy());
    expect(word('W0001').textContent).toBe('北京');
    fireEvent.click(face('W0001'));
    expect(word('W0001')).toHaveTextContent('Beijing');
  });
});

describe('the full pages', () => {
  it('open from the list only when they are asked for', async () => {
    const user = userEvent.setup();
    at('/dictionary');
    await waitFor(() => expect(word('W0001')).toBeTruthy());
    expect(document.querySelector('main a[href^="/e/"]')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Abrir fichas completas' }));
    expect(face('W0001')).toHaveAttribute('href', '/e/W0001');
    await user.click(face('W0001'));
    expect(await screen.findByRole('heading', { level: 1, name: /北京/ })).toBeInTheDocument();
  });

  it('keep every old address', async () => {
    for (const [path, name] of [
      ['/e/W0053?ret=city:W0001', /故宫/],
      ['/g/%E6%A2%85', /梅/],
      ['/radical/R085', /水/],
    ] as const) {
      const { unmount } = at(path);
      expect(await screen.findByRole('heading', { level: 1, name })).toBeInTheDocument();
      unmount();
    }
  });
});

describe('the one search', () => {
  it('filters the dictionary as it is typed, looks through every kind, and clears', async () => {
    const user = userEvent.setup();
    at('/dictionary');
    await waitFor(() => expect(word('W0001')).toBeTruthy());
    expect(screen.getAllByRole('searchbox')).toHaveLength(1);
    const field = screen.getByRole('searchbox', { name: 'Buscar' });
    await user.type(field, 'janela');
    expect(field).toHaveValue('janela');
    expect(field).toHaveFocus();
    await waitFor(() => expect(document.querySelector('.results')).toHaveTextContent('窗'));
    // Typing rewrites the address in place: Back leaves the dictionary, it does not undo letters.
    expect(steps.slice(1).every((s) => s.startsWith('REPLACE '))).toBe(true);
    const kinds = new Set([...document.querySelectorAll<HTMLElement>('.results .lexeme')].map((x) => x.dataset.id![0]));
    expect(kinds.size).toBeGreaterThan(1);
    await user.click(screen.getByRole('button', { name: 'Limpar: Buscar' }));
    expect(field).toHaveValue('');
    await waitFor(() => expect(word('W0001')).toBeTruthy());
  });

  it('opens an old /search address on the dictionary with the same question', async () => {
    at('/search?q=Pequim');
    await waitFor(() => expect(word('W0001')).toBeTruthy());
    expect(screen.getByRole('searchbox', { name: 'Buscar' })).toHaveValue('Pequim');
  });

  it('takes the question to the dictionary from any other page', async () => {
    const user = userEvent.setup();
    at('/passport');
    await user.type(await screen.findByRole('searchbox', { name: 'Buscar' }), '故宫{Enter}');
    await waitFor(() => expect(word('W0053')).toBeTruthy());
    expect(steps.at(-1)).toBe(`PUSH /dictionary?q=${encodeURIComponent('故宫')}`);
  });
});

describe('holdStill', () => {
  it('scrolls by what the word moved, and says what could not be undone', () => {
    const el = document.createElement('button');
    document.body.append(el);
    const page = document.scrollingElement ?? document.documentElement;
    let scroll = 100;
    const spy = vi.spyOn(page, 'scrollTop', 'get').mockImplementation(() => scroll);
    vi.spyOn(page, 'scrollTop', 'set').mockImplementation((v) => void (scroll = Math.max(0, v)));
    // The word was at 300; a panel of 60 px above it closed.
    el.getBoundingClientRect = () => ({ top: 340 - scroll }) as DOMRect;
    expect(holdStill(el, 300)).toBe(0);
    expect(scroll).toBe(40);
    scroll = 20;
    expect(holdStill(el, 360)).toBe(20);
    expect(scroll).toBe(0);
    spy.mockRestore();
    el.remove();
  });
});
