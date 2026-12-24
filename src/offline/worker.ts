import { useSyncExternalStore } from 'react';

/** What the page knows about the service worker (src/sw/sw.ts). */
export interface AppOffline {
  /** The browser can keep the app. False in some private windows and over plain http. */
  supported: boolean;
  /** This version is stored completely and answers without a network. */
  ready: boolean;
  /** Being stored right now. */
  preparing: boolean;
  /** The last attempt did not finish; the version in use is untouched. */
  failed: boolean;
  /** A newer version is stored and waits for the reader's yes. */
  update: boolean;
}

const can = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && window.isSecureContext;
let state: AppOffline = { supported: can(), ready: false, preparing: false, failed: false, update: false };
const listeners = new Set<() => void>();
const set = (change: Partial<AppOffline>) => {
  state = { ...state, ...change };
  listeners.forEach((l) => l());
};
let registration: ServiceWorkerRegistration | null = null;
let accepted = false;

function watch(worker: ServiceWorker, reg: ServiceWorkerRegistration) {
  const isUpdate = !!navigator.serviceWorker.controller;
  if (!isUpdate) set({ preparing: true, failed: false });
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed' && isUpdate) set({ update: !!reg.waiting });
    if (worker.state === 'activated') set({ ready: true, preparing: false, failed: false, update: false });
    if (worker.state === 'redundant' && !reg.active) set({ preparing: false, failed: true });
  });
}

/** Called once the first page is up: storing the app must not slow down the first visit. */
export async function startWorker(url = `${import.meta.env.BASE_URL}sw.js`): Promise<void> {
  if (!can()) return;
  const sw = navigator.serviceWorker;
  // A new version took over because the reader accepted it, here or in another tab: use it from the start.
  const had = !!sw.controller;
  let reloading = false;
  sw.addEventListener('controllerchange', () => {
    if ((had || accepted) && !reloading) {
      reloading = true;
      window.location.reload();
    }
  });
  try {
    const reg = (registration = await sw.register(url, { updateViaCache: 'none' }));
    if (reg.active) set({ ready: true });
    if (reg.waiting && sw.controller) set({ update: true });
    if (reg.installing) watch(reg.installing, reg);
    reg.addEventListener('updatefound', () => reg.installing && watch(reg.installing, reg));
    let last = Date.now();
    const look = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine || Date.now() - last < 30 * 60_000) return;
      last = Date.now();
      void reg.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', look);
    window.addEventListener('online', look);
  } catch {
    set({ failed: true, preparing: false });
  }
}

/** Swaps to the stored new version and reloads. */
export function applyUpdate() {
  accepted = true;
  registration?.waiting?.postMessage({ type: 'ACTIVATE' });
}

export async function lookForUpdate(): Promise<void> {
  await registration?.update().catch(() => {});
}

/** Asks the worker itself which files of the app it can answer. Null without a worker. */
export function askWorker(timeout = 8000): Promise<{ build: string; files: number; missing: string[] } | null> {
  const worker = can() ? navigator.serviceWorker.controller : null;
  if (!worker) return Promise.resolve(null);
  return new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    const timer = setTimeout(() => done(null), timeout);
    port1.onmessage = (e) => {
      clearTimeout(timer);
      done(e.data as { build: string; files: number; missing: string[] });
    };
    worker.postMessage({ type: 'STATUS' }, [port2]);
  });
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const useAppOffline = () => useSyncExternalStore(subscribe, () => state, () => state);
