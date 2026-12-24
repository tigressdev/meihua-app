import { getDb, seal, tryWrite, type Db } from '../../persistence/db';
import { learningState, sessions } from '../../persistence/collection';
import { exposure } from '../evidence';
import { schedule, stateKey } from '../scheduler';
import type { EvidenceEvent, ExposureEvent, LearningEvent, SavedSession, SourceContext } from '../types';

const keepEvent = async (db: Db, e: LearningEvent) => {
  const tx = db.transaction('learningEvents', 'readwrite');
  await Promise.all([tx.store.put(e), seal(tx)]);
};

/**
 * Where learning is written down. Events are the record; the state of each skill follows from them and can
 * always be rebuilt (scheduler.rebuild). Without IndexedDB everything still works until the tab is closed.
 */
export async function recordEvidence(e: EvidenceEvent): Promise<void> {
  await learningState.load();
  const next = schedule(learningState.get(stateKey(e.entityId, e.skill)), e);
  if (!first.has(e.entityId)) first.set(e.entityId, e.timestamp);
  await Promise.all([learningState.put(next), tryWrite((db) => keepEvent(db, e))]);
}

const day = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};

let seen = new Map<string, number>();
/** Entry → its first answer ever. */
let first = new Map<string, number>();
let loaded: Promise<void> | null = null;

/** Reads what was opened and first answered, once per visit. */
export function loadHistory(): Promise<void> {
  return (loaded ??= (async () => {
    const db = await getDb();
    if (!db) return;
    try {
      for (let c = await db.transaction('learningEvents').store.openCursor(); c; c = await c.continue()) note(c.value);
    } catch {
      /* unreadable history: start from what this visit adds */
    }
  })());
}
function note(e: LearningEvent) {
  if (e.kind === 'exposure') seen.set(e.entityId, Math.max(seen.get(e.entityId) ?? 0, e.timestamp));
  else first.set(e.entityId, Math.min(first.get(e.entityId) ?? Infinity, e.timestamp));
}
export const exposures = (): ReadonlyMap<string, number> => seen;
export const firstAnswerAt = (entityId: string): number | null => first.get(entityId) ?? null;

/**
 * An entry was opened or heard. One line a day for each is enough, so the id is made of the day: writing it
 * twice changes nothing. It never touches a skill.
 */
export async function recordExposure(entityId: string, what: ExposureEvent['what'], sourceContext?: SourceContext, now = Date.now()): Promise<void> {
  if (!/^[CWE]\d{4}$/.test(entityId)) return;
  const e: ExposureEvent = { ...exposure({ entityId, what, timestamp: now, ...(sourceContext ? { sourceContext } : {}) }), eventId: `seen-${entityId}-${what}-${day(now)}` };
  note(e);
  await tryWrite(async (db) => {
    if (!(await db.getKey('learningEvents', e.eventId))) await keepEvent(db, e);
  });
}

const PLACES: Partial<Record<string, SourceContext['type']>> = { song: 'song', city: 'city', scene: 'scene', culture: 'article', practice: 'review' };
/** The "back to …" token of a page, as the context of what is opened there. */
export function contextOf(ret: string | null): SourceContext | undefined {
  const [kind = '', id = ''] = (ret ?? '').split(':');
  const type = PLACES[kind];
  return type && id ? { type, id } : undefined;
}

/** Saved after every step. Finished sessions are kept for a while, unfinished ones until they are ended. */
export const KEEP_FINISHED = 20;
export async function saveSession(s: SavedSession): Promise<void> {
  await sessions.load();
  await sessions.put(s);
  const old = [...sessions.snapshot.values()].filter((x) => x.finishedAt !== null).sort((a, b) => b.updatedAt - a.updatedAt);
  if (old.length > KEEP_FINISHED) await sessions.remove(...old.slice(KEEP_FINISHED).map((x) => x.id));
}

/** After a restored backup, or in tests: read again. */
export function forgetHistory() {
  seen = new Map();
  first = new Map();
  loaded = null;
}
