import { isQuestion, make, SKILL_OF, type PracticeContext, type Reason } from './generators';
import { keyOf } from './generators/question';
import { EXERCISE_TYPES, type ExerciseType, type Skill } from './types';

/** The order in which an entry is met: see it, find it, hear it, read it aloud, take it apart, use it, tell its tones. */
export const INTRODUCTION: readonly ExerciseType[] = ['recognition', 'reverse', 'listening', 'reading', 'commonCharacter', 'radical', 'assembly', 'signs', 'song', 'tones'];
export const TYPES_FOR = (skill: Skill): ExerciseType[] => INTRODUCTION.filter((t) => SKILL_OF[t] === skill);

/**
 * Can this entry be asked about in this way? Answered by building the question, so that the report, the
 * planner and the screen can never disagree.
 */
export function eligibility(x: PracticeContext, entityId: string, type: ExerciseType): true | Reason {
  const made = make(x, keyOf(type, entityId), 1);
  return isQuestion(made) ? true : made;
}
export const eligibleTypes = (x: PracticeContext, entityId: string): ExerciseType[] => INTRODUCTION.filter((t) => eligibility(x, entityId, t) === true);

export type EligibilityTable = Record<ExerciseType, { eligible: string[]; reasons: Partial<Record<Reason, string[]>> }>;
export function eligibilityTable(x: PracticeContext): EligibilityTable {
  const table = Object.fromEntries(EXERCISE_TYPES.map((t) => [t, { eligible: [], reasons: {} }])) as unknown as EligibilityTable;
  for (const id of x.k.c.entries.keys())
    for (const t of EXERCISE_TYPES) {
      const r = eligibility(x, id, t);
      if (r === true) table[t].eligible.push(id);
      else (table[t].reasons[r] ??= []).push(id);
    }
  return table;
}
