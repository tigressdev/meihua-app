import { isDue, SCHEDULE, type Schedule } from './scheduler';
import type { Mastery, SkillState } from './types';

/** Where one skill of one entry stands. Opening or hearing something only ever gives EXPOSED. */
export function masteryOf(s: SkillState | undefined, exposed: boolean, now: number, cfg: Schedule = SCHEDULE): Mastery {
  if (!s || s.attempts === 0) return exposed ? 'EXPOSED' : 'UNSEEN';
  if (s.streak === 0) return 'LEARNING';
  if (isDue(s, now, cfg)) return 'REVIEW_DUE';
  return s.streak >= cfg.stableStreak ? 'STABLE' : 'REINFORCING';
}

/** One word for the whole entry: whatever most needs attention. Stable only when every practised skill is. */
export function entryMastery(states: SkillState[], exposed: boolean, now: number, cfg: Schedule = SCHEDULE): Mastery {
  const each = states.map((s) => masteryOf(s, exposed, now, cfg));
  for (const m of ['LEARNING', 'REVIEW_DUE', 'REINFORCING', 'STABLE'] as const) if (each.includes(m)) return m;
  return exposed ? 'EXPOSED' : 'UNSEEN';
}
