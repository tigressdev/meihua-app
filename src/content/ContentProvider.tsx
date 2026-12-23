import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ContentError, loadContent, type Content } from './store';

const Ctx = createContext<Content | null>(null);

type State = { status: 'loading' } | { status: 'ready'; content: Content } | { status: 'error'; error: string; network: boolean };

export function ContentProvider({ children, loader = loadContent }: { children: ReactNode; loader?: () => Promise<Content> }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    loader()
      .then((content) => live && setState({ status: 'ready', content }))
      .catch(
        (e: unknown) =>
          live && setState({ status: 'error', error: e instanceof ContentError ? e.message : String(e), network: e instanceof ContentError && e.reason === 'network' }),
      );
    return () => {
      live = false;
    };
  }, [loader, attempt]);

  if (state.status === 'loading')
    return (
      <p className="boot" role="status" lang="zh-CN">
        梅花 · <span lang="pt-BR">Carregando…</span>
      </p>
    );
  if (state.status === 'error')
    return (
      <div className="boot" role="alert">
        <p lang="pt-BR">Não foi possível abrir o conteúdo.</p>
        <p lang="en">The content could not be opened.</p>
        <p lang="zh-CN">无法打开内容。</p>
        {state.network && import.meta.env.DEV && (
          <p className="boot-hint">
            <span lang="pt-BR">O servidor local parece ter parado. Confira o terminal do “npm run dev”.</span>{' '}
            <span lang="en">The local dev server seems to have stopped. Check the “npm run dev” terminal.</span>
          </p>
        )}
        <pre className="boot-detail">{state.error}</pre>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setState({ status: 'loading' });
            setAttempt((a) => a + 1);
          }}
        >
          <span lang="pt-BR">Tentar de novo</span> · <span lang="en">Try again</span> · <span lang="zh-CN">重试</span>
        </button>
      </div>
    );
  return <Ctx.Provider value={state.content}>{children}</Ctx.Provider>;
}

export function useContent(): Content {
  const c = useContext(Ctx);
  if (!c) throw new Error('useContent outside ContentProvider');
  return c;
}
