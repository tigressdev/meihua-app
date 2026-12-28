import { Need } from '../content/Need';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { ContentProvider } from '../content/ContentProvider';
import type { Entry } from '../content/schemas';
import { isAutoHidden, type Content } from '../content/store';
import { LocaleProvider } from '../i18n/locale';
import { realContent, realStore } from '../test/content';
import { PhraseDeck } from './PhraseDeck';
import { SceneHero } from './SceneHero';
import { SignStrip } from './SignStrip';

// jsdom has no width: here every screen is a phone.
vi.mock('../state/usePhone', () => ({ usePhone: () => true }));

const wrap = (children: ReactNode, path = '/') =>
  render(
    <ContentProvider store={realStore()}>
      <LocaleProvider>
        <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
      </LocaleProvider>
    </ContentProvider>,
  );
const entries = (c: Content, ids: string[]) => ids.map((id) => c.entries.get(id)!);

beforeEach(() => localStorage.clear());

describe('SignStrip', () => {
  it('keeps up to four signs on one line and sends more to a second one, all of them present', async () => {
    const c = await realContent();
    const six = entries(c, ['W0268', 'W0270', 'W0272', 'W0275', 'W0278', 'W0265']);
    const { unmount } = wrap(<SignStrip signs={six.slice(0, 4)} ret="scene:x" />);
    expect(await screen.findByRole('list')).not.toHaveClass('signs-many');
    unmount();
    wrap(
      <Need domains={['DICTIONARY']}>
        <SignStrip signs={six} ret="scene:x" />
      </Need>,
    );
    const list = await screen.findByRole('list');
    expect(list).toHaveClass('signs-many');
    expect(within(list).getAllByRole('button')).toHaveLength(6);
    for (const e of six) expect(list).toHaveTextContent(e.text['zh-CN']);
    // The answer opens under the strip, with the sound and the translation and nothing else.
    const customs = within(list).getByRole('button', { name: /海关/ });
    expect(list).not.toHaveTextContent(c.entries.get('W0272')!.text['pt-BR']);
    await userEvent.click(customs);
    const answer = document.getElementById(customs.getAttribute('aria-controls')!)!;
    expect(answer).toHaveTextContent(c.entries.get('W0272')!.text['pt-BR']);
    expect(within(answer).getAllByRole('button')).toHaveLength(1);
    await userEvent.click(within(list).getByRole('button', { name: /护照/ }));
    expect(customs).toHaveAttribute('aria-expanded', 'false');
    expect(answer).not.toHaveTextContent(c.entries.get('W0272')!.text['pt-BR']);
  });

  it('is absent without signs', () => {
    wrap(<SignStrip signs={[]} ret="scene:x" />);
    expect(screen.queryByRole('list')).toBeNull();
  });
});

describe('SceneHero', () => {
  const title = { 'pt-BR': 'Imigração', en: 'Immigration', 'zh-CN': '入境' };
  const base = { title, icon: 'airport' as const, place: 'Aeroporto', onPlace: () => {}, back: '/travel', backLabel: 'Voltar' };
  it('puts the title on the side the picture leaves empty', async () => {
    const { container } = wrap(<SceneHero {...base} art={{ src: '/art/x.webp', alt: 'x' }} clear="right" />);
    await screen.findByRole('heading', { level: 1 });
    expect(container.querySelector('.sh')).toHaveAttribute('data-clear', 'right');
    expect(container.querySelector('.sh')).toHaveAttribute('data-art', 'yes');
  });
  it('shows no picture and no empty frame when there is none', async () => {
    const { container } = wrap(<SceneHero {...base} />);
    await screen.findByRole('heading', { level: 1 });
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('.sh')).toHaveAttribute('data-art', 'no');
    // No dictionary entry was given either, so there is no sound button that does nothing.
    expect(container.querySelector('.audio-btn')).toBeNull();
  });
});

describe('PhraseDeck', () => {
  function Deck({ cards, onShow = () => {} }: { cards: Entry[]; onShow?: (id: string) => void }) {
    const [at, setAt] = useState<string>();
    return <PhraseDeck cards={cards} at={at} onMove={setAt} onShow={onShow} label="Frases" />;
  }
  const zh = () => document.querySelector('.deck')!.textContent!.replace(/\s+/g, '');

  it('moves with the buttons, the arrow keys and a sideways swipe, and goes round', async () => {
    const cards = entries(await realContent(), ['E0023', 'E0024', 'E0025']);
    const t = cards.map((e) => e.text['zh-CN']);
    wrap(<Deck cards={cards} />);
    const next = await screen.findByRole('button', { name: 'Próxima frase' });
    expect(zh()).toContain(t[0]);
    expect(screen.getByText('Frase 1 de 3')).toBeInTheDocument();
    await userEvent.click(next);
    expect(zh()).toContain(t[1]);
    await userEvent.keyboard('{ArrowRight}');
    expect(zh()).toContain(t[2]);
    await userEvent.keyboard('{ArrowRight}');
    expect(zh()).toContain(t[0]);
    const deck = document.querySelector('.deck')!;
    const swipe = (dx: number, dy: number) => {
      fireEvent.touchStart(deck, { touches: [{ clientX: 200, clientY: 200 }] });
      fireEvent.touchEnd(deck, { changedTouches: [{ clientX: 200 + dx, clientY: 200 + dy }] });
    };
    swipe(-90, 10);
    expect(zh()).toContain(t[1]);
    swipe(90, 10);
    expect(zh()).toContain(t[0]);
    swipe(-60, 200); // scrolling down with a slanted finger
    swipe(-20, 0); // a tap that moved a little
    expect(zh()).toContain(t[0]);
  });

  it('never offers what the staff says or a personal sample in the name of the traveller', async () => {
    const c = await realContent();
    const hidden = [...c.entries.values()].filter(isAutoHidden);
    expect(hidden.length).toBeGreaterThan(0);
    const own = c.entries.get('E0023')!;
    wrap(<Deck cards={[...hidden, own]} />);
    expect(await screen.findByRole('button', { name: /^Mostrar/ })).toBeInTheDocument();
    expect(zh()).toContain(own.text['zh-CN']);
    expect(screen.queryByRole('button', { name: 'Próxima frase' })).toBeNull();
  });

  it('says so in words when a phrase has no recording', async () => {
    const c = await realContent();
    wrap(<Deck cards={entries(c, ['E0064'])} />);
    expect((await screen.findByText('Áudio ainda não disponível', { exact: false })).closest('.act-none')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /^Ouvir/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Mostrar/ })).toBeInTheDocument();
  });
});

describe('a travel scene on the phone', () => {
  it('opens with one phrase, its signs and working panels, with no empty frame', async () => {
    const user = userEvent.setup();
    wrap(<AppRoutes />, '/travel/scene-airport?city=W0001');
    expect(await screen.findByRole('heading', { level: 1, name: '入境' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voltar: Modo viagem' })).toHaveAttribute('href', '/travel?city=W0001');
    expect(document.querySelector('.art-placeholder')).toBeNull();
    const sign = screen.getByRole('button', { name: /护照/ });
    await user.click(sign);
    expect(sign).toHaveAttribute('aria-expanded', 'true');
    expect(document.querySelector('dialog.sheet')).toBeNull();
    // The full pages of the signs wait in the panel about the scene.
    await user.click(screen.getByRole('button', { name: /Sobre/ }));
    const about = document.querySelector('dialog.sheet') as HTMLElement;
    await user.click(within(about).getByRole('button', { name: 'Abrir fichas completas' }));
    expect(within(about).getByRole('link', { name: /护照/ })).toHaveAttribute('href', '/e/W0268?ret=scene:scene-airport');
    await user.click(within(about).getByRole('button', { name: 'Fechar' }));
    expect(document.querySelector('dialog.sheet')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Ver todas/ }));
    await user.type(screen.getByLabelText('Procurar uma frase'), 'mala');
    const found = [...document.querySelectorAll('.phrase-row')];
    expect(found.length).toBeGreaterThan(0);
    expect(found.length).toBeLessThan(10);
  });
});
