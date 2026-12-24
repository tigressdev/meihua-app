import type { SavedItem } from '../persistence/db';
import { bookmarks, favorites, recentEntries, travelPocket } from '../persistence/collection';

/** Favourites, the pocket and what was seen lately. Every removal can be undone with the row it returns. */

export function addFavorite(id: string, now = Date.now()) {
  void favorites.put({ id, addedAt: favorites.get(id)?.addedAt ?? now, updatedAt: now, pinned: favorites.get(id)?.pinned ?? false });
}
export function removeFavorite(id: string): () => void {
  const row = favorites.get(id);
  void favorites.remove(id);
  return () => {
    if (row && !favorites.get(id)) void favorites.put({ ...row, updatedAt: Date.now() });
  };
}
export function setPinned(row: SavedItem, pinned: boolean) {
  void favorites.put({ ...row, pinned, updatedAt: Date.now() });
}

/** Cards of the pocket in the reader's order. */
export const pocketRows = (rows = travelPocket.snapshot) => [...rows.values()].sort((a, b) => a.position - b.position || a.addedAt - b.addedAt);

export function addToPocket(id: string, now = Date.now()) {
  if (travelPocket.get(id)) return;
  const last = pocketRows().at(-1);
  void travelPocket.put({ id, addedAt: now, updatedAt: now, position: (last?.position ?? 0) + 1 });
}
export function removeFromPocket(id: string): () => void {
  const row = travelPocket.get(id);
  void travelPocket.remove(id);
  return () => {
    if (row && !travelPocket.get(id)) void travelPocket.put({ ...row, updatedAt: Date.now() });
  };
}
/** One step up or down among the ids on screen. */
export function moveInPocket(id: string, delta: -1 | 1, shown: string[] = pocketRows().map((r) => r.id)) {
  const i = shown.indexOf(id);
  const a = travelPocket.get(id);
  const b = travelPocket.get(shown[i + delta] ?? '');
  if (i < 0 || !a || !b) return;
  const now = Date.now();
  // Equal positions (two copies joined from a backup) would not swap: spread them first.
  const [pa, pb] = a.position === b.position ? [a.position, a.position + delta * 0.5] : [a.position, b.position];
  void travelPocket.put({ ...a, position: pb, updatedAt: now }, { ...b, position: pa, updatedAt: now });
}

const RECENT_LIMIT = 40;
/** Opening an entry is remembered as "seen", which says nothing about knowing it. */
export async function noteRecent(id: string, now = Date.now()) {
  await recentEntries.load();
  const old = [...recentEntries.snapshot.values()].filter((r) => r.id !== id).sort((a, b) => b.updatedAt - a.updatedAt);
  await recentEntries.put({ id, updatedAt: now });
  const extra = old.slice(RECENT_LIMIT - 1).map((r) => r.id);
  if (extra.length) await recentEntries.remove(...extra);
}

/** Where the reader was last in an area: the article, the city, the situation. */
export function noteBookmark(area: 'culture' | 'journey' | 'travel', ref: string, path: string, now = Date.now()) {
  void bookmarks.put({ id: area, ref, path, updatedAt: now });
}
