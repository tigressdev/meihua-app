import type { KnowledgeEdge, RelationType } from './types';

/**
 * Every rule that may derive a relation. A rule reads fields; it never compares meanings, guesses an origin
 * from the look of a character, or finds words inside an unsegmented sentence.
 */
export const RULES = {
  'text-contains-character': 'The written form of the entry contains the character. Says nothing about origin or meaning.',
  'radical-lists-form': 'radicals.json lists this shape as the radical itself or as one of its forms.',
  'same-glyph': 'A component, a radical and a lesson character are written with the same single glyph.',
  'clip-is-playable': 'audio-index.json has an approved clip for this entry.',
  'tone-list': 'The tone field of the entry, one number per character.',
  'note-names-entry': 'An approved study note writes this entry out in full, between Portuguese or punctuation.',
  'verse-of-song': 'The verse belongs to the one song of the kit.',
} as const;
export type RuleId = keyof typeof RULES;

export function edge(source: string, type: RelationType, target: string, sourceReference: string, how: { origin?: 'source' | 'editorial' } | { ruleId: RuleId; origin?: 'editorial' } = {}): KnowledgeEdge {
  const ruleId = 'ruleId' in how ? how.ruleId : undefined;
  const origin = how.origin ?? (ruleId ? 'derived' : 'source');
  return { id: `${source}|${type}|${target}`, source, target, type, origin, sourceReference, ...(ruleId ? { ruleId } : {}), status: origin === 'derived' ? 'derived' : 'approved' };
}

/** Relations between spellings: the reader is told that a shared character is not a shared meaning. */
export const isSpellingOnly = (e: Pick<KnowledgeEdge, 'type'>) => e.type === 'containsCharacter' || e.type === 'containsComponent';
