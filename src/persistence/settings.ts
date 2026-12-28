import { getDb, tryWrite, type Db, type SettingRow } from './db';

/**
 * Preferences the app reads before it can draw: language, reading help, menu width, audio speed, song view.
 * localStorage is the fast copy every module already uses. IndexedDB keeps the durable one: Safari may clear
 * script-written localStorage after a week without a visit, and then the durable copy brings it back.
 */
export const SETTING_KEYS = ['meihua.locale.v1', 'meihua.locale.v2', 'meihua.rail', 'meihua.audioSpeed', 'meihua.song.view.v1', 'meihua.song.cues.v1', 'meihua.song.sections.v1', 'meihua.lastEntry', 'meihua.here', 'meihua.tour.xiaomei.v1'] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Copies preferences that changed into IndexedDB. Cheap when nothing did. */
export async function mirrorSettings(db: Db, now = Date.now()): Promise<number> {
  const tx = db.transaction('settings', 'readwrite');
  let n = 0;
  for (const key of SETTING_KEYS) {
    const value = readLocal(key);
    const row = await tx.store.get(key);
    if (value === null || row?.value === value) continue;
    await tx.store.put({ key, value, updatedAt: now });
    n++;
  }
  await tx.done;
  return n;
}

/** Puts back preferences that localStorage lost. A value that is still there always wins. */
export async function restoreSettings(db: Db): Promise<SettingRow[]> {
  const back: SettingRow[] = [];
  for (const row of await db.getAll('settings')) {
    if (!(SETTING_KEYS as readonly string[]).includes(row.key) || readLocal(row.key) !== null) continue;
    if (writeLocal(row.key, row.value)) back.push(row);
  }
  // The page was already drawn without them: the provider of the language listens to this.
  if (back.some((r) => r.key.startsWith('meihua.locale'))) window.dispatchEvent(new StorageEvent('storage', { key: null }));
  return back;
}

/** Saves one preference in both places at once. */
export function saveSetting(key: SettingKey, value: string | null) {
  writeLocal(key, value);
  void tryWrite((db) => (value === null ? db.delete('settings', key) : db.put('settings', { key, value, updatedAt: Date.now() })));
}

/** Leaving or hiding the page is the last sure moment on a phone: copy what other modules wrote directly. */
export function mirrorOnLeave() {
  const go = () => {
    if (document.visibilityState !== 'hidden') return;
    void getDb().then((db) => db && mirrorSettings(db).catch(() => {}));
  };
  document.addEventListener('visibilitychange', go);
  return () => document.removeEventListener('visibilitychange', go);
}
