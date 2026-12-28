import { useSyncExternalStore } from 'react';

/**
 * What she ticked off by herself while getting the phone ready, and when. It belongs to this device alone (another
 * phone has to be prepared again), so no backup takes it.
 */
export type Done = 'copy' | 'offline' | 'maps' | 'locate';
const KEY = 'meihua.prepare';

type Ticks = Partial<Record<Done, number>>;
const read = (): Ticks => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    return Object.fromEntries(Object.entries(raw).filter(([k, v]) => ['copy', 'offline', 'maps', 'locate'].includes(k) && typeof v === 'number')) as Ticks;
  } catch {
    return {};
  }
};
let ticks: Ticks = read();
const listeners = new Set<() => void>();

export function noteDone(what: Done, on = true) {
  const next = { ...ticks };
  if (on) next[what] = Date.now();
  else delete next[what];
  ticks = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(ticks));
  } catch {
    /* no storage: it lasts until the window closes */
  }
  listeners.forEach((l) => l());
}

export const useDone = (): Ticks =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => ticks,
    () => ticks,
  );
