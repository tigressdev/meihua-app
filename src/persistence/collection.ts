import { useSyncExternalStore } from 'react';
import { getDb, seal, tryWrite, type MeihuaDb } from './db';

type Small = 'favorites' | 'travelPocket' | 'recentEntries' | 'bookmarks' | 'downloadPackages' | 'sessions' | 'learningState' | 'journeyPlans' | 'journeyVisits' | 'journeyPins';
type Row<N extends Small> = MeihuaDb[N]['value'];

/**
 * A small IndexedDB store kept in memory as well, so that the interface reads it at once and React follows
 * it. Writes go to memory first and to disk right after. Without IndexedDB it simply lives in memory.
 */
export class Collection<N extends Small> {
  #rows: ReadonlyMap<string, Row<N>> = new Map();
  #loaded: Promise<void> | null = null;
  #ready = false;
  #listeners = new Set<() => void>();

  constructor(
    readonly name: N,
    private keyOf: (row: Row<N>) => string,
    /** The key on disk, where it is not that same text. */
    private diskKey: (key: string) => IDBValidKey = (k) => k,
  ) {}

  /** Reads the store once. Rows written before it finished win over what was on disk. */
  load(): Promise<void> {
    return (this.#loaded ??= (async () => {
      const db = await getDb();
      let rows: Row<N>[] = [];
      try {
        rows = db ? ((await db.getAll(this.name)) as Row<N>[]) : [];
      } catch {
        /* unreadable store: start empty, keep the app usable */
      }
      const next = new Map(rows.map((r) => [this.keyOf(r), r]));
      for (const [k, r] of this.#rows) next.set(k, r);
      this.#ready = true;
      this.#set(next);
    })());
  }

  get ready() {
    return this.#ready;
  }
  get snapshot(): ReadonlyMap<string, Row<N>> {
    return this.#rows;
  }
  get(key: string): Row<N> | undefined {
    return this.#rows.get(key);
  }

  put(...rows: Row<N>[]): Promise<boolean> {
    const next = new Map(this.#rows);
    for (const r of rows) next.set(this.keyOf(r), r);
    this.#set(next);
    return tryWrite(async (db) => {
      const tx = db.transaction(this.name, 'readwrite');
      // idb cannot relate the generic store name to its row type; keyOf above guarantees the pair.
      const store = tx.store as unknown as { put(row: Row<N>): Promise<unknown> };
      await Promise.all([...rows.map((r) => store.put(r)), seal(tx)]);
    });
  }

  remove(...keys: string[]): Promise<boolean> {
    const next = new Map(this.#rows);
    for (const k of keys) next.delete(k);
    this.#set(next);
    return tryWrite(async (db) => {
      const tx = db.transaction(this.name, 'readwrite');
      await Promise.all([...keys.map((k) => tx.store.delete(this.diskKey(k) as MeihuaDb[N]['key'])), seal(tx)]);
    });
  }

  /** Swaps the whole content, in one transaction (restore from a backup). */
  replaceAll(rows: Row<N>[]): Promise<boolean> {
    this.#ready = true;
    this.#set(new Map(rows.map((r) => [this.keyOf(r), r])));
    return tryWrite(async (db) => {
      const tx = db.transaction(this.name, 'readwrite');
      const store = tx.store as unknown as { put(row: Row<N>): Promise<unknown> };
      await Promise.all([tx.store.clear(), ...rows.map((r) => store.put(r)), seal(tx)]);
    });
  }

  /** Shows rows that a transaction of the caller's own already wrote. Nothing goes to disk from here. */
  reflect(rows: Row<N>[]) {
    this.#ready = true;
    this.#loaded ??= Promise.resolve();
    this.#set(new Map(rows.map((r) => [this.keyOf(r), r])));
  }

  subscribe = (fn: () => void) => {
    this.#listeners.add(fn);
    void this.load();
    return () => {
      this.#listeners.delete(fn);
    };
  };
  getSnapshot = () => this.#rows;

  /** For tests. */
  forget() {
    this.#rows = new Map();
    this.#loaded = null;
    this.#ready = false;
  }

  #set(next: ReadonlyMap<string, Row<N>>) {
    this.#rows = next;
    this.#listeners.forEach((l) => l());
  }
}

export const favorites = new Collection('favorites', (r) => r.id);
export const travelPocket = new Collection('travelPocket', (r) => r.id);
export const recentEntries = new Collection('recentEntries', (r) => r.id);
export const bookmarks = new Collection('bookmarks', (r) => r.id);
export const downloadPackages = new Collection('downloadPackages', (r) => r.packageId);
export const sessions = new Collection('sessions', (r) => r.id);
export const learningState = new Collection('learningState', (r) => r.key);
/** Written only by journeyGuide/store/journal.ts, which changes the three together. */
export const journeyPlans = new Collection('journeyPlans', (r) => r.id);
export const journeyVisits = new Collection(
  'journeyVisits',
  (r) => `${r.planId}|${r.poiId}`,
  (k) => k.split('|'),
);
export const journeyPins = new Collection('journeyPins', (r) => r.id);

export function useCollection<N extends Small>(c: Collection<N>): ReadonlyMap<string, Row<N>> {
  return useSyncExternalStore(c.subscribe, c.getSnapshot, c.getSnapshot);
}
