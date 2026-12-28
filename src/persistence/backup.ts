import { z } from 'zod';
import { LearningEventSchema, SavedSessionSchema, SkillStateSchema } from '../learning/schemas';
import { forgetHistory } from '../learning/persistence/record';
import { rebuild } from '../learning/scheduler';
import type { LearningEvent, SavedSession, SkillState } from '../learning/types';
import { currentProgress, mergeProgress, setProgress, toProgress, type Progress } from '../state/progress';
import { bookmarks, favorites, learningState, recentEntries, sessions, travelPocket } from './collection';
import { getDb, tryWrite, type Bookmark, type PocketItem, type RecentItem, type SavedItem } from './db';
import { readLocal, saveSetting, SETTING_KEYS, type SettingKey } from './settings';

export const BACKUP_FORMAT = 'meihua-backup';
export const BACKUP_VERSION = 1;
/** Largest file we try to read: years of practice are far below this. */
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;

const time = z.number().int().nonnegative();
const id = z.string().min(1).max(160);
const Saved = z.object({ id, addedAt: time, updatedAt: time, pinned: z.boolean().default(false) });
const Pocket = z.object({ id, addedAt: time, updatedAt: time, position: z.number() });
const Recent = z.object({ id, updatedAt: time });
const Mark = z.object({ id, ref: id, path: z.string().startsWith('/').max(300), updatedAt: time });

/** Rows are checked one by one: a single bad row is left out and counted, it does not spoil the file. */
const Data = z.object({
  settings: z.record(z.string(), z.string().max(200_000)).default({}),
  progress: z.unknown().optional(),
  favorites: z.array(z.unknown()).default([]),
  travelPocket: z.array(z.unknown()).default([]),
  recentEntries: z.array(z.unknown()).default([]),
  bookmarks: z.array(z.unknown()).default([]),
  learningEvents: z.array(z.unknown()).default([]),
  learningState: z.array(z.unknown()).default([]),
  sessions: z.array(z.unknown()).default([]),
});
const File = z.object({ format: z.literal(BACKUP_FORMAT), version: z.number().int().positive(), createdAt: z.string(), contentVersion: z.string().optional(), data: Data });

export interface BackupData {
  settings: Partial<Record<SettingKey, string>>;
  progress: Progress;
  favorites: SavedItem[];
  travelPocket: PocketItem[];
  recentEntries: RecentItem[];
  bookmarks: Bookmark[];
  learningEvents: LearningEvent[];
  learningState: SkillState[];
  sessions: SavedSession[];
}
export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  createdAt: string;
  contentVersion?: string;
  data: BackupData;
}
export type BackupProblem = 'not-json' | 'not-a-backup' | 'newer-version' | 'too-big';
export type ReadResult = { ok: true; backup: Backup; skipped: number } | { ok: false; problem: BackupProblem };

export function readBackup(text: string): ReadResult {
  if (text.length > MAX_BACKUP_BYTES) return { ok: false, problem: 'too-big' };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, problem: 'not-json' };
  }
  const f = File.safeParse(json);
  if (!f.success) return { ok: false, problem: 'not-a-backup' };
  if (f.data.version > BACKUP_VERSION) return { ok: false, problem: 'newer-version' };
  let skipped = 0;
  const rows = <T>(schema: z.ZodType<T>, list: unknown[]): T[] =>
    list.flatMap((x) => {
      const r = schema.safeParse(x);
      if (r.success) return [r.data];
      skipped++;
      return [];
    });
  const d = f.data.data;
  const settings = Object.fromEntries(Object.entries(d.settings).filter(([k]) => (SETTING_KEYS as readonly string[]).includes(k)));
  skipped += Object.keys(d.settings).length - Object.keys(settings).length;
  const data: BackupData = {
    settings,
    progress: toProgress(d.progress as Partial<Progress> | undefined),
    favorites: rows(Saved, d.favorites),
    travelPocket: rows(Pocket, d.travelPocket),
    recentEntries: rows(Recent, d.recentEntries),
    bookmarks: rows(Mark, d.bookmarks),
    learningEvents: rows(LearningEventSchema, d.learningEvents) as LearningEvent[],
    learningState: rows(SkillStateSchema, d.learningState) as SkillState[],
    sessions: rows(SavedSessionSchema, d.sessions) as SavedSession[],
  };
  const { version, createdAt, contentVersion } = f.data;
  return { ok: true, skipped, backup: { format: BACKUP_FORMAT, version, createdAt, ...(contentVersion ? { contentVersion } : {}), data } };
}

/** Everything the reader made, and nothing that can be downloaded again: no audio, pictures or content. */
export async function currentData(): Promise<BackupData> {
  await Promise.all([favorites, travelPocket, recentEntries, bookmarks, learningState, sessions].map((c) => c.load()));
  const db = await getDb();
  const settings: BackupData['settings'] = {};
  for (const k of SETTING_KEYS) {
    const v = readLocal(k);
    if (v !== null) settings[k] = v;
  }
  return {
    settings,
    progress: currentProgress(),
    favorites: [...favorites.snapshot.values()],
    travelPocket: [...travelPocket.snapshot.values()],
    recentEntries: [...recentEntries.snapshot.values()],
    bookmarks: [...bookmarks.snapshot.values()],
    learningEvents: db ? await db.getAll('learningEvents') : [],
    learningState: [...learningState.snapshot.values()],
    sessions: [...sessions.snapshot.values()],
  };
}

export async function exportBackup(contentVersion?: string, now = new Date()): Promise<{ name: string; text: string }> {
  const backup: Backup = { format: BACKUP_FORMAT, version: BACKUP_VERSION, createdAt: now.toISOString(), ...(contentVersion ? { contentVersion } : {}), data: await currentData() };
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return { name: `meihua-backup-${day}.json`, text: JSON.stringify(backup, null, 1) };
}

// ---------------------------------------------------------------- joining

/** Same id on both sides: the row changed last wins. */
function join<T extends { updatedAt: number }>(mine: T[], theirs: T[], key: (x: T) => string): T[] {
  const out = new Map(mine.map((x) => [key(x), x]));
  for (const x of theirs) {
    const m = out.get(key(x));
    if (!m || x.updatedAt > m.updatedAt) out.set(key(x), x);
  }
  return [...out.values()];
}

/** Pure: what the app holds after adding a backup to the present data. Running it twice changes nothing. */
export function mergeData(mine: BackupData, theirs: BackupData): BackupData {
  const events = new Map([...mine.learningEvents, ...theirs.learningEvents].map((e) => [e.eventId, e]));
  const rebuilt = rebuild(events.values());
  const states = join(mine.learningState, theirs.learningState, (s) => s.key).map((s) => rebuilt.get(s.key) ?? s);
  for (const [k, s] of rebuilt) if (!states.some((x) => x.key === k)) states.push(s);
  const pocket = join(mine.travelPocket, theirs.travelPocket, (p) => p.id)
    .sort((a, b) => a.position - b.position || a.addedAt - b.addedAt)
    .map((p, i) => ({ ...p, position: i }));
  return {
    // Preferences describe this device: a backup only fills in the missing ones.
    settings: { ...theirs.settings, ...mine.settings },
    progress: mergeProgress(theirs.progress, mine.progress),
    favorites: join(mine.favorites, theirs.favorites, (f) => f.id),
    travelPocket: pocket,
    recentEntries: join(mine.recentEntries, theirs.recentEntries, (r) => r.id).sort((a, b) => b.updatedAt - a.updatedAt),
    bookmarks: join(mine.bookmarks, theirs.bookmarks, (b) => b.id),
    learningEvents: [...events.values()].sort((a, b) => a.timestamp - b.timestamp),
    learningState: states,
    sessions: join(mine.sessions, theirs.sessions, (s) => s.id),
  };
}

export type CountKey = 'stamps' | 'favorites' | 'travelPocket' | 'bookmarks' | 'recentEntries' | 'learningEvents' | 'learningState' | 'sessions' | 'settings';
export interface PreviewRow {
  key: CountKey;
  /** In the file. */
  total: number;
  /** In the file and not here yet. */
  added: number;
  /** On both sides with different content; the newer one stays. */
  changed: number;
}

/** Same content, whatever the order of the fields. */
const canon = (x: unknown): string =>
  JSON.stringify(x, (_k, v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

/** What the file contains and what joining it would do, before anything is written. */
export function preview(mine: BackupData, theirs: BackupData): PreviewRow[] {
  const count = <T>(key: CountKey, a: T[], b: T[], k: (x: T) => string): PreviewRow => {
    const have = new Map(a.map((x) => [k(x), canon(x)]));
    return { key, total: b.length, added: b.filter((x) => !have.has(k(x))).length, changed: b.filter((x) => have.has(k(x)) && have.get(k(x)) !== canon(x)).length };
  };
  return [
    count('stamps', mine.progress.stamps, theirs.progress.stamps, (s) => s),
    count('favorites', mine.favorites, theirs.favorites, (x) => x.id),
    count('travelPocket', mine.travelPocket, theirs.travelPocket, (x) => x.id),
    count('bookmarks', mine.bookmarks, theirs.bookmarks, (x) => x.id),
    count('recentEntries', mine.recentEntries, theirs.recentEntries, (x) => x.id),
    count('learningEvents', mine.learningEvents, theirs.learningEvents, (x) => x.eventId),
    count('learningState', mine.learningState, theirs.learningState, (x) => x.key),
    count('sessions', mine.sessions, theirs.sessions, (x) => x.id),
    count('settings', Object.entries(mine.settings), Object.entries(theirs.settings), ([k]) => k),
  ];
}

async function writeAll(d: BackupData): Promise<boolean> {
  for (const k of SETTING_KEYS) if (d.settings[k] !== undefined) saveSetting(k, d.settings[k]!);
  window.dispatchEvent(new StorageEvent('storage', { key: null }));
  const ok = await Promise.all([
    setProgress(d.progress),
    favorites.replaceAll(d.favorites),
    travelPocket.replaceAll(d.travelPocket),
    recentEntries.replaceAll(d.recentEntries),
    bookmarks.replaceAll(d.bookmarks),
    learningState.replaceAll(d.learningState),
    sessions.replaceAll(d.sessions),
    tryWrite(async (db) => {
      const tx = db.transaction('learningEvents', 'readwrite');
      await Promise.all([tx.store.clear(), ...d.learningEvents.map((e) => tx.store.put(e)), tx.done]);
    }),
  ]);
  forgetHistory();
  return ok.every(Boolean);
}

/** Keeps the state from before the import, so that a wrong choice can be undone. */
async function safetyCopy(now: number) {
  const data = await currentData();
  await tryWrite((db) => db.put('backups', { id: 'before-import', createdAt: now, reason: 'import', data }));
}

export async function importBackup(b: Backup, how: 'merge' | 'replace', now = Date.now()): Promise<boolean> {
  await safetyCopy(now);
  return writeAll(how === 'merge' ? mergeData(await currentData(), b.data) : b.data);
}

export async function undoImport(): Promise<boolean> {
  const db = await getDb();
  const row = await db?.get('backups', 'before-import');
  if (!row) return false;
  const ok = await writeAll(row.data as BackupData);
  if (ok) await tryWrite((d) => d.delete('backups', 'before-import'));
  return ok;
}
