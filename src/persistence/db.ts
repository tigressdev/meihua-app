import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Pin, Visit } from '../journeyGuide/core/privateFile';
import type { Plan } from '../journeyGuide/core/trip';
import type { LearningEvent, SavedSession, SkillState } from '../learning/types';
import type { Progress } from '../state/progress';

/** A saved thing. `id` names what it points at: entry:W0053, city:W0001, article:north-south, song:2 … */
export interface SavedItem {
  id: string;
  addedAt: number;
  updatedAt: number;
  pinned: boolean;
}
/** One card of the travel pocket, in the reader's own order. */
export interface PocketItem {
  id: string;
  addedAt: number;
  updatedAt: number;
  position: number;
}
export interface RecentItem {
  id: string;
  updatedAt: number;
}
/** The last place in each area of the app, to continue from. */
export interface Bookmark {
  id: string;
  ref: string;
  path: string;
  updatedAt: number;
}
export interface SettingRow {
  key: string;
  value: string;
  updatedAt: number;
}
export type PackStatus = 'partial' | 'installed' | 'paused' | 'failed' | 'damaged';
/** What is known about a downloaded pack; the files themselves live in Cache Storage. */
export interface DownloadedPack {
  packageId: string;
  version: string;
  contentVersion: string;
  status: PackStatus;
  installedAt: number | null;
  verifiedAt: number | null;
  updatedAt: number;
  failed: string[];
}
export interface AssetRow {
  url: string;
  hash: string;
  bytes: number;
  savedAt: number;
}
export interface VersionRow {
  id: string;
  version: string;
  updatedAt: number;
}
export interface BackupRow {
  id: string;
  createdAt: number;
  reason: string;
  data: unknown;
}

export interface MeihuaDb extends DBSchema {
  settings: { key: string; value: SettingRow };
  progress: { key: string; value: Progress & { id: string } };
  learningEvents: { key: string; value: LearningEvent; indexes: { entityId: string; timestamp: number } };
  learningState: { key: string; value: SkillState; indexes: { entityId: string; dueAt: number } };
  sessions: { key: string; value: SavedSession };
  favorites: { key: string; value: SavedItem };
  travelPocket: { key: string; value: PocketItem };
  recentEntries: { key: string; value: RecentItem };
  bookmarks: { key: string; value: Bookmark };
  downloadPackages: { key: string; value: DownloadedPack };
  assetMetadata: { key: string; value: AssetRow };
  contentVersions: { key: string; value: VersionRow };
  backups: { key: string; value: BackupRow };
  /** The reader's calendar and hotels, what she visited, and the point she marked at each base. Never in the general backup. */
  journeyPlans: { key: string; value: Plan };
  journeyVisits: { key: [string, string]; value: Visit };
  journeyPins: { key: string; value: Pin };
}
export type StoreName =
  | 'settings'
  | 'progress'
  | 'learningEvents'
  | 'learningState'
  | 'sessions'
  | 'favorites'
  | 'travelPocket'
  | 'recentEntries'
  | 'bookmarks'
  | 'downloadPackages'
  | 'assetMetadata'
  | 'contentVersions'
  | 'backups'
  | 'journeyPlans'
  | 'journeyVisits'
  | 'journeyPins';
export type Db = IDBPDatabase<MeihuaDb>;

export const DB_NAME = 'meihua';
export const DB_VERSION = 2;

export function openMeihuaDb(name = DB_NAME): Promise<Db> {
  return openDB<MeihuaDb>(name, DB_VERSION, {
    /** Each version adds to the one before; a released step is never edited, only followed by a new one. */
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('settings', { keyPath: 'key' });
        db.createObjectStore('progress', { keyPath: 'id' });
        const events = db.createObjectStore('learningEvents', { keyPath: 'eventId' });
        events.createIndex('entityId', 'entityId');
        events.createIndex('timestamp', 'timestamp');
        const states = db.createObjectStore('learningState', { keyPath: 'key' });
        states.createIndex('entityId', 'entityId');
        states.createIndex('dueAt', 'dueAt');
        db.createObjectStore('sessions', { keyPath: 'id' });
        db.createObjectStore('favorites', { keyPath: 'id' });
        db.createObjectStore('travelPocket', { keyPath: 'id' });
        db.createObjectStore('recentEntries', { keyPath: 'id' });
        db.createObjectStore('bookmarks', { keyPath: 'id' });
        db.createObjectStore('downloadPackages', { keyPath: 'packageId' });
        db.createObjectStore('assetMetadata', { keyPath: 'url' });
        db.createObjectStore('contentVersions', { keyPath: 'id' });
        db.createObjectStore('backups', { keyPath: 'id' });
      }
      // 2: the journey. Only new stores, so the version before this one can still read everything it knew.
      if (oldVersion < 2) {
        db.createObjectStore('journeyPlans', { keyPath: 'id' });
        db.createObjectStore('journeyVisits', { keyPath: ['planId', 'poiId'] });
        db.createObjectStore('journeyPins', { keyPath: 'id' });
      }
    },
    blocked() {
      // Another window still holds the version before. It lets go by itself as soon as it can.
      setWaiting(true);
    },
    ...letGo,
  });
}

/** A newer version in another tab waits for this one: let it go on. Reopened on the next call. */
const letGo = {
  blocking(_current: number, _blocked: number | null, event: IDBVersionChangeEvent) {
    (event.target as IDBDatabase | null)?.close();
    shared = null;
  },
  terminated() {
    shared = null;
  },
};

let shared: Promise<Db | null> | null = null;
let refused = false;

let waiting = false;
const onWaiting = new Set<() => void>();
function setWaiting(on: boolean) {
  if (waiting === on) return;
  waiting = on;
  onWaiting.forEach((l) => l());
}
/** True while another window of the app keeps an older database open and this one cannot start. */
export const isWaitingForWindow = () => waiting;
export const subscribeWaiting = (fn: () => void) => {
  onWaiting.add(fn);
  return () => void onWaiting.delete(fn);
};

/**
 * A window left open while a later version of the app ran elsewhere finds a newer database. Stores are only ever
 * added, so it goes on with the ones it knows instead of losing its memory.
 */
const openAny = (e: unknown): Promise<Db> => ((e as { name?: string } | null)?.name === 'VersionError' ? openDB<MeihuaDb>(DB_NAME, undefined, letGo) : Promise.reject(e));

/**
 * The app's database, or null when the browser does not offer one (some private modes, blocked storage).
 * Callers then keep working in memory; nothing else in the app has to know.
 */
export function getDb(): Promise<Db | null> {
  if (refused || typeof indexedDB === 'undefined') return Promise.resolve(null);
  return (shared ??= openMeihuaDb()
    .catch(openAny)
    .catch(() => {
      refused = true;
      return null;
    })
    .finally(() => setWaiting(false)));
}

/** False once the browser refused durable storage: the settings page tells the reader. */
export const isDurable = async () => (await getDb()) !== null;

/** Runs a write and reports whether it was kept. A full disk or a closed database must not break the page. */
export async function tryWrite(work: (db: Db) => Promise<unknown>): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  try {
    await work(db);
    return true;
  } catch {
    return false;
  }
}

/**
 * To call once every change of a transaction is queued. Without it the browser waits for the page to hear
 * about each change before it closes the transaction, and a page left in that moment loses all of them.
 */
export function seal(tx: { commit?: () => void; done: Promise<void> }): Promise<void> {
  tx.commit?.();
  return tx.done;
}

/** For tests: forget the open connection. */
export async function closeDb() {
  const db = await shared;
  db?.close();
  shared = null;
  refused = false;
}
