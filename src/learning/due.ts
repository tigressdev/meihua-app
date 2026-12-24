import { DAY, isDue, SCHEDULE, type Schedule } from './scheduler';
import type { SkillState } from './types';

const RECENT_MISTAKE = 14 * DAY;

/** Skills waiting for review, the most urgent first: recent mistakes, then the longest overdue. */
export function dueNow(states: Iterable<SkillState>, now: number, cfg: Schedule = SCHEDULE): SkillState[] {
  const wrong = (s: SkillState) => s.lastWrongAt !== null && (s.lastCorrectAt === null || s.lastWrongAt >= s.lastCorrectAt);
  return [...states].filter((s) => isDue(s, now, cfg)).sort((a, b) => Number(wrong(b)) - Number(wrong(a)) || (a.dueAt ?? 0) - (b.dueAt ?? 0) || a.key.localeCompare(b.key));
}

/** Skills with a mistake in the last two weeks that have not been put right on a later day. */
export function recentMistakes(states: Iterable<SkillState>, now: number): SkillState[] {
  return [...states].filter((s) => s.lastWrongAt !== null && now - s.lastWrongAt <= RECENT_MISTAKE && s.streak < 2).sort((a, b) => b.lastWrongAt! - a.lastWrongAt! || a.key.localeCompare(b.key));
}
