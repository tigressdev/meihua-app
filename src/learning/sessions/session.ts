import { evidence, isIndependent, newEventId } from '../evidence';
import type { Question } from '../generators';
import { isIntro, QUICK, type PlanRequest } from '../planner';
import { SCHEDULE } from '../scheduler';
import type { EvidenceEvent, SavedSession, SkillState, SourceContext } from '../types';

/** The same question comes back at most this many times in one session. */
const MAX_ATTEMPTS = 3;

export function newSession(plan: PlanRequest, queue: string[], now: number): SavedSession {
  return {
    id: newEventId(now),
    createdAt: now,
    updatedAt: now,
    finishedAt: null,
    plan: { mode: plan.mode, size: plan.size, seed: plan.seed, ...(plan.id ? { id: plan.id } : {}) },
    queue,
    position: 0,
    answers: [],
    activeMs: 0,
  };
}

export const currentKey = (s: SavedSession): string | null => (s.finishedAt === null ? (s.queue[s.position] ?? null) : null);
export const attemptOf = (s: SavedSession, key: string) => s.answers.filter((a) => a.key === key).length + 1;
/** Each return of a question has its answers in another order. */
export const seedOf = (s: SavedSession, key: string) => `${s.plan.seed}|${attemptOf(s, key)}`;

/** Questions only: meeting a new word is not a step to count. */
export function progressOf(s: SavedSession): { done: number; total: number } {
  const questions = (list: string[]) => list.filter((k) => !isIntro(k)).length;
  return { done: questions(s.queue.slice(0, s.position)), total: questions(s.queue) };
}

const SOURCES: Partial<Record<string, SourceContext['type']>> = { city: 'city', scene: 'scene', radical: 'radical', song: 'song', favorites: 'favorites', entry: 'entry' };

export interface Given {
  right: boolean;
  hintUsed: boolean;
  revealed: boolean;
  responseTimeMs: number;
}

/**
 * Takes an answer: the event to keep and the session after it. A mistake brings the same question back after
 * a few others; when nothing would stand in between, it is left for the next session instead.
 */
export function giveAnswer(s: SavedSession, q: Question, given: Given, now: number): { session: SavedSession; event: EvidenceEvent } {
  const attempt = attemptOf(s, q.key);
  const event = evidence({
    entityId: q.entityId,
    skill: q.skill,
    exerciseType: q.type,
    timestamp: now,
    correct: given.right && !given.revealed,
    attempt,
    responseTimeMs: Math.max(0, Math.round(given.responseTimeMs)),
    hintUsed: given.hintUsed,
    revealed: given.revealed,
    sessionId: s.id,
    sourceContext: { type: SOURCES[s.plan.mode] ?? 'review', id: s.plan.id ?? s.plan.mode },
  });
  const queue = [...s.queue];
  const after = s.position + 1;
  if (!event.correct && attempt < MAX_ATTEMPTS && queue.slice(after).some((k) => !isIntro(k))) {
    let at = after;
    for (let between = 0; at < queue.length && between < SCHEDULE.retryAfterItems; at++) if (!isIntro(queue[at]!)) between++;
    queue.splice(at, 0, q.key);
  }
  return {
    event,
    session: {
      ...s,
      queue,
      updatedAt: now,
      activeMs: (s.activeMs ?? 0) + Math.min(120_000, Math.max(0, given.responseTimeMs)),
      answers: [...s.answers, { key: q.key, entityId: q.entityId, skill: q.skill, correct: event.correct, independent: isIndependent(event) }],
    },
  };
}

/** On to the next item; closes the session after the last one, or when five minutes are over. */
export function goOn(s: SavedSession, now: number): SavedSession {
  const position = s.position + 1;
  const timeUp = s.plan.mode === 'quick' && (s.activeMs ?? 0) >= QUICK.minutes * 60_000;
  return { ...s, position, updatedAt: now, finishedAt: position >= s.queue.length || timeUp ? now : null };
}

/** Stops early, keeping everything answered so far. */
export const finish = (s: SavedSession, now: number): SavedSession => ({ ...s, updatedAt: now, finishedAt: s.finishedAt ?? now });

export interface Summary {
  /** Entries asked about. */
  practised: string[];
  answers: number;
  independent: number;
  /** Entries with a mistake or a helped answer, in the order they came. */
  toReview: string[];
  /** Entries whose very first answer was given in this session. */
  discovered: string[];
  /** The next moment one of these entries is planned for. */
  nextReviewAt: number | null;
}

export function summarise(s: SavedSession, states: ReadonlyMap<string, SkillState>, firstAnswerAt: (entityId: string) => number | null): Summary {
  const practised = [...new Set(s.answers.map((a) => a.entityId))];
  const due = practised.flatMap((id) => [...states.values()].filter((x) => x.entityId === id && x.dueAt !== null).map((x) => x.dueAt!));
  return {
    practised,
    answers: s.answers.length,
    independent: s.answers.filter((a) => a.independent).length,
    toReview: practised.filter((id) => s.answers.some((a) => a.entityId === id && !a.independent)),
    discovered: practised.filter((id) => (firstAnswerAt(id) ?? 0) >= s.createdAt),
    nextReviewAt: due.length ? Math.min(...due) : null,
  };
}
