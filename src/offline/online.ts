import { useSyncExternalStore } from 'react';
import { DIRECT_HEADER } from '../sw/routing';

/**
 * Can the app reach its own site? `navigator.onLine` only knows that some network exists: hotel sign-in
 * pages, trains and blocked sites all count as "online" there. So once the app is running, one tiny request
 * for its own icon settles it: at start, when the app comes back to the front, when something failed to
 * load, and now and then while there is no answer.
 */
let reachable: boolean | null = null;
const listeners = new Set<() => void>();
/** Sent on `window` when the site answers again after a silence. */
export const REACHABLE_EVENT = 'meihua:reachable';

const linkUp = () => typeof navigator === 'undefined' || navigator.onLine !== false;
export const isOnline = () => linkUp() && reachable !== false;

function settle(next: boolean | null) {
  const before = isOnline();
  const was = reachable;
  reachable = next;
  if (isOnline() !== before) listeners.forEach((l) => l());
  if (was === false && next === true) window.dispatchEvent(new Event(REACHABLE_EVENT));
}

let running: Promise<boolean> | null = null;
export function probe(timeout = 6000): Promise<boolean> {
  return (running ??= (async () => {
    if (!linkUp()) return false;
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), timeout);
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}favicon.svg`, { method: 'HEAD', cache: 'no-store', headers: { [DIRECT_HEADER]: '1' }, signal: stop.signal });
      // A sign-in page answers too, but not with our picture.
      settle(res.ok && (res.headers.get('content-type') ?? '').includes('svg'));
    } catch {
      settle(false);
    } finally {
      clearTimeout(timer);
    }
    return isOnline();
  })().finally(() => {
    running = null;
  }));
}

let started = false;
/** Production only, from main.tsx. */
export function watchConnection() {
  if (started) return;
  started = true;
  let wait = 20_000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = async () => {
    clearTimeout(timer);
    if (document.visibilityState === 'hidden') return;
    if (await probe()) wait = 20_000;
    else {
      timer = setTimeout(() => void look(), wait);
      wait = Math.min(wait * 1.5, 120_000);
    }
  };
  window.addEventListener('online', () => {
    wait = 20_000;
    void look();
  });
  window.addEventListener('offline', () => listeners.forEach((l) => l()));
  document.addEventListener('visibilitychange', () => void look());
  void look();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  window.addEventListener('online', fn);
  window.addEventListener('offline', fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('online', fn);
    window.removeEventListener('offline', fn);
  };
};
export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, isOnline, () => true);
}
