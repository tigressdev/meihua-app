import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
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
}
export type StoreName = 'settings' | 'progress' | 'learningEvents' | 'learningState' | 'sessions' | 'favorites' | 'travelPocket' | 'recentEntries' | 'bookmarks' | 'downloadPackages' | 'assetMetadata' | 'contentVersions' | 'backups';
export type Db = IDBPDatabase<MeihuaDb>;

export const DB_NAME = 'meihua';
export const DB_VERSION = 1;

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
    },
    blocking(_current, _blocked, event) {
      // A newer version in another tab waits for this one: let it go on. Reopened on the next call.
      (event.target as IDBDatabase | null)?.close();
      shared = null;
    },
    terminated() {
      shared = null;
    },
  });
}

let shared: Promise<Db | null> | null = null;
let refused = false;

/**
 * The app's database, or null when the browser does not offer one (some private modes, blocked storage).
 * Callers then keep working in memory; nothing else in the app has to know.
 */
export function getDb(): Promise<Db | null> {
  if (refused || typeof indexedDB === 'undefined') return Promise.resolve(null);
  return (shared ??= openMeihuaDb().catch(() => {
    refused = true;
    return null;
  }));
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
