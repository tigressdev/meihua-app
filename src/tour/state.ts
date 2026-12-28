import { useSyncExternalStore } from 'react';
import { getDb } from '../persistence/db';
import { readLocal, saveSetting } from '../persistence/settings';
import { currentProgress } from '../state/progress';
import type { Step } from './copy';

/**
 * The first visit with Xiaomei: how far it went, kept on the device, and whether it is on the screen, kept nowhere.
 * Nothing here touches progress, saved places, the trip or the stamps.
 */
export const TOUR_KEY = 'meihua.tour.xiaomei.v1';
export type TourStatus = 'offered' | 'started' | 'dismissed' | 'completed';
export interface TourState {
  status: TourStatus;
  step: Step;
}
interface Now {
  /** Null until the tour was offered or opened for the first time. */
  saved: TourState | null;
  open: boolean;
  /** The place whose card explains Save and Map, right after the tour led there. */
  hint: string | null;
}

export function parseTour(raw: string | null): TourState | null {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<TourState> | null;
    const good = v && ['offered', 'started', 'dismissed', 'completed'].includes(v.status as string) && [0, 1, 2, 3].includes(v.step as number);
    return good ? { status: v.status!, step: v.step! } : null;
  } catch {
    return null;
  }
}

let now: Now = { saved: parseTour(readLocal(TOUR_KEY)), open: false, hint: null };
const listeners = new Set<() => void>();
const set = (change: Partial<Now>) => {
  now = { ...now, ...change };
  listeners.forEach((l) => l());
};
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const useTour = (): Now => useSyncExternalStore(subscribe, () => now, () => now);
export const currentTour = () => now;

/** What is on the device now, also when another tab or the durable copy wrote it. Without storage, this page's memory stands. */
export function rereadTour() {
  const saved = parseTour(readLocal(TOUR_KEY));
  if (saved && (saved.status !== now.saved?.status || saved.step !== now.saved.step)) set({ saved });
}
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => (e.key === TOUR_KEY || e.key === null) && rereadTour());

export function saveTour(status: TourStatus, step: Step) {
  set({ saved: { status, step } });
  saveSetting(TOUR_KEY, JSON.stringify({ status, step }));
}
/** The invitation, shown by itself at most once on a device. */
export function offerTour() {
  saveTour('offered', 0);
  set({ open: true });
}
export function openTour(step: Step) {
  saveTour(step ? 'started' : 'offered', step);
  set({ open: true, hint: null });
}
export const closeTour = (status: 'dismissed' | 'completed') => {
  saveTour(status, now.saved?.step ?? 0);
  set({ open: false });
};
export const hideTour = () => set({ open: false });
export const setHint = (hint: string | null) => set({ hint });

/** Left behind by somebody who used the app before the tour existed, or who began by a link to somewhere else. */
const TRACES = ['meihua.lastEntry', 'meihua.here', 'meihua.rail', 'meihua.audioSpeed', 'meihua.song.view.v1', 'meihua.song.cues.v1', 'meihua.song.sections.v1', 'meihua.prepare'];
const STORES = ['favorites', 'travelPocket', 'recentEntries', 'bookmarks', 'learningEvents', 'learningState', 'sessions', 'downloadPackages', 'journeyPlans', 'journeyVisits', 'journeyPins'] as const;
export async function hasHistory(): Promise<boolean> {
  const p = currentProgress();
  if (p.stamps.length || p.order || p.discovery || p.cultureShown > 1 || TRACES.some((k) => readLocal(k) !== null)) return true;
  const db = await getDb();
  if (!db) return false;
  try {
    return (await Promise.all(STORES.map((s) => db.count(s)))).some(Boolean);
  } catch {
    // It cannot be known: better no invitation than one over somebody's work.
    return true;
  }
}

/** For tests. */
export const resetTour = () => set({ saved: null, open: false, hint: null });
