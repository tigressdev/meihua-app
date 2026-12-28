import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { journeyPins, journeyPlans, journeyVisits, useCollection } from '../../persistence/collection';
import { getDb, isWaitingForWindow, seal, subscribeWaiting } from '../../persistence/db';
import { chinaDate, untilTomorrow } from '../core/chinaTime';
import type { Pin, Visit } from '../core/privateFile';
import { PLAN_ID, planOf, type Plan, type Trip } from '../core/trip';

/**
 * The reader's trip on this device: calendar and hotels, visits, and the points she marked. The three stores change
 * together, in one transaction, and the page only shows a change after the disk has it. Nothing here is ever sent.
 */
export interface Journal {
  plan: Plan | null;
  visits: Visit[];
  pins: Pin[];
}
/** `memory`: the browser offers no storage, so the change lasts until the window closes. `failed`: nothing changed. */
export type Kept = 'kept' | 'memory' | 'failed';
export interface Outcome {
  kept: Kept;
  changed: boolean;
  /** Puts back what was there, unless something else changed in the meantime. */
  undo: () => Promise<boolean>;
}

const STORES = ['journeyPlans', 'journeyVisits', 'journeyPins'] as const;
const current = (): Journal => ({ plan: journeyPlans.get(PLAN_ID) ?? null, visits: [...journeyVisits.snapshot.values()], pins: [...journeyPins.snapshot.values()] });
const show = (j: Journal) => {
  journeyPlans.reflect(j.plan ? [j.plan] : []);
  journeyVisits.reflect(j.visits);
  journeyPins.reflect(j.pins);
};
const same = (a: Journal, b: Journal) => JSON.stringify(a) === JSON.stringify(b);

type Change = (now: Journal) => Partial<Journal>;

/** Reads the disk, applies the change and writes it back in the same transaction: another window cannot slip in between. */
async function write(change: Change): Promise<{ kept: Kept; before: Journal; after: Journal }> {
  const db = await getDb();
  if (!db) {
    await Promise.all([journeyPlans.load(), journeyVisits.load(), journeyPins.load()]);
    const before = current();
    const after = { ...before, ...change(before) };
    show(after);
    return { kept: 'memory', before, after };
  }
  let before = current();
  try {
    const tx = db.transaction(STORES, 'readwrite');
    const [plans, visits, pins] = [tx.objectStore('journeyPlans'), tx.objectStore('journeyVisits'), tx.objectStore('journeyPins')];
    const [plan, v, p] = await Promise.all([plans.get(PLAN_ID), visits.getAll(), pins.getAll()]);
    before = { plan: plan ?? null, visits: v, pins: p };
    let after: Journal;
    // Queued without waiting for each one: seal() then closes the transaction with all of them in it, or with none.
    const queued: Promise<unknown>[] = [];
    const ask = (request: Promise<unknown>) => {
      // Heard here as well: a request still on its way when the change is called off is not an error of its own.
      request.catch(() => {});
      queued.push(request);
    };
    ask(tx.done);
    try {
      after = { ...before, ...change(before) };
      if (after.plan !== before.plan) ask(after.plan ? plans.put(after.plan) : plans.delete(PLAN_ID));
      if (after.visits !== before.visits) {
        ask(visits.clear());
        for (const x of after.visits) ask(visits.put(x));
      }
      if (after.pins !== before.pins) {
        ask(pins.clear());
        for (const x of after.pins) ask(pins.put(x));
      }
      await Promise.all([...queued, seal(tx)]);
    } catch (e) {
      try {
        tx.abort();
      } catch {
        /* already over */
      }
      throw e;
    }
    show(after);
    return { kept: 'kept', before, after };
  } catch {
    return { kept: 'failed', before, after: before };
  }
}

let queue: Promise<unknown> = Promise.resolve();
/** One change at a time: two quick taps are two changes, not one lost. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work);
  queue = next.catch(() => {});
  return next;
}

async function commit(change: Change): Promise<Outcome> {
  const { kept, before, after } = await inTurn(() => write(change));
  const changed = kept !== 'failed' && !same(before, after);
  return {
    kept,
    changed,
    undo: async () => {
      if (!changed) return false;
      const back = await inTurn(() => write((now) => (same(now, after) ? before : {})));
      return back.kept !== 'failed' && same(back.after, before);
    },
  };
}

const stamped = (p: Plan): Plan => ({ ...p, updatedAt: Math.max(Date.now(), p.updatedAt + 1) });
/** Marks belong to a base: when the base goes, so does its point. */
const livePins = (pins: Pin[], plan: Plan | null) => {
  const left = pins.filter((p) => !p.id.startsWith('stay:') || plan?.stays.some((s) => `stay:${s.id}` === p.id));
  return left.length === pins.length ? pins : left;
};

/** A change to the calendar or the hotels. Without a plan yet, an empty one is started. */
export const editPlan = (fn: (p: Plan) => Plan): Promise<Outcome> =>
  commit((now) => {
    const from = now.plan ?? planOf({ days: [], stays: [] }, Date.now());
    const next = fn(from);
    if (next === from) return {};
    const plan = stamped(next);
    return { plan, pins: livePins(now.pins, plan) };
  });

/** A file she accepted. It takes the place of the calendar; visits and stamps already made stay as they are. */
export const adoptTrip = (trip: Trip | null, extra: { visits?: Visit[]; pins?: Pin[]; paused?: boolean } = {}): Promise<Outcome> =>
  commit((now) => {
    const plan = trip ? { ...stamped(planOf(trip, Date.now(), now.plan)), paused: extra.paused ?? false } : now.plan;
    const visits = [...new Map([...now.visits, ...(extra.visits ?? [])].map((v) => [v.poiId, v])).values()];
    const pins = [...new Map([...now.pins, ...(extra.pins ?? [])].map((p) => [p.id, p])).values()];
    return { plan, visits, pins: livePins(pins, plan) };
  });

export const toggleVisit = (poiId: string): Promise<Outcome> =>
  commit(({ visits }) => ({ visits: visits.some((v) => v.poiId === poiId) ? visits.filter((v) => v.poiId !== poiId) : [...visits, { planId: PLAN_ID, poiId, at: Date.now() }] }));

export const savePin = (pin: Pin): Promise<Outcome> => commit(({ pins }) => ({ pins: [...pins.filter((p) => p.id !== pin.id), pin] }));
export const dropPin = (id: string): Promise<Outcome> => commit(({ pins }) => ({ pins: pins.filter((p) => p.id !== id) }));

/** The whole trip leaves the device: calendar, hotels, visits and marked points. Stamps and favourites are not part of it. */
export const eraseTrip = (): Promise<Outcome> => commit(() => ({ plan: null, visits: [], pins: [] }));

/** Everything, read from the disk: for the private file. */
export async function readJournal(): Promise<Journal> {
  await Promise.all([journeyPlans.load(), journeyVisits.load(), journeyPins.load()]);
  return current();
}

export interface JournalView {
  /** False for the first instant, until the disk answered. */
  ready: boolean;
  /** The plan as it is stored, paused or not. */
  stored: Plan | null;
  /** The plan the pages follow: none while it is paused. */
  plan: Plan | null;
  seen: (poiId: string) => boolean;
  visits: ReadonlySet<string>;
  pins: ReadonlyMap<string, Pin>;
}

const HAD_TRIP = 'meihua.trip';
/** Whether this device had a trip when a page last read it. Known before the disk answers, so that room is kept only for a trip that is coming. */
export function expectsTrip(): boolean {
  try {
    return localStorage.getItem(HAD_TRIP) === '1';
  } catch {
    return false;
  }
}

export function useJournal(): JournalView {
  const plans = useCollection(journeyPlans);
  const visits = useCollection(journeyVisits);
  const pins = useCollection(journeyPins);
  const ready = journeyPlans.ready && journeyVisits.ready && journeyPins.ready;
  const stored = plans.get(PLAN_ID) ?? null;
  const ids = useMemo(() => new Set([...visits.values()].map((v) => v.poiId)), [visits]);
  const seen = useCallback((id: string) => ids.has(id), [ids]);
  const has = !!stored;
  useEffect(() => {
    if (!ready) return;
    try {
      if (has) localStorage.setItem(HAD_TRIP, '1');
      else localStorage.removeItem(HAD_TRIP);
    } catch {
      /* private session */
    }
  }, [ready, has]);
  return { ready, stored, plan: stored && !stored.paused ? stored : null, seen, visits: ids, pins };
}

/** Another window still holds the version before, and the trip cannot be read until it lets go. */
export const useWaiting = (): boolean => useSyncExternalStore(subscribeWaiting, isWaitingForWindow, () => false);

/** Today in China. An open page turns the day at midnight there, and looks again when the phone wakes up. */
export function useToday(): string {
  const [today, setToday] = useState(() => chinaDate());
  useEffect(() => {
    let timer = 0;
    const look = () => {
      window.clearTimeout(timer);
      setToday(chinaDate());
      timer = window.setTimeout(look, untilTomorrow() + 500);
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return today;
}

/** The day she is looking at while she goes from one city's page to another. Kept in memory: an address would show her plans. */
let chosen: string | null = null;
const onChosen = new Set<() => void>();
export function chooseDay(date: string | null) {
  chosen = date;
  onChosen.forEach((l) => l());
}
export const useChosenDay = (): string | null =>
  useSyncExternalStore(
    (l) => {
      onChosen.add(l);
      return () => onChosen.delete(l);
    },
    () => chosen,
    () => chosen,
  );
