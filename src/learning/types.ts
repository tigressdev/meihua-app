/**
 * Vocabulary of the learning engine. Nothing here depends on React or on how data is stored.
 * Times are always epoch milliseconds (UTC); the reader's time zone only matters when a day is shown.
 */
export const SKILLS = ['visualRecognition', 'meaningRecognition', 'listeningRecognition', 'toneRecognition', 'characterComposition', 'contextualUsage', 'readingRecognition'] as const;
export type Skill = (typeof SKILLS)[number];

export const EXERCISE_TYPES = ['recognition', 'reverse', 'listening', 'commonCharacter', 'assembly', 'radical', 'signs', 'song', 'tones', 'reading'] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];

/** Where a question or an exposure came from. */
export interface SourceContext {
  type: 'dictionary' | 'city' | 'scene' | 'article' | 'song' | 'radical' | 'favorites' | 'review' | 'entry';
  id: string;
}

/**
 * Something was opened, read or heard. Says nothing about knowing it: exposures never raise mastery.
 */
export interface ExposureEvent {
  kind: 'exposure';
  eventId: string;
  entityId: string;
  /** opened: its page or panel; heard: its clip was played. */
  what: 'opened' | 'heard';
  timestamp: number;
  sourceContext?: SourceContext;
}

/** An answer to an exercise, about one skill of one entry. */
export interface EvidenceEvent {
  kind: 'evidence';
  eventId: string;
  entityId: string;
  skill: Skill;
  exerciseType: ExerciseType;
  timestamp: number;
  correct: boolean;
  /** 1 for the first try at this question in this session; a retry a moment later proves little. */
  attempt: number;
  /** Kept for the reader's own curiosity. The scheduler ignores it. */
  responseTimeMs?: number;
  hintUsed: boolean;
  /** The answer was shown before choosing. Never counts as knowing. */
  revealed: boolean;
  sessionId?: string;
  sourceContext?: SourceContext;
}
export type LearningEvent = ExposureEvent | EvidenceEvent;

export const MASTERY = ['UNSEEN', 'EXPOSED', 'LEARNING', 'REVIEW_DUE', 'REINFORCING', 'STABLE'] as const;
export type Mastery = (typeof MASTERY)[number];

/** Everything the scheduler remembers about one skill of one entry. Rebuilt from events at any time. */
export interface SkillState {
  /** `${entityId}|${skill}` */
  key: string;
  entityId: string;
  skill: Skill;
  attempts: number;
  correct: number;
  wrong: number;
  /** Independent correct answers in a row, each one after the planned interval. */
  streak: number;
  hints: number;
  lastSeenAt: number;
  lastCorrectAt: number | null;
  lastWrongAt: number | null;
  /** When the next review makes sense; null before the first answer. */
  dueAt: number | null;
  lastContext?: SourceContext;
  updatedAt: number;
}

/** A practice session, saved after every answer so that it can be picked up again. */
export interface SavedSession {
  id: string;
  createdAt: number;
  updatedAt: number;
  finishedAt: number | null;
  /** What the reader asked for, e.g. { mode: "city", id: "W0001", size: 10 }. */
  plan: { mode: string; id?: string; size: number; seed: number };
  /** Question keys in order; the questions themselves are rebuilt from the seed. */
  queue: string[];
  position: number;
  answers: { key: string; entityId: string; skill: Skill; correct: boolean; independent: boolean }[];
  /** Time spent on questions, pauses left out. Only "five minutes" looks at it. */
  activeMs?: number;
}
