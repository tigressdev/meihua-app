import { isIndependent } from './evidence';
import type { EvidenceEvent, LearningEvent, SkillState } from './types';

export const DAY = 86_400_000;

/** The whole algorithm in numbers. A starting point to adjust with use, not a calibrated model of memory. */
export const SCHEDULE = {
  /** Days until the next review after the 1st, 2nd, 3rd… independent correct answer; the last one repeats. */
  intervalsDays: [1, 3, 7, 14, 30, 60],
  /** Correct, but with a hint, after seeing the answer, or on a second try: look at it again tomorrow. */
  helpedDays: 1,
  /** Two answers closer than this are one study moment: the second is practice, not proof of remembering. */
  minGapHours: 8,
  /** After a mistake the question comes back after this many other questions of the same session. */
  retryAfterItems: 3,
  /** Independent answers in a row from which an item counts as stable. */
  stableStreak: 4,
} as const;
export type Schedule = { [K in keyof typeof SCHEDULE]: K extends 'intervalsDays' ? readonly number[] : number };

/** Midnight at the end of the reader's day, wherever the phone is now. */
export function endOfDay(now: number): number {
  const d = new Date(now);
  d.setHours(24, 0, 0, 0);
  return d.getTime();
}

export const stateKey = (entityId: string, skill: string) => `${entityId}|${skill}`;

/**
 * Is it time to review? Whatever falls due later today is ready from the morning on, and an item whose last
 * answer was a mistake is always ready. Two answers in one sitting never count as two reviews.
 */
export function isDue(s: SkillState, now: number, cfg: Schedule = SCHEDULE): boolean {
  if (s.attempts === 0) return false;
  if (s.dueAt === null) return true;
  if (s.dueAt <= now) return true;
  return s.dueAt <= endOfDay(now) && now - s.lastSeenAt >= cfg.minGapHours * 3_600_000;
}

const fresh = (e: EvidenceEvent): SkillState => ({
  key: stateKey(e.entityId, e.skill),
  entityId: e.entityId,
  skill: e.skill,
  attempts: 0,
  correct: 0,
  wrong: 0,
  streak: 0,
  hints: 0,
  lastSeenAt: e.timestamp,
  lastCorrectAt: null,
  lastWrongAt: null,
  dueAt: null,
  updatedAt: e.timestamp,
});

/**
 * One answer in, the new state out. Pure: the same events in the same order always give the same plan.
 *
 * - Mistake: back to the start; ready again at once (the session brings it back after a few items).
 * - Correct on its own and in time: one step further along the intervals.
 * - Correct on its own but ahead of time: noted as practice; the plan does not move.
 * - Correct with help: the step stays; it comes back tomorrow, or earlier if it was already planned earlier.
 */
export function schedule(prev: SkillState | undefined, e: EvidenceEvent, cfg: Schedule = SCHEDULE): SkillState {
  const s = prev ?? fresh(e);
  const next: SkillState = {
    ...s,
    attempts: s.attempts + 1,
    correct: s.correct + (e.correct ? 1 : 0),
    wrong: s.wrong + (e.correct ? 0 : 1),
    hints: s.hints + (e.hintUsed ? 1 : 0),
    lastSeenAt: Math.max(s.lastSeenAt, e.timestamp),
    lastCorrectAt: e.correct ? e.timestamp : s.lastCorrectAt,
    lastWrongAt: e.correct ? s.lastWrongAt : e.timestamp,
    ...(e.sourceContext ? { lastContext: e.sourceContext } : {}),
    updatedAt: e.timestamp,
  };
  if (!e.correct) return { ...next, streak: 0, dueAt: e.timestamp };
  if (!isIndependent(e)) {
    const tomorrow = e.timestamp + cfg.helpedDays * DAY;
    return { ...next, dueAt: s.dueAt !== null && s.dueAt > e.timestamp ? Math.min(s.dueAt, tomorrow) : tomorrow };
  }
  // Right after a mistake in the same sitting the answer is still fresh in the eye, not in memory.
  const sameSitting = s.attempts > 0 && e.timestamp - s.lastSeenAt < cfg.minGapHours * 3_600_000;
  if (sameSitting && s.streak === 0) return { ...next, dueAt: e.timestamp + cfg.helpedDays * DAY };
  if (s.attempts > 0 && !isDue(s, e.timestamp, cfg)) return next;
  const streak = s.streak + 1;
  const days = cfg.intervalsDays[Math.min(streak, cfg.intervalsDays.length) - 1]!;
  return { ...next, streak, dueAt: e.timestamp + days * DAY };
}

/** Rebuilds every state from the events, e.g. after joining two backups. Order of arrival does not matter. */
export function rebuild(events: Iterable<LearningEvent>, cfg: Schedule = SCHEDULE): Map<string, SkillState> {
  const evidence = [...events].filter((e): e is EvidenceEvent => e.kind === 'evidence');
  evidence.sort((a, b) => a.timestamp - b.timestamp || (a.eventId < b.eventId ? -1 : a.eventId > b.eventId ? 1 : 0));
  const out = new Map<string, SkillState>();
  for (const e of evidence) {
    const key = stateKey(e.entityId, e.skill);
    out.set(key, schedule(out.get(key), e, cfg));
  }
  return out;
}
