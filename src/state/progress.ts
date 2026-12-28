import { useSyncExternalStore } from 'react';
import { chinaDate, isDay } from '../journeyGuide/core/chinaTime';
import { tryWrite, type Db } from '../persistence/db';
import { readLocal, writeLocal } from '../persistence/settings';

/**
 * Local-only travel progress: stop order, explicit stamps and how many culture topics were opened. The day of a
 * stamp is the one it was pressed on, in China; no bookings or personal data. localStorage holds the copy read at start-up (same key and shape as always);
 * IndexedDB holds the durable one. `updatedAt` decides between the two when they differ.
 */
export interface Progress {
  v: 1;
  order: string[] | null;
  stamps: string[];
  /** The day in China each stamp was pressed. Stamps from before this was kept have none. */
  stampedOn?: Record<string, string>;
  cultureShown: number;
  discovery: number;
  /** Epoch ms of the last change; absent in data written before IndexedDB. */
  updatedAt?: number;
}

export const PROGRESS_KEY = 'meihua.progress';
export const EMPTY: Progress = { v: 1, order: null, stamps: [], cultureShown: 1, discovery: 0 };

export function toProgress(p: Partial<Progress> | null | undefined): Progress {
  if (!p || typeof p !== 'object' || p.v !== 1) return EMPTY;
  const strings = (x: unknown) => (Array.isArray(x) ? [...new Set(x.filter((s): s is string => typeof s === 'string' && /^W\d{4}$/.test(s)))] : []);
  const stamps = strings(p.stamps);
  const stampedOn = days(p.stampedOn, stamps);
  return {
    v: 1,
    order: Array.isArray(p.order) ? strings(p.order) : null,
    stamps,
    ...(stampedOn ? { stampedOn } : {}),
    cultureShown: Number.isInteger(p.cultureShown) && p.cultureShown! > 0 ? p.cultureShown! : 1,
    discovery: Number.isInteger(p.discovery) && p.discovery! >= 0 ? p.discovery! : 0,
    ...(Number.isFinite(p.updatedAt) && p.updatedAt! > 0 ? { updatedAt: p.updatedAt! } : {}),
  };
}

/** Only real days, and only of the cities that are stamped. */
function days(x: unknown, stamps: string[]): Record<string, string> | undefined {
  if (!x || typeof x !== 'object') return undefined;
  const kept = Object.entries(x).filter(([city, day]) => stamps.includes(city) && isDay(day)) as [string, string][];
  return kept.length ? Object.fromEntries(kept) : undefined;
}

/** Presses the stamp of a city, or takes it back. */
export function withStamp(p: Progress, city: string, on: boolean, day = chinaDate()): Progress {
  const stamps = on ? [...new Set([...p.stamps, city])] : p.stamps.filter((s) => s !== city);
  const stampedOn = days(on ? { ...p.stampedOn, [city]: day } : p.stampedOn, stamps);
  const next = { ...p, stamps };
  delete next.stampedOn;
  return stampedOn ? { ...next, stampedOn } : next;
}

export function parseProgress(raw: string | null): Progress {
  if (!raw) return EMPTY;
  try {
    return toProgress(JSON.parse(raw) as Partial<Progress>);
  } catch {
    return EMPTY;
  }
}

/** Stamps and discoveries add up; for the order, which is one choice, the newer one wins. */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const [older, newer] = (a.updatedAt ?? 0) <= (b.updatedAt ?? 0) ? [a, b] : [b, a];
  const stamps = [...new Set([...older.stamps, ...newer.stamps])];
  const stampedOn = days({ ...older.stampedOn, ...newer.stampedOn }, stamps);
  return {
    v: 1,
    order: newer.order ?? older.order,
    stamps,
    ...(stampedOn ? { stampedOn } : {}),
    cultureShown: Math.max(a.cultureShown, b.cultureShown),
    discovery: newer.discovery,
    ...(newer.updatedAt ? { updatedAt: newer.updatedAt } : {}),
  };
}

let state: Progress = parseProgress(readLocal(PROGRESS_KEY));
const listeners = new Set<() => void>();

const keep = (p: Progress) => {
  state = p;
  writeLocal(PROGRESS_KEY, JSON.stringify(p));
  listeners.forEach((l) => l());
};
const keepInDb = (db: Db, p: Progress) => db.put('progress', { ...p, id: 'travel' });

export function updateProgress(fn: (p: Progress) => Progress) {
  const next = { ...fn(state), updatedAt: Date.now() };
  keep(next);
  void tryWrite((db) => keepInDb(db, next));
}

export const currentProgress = () => state;

/** Puts a whole progress in place (restore from a backup). */
export function setProgress(p: Progress): Promise<boolean> {
  keep(p);
  return tryWrite((db) => keepInDb(db, p));
}

/**
 * Brings the two copies together at start-up. Whatever only one of them has is kept: a stamp is never lost
 * because Safari cleared localStorage, nor because the last write did not reach IndexedDB.
 */
export async function syncProgress(db: Db): Promise<void> {
  const row = await db.get('progress', 'travel');
  const saved = row ? toProgress(row) : null;
  const local = state;
  const same = (a: Progress, b: Progress) => JSON.stringify(a) === JSON.stringify(b);
  if (!saved) {
    if (!same(local, EMPTY)) await keepInDb(db, local);
    return;
  }
  if (same(saved, local)) return;
  // Both sides were written by this device, so the newer one already includes the older changes.
  const newer = same(local, EMPTY) || (saved.updatedAt ?? 0) > (local.updatedAt ?? 0) ? saved : local;
  const joined = { ...newer, stamps: (local.updatedAt ?? 0) === 0 ? mergeProgress(saved, local).stamps : newer.stamps };
  if (!same(joined, local)) keep(joined);
  if (!same(joined, saved)) await keepInDb(db, joined);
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
