import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { ContentStore, type DomainStatus } from './contentStore';
import type { Domain } from './domains';
import { browserLocale, readPreferences } from '../i18n/preferences';
import type { Content, ContentError } from './store';

/** Said before any string of the interface has arrived. */
const STARTING = { 'pt-BR': 'Carregando…', en: 'Loading…', ru: 'Загрузка…', 'zh-CN': '加载中…' };

const StoreCtx = createContext<ContentStore | null>(null);
const Ctx = createContext<Content | null>(null);

let shared: ContentStore | null = null;
/** The app's one content store. Tests pass their own to ContentProvider. */
export const appStore = () => (shared ??= new ContentStore());

/**
 * Waits only for CORE (navigation, interface strings, route order). Every other domain is asked for by the
 * page that needs it, so trouble in one part of the content never closes the rest of the app.
 */
export function ContentProvider({ children, store = appStore() }: { children: ReactNode; store?: ContentStore }) {
  const content = useSyncExternalStore(store.subscribe, store.getSnapshot);
  useEffect(() => {
    void store.load('CORE').catch(() => {});
  }, [store]);
  const status = store.status('CORE');
  const starting = browserLocale(readPreferences().mode);

  if (status === 'error') return <BootError error={store.error('CORE')} retry={() => void store.load('CORE').catch(() => {})} />;
  if (status !== 'ready')
    return (
      <p className="boot" role="status" lang="zh-CN">
        梅花 · <span lang={starting}>{STARTING[starting]}</span>
      </p>
    );
  return (
    <StoreCtx.Provider value={store}>
      <Ctx.Provider value={content}>{children}</Ctx.Provider>
    </StoreCtx.Provider>
  );
}

/** Before CORE there are no interface strings yet, so this screen speaks all four languages at once. */
function BootError({ error, retry }: { error: ContentError | null; retry: () => void }) {
  return (
    <div className="boot" role="alert">
      <p lang="pt-BR">Não foi possível abrir o conteúdo.</p>
      <p lang="en">The content could not be opened.</p>
      <p lang="ru">Не удалось открыть содержимое.</p>
      <p lang="zh-CN">无法打开内容。</p>
      {error?.reason === 'network' && import.meta.env.DEV && (
        <p className="boot-hint">
          <span lang="pt-BR">O servidor local parece ter parado. Confira o terminal do “npm run dev”.</span>{' '}
          <span lang="en">The local dev server seems to have stopped. Check the “npm run dev” terminal.</span>
        </p>
      )}
      <pre className="boot-detail">{error?.message}</pre>
      <button type="button" className="btn" onClick={retry}>
        <span lang="pt-BR">Tentar de novo</span> · <span lang="en">Try again</span> · <span lang="ru">Попробовать ещё раз</span> · <span lang="zh-CN">重试</span>
      </button>
    </div>
  );
}

export function useContentStore(): ContentStore {
  const s = useContext(StoreCtx);
  if (!s) throw new Error('useContentStore outside ContentProvider');
  return s;
}

/** All content that has arrived. Read a field only below a <Need> (or after useDomains says "ready"). */
export function useContent(): Content {
  const c = useContext(Ctx);
  if (!c) throw new Error('useContent outside ContentProvider');
  return c;
}

export interface DomainState {
  status: Exclude<DomainStatus, 'idle'>;
  error: ContentError | null;
  retry: () => void;
}

/** Asks for domains and follows them. A domain that failed before is tried again when a new page asks. */
export function useDomains(domains: readonly Domain[]): DomainState {
  const store = useContentStore();
  useSyncExternalStore(store.subscribe, store.getSnapshot);
  const key = domains.join();
  useEffect(() => {
    for (const d of key ? (key.split(',') as Domain[]) : []) void store.load(d).catch(() => {});
  }, [store, key]);
  const failed = domains.find((d) => store.status(d) === 'error');
  return {
    status: failed ? 'error' : domains.every((d) => store.has(d)) ? 'ready' : 'loading',
    error: failed ? store.error(failed) : null,
    retry: () => {
      for (const d of domains) void store.load(d).catch(() => {});
    },
  };
}

/** Asks for domains and waits until each has either arrived or failed: "whatever there is, now". */
export function useSettled(...domains: Domain[]): boolean {
  const store = useContentStore();
  useDomains(domains);
  return domains.every((d) => store.has(d) || store.status(d) === 'error');
}

/** For extras a page can live without: true once they are readable, silent if they fail. */
export function useSoft(...domains: Domain[]): boolean {
  return useDomains(domains).status === 'ready';
}
