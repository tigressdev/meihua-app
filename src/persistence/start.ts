import { getDb } from './db';
import { migrate, type MigrationReport } from './migrate';
import { mirrorOnLeave } from './settings';

let once: Promise<MigrationReport | null> | null = null;

/**
 * Runs once per visit, after the first paint is under way: the app never waits for it. Null when the
 * browser has no IndexedDB; everything then lives in memory and localStorage, as it always did.
 */
export function startPersistence(): Promise<MigrationReport | null> {
  return (once ??= (async () => {
    const db = await getDb();
    if (!db) return null;
    mirrorOnLeave();
    try {
      return await migrate(db);
    } catch {
      return null;
    }
  })());
}

/** For tests. */
export const forgetStart = () => {
  once = null;
};
