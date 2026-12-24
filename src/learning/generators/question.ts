import type { Entry, Guide } from '../../content/schemas';
import type { Knowledge } from '../../knowledge/registry';
import type { ExerciseType, Skill } from '../types';

export type Tri = Entry['text'];

export interface PracticeContext {
  k: Knowledge;
  /** Its clip is approved and can be played now: always online, only when downloaded otherwise. */
  canHear: (id: string) => boolean;
}

export type Prompt =
  | { show: 'hanzi' }
  | { show: 'meaning' }
  | { show: 'sound' }
  /** Words that share one character. */
  | { show: 'words'; entries: string[] }
  | { show: 'situation'; scene: Tri; group: Tri; path: string }
  | { show: 'picture'; media: string; path: string }
  /** `token` is marked, or left blank when `gap`. */
  | { show: 'verse'; verse: string; token: string; gap: boolean };

/** An answer to choose, or a tile to place. Carries only what the screen may show before the answer. */
export interface Choice {
  id: string;
  /** The entry behind it, to explain a wrong choice afterwards. */
  entry?: string;
  zh?: string;
  text?: Tri;
  guide?: Guide;
  tones?: number[];
}

/** What a hint may reveal. Using it makes the answer "helped", never independent. */
export type Hint = 'reading' | 'meaning' | 'sound' | 'first' | 'meanings' | null;

export interface Question {
  key: string;
  type: ExerciseType;
  skill: Skill;
  entityId: string;
  prompt: Prompt;
  choices: Choice[];
  /** One choice id; for `assembly`, the characters in their approved order. */
  answer: string[];
  hint: Hint;
}

/** Why an entry cannot be asked about in one way. Reported in 07-learning, never shown to the reader. */
export const REASONS = {
  hidden: 'The entry may not appear by itself (staff answer, personal sample or medical claim).',
  'other-kind': 'The exercise is for another kind of entry.',
  'no-clip': 'No approved clip, or not on the device while offline.',
  'reading-in-context': 'The content says that the reading depends on the context.',
  'tone-in-context': 'Spoken tones can differ from the listed ones here (一, 不, third tones in a row, or a character with several tones).',
  'tone-length': 'Tone questions stay with one or two syllables.',
  'few-alternatives': 'Fewer than two wrong answers that are certainly wrong.',
  'few-words': 'Fewer than three words share the character without sharing another.',
  'one-tile': 'Nothing to put in order: one character, or the same one repeated.',
  'too-long': 'Too many characters to put in order.',
  'inner-marks': 'Punctuation inside the sentence.',
  'same-characters': 'Another entry with a close meaning is written with the same characters.',
  'is-radical': 'The character is its own index radical.',
  'no-situation': 'Not in a phrase group of a travel scene, and no approved picture tied to it.',
  'not-sung': 'Not a word of the song.',
  'old-form': 'The song prints it in traditional characters that the content does not pair with the lesson.',
  'not-loaded': 'The part of the content it needs has not arrived.',
} as const;
export type Reason = keyof typeof REASONS;
export type Made = Question | Reason;
export const isQuestion = (m: Made): m is Question => typeof m !== 'string';

export const keyOf = (type: ExerciseType, entityId: string, variant?: string) => (variant ? `${type}|${entityId}|${variant}` : `${type}|${entityId}`);
export function parseKey(key: string): { type: string; entityId: string; variant?: string } {
  const [type = '', entityId = '', variant] = key.split('|');
  return { type, entityId, ...(variant ? { variant } : {}) };
}
