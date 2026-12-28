import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deleteDB, openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentData, exportBackup, importBackup, readBackup } from '../../persistence/backup';
import { favorites, journeyPins, journeyPlans, journeyVisits, travelPocket } from '../../persistence/collection';
import { closeDb, DB_NAME, getDb, isWaitingForWindow, type Db } from '../../persistence/db';
import { currentProgress, EMPTY, resetProgress, setProgress } from '../../state/progress';
import { readPrivate, writePrivate, type Pin } from '../core/privateFile';
import * as T from '../core/trip';
import { guide } from '../data';
import { adoptTrip, dropPin, editPlan, eraseTrip, readJournal, savePin, toggleVisit } from './journal';

const example = readFileSync(join(process.cwd(), 'src/journeyGuide/test/trip.json'), 'utf8');
const trip = (): T.Trip => {
  const r = readPrivate(example, guide);
  if (!r.ok || !r.trip) throw new Error('fixture');
  return r.trip;
};
const pin = (id: string, over: Partial<Pin> = {}): Pin => ({ id, lat: 10, lon: 20, crs: 'WGS84', accuracy: 9, verification: 'user-pin', label: 'Ponto de exemplo', at: 5, ...over });
const HOTEL = 'stay:W0008.2031-05-05';

const all = [journeyPlans, journeyVisits, journeyPins, favorites, travelPocket];
/** A new visit: memory is gone, disk stays. */
const reopen = async () => {
  await closeDb();
  all.forEach((c) => c.forget());
  return readJournal();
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

describe('the database of the version before', () => {
  const v1 = async () => {
    await closeDb();
    await deleteDB(DB_NAME);
    const old = await openDB(DB_NAME, 1, {
      upgrade(d) {
        for (const n of ['progress', 'favorites', 'travelPocket', 'recentEntries', 'bookmarks', 'sessions', 'contentVersions', 'backups']) d.createObjectStore(n, { keyPath: 'id' });
        d.createObjectStore('settings', { keyPath: 'key' });
        d.createObjectStore('assetMetadata', { keyPath: 'url' });
        d.createObjectStore('downloadPackages', { keyPath: 'packageId' });
        const e = d.createObjectStore('learningEvents', { keyPath: 'eventId' });
        e.createIndex('entityId', 'entityId');
        e.createIndex('timestamp', 'timestamp');
        const s = d.createObjectStore('learningState', { keyPath: 'key' });
        s.createIndex('entityId', 'entityId');
        s.createIndex('dueAt', 'dueAt');
      },
    });
    await old.put('favorites', { id: 'landmark:bund', addedAt: 1, updatedAt: 1, pinned: true });
    await old.put('progress', { v: 1, id: 'travel', order: ['W0003', 'W0001'], stamps: ['W0002'], cultureShown: 2, discovery: 3 });
    return old;
  };
  it('gains the journey and loses nothing', async () => {
    (await v1()).close();
    db = (await getDb())!;
    expect(db.version).toBe(2);
    expect(await db.get('favorites', 'landmark:bund')).toMatchObject({ pinned: true });
    expect(await db.get('progress', 'travel')).toMatchObject({ stamps: ['W0002'], order: ['W0003', 'W0001'] });
    expect((await adoptTrip(trip())).kept).toBe('kept');
    expect((await reopen()).plan!.days).toHaveLength(10);
  });
  it('waits for a window that still uses it, then goes on', async () => {
    const old = await v1();
    const opening = getDb();
    await vi.waitFor(() => expect(isWaitingForWindow()).toBe(true));
    old.close();
    expect((await opening)!.version).toBe(2);
    expect(isWaitingForWindow()).toBe(false);
  });
  it('keeps working in a window that is itself the older one', async () => {
    await closeDb();
    const later = await openDB(DB_NAME, 3);
    later.close();
    db = (await getDb())!;
    expect(db.version).toBe(3);
    expect((await toggleVisit('W0003-poi-01')).kept).toBe('kept');
  });
});

describe('the trip on this device', () => {
  it('starts from nothing with a hotel alone', async () => {
    const r = await editPlan((p) => T.putStay(p, { cityId: 'W0003', start: '2031-05-07', end: '2031-05-09', title: 'Hotel Exemplo', zh: '示例酒店', address: null, status: 'review' }));
    expect(r).toMatchObject({ kept: 'kept', changed: true });
    const { plan } = await reopen();
    expect(plan).toMatchObject({ days: [], stays: [{ title: 'Hotel Exemplo', status: 'review' }] });
  });
  it('is still there after closing, with visits and marks', async () => {
    await adoptTrip(trip());
    await toggleVisit('W0003-poi-01');
    await savePin(pin(HOTEL));
    const back = await reopen();
    expect(back.plan!.days).toEqual(trip().days);
    expect(back.visits.map((v) => v.poiId)).toEqual(['W0003-poi-01']);
    expect(back.pins).toEqual([pin(HOTEL)]);
    await toggleVisit('W0003-poi-01');
    expect((await reopen()).visits).toEqual([]);
  });
  it('keeps one mark per base, and drops it with the base', async () => {
    await adoptTrip(trip());
    await savePin(pin(HOTEL));
    await savePin(pin(HOTEL, { lat: 11 }));
    await savePin(pin('city:W0003'));
    expect((await readJournal()).pins.map((p) => [p.id, p.lat])).toEqual([[HOTEL, 11], ['city:W0003', 10]]);
    const gone = await editPlan((p) => T.dropStay(p, 'W0008.2031-05-05'));
    expect((await reopen()).pins.map((p) => p.id)).toEqual(['city:W0003']);
    expect(await gone.undo()).toBe(true);
    expect((await reopen()).pins).toHaveLength(2);
    await dropPin(HOTEL);
    expect((await reopen()).pins).toHaveLength(1);
  });
  it('visiting a place stamps nothing and moves nothing', async () => {
    await setProgress({ ...EMPTY, order: ['W0003', 'W0001'], stamps: ['W0002'] });
    await adoptTrip(trip());
    await toggleVisit('W0003-poi-01');
    expect(currentProgress()).toMatchObject({ order: ['W0003', 'W0001'], stamps: ['W0002'] });
    expect((await readJournal()).plan!.days).toEqual(trip().days);
  });
  it('a second file takes the place of the first, and what was visited stays', async () => {
    await adoptTrip(trip());
    await toggleVisit('W0003-poi-01');
    await savePin(pin(HOTEL));
    const first = (await readJournal()).plan!;
    const other = trip();
    other.days = other.days.slice(0, 2);
    other.stays = other.stays.slice(0, 1);
    const r = await adoptTrip(other);
    const now = await reopen();
    expect(now.plan).toMatchObject({ createdAt: first.createdAt, days: other.days, stays: other.stays });
    expect(now.visits).toHaveLength(1);
    expect(now.pins).toEqual([]);
    await r.undo();
    expect((await reopen()).plan!.days).toHaveLength(10);
  });
  it('writes all of a change or none of it', async () => {
    await adoptTrip(trip());
    await toggleVisit('W0003-poi-01');
    const before = await reopen();
    // The disk takes the plan and refuses the visits that come right after it, in the same change.
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...a: [unknown, IDBValidKey?]) {
      if (this.name === 'journeyVisits') throw new DOMException('full', 'QuotaExceededError');
      return put.apply(this, a);
    });
    const r = await adoptTrip({ days: trip().days.slice(0, 1), stays: [] }, { visits: [{ planId: 'main', poiId: 'W0003-poi-02', at: 9 }] });
    expect(r).toMatchObject({ kept: 'failed', changed: false });
    expect(await r.undo()).toBe(false);
    vi.restoreAllMocks();
    // Neither the page nor the disk moved.
    expect(await readJournal()).toEqual(before);
    expect(await reopen()).toEqual(before);
  });
  it('does not lose a change made at the same moment as another', async () => {
    await adoptTrip(trip());
    await Promise.all([toggleVisit('W0003-poi-01'), toggleVisit('W0003-poi-02'), editPlan((p) => T.setNote(p, '2031-05-04', 'a')), editPlan((p) => T.setNote(p, '2031-05-06', 'b'))]);
    const now = await reopen();
    expect(now.visits).toHaveLength(2);
    expect(now.plan!.days.filter((d) => ['a', 'b'].includes(d.note ?? ''))).toHaveLength(2);
  });
  it('an old "undo" does not run over a newer change', async () => {
    await adoptTrip(trip());
    const first = await editPlan((p) => T.freeDay(p, '2031-05-02'));
    await editPlan((p) => T.setNote(p, '2031-05-04', 'mais nova'));
    expect(await first.undo()).toBe(false);
    expect((await readJournal()).plan!.days[2]!.note).toBe('mais nova');
  });
  it('erases calendar, hotels, visits and marks, and leaves stamps and favourites', async () => {
    await setProgress({ ...EMPTY, stamps: ['W0003'] });
    await favorites.put({ id: 'poi:W0003-poi-13', addedAt: 1, updatedAt: 1, pinned: false });
    await adoptTrip(trip());
    await toggleVisit('W0003-poi-01');
    await savePin(pin(HOTEL));
    const r = await eraseTrip();
    expect(r.kept).toBe('kept');
    for (const s of ['journeyPlans', 'journeyVisits', 'journeyPins'] as const) expect(await db.getAll(s)).toEqual([]);
    expect(currentProgress().stamps).toEqual(['W0003']);
    expect(await db.get('favorites', 'poi:W0003-poi-13')).toBeTruthy();
    expect(await r.undo()).toBe(true);
    expect((await reopen()).pins).toHaveLength(1);
  });
  it('works without storage, and says that it will not last', async () => {
    await closeDb();
    vi.stubGlobal('indexedDB', undefined);
    all.forEach((c) => c.forget());
    expect((await adoptTrip(trip())).kept).toBe('memory');
    expect((await toggleVisit('W0003-poi-01')).kept).toBe('memory');
    expect((await readJournal()).plan!.days).toHaveLength(10);
    vi.unstubAllGlobals();
  });
});

describe('what leaves the device', () => {
  it('nothing of the trip is in the general backup', async () => {
    await adoptTrip(trip());
    await toggleVisit('W0003-poi-01');
    await savePin(pin(HOTEL, { lat: 12.345678 }));
    await favorites.put({ id: 'poi:W0003-poi-13', addedAt: 1, updatedAt: 1, pinned: false });
    const { text } = await exportBackup();
    expect(text).toContain('poi:W0003-poi-13');
    expect(text).not.toMatch(/2031-05|示例|Exemplo|12\.345678|W0003-poi-01|journey(Plans|Visits|Pins)/);
    expect(Object.keys(await currentData())).not.toContain('journeyPlans');
  });
  it('a backup from before the journey still comes in, and leaves the trip alone', async () => {
    await adoptTrip(trip());
    const old = readBackup(JSON.stringify({ format: 'meihua-backup', version: 1, createdAt: '2030-01-01T00:00:00Z', data: { favorites: [{ id: 'city:W0001', addedAt: 1, updatedAt: 1, pinned: false }], progress: { v: 1, order: null, stamps: ['W0001'], cultureShown: 1, discovery: 0 } } }));
    expect(old.ok).toBe(true);
    if (!old.ok) return;
    expect(await importBackup(old.backup, 'replace')).toBe(true);
    expect(currentProgress().stamps).toEqual(['W0001']);
    expect((await reopen()).plan!.days).toHaveLength(10);
  });
  it('the private file carries everything to another device', async () => {
    await adoptTrip(trip());
    await toggleVisit('W0003-poi-01');
    await savePin(pin(HOTEL));
    const before = await readJournal();
    const { text } = writePrivate(before);
    await eraseTrip();
    const r = readPrivate(text, guide);
    if (!r.ok) throw new Error(r.problem);
    await adoptTrip(r.trip, r);
    const after = await reopen();
    expect(after.plan!.days).toEqual(before.plan!.days);
    expect(after.plan!.stays).toEqual(before.plan!.stays);
    expect([after.visits, after.pins]).toEqual([before.visits, before.pins]);
  });
});
