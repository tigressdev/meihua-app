import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { clipFor, clipUrl } from '../audio/clips';
import { APP_STRINGS } from '../i18n/appStrings';
import { LocaleProvider } from '../i18n/locale';
import { NEW_STRINGS } from '../i18n/newStrings';
import ui from '../i18n/ru/ui.json';
import { realContent, realStore } from '../test/content';
import { ContentProvider } from './ContentProvider';
import { phraseParts, PHRASES_WITH_PARTS } from './phraseParts';
import { isAutoHidden } from './store';
import { inTopic, topicsOf } from './topics';

const c = await realContent();
/** The name of a topic, wherever the interface keeps it. */
const named = (topic: string, lang: 'pt-BR' | 'en' | 'ru' | 'zh-CN') => {
  const key = { ...APP_STRINGS, ...c.ui, ...NEW_STRINGS }[topic] as Partial<Record<string, string>> | undefined;
  return key?.[lang] ?? (lang === 'ru' ? (ui as Record<string, string>)[topic] : undefined);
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
const ids = () => [...document.querySelectorAll('.results .lexeme')].map((x) => x.getAttribute('data-id')!);
const dividers = () => [...document.querySelectorAll<HTMLButtonElement>('.mh-folders button')];
const chosen = () => dividers().filter((b) => b.getAttribute('aria-pressed') === 'true');

const played: string[] = [];
class FakeAudio extends EventTarget {
  playbackRate = 1;
  preservesPitch = true;
  constructor(public src: string) {
    super();
  }
  play() {
    played.push(this.src);
    this.dispatchEvent(new Event('playing'));
    return Promise.resolve();
  }
  pause() {
    this.dispatchEvent(new Event('pause'));
  }
}

beforeEach(() => {
  localStorage.clear();
  played.length = 0;
  vi.stubGlobal('Audio', FakeAudio);
});
afterEach(() => vi.unstubAllGlobals());

describe('phrases in blocks', () => {
  it('are the phrase itself, in its order, with nothing added or lost', () => {
    expect(PHRASES_WITH_PARTS).toHaveLength(6);
    for (const id of PHRASES_WITH_PARTS) {
      const parts = phraseParts(id)!;
      expect(parts.map((p) => p.zh).join(''), id).toBe(c.entries.get(id)!.text['zh-CN'].replace(/[^\p{Script=Han}]/gu, ''));
      for (const p of parts) for (const lang of ['pt-BR', 'en', 'ru', 'zh-CN'] as const) expect(p.gloss[lang], `${id} ${p.zh} ${lang}`).toBeTruthy();
    }
    expect(phraseParts('E0023')).toBeUndefined();
  });
  it('open with the phrase and leave with it', async () => {
    at('/dictionary?kind=expression&topic=nationality');
    const face = await screen.findByRole('button', { name: /我来自巴西/ });
    expect(document.querySelector('.mh-parts')).toBeNull();
    fireEvent.click(face);
    expect([...document.querySelectorAll('.mh-parts li')].map((x) => x.textContent)).toEqual(['我 eu', '来自 venho de', '巴西 Brasil']);
    fireEvent.click(await screen.findByRole('button', { name: /你呢/ }));
    await waitFor(() => expect(document.querySelector('.mh-parts')).toBeNull());
  });
});

describe('the dividers of the dictionary', () => {
  it('file the two countries and their people under nationality as well', () => {
    for (const id of ['W0012', 'W0021', 'W0022', 'W0023', 'E0013']) {
      const e = c.entries.get(id)!;
      expect(topicsOf(e), id).toEqual([e.topic, 'nationality']);
      expect(inTopic(e, e.topic) && inTopic(e, 'nationality'), id).toBe(true);
    }
    const zh = [...c.entries.values()].filter((e) => inTopic(e, 'nationality')).map((e) => e.text['zh-CN']);
    for (const x of ['中国', '中国人', '巴西', '巴西人', '俄罗斯', '俄罗斯人']) expect(zh).toContain(x);
  });
  it('have a name in the four languages', () => {
    for (const topic of new Set([...c.entries.values()].flatMap(topicsOf))) for (const lang of ['pt-BR', 'en', 'ru', 'zh-CN'] as const) expect(named(topic, lang), `${topic} ${lang}`).toBeTruthy();
  });
  it('never open on nothing, and never bring up what is reserved', async () => {
    const reserved = new Set([...c.entries.values()].filter(isAutoHidden).map((e) => e.id));
    expect(reserved.size).toBe(11);
    for (const kind of ['word', 'expression']) {
      const { unmount } = at(`/dictionary?kind=${kind}`);
      await screen.findByRole('button', { name: /^Comida/ });
      const n = dividers().length;
      expect(n).toBeGreaterThan(10);
      for (let i = 0; i < n; i++) {
        fireEvent.click(dividers()[i]!);
        await waitFor(() => expect(chosen()).toEqual([dividers()[i]]));
        expect(ids().length, dividers()[i]!.textContent!).toBeGreaterThan(0);
        expect(
          ids().filter((id) => reserved.has(id)),
          dividers()[i]!.textContent!,
        ).toEqual([]);
      }
      unmount();
    }
  }, 30_000);
  it('stay chosen between words and phrases when both have the topic, and only then', async () => {
    at('/dictionary');
    fireEvent.click(await screen.findByRole('button', { name: /^Nacionalidades/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Expressões' }));
    await waitFor(() => expect(ids()).toContain('E7001'));
    expect(chosen()[0]).toHaveTextContent(/^Nacionalidades/);
    fireEvent.click(screen.getByRole('button', { name: 'Palavras' }));
    await waitFor(() => expect(ids()).toContain('W7001'));
    expect(chosen()[0]).toHaveTextContent(/^Nacionalidades/);
    const alone = [...new Set(c.words.flatMap(topicsOf))].find((x) => !c.expressions.some((e) => !isAutoHidden(e) && inTopic(e, x)))!;
    fireEvent.click(dividers().find((b) => b.textContent!.startsWith(named(alone, 'pt-BR')!))!);
    fireEvent.click(screen.getByRole('button', { name: 'Expressões' }));
    await waitFor(() => expect(chosen()[0]).toHaveTextContent(/^Todos/));
  });
  it('and the native list are one choice, said aloud with its number', async () => {
    at('/dictionary');
    fireEvent.change(await screen.findByLabelText('Tema', { selector: 'select' }), { target: { value: 'food' } });
    await waitFor(() => expect(chosen()[0]).toHaveTextContent(/^Comida/));
    const food = c.words.filter((e) => inTopic(e, 'food') && !isAutoHidden(e)).length;
    expect(document.querySelector('.dict > [role=status]')?.textContent).toBe(`${food} resultados: Comida`);
    expect(chosen().map((x) => x.textContent)).toEqual([`Comida${food}`]);
  });
});

describe('what staff answer', () => {
  it('is heard in the voice it was recorded in, and is not something to show', async () => {
    for (let n = 225; n <= 232; n++) {
      expect(clipFor(c.audio, `E0${n}`), `E0${n}`).toBeUndefined();
      expect(clipFor(c.audio, `E0${n}`, 'zh-CN-YunxiNeural'), `E0${n}`).toBeTruthy();
    }
    at('/e/E0225');
    fireEvent.click(await screen.findByRole('button', { name: /^Reproduzir/ }));
    expect(played).toHaveLength(1);
    expect(played[0]).toBe(clipUrl('/', clipFor(c.audio, 'E0225', 'zh-CN-YunxiNeural')!));
    expect(screen.queryByRole('button', { name: /^Mostrar/ })).toBeNull();
  });
});
