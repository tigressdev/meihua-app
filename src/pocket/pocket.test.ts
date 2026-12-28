import 'fake-indexeddb/auto';
import { deleteDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Content } from '../content/store';
import { bookmarks, favorites, recentEntries, travelPocket } from '../persistence/collection';
import { placeNames } from '../journeyGuide/names';
import { closeDb, DB_NAME } from '../persistence/db';
import { realStore } from '../test/content';
import { cardPieces, hangs, layoutCard, splitInto } from '../components/cardLines';
import { addFavorite, addToPocket, moveInPocket, noteBookmark, noteRecent, pocketRows, removeFavorite, removeFromPocket, setPinned } from './saved';
import { arrange, canShow, GROUPS, groupsOfEntry, parseSaved, savedIdOf, viewOf } from './items';

let c: Content;
const stores = [favorites, travelPocket, recentEntries, bookmarks];

beforeEach(async () => {
  c ??= await realStore().loadAll();
  await closeDb();
  await deleteDB(DB_NAME);
  stores.forEach((s) => s.forget());
});

describe('saved things are references', () => {
  it('names every kind from the content itself', () => {
    const seen = (id: string) => {
      const v = viewOf(c, id);
      return v && [v.zh, v.to, v.groups.join()];
    };
    expect(seen('entry:W0304')).toEqual(['出口', '/e/W0304', 'transport,travel']);
    expect(seen('entry:C0043')).toEqual(['海', '/e/C0043', 'characters']);
    expect(seen('city:W0001')).toEqual(['北京', '/journey/W0001', 'places,travel']);
    expect(seen('landmark:forbidden')?.[1]).toBe('/journey/W0001#hl-forbidden');
    expect(seen('scene:scene-hotel')).toEqual(['酒店', '/travel/scene-hotel', 'travel,hotel']);
    expect(seen('article:north-south')?.[1]).toBe('/culture/history/north-south');
    expect(seen('song:v03')).toEqual(['一剪梅', '/song?verse=v03', 'music']);
    const d = c.dialogues[0]!;
    expect(seen(`dialogue:${d.id}`)?.[1]).toBe(`/travel/${d.sceneId}#${d.id}`);
  });
  it('names a place of the guide once its names have arrived, in three languages', () => {
    expect(parseSaved('poi:W0003-poi-13')).toEqual({ kind: 'poi', ref: 'W0003-poi-13' });
    expect(viewOf(c, 'poi:W0003-poi-13')).toBeNull();
    const v = viewOf({ ...c, places: placeNames }, 'poi:W0003-poi-13')!;
    expect([v.zh, v.to, v.groups.join(), v.text.en, v.entry]).toEqual([placeNames.get('W0003-poi-13')!.zh, '/journey/W0003?poi=W0003-poi-13', 'places,travel', 'Shanghai Tower · Top of Shanghai', undefined]);
    expect(v.text['pt-BR']).toBe(placeNames.get('W0003-poi-13')!.pt);
    expect(placeNames.size).toBe(61);
    expect(viewOf({ ...c, places: placeNames }, 'poi:W0003-poi-99')).toBeNull();
  });
  it('drops what the content does not have, and waits for what has not loaded', () => {
    for (const id of ['entry:W9999', 'city:W0304', 'landmark:none', 'song:x', 'nonsense', 'entry:', ':W0001', 'other:W0001']) expect(viewOf(c, id), id).toBeNull();
    expect(viewOf({ entries: c.entries, cityIds: c.cityIds }, 'article:north-south')).toBeNull();
    expect(parseSaved('landmark:a:b')).toEqual({ kind: 'landmark', ref: 'a:b' });
  });
  it('knows a city by one name only', () => {
    expect(savedIdOf(c, c.entries.get('W0001')!)).toBe('city:W0001');
    expect(savedIdOf(c, c.entries.get('W0304')!)).toBe('entry:W0304');
  });
  it('gives every travel phrase a group', () => {
    const without = [...c.sceneExt.values()].flatMap((x) => x.groups.flatMap((g) => g.expressionIds)).filter((id) => !groupsOfEntry(c.entries.get(id)!).some((g) => GROUPS.includes(g)));
    expect([...new Set(without)].map((id) => `${id} ${c.entries.get(id)!.topic}`)).toEqual([]);
  });
});

describe('what may be held up to somebody', () => {
  it('never a staff answer, a personal sample or a medical claim', () => {
    const staff = c.dialogues.flatMap((d) => d.turns.filter((t) => t.role === 'staff').map((t) => t.ref));
    expect(staff.length).toBeGreaterThan(0);
    for (const id of c.staffOnly) expect(canShow(c.entries.get(id)), id).toBe(false);
    for (const id of ['E0012', 'E0197', 'E0150']) {
      expect(canShow(c.entries.get(id)), id).toBe(false);
      expect(viewOf(c, `entry:${id}`), id).toBeNull();
    }
    expect(canShow(c.entries.get('E0087'))).toBe(true);
    expect(canShow(c.entries.get('C0043'))).toBe(false);
    expect(canShow(undefined)).toBe(false);
  });
  it('shows every phrase whole, words unbroken, as large as a phone allows', () => {
    for (const e of c.expressions) {
      const zh = e.text['zh-CN'];
      for (const [w, h] of [[280, 330], [350, 560], [700, 220]] as const) {
        const { lines, fontSize } = layoutCard(zh, w, h);
        expect(lines.join(''), e.id).toBe(zh);
        expect(lines.some((l) => /^[。，？！、：；]/.test(l)), `${e.id} ${lines.join('|')}`).toBe(false);
        expect(fontSize, `${e.id} at ${w}x${h}`).toBeGreaterThanOrEqual(40);
        if (h >= 330) expect(Math.max(...lines.map((l) => [...l].length - (hangs(l) ? 0.5 : 0))) * fontSize, `${e.id} at ${w}x${h}`).toBeLessThanOrEqual(w);
      }
    }
  });
  it('balances lines without cutting a word', () => {
    expect(splitInto(['我', '想', '办理', '入住。'], 2)).toEqual(['我想办理', '入住。']);
    expect(splitInto(['我想', '办理', '入', '住。'], 3)).toEqual(['我想', '办理', '入住。']);
    expect(splitInto(['出口'], 3)).toEqual(['出口']);
    // The splitter belongs to the browser: only the use made of it is checked.
    const pieces = cardPieces('我想办理入住。');
    expect(pieces.join('')).toBe('我想办理入住。');
    expect(pieces).toContain('办理');
    expect(pieces.at(-1)).toMatch(/。$/);
  });
});

describe('favourites and pocket', () => {
  it('saves, survives closing the app, removes and undoes', async () => {
    addFavorite('entry:W0304', 10);
    addFavorite('city:W0001', 20);
    setPinned(favorites.get('entry:W0304')!, true);
    const undo = removeFavorite('city:W0001');
    expect(favorites.get('city:W0001')).toBeUndefined();
    undo();
    expect(favorites.get('city:W0001')).toMatchObject({ addedAt: 20 });
    undo();
    await new Promise((r) => setTimeout(r, 30));
    await closeDb();
    favorites.forget();
    await favorites.load();
    expect([...favorites.snapshot.keys()].sort()).toEqual(['city:W0001', 'entry:W0304']);
    expect(favorites.get('entry:W0304')!.pinned).toBe(true);
  });
  it('orders pinned first, then by date or by name', () => {
    const row = (id: string, addedAt: number, pinned = false) => ({ view: viewOf(c, id)!, addedAt, pinned });
    const rows = [row('entry:W0304', 1), row('city:W0002', 3), row('entry:W0305', 2, true)];
    const order = (o: 'recent' | 'name') => arrange(rows, o, (v) => v.text['pt-BR'], 'pt-BR').map((r) => r.view.id);
    expect(order('recent')).toEqual(['entry:W0305', 'city:W0002', 'entry:W0304']);
    expect(order('name')).toEqual(['entry:W0305', 'city:W0002', 'entry:W0304']);
    expect(arrange([row('entry:W0304', 1), row('entry:W0305', 2)], 'name', (v) => v.text['pt-BR'], 'pt-BR').map((r) => r.view.zh)).toEqual(['入口', '出口']);
  });
  it('keeps the pocket in the reader’s order', () => {
    const ids = () => pocketRows().map((r) => r.id);
    ['entry:E0087', 'entry:E0108', 'entry:E0142'].forEach((id, i) => addToPocket(id, i));
    addToPocket('entry:E0087', 99);
    expect(ids()).toEqual(['entry:E0087', 'entry:E0108', 'entry:E0142']);
    moveInPocket('entry:E0142', -1);
    moveInPocket('entry:E0142', -1);
    moveInPocket('entry:E0142', -1);
    expect(ids()).toEqual(['entry:E0142', 'entry:E0087', 'entry:E0108']);
    const undo = removeFromPocket('entry:E0087');
    expect(ids()).toEqual(['entry:E0142', 'entry:E0108']);
    undo();
    expect(ids()).toEqual(['entry:E0142', 'entry:E0087', 'entry:E0108']);
  });
  it('moves cards that ended up with the same position after a merge', () => {
    void travelPocket.put({ id: 'a', addedAt: 1, updatedAt: 1, position: 1 }, { id: 'b', addedAt: 2, updatedAt: 1, position: 1 });
    moveInPocket('b', -1);
    expect(pocketRows().map((r) => r.id)).toEqual(['b', 'a']);
  });
});

describe('recently seen', () => {
  it('keeps the last forty, newest first, once each', async () => {
    for (let i = 1; i <= 45; i++) await noteRecent(`entry:W${String(i).padStart(4, '0')}`, i);
    await noteRecent('entry:W0010', 100);
    const rows = [...recentEntries.snapshot.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    expect(rows).toHaveLength(40);
    expect(rows[0]!.id).toBe('entry:W0010');
    expect(new Set(rows.map((r) => r.id)).size).toBe(40);
  });
  it('remembers one place per area', () => {
    noteBookmark('culture', 'article:north-south', '/culture/history/north-south', 1);
    noteBookmark('culture', 'article:other', '/culture/history/other', 2);
    expect(bookmarks.snapshot.size).toBe(1);
    expect(bookmarks.get('culture')!.ref).toBe('article:other');
  });
});
