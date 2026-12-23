import { useSyncExternalStore } from 'react';

/**
 * Local-only travel progress. Versioned so phase 5 can migrate it into IndexedDB.
 * Holds no dates, bookings or personal data: only stop order, explicit stamps and
 * how many culture topics the reader has opened.
 */
export interface Progress {
  v: 1;
  order: string[] | null;
  stamps: string[];
  cultureShown: number;
  discovery: number;
}

const KEY = 'meihua.progress';
const EMPTY: Progress = { v: 1, order: null, stamps: [], cultureShown: 1, discovery: 0 };

export function parseProgress(raw: string | null): Progress {
  if (!raw) return EMPTY;
  try {
    const p = JSON.parse(raw) as Partial<Progress>;
    if (p.v !== 1) return EMPTY;
    const strings = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string' && /^W\d{4}$/.test(s)) : []);
    return {
      v: 1,
      order: Array.isArray(p.order) ? strings(p.order) : null,
      stamps: strings(p.stamps),
      cultureShown: Number.isInteger(p.cultureShown) && p.cultureShown! > 0 ? p.cultureShown! : 1,
      discovery: Number.isInteger(p.discovery) && p.discovery! >= 0 ? p.discovery! : 0,
    };
  } catch {
    return EMPTY;
  }
}

let state: Progress = typeof localStorage === 'undefined' ? EMPTY : parseProgress(localStorage.getItem(KEY));
const listeners = new Set<() => void>();

export function updateProgress(fn: (p: Progress) => Progress) {
  state = fn(state);
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable: keep in memory */
  }
  listeners.forEach((l) => l());
}

/** Test helper. */
export function resetProgress(p: Progress = EMPTY) {
  state = p;
  listeners.forEach((l) => l());
}

export function useProgress(): Progress {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

/** Saved order, repaired against the current itinerary: unknown IDs dropped, new stops appended. */
export function effectiveOrder(saved: string[] | null, defaults: string[]): string[] {
  const kept = (saved ?? []).filter((id) => defaults.includes(id));
  return [...new Set([...kept, ...defaults])];
}

export function move(list: string[], id: string, delta: -1 | 1): string[] {
  const i = list.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}
