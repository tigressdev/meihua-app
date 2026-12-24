import { mirrorSettings, restoreSettings, SETTING_KEYS } from './settings';
import type { Db, SettingRow } from './db';
import { parseProgress, PROGRESS_KEY, syncProgress } from '../state/progress';

export const MIGRATION = 'localStorage-v1';
const COPY = 'before-indexeddb';

/** Reads every `meihua.*` value exactly as it is: the copy must also hold what we do not understand. */
export function rawLocalCopy(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith('meihua.')) out[k] = localStorage.getItem(k) ?? '';
    }
  } catch {
    /* storage unavailable */
  }
  return out;
}

export interface MigrationReport {
  migrated: boolean;
  /** Values that could not be read; their raw text is in the `backups` store. */
  damaged: string[];
  restored: SettingRow[];
}

const damagedKeys = (raw: Record<string, string>) =>
  Object.entries(raw).flatMap(([k, v]) => {
    // These two hold plain text, everything else holds JSON.
    if (['meihua.rail', 'meihua.lastEntry', 'meihua.here'].includes(k)) return [];
    try {
      JSON.parse(v);
      return [];
    } catch {
      return [k];
    }
  });

/**
 * Moves what the first versions kept in localStorage into IndexedDB. Safe to run on every start:
 *   1. a raw copy of all old values goes to `backups` before anything else is written;
 *   2. progress and preferences are validated and written;
 *   3. only then is the migration marked as done.
 * If the tab dies half way, the next start does it again and gets the same result. localStorage is left in
 * place: it stays the fast copy read before the first paint.
 */
export async function migrate(db: Db, now = Date.now()): Promise<MigrationReport> {
  const done = await db.get('contentVersions', MIGRATION);
  const raw = rawLocalCopy();
  const damaged = damagedKeys(raw);
  if (!done && Object.keys(raw).length && !(await db.get('backups', COPY))) {
    await db.put('backups', { id: COPY, createdAt: now, reason: 'migration', data: raw });
  }
  if (done && damaged.length) {
    // Something broke after the migration: keep the evidence, then repair from the durable copy below.
    await db.put('backups', { id: `damaged-${now}`, createdAt: now, reason: 'damaged', data: Object.fromEntries(damaged.map((k) => [k, raw[k]])) });
  }
  for (const k of damaged) if (k !== PROGRESS_KEY && (SETTING_KEYS as readonly string[]).includes(k)) localStorage.removeItem(k);
  const restored = await restoreSettings(db);
  await syncProgress(db);
  await mirrorSettings(db, now);
  if (!done) await db.put('contentVersions', { id: MIGRATION, version: '1', updatedAt: now });
  return { migrated: !done, damaged, restored };
}

/** What the untouched copy holds, for the settings page and for tests. */
export async function migrationCopy(db: Db) {
  const row = await db.get('backups', COPY);
  const raw = (row?.data ?? {}) as Record<string, string>;
  return row ? { createdAt: row.createdAt, raw, progress: parseProgress(raw[PROGRESS_KEY] ?? null) } : null;
}
