import 'fake-indexeddb/auto';
import { deleteDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { evidence } from '../learning/evidence';
import { DAY, rebuild } from '../learning/scheduler';
import { currentProgress, EMPTY, parseProgress, PROGRESS_KEY, resetProgress, syncProgress, updateProgress } from '../state/progress';
import { exportBackup, currentData, importBackup, mergeData, preview, readBackup, undoImport, type Backup } from './backup';
import { bookmarks, favorites, learningState, recentEntries, sessions, travelPocket } from './collection';
import { closeDb, DB_NAME, getDb, tryWrite, type Db } from './db';
import { migrate, migrationCopy } from './migrate';
import { saveSetting } from './settings';

const all = [favorites, travelPocket, recentEntries, bookmarks, learningState, sessions];
/** A new visit: memory is gone, disk stays. */
const reopen = async () => {
  await closeDb();
  all.forEach((c) => c.forget());
  resetProgress(parseProgress(localStorage.getItem(PROGRESS_KEY)));
  return (await getDb())!;
};

// What the first version of the app wrote, byte for byte.
const OLD = {
  'meihua.progress': '{"v":1,"order":["W0002","W0001","W0004"],"stamps":["W0001","W0053"],"cultureShown":4,"discovery":7}',
  'meihua.locale.v1': '{"locale":"zh-CN","zhHelp":"pt-BR"}',
  'meihua.rail': 'full',
  'meihua.audioSpeed': '0.75',
  'meihua.song.view.v1': '{"reading":"pt-BR","tr":"ru"}',
  'meihua.song.cues.v1': '[{"at":29.2,"line":"L1"}]',
  'meihua.lastEntry': 'W0053',
};

let db: Db;
beforeEach(async () => {
  localStorage.clear();
  await closeDb();
  await deleteDB(DB_NAME);
  all.forEach((c) => c.forget());
  resetProgress(EMPTY);
  db = (await getDb())!;
});
afterEach(() => vi.restoreAllMocks());

describe('migration from localStorage', () => {
  const old = () => {
    for (const [k, v] of Object.entries(OLD)) localStorage.setItem(k, v);
    resetProgress(parseProgress(OLD['meihua.progress']));
  };

  it('keeps stamps, city order, language and every preference', async () => {
    old();
    const r = await migrate(db);
    expect(r).toMatchObject({ migrated: true, damaged: [] });
    expect(await db.get('progress', 'travel')).toMatchObject({ order: ['W0002', 'W0001', 'W0004'], stamps: ['W0001', 'W0053'], cultureShown: 4, discovery: 7 });
    const settings = Object.fromEntries((await db.getAll('settings')).map((s) => [s.key, s.value]));
    expect({ ...settings, 'meihua.progress': OLD['meihua.progress'] }).toEqual(OLD);
    // Old values stay where they were, unchanged.
    for (const [k, v] of Object.entries(OLD)) expect(localStorage.getItem(k)).toBe(v);
  });

  it('keeps an untouched copy from before', async () => {
    old();
    await migrate(db);
    updateProgress((p) => ({ ...p, stamps: [] }));
    await migrate(db);
    expect((await migrationCopy(db))!.raw).toEqual(OLD);
    expect((await migrationCopy(db))!.progress.stamps).toEqual(['W0001', 'W0053']);
  });

  it('can run any number of times', async () => {
    old();
    await migrate(db, 1000);
    const first = [await db.getAll('settings'), await db.getAll('progress'), await db.getAll('backups')];
    expect(await migrate(db, 2000)).toMatchObject({ migrated: false });
    await migrate(db, 3000);
    expect([await db.getAll('settings'), await db.getAll('progress'), await db.getAll('backups')]).toEqual(first);
  });

  it('finishes a migration that was cut half way', async () => {
    old();
    const put = db.put.bind(db);
    vi.spyOn(db, 'put').mockImplementation(((store: 'progress', ...rest: [never]) => (store === 'progress' ? Promise.reject(new Error('tab closed')) : put(store, ...rest))) as typeof db.put);
    await expect(migrate(db)).rejects.toThrow('tab closed');
    vi.restoreAllMocks();
    expect(await db.get('contentVersions', 'localStorage-v1')).toBeUndefined();
    db = await reopen();
    expect(await migrate(db)).toMatchObject({ migrated: true });
    expect(await db.get('progress', 'travel')).toMatchObject({ stamps: ['W0001', 'W0053'] });
    expect((await migrationCopy(db))!.raw).toEqual(OLD);
  });

  it('brings everything back when the browser cleared localStorage', async () => {
    old();
    await migrate(db);
    localStorage.clear();
    db = await reopen();
    const r = await migrate(db);
    expect(r.restored.map((s) => s.key).sort()).toEqual(Object.keys(OLD).filter((k) => k !== 'meihua.progress').sort());
    expect(localStorage.getItem('meihua.locale.v1')).toBe(OLD['meihua.locale.v1']);
    expect(currentProgress()).toMatchObject({ order: ['W0002', 'W0001', 'W0004'], stamps: ['W0001', 'W0053'] });
  });

  it('repairs a damaged value from the durable copy and keeps the evidence', async () => {
    old();
    await migrate(db);
    localStorage.setItem('meihua.locale.v1', '{"locale":');
    localStorage.setItem(PROGRESS_KEY, '{{{');
    db = await reopen();
    const r = await migrate(db, 5000);
    expect(r.damaged.sort()).toEqual(['meihua.locale.v1', 'meihua.progress']);
    expect(localStorage.getItem('meihua.locale.v1')).toBe(OLD['meihua.locale.v1']);
    expect(currentProgress().stamps).toEqual(['W0001', 'W0053']);
    expect((await db.get('backups', 'damaged-5000'))!.data).toEqual({ 'meihua.locale.v1': '{"locale":', 'meihua.progress': '{{{' });
  });

  it('starts clean on a new device', async () => {
    expect(await migrate(db)).toMatchObject({ migrated: true, damaged: [], restored: [] });
    expect(await db.getAll('backups')).toEqual([]);
    expect(await db.getAll('progress')).toEqual([]);
  });
});

describe('progress in two places', () => {
  it('writes to both and survives a reload', async () => {
    updateProgress((p) => ({ ...p, stamps: ['W0007'] }));
    await vi.waitFor(async () => expect(await db.get('progress', 'travel')).toMatchObject({ stamps: ['W0007'] }));
    expect(JSON.parse(localStorage.getItem(PROGRESS_KEY)!)).toMatchObject({ v: 1, stamps: ['W0007'] });
  });

  it('follows the newer copy, also when a stamp was removed on purpose', async () => {
    await db.put('progress', { v: 1, id: 'travel', order: null, stamps: ['W0001', 'W0002'], cultureShown: 1, discovery: 0, updatedAt: 100 });
    resetProgress({ ...EMPTY, stamps: ['W0002'], updatedAt: 200 });
    await syncProgress(db);
    expect(currentProgress().stamps).toEqual(['W0002']);
    expect((await db.get('progress', 'travel'))!.stamps).toEqual(['W0002']);
  });

  it('adds stamps written by the old version of the app', async () => {
    await db.put('progress', { v: 1, id: 'travel', order: null, stamps: ['W0001'], cultureShown: 1, discovery: 0, updatedAt: 100 });
    resetProgress({ ...EMPTY, stamps: ['W0003'] });
    await syncProgress(db);
    expect([...currentProgress().stamps].sort()).toEqual(['W0001', 'W0003']);
  });
});

describe('without durable storage', () => {
  it('keeps working in memory', async () => {
    await closeDb();
    vi.stubGlobal('indexedDB', undefined);
    all.forEach((c) => c.forget());
    expect(await getDb()).toBeNull();
    expect(await favorites.put({ id: 'entry:W0001', addedAt: 1, updatedAt: 1, pinned: false })).toBe(false);
    expect(favorites.get('entry:W0001')).toBeTruthy();
    updateProgress((p) => ({ ...p, stamps: ['W0001'] }));
    expect(currentProgress().stamps).toEqual(['W0001']);
    vi.unstubAllGlobals();
  });

  it('reports a full disk instead of breaking', async () => {
    expect(await tryWrite(() => Promise.reject(new DOMException('full', 'QuotaExceededError')))).toBe(false);
  });
});

describe('small stores', () => {
  it('keeps rows between visits and tells React', async () => {
    const seen = vi.fn();
    const stop = favorites.subscribe(seen);
    await favorites.load();
    await favorites.put({ id: 'entry:W0001', addedAt: 1, updatedAt: 1, pinned: false }, { id: 'song:2', addedAt: 2, updatedAt: 2, pinned: true });
    await favorites.remove('entry:W0001');
    expect(seen).toHaveBeenCalled();
    stop();
    await reopen();
    await favorites.load();
    expect([...favorites.snapshot.keys()]).toEqual(['song:2']);
  });

  it('does not lose what was saved while the store was still being read', async () => {
    await favorites.put({ id: 'a', addedAt: 1, updatedAt: 1, pinned: false });
    await reopen();
    const reading = favorites.load();
    void favorites.put({ id: 'b', addedAt: 2, updatedAt: 2, pinned: false });
    await reading;
    expect([...favorites.snapshot.keys()].sort()).toEqual(['a', 'b']);
  });
});

describe('backup file', () => {
  const T = Date.UTC(2026, 5, 1);
  const ev = (entityId: string, day: number, correct = true) => evidence({ entityId, skill: 'meaningRecognition', exerciseType: 'recognition', correct, attempt: 1, hintUsed: false, revealed: false, timestamp: T + day * DAY });
  const fill = async () => {
    saveSetting('meihua.locale.v1', '{"locale":"en","zhHelp":"none"}');
    updateProgress(() => ({ ...EMPTY, order: ['W0002', 'W0001'], stamps: ['W0001'] }));
    await favorites.put({ id: 'entry:W0001', addedAt: 1, updatedAt: 5, pinned: true });
    await travelPocket.put({ id: 'entry:E0001', addedAt: 1, updatedAt: 1, position: 0 });
    const events = [ev('W0001', 0), ev('W0001', 1), ev('W0106', 0, false)];
    for (const e of events) await db.put('learningEvents', e);
    await learningState.put(...rebuild(events).values());
  };

  it('has the agreed name, and holds no media or content', async () => {
    await fill();
    const { name, text } = await exportBackup('abc', new Date(2026, 11, 3, 23, 50));
    expect(name).toBe('meihua-backup-2026-12-03.json');
    expect(text).not.toMatch(/\.mp3|\.webp|hanzi|guide/);
    expect(JSON.parse(text)).toMatchObject({ format: 'meihua-backup', version: 1, contentVersion: 'abc' });
  });

  it('goes out and comes back the same on an empty device', async () => {
    await fill();
    const before = await currentData();
    const { text } = await exportBackup();
    await closeDb();
    await deleteDB(DB_NAME);
    localStorage.clear();
    resetProgress(EMPTY);
    all.forEach((c) => c.forget());
    db = (await getDb())!;
    const r = readBackup(text);
    if (!r.ok) throw new Error(r.problem);
    expect(r.skipped).toBe(0);
    expect(await importBackup(r.backup, 'merge')).toBe(true);
    const after = await currentData();
    const byId = <T extends object>(xs: T[]) => new Map(xs.map((x) => [(x as { eventId?: string; key?: string; id?: string }).eventId ?? (x as { key?: string }).key ?? (x as { id?: string }).id, x]));
    for (const k of Object.keys(before) as (keyof typeof before)[]) {
      if (Array.isArray(before[k])) expect(byId(after[k] as object[]), k).toEqual(byId(before[k] as object[]));
      else expect(after[k], k).toEqual(before[k]);
    }
    expect(preview(after, r.backup.data).every((row) => row.added === 0 && row.changed === 0)).toBe(true);
  });

  it('joins without duplicates, and joining twice changes nothing', async () => {
    await fill();
    const mine = await currentData();
    const theirs = {
      ...mine,
      settings: { 'meihua.locale.v1': '{"locale":"pt-BR","zhHelp":"none"}', 'meihua.rail': 'full' },
      progress: { ...EMPTY, stamps: ['W0003'], order: ['W0009'], updatedAt: 1 },
      favorites: [{ id: 'entry:W0001', addedAt: 1, updatedAt: 1, pinned: false }, { id: 'entry:W0053', addedAt: 2, updatedAt: 2, pinned: false }],
      learningEvents: [...mine.learningEvents, ev('W0001', 4)],
      learningState: [],
    };
    const out = mergeData(mine, theirs);
    expect(out.favorites).toHaveLength(2);
    expect(out.favorites.find((f) => f.id === 'entry:W0001')!.pinned).toBe(true);
    expect(out.progress).toMatchObject({ order: ['W0002', 'W0001'] });
    expect([...out.progress.stamps].sort()).toEqual(['W0001', 'W0003']);
    expect(out.settings['meihua.locale.v1']).toContain('en');
    expect(out.settings['meihua.rail']).toBe('full');
    expect(out.learningEvents).toHaveLength(4);
    // The plan is worked out again from the joined events.
    expect(out.learningState.find((s) => s.key === 'W0001|meaningRecognition')).toMatchObject({ attempts: 3, streak: 3 });
    expect(mergeData(out, theirs)).toEqual(out);
    expect(preview(mine, theirs).find((r) => r.key === 'favorites')).toEqual({ key: 'favorites', total: 2, added: 1, changed: 1 });
  });

  it('replaces only on request and can be undone', async () => {
    await fill();
    const before = await currentData();
    const empty: Backup = { format: 'meihua-backup', version: 1, createdAt: 'x', data: { settings: {}, progress: EMPTY, favorites: [], travelPocket: [], recentEntries: [], bookmarks: [], learningEvents: [], learningState: [], sessions: [] } };
    await importBackup(empty, 'replace');
    expect(favorites.snapshot.size).toBe(0);
    expect(currentProgress().stamps).toEqual([]);
    expect(await undoImport()).toBe(true);
    expect((await currentData()).favorites).toEqual(before.favorites);
    expect(currentProgress().stamps).toEqual(['W0001']);
    expect(await undoImport()).toBe(false);
  });

  it('refuses files it cannot trust and says why', () => {
    expect(readBackup('{')).toEqual({ ok: false, problem: 'not-json' });
    expect(readBackup('{"hello":1}')).toEqual({ ok: false, problem: 'not-a-backup' });
    expect(readBackup(JSON.stringify({ format: 'meihua-backup', version: 9, createdAt: 'x', data: {} }))).toEqual({ ok: false, problem: 'newer-version' });
  });

  it('leaves out bad rows and unknown settings, and counts them', () => {
    const r = readBackup(JSON.stringify({ format: 'meihua-backup', version: 1, createdAt: 'x', data: { settings: { 'meihua.rail': 'full', evil: 'x' }, progress: { v: 1, stamps: ['W0001', '<script>'] }, favorites: [{ id: 'entry:W0001', addedAt: 1, updatedAt: 1 }, { id: 5 }], learningEvents: [{ kind: 'evidence' }] } }));
    expect(r).toMatchObject({ ok: true, skipped: 3 });
    if (r.ok) {
      expect(r.backup.data.settings).toEqual({ 'meihua.rail': 'full' });
      expect(r.backup.data.progress.stamps).toEqual(['W0001']);
      expect(r.backup.data.favorites).toEqual([{ id: 'entry:W0001', addedAt: 1, updatedAt: 1, pinned: false }]);
    }
  });
});
