import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, beforeEach } from 'vitest';
import { ContentProvider } from './content/ContentProvider';
import { LocaleProvider } from './i18n/locale';
import { AppRoutes } from './App';
import { realContent, realStore } from './test/content';

const PINYIN = /\b[a-z]{1,6}[1-5]\b/;

function renderAt(path: string) {
  return render(
    <ContentProvider store={realStore()}>
      <LocaleProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </LocaleProvider>
    </ContentProvider>,
  );
}

beforeEach(() => localStorage.clear());

describe('app', () => {
  it('walks 北风 → 北京 → 南京 → 北京南站 on purpose and returns to song line 2', async () => {
    const user = userEvent.setup();
    renderAt('/song');
    const line = await screen.findByText('O vento norte assobia');
    const li = line.closest('li')!;
    // A tap consults the word in place; the full page is asked for beside the list.
    expect(within(li).queryByRole('link', { name: /北风/ })).toBeNull();
    await user.click(within(li).getByRole('button', { name: 'Abrir fichas completas' }));
    await user.click(within(li).getByRole('link', { name: /北风/ }));
    await user.click((await screen.findAllByRole('link', { name: /^北风 → 北京/ }))[0]!);
    for (const zh of ['北京', '南京', '北京南站']) {
      await user.click(await screen.findByRole('link', { name: new RegExp(`Próximo\\s*${zh}`) }));
      expect(document.getElementById('entry-title')!.textContent).toContain(zh);
    }
    await user.click(screen.getByRole('link', { name: 'Voltar à música' }));
    expect(await screen.findByText('O vento norte assobia')).toBeInTheDocument();
    expect(document.getElementById('line-2')).toHaveAttribute('aria-current', 'location');
    expect(document.body.textContent).not.toMatch(PINYIN);
  });

  it('changes language without losing the item and keeps Chinese in Chinese', async () => {
    const user = userEvent.setup();
    renderAt('/e/W0003');
    expect(await screen.findByText('Xangai')).toBeInTheDocument();
    await user.selectOptions(screen.getAllByLabelText('Idioma')[0]!, 'en');
    await screen.findAllByLabelText('Language');
    await waitFor(() => expect(document.querySelector('.gloss')?.textContent).toBe('Shanghai'));
    await user.selectOptions(screen.getAllByLabelText('Language')[0]!, 'zh-CN');
    expect(screen.queryByText('Shanghai')).not.toBeInTheDocument();
    expect(document.getElementById('entry-title')!.textContent).toContain('上海');
    expect(document.documentElement.lang).toBe('zh-CN');
  });

  it('separates index radical from visible parts', async () => {
    renderAt('/e/C0043');
    expect(await screen.findByText('Radical de índice')).toBeInTheDocument();
    const parts = screen.getByRole('heading', { name: 'Partes visíveis' }).parentElement!;
    expect(within(parts).getByText('每')).toBeInTheDocument();
  });

  it('component without a lesson shows occurrences, not a broken link', async () => {
    renderAt('/g/%E6%B0%B5');
    expect(await screen.findByRole('heading', { name: 'Componentes' })).toBeInTheDocument();
  });

  it('shows the hotel window card full screen', async () => {
    const user = userEvent.setup();
    renderAt('/travel/scene-hotel');
    await user.click(await screen.findByRole('button', { name: /Mostrar.*我需要一间有窗户的房间。/ }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getAllByText('我需要一间有窗户的房间。').length).toBeGreaterThan(0);
  });

  it('shows the four-destination rail, local tabs and the travel shortcut', async () => {
    const { container } = renderAt('/hanzi');
    const tabs = await screen.findByRole('navigation', { name: 'Dicionário' });
    const rail = container.querySelector('.mh-rail')!;
    const links = [...rail.querySelectorAll('a')].map((a) => a.getAttribute('aria-label'));
    expect(links).toEqual(['Dicionário', 'Música', 'Minha jornada', 'Cultura']);
    expect(rail.querySelector('a.selected')).toHaveAttribute('aria-label', 'Dicionário');
    expect(within(tabs).getAllByRole('link').map((a) => a.textContent)).toEqual([
      'Palavras e expressõesPalavras',
      'Laboratório de caracteres (汉字)Caracteres',
      'Radicais',
      'Pronúncia',
      'Praticar',
    ]);
    expect(within(tabs).getAllByRole('link')[1]).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Modo viagem' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Início|Escrita|Relatório/ })).toBeNull();
  });

  it('opens / on the dictionary, keeping search and hash', async () => {
    renderAt('/?q=%E6%A2%85#x');
    expect(await screen.findByRole('heading', { level: 1, name: 'Palavras e expressões' })).toBeInTheDocument();
    expect(screen.getAllByRole('searchbox', { name: 'Buscar' }).some((i) => (i as HTMLInputElement).value === '梅')).toBe(true);
  });

  it('expands 故宫 in place in the north-south article, with the sound and the translation only', async () => {
    const user = userEvent.setup();
    const { container } = renderAt('/culture/history/north-south');
    await screen.findByRole('heading', { level: 1, name: 'Duas capitais, uma direção' });
    const words = [...container.querySelectorAll<HTMLElement>('.lexeme')];
    const ids = words.map((w) => w.dataset.id);
    expect(new Set(ids).size).toBe(ids.length);
    const gug = words.find((w) => w.dataset.id === 'W0053')!;
    const button = gug.querySelector<HTMLButtonElement>('.lexeme-word')!;
    expect(gug).not.toHaveTextContent('Cidade Proibida');
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(gug).toHaveTextContent('Cidade Proibida');
    expect(gug.querySelector('a')).toBeNull();
    expect(gug.querySelectorAll('button')).toHaveLength(2);
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps what the panels used to say on the full page', async () => {
    renderAt('/e/W0053?ret=culture:north-south');
    expect(await screen.findByText(/Neste nome, 故 significa antigo/)).toBeInTheDocument();
  });

  it('redirects writing bookmarks while practice is paused', async () => {
    renderAt('/writing/%E6%A2%85?ret=song:1');
    expect(await screen.findByRole('heading', { level: 1, name: /梅/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Escrita →/ })).toBeNull();
  });

  it('opens a culture article with sources and the unconfirmed 2027 calendar note', async () => {
    const c = await realContent();
    const a = c.articles.find((x) => x.calendarNote)!;
    renderAt(`/culture/${a.topicKey}/${a.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: a.title['pt-BR'] })).toBeInTheDocument();
    expect(screen.getByText(a.calendarNote!.body['pt-BR'])).toBeInTheDocument();
    expect(screen.getAllByText('Referências').length).toBeGreaterThan(0);
  });

  it('filters the open culture index', async () => {
    const user = userEvent.setup();
    renderAt('/culture');
    await user.type(await screen.findByLabelText('Filtrar temas e artigos'), 'lanterna');
    await waitFor(() => expect(document.querySelectorAll('.topic-tile').length).toBeLessThan(12));
  });

  it('stamps a city only on an explicit click, with undo', async () => {
    const user = userEvent.setup();
    renderAt('/journey/W0001');
    await user.click(await screen.findByRole('button', { name: /Carimbar visita/ }));
    expect(JSON.parse(localStorage.getItem('meihua.progress')!).stamps).toEqual(['W0001']);
    await user.click(screen.getByRole('button', { name: /Desfazer carimbo/ }));
    expect(JSON.parse(localStorage.getItem('meihua.progress')!).stamps).toEqual([]);
  });

  it('keeps staff answers inside the deliberate dialogue view, without show buttons', async () => {
    const c = await realContent();
    renderAt('/travel/scene-rail');
    await screen.findByRole('heading', { name: /Frases para mostrar/ });
    const staff = c.entries.get('E0225')!.text['zh-CN'];
    const dialogue = document.querySelector('details.dialogue')!;
    expect(dialogue).not.toHaveAttribute('open');
    // Each turn can be heard, none can be turned into a card to show.
    const buttons = within(dialogue as HTMLElement).queryAllByRole('button').map((b) => b.textContent ?? '');
    expect(buttons.filter((b) => !b.startsWith('Reproduzir'))).toEqual([]);
    expect(screen.queryByRole('button', { name: new RegExp(`Mostrar.*${staff}`) })).toBeNull();
    expect(document.body.textContent).not.toMatch(PINYIN);
  });
});

