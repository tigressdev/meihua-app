import type { Entry } from '../content/schemas';
import { canonicalId, isEntryId, isVisible } from './nodes';
import type { Knowledge } from './registry';
import { byUse } from './selectors';
import type { KnowledgeEdge } from './types';

export type Reason = 'cue' | 'route' | 'expression' | 'character' | 'word' | 'sameCharacter' | 'sameVerse' | 'sameRadical';

export interface LearningConnection {
  entry: Entry;
  /** Why it is suggested, always something the reader can check. */
  reason: Reason;
  /** The character two words share, the verse, or the radical. */
  through?: string;
  edge?: KnowledgeEdge;
}

/**
 * What is worth meeting next to this entry. In order: links an editor made (routes, notes, signs), then its
 * parts or its words, then words that share a character, a verse or a radical. Nothing here says that two
 * words mean similar things.
 */
export function getLearningConnections(k: Knowledge, raw: string, limit: number): LearningConnection[] {
  const id = canonicalId(raw);
  const start = isEntryId(id) ? k.c.entries.get(id) : undefined;
  if (!isVisible(start)) return [];
  const out = new Map<string, LearningConnection>();
  const add = (other: string, reason: Reason, more: Partial<LearningConnection> = {}) => {
    const entry = isEntryId(other) ? k.c.entries.get(other) : undefined;
    if (other !== id && !out.has(other) && isVisible(entry)) out.set(other, { entry, reason, ...more });
  };
  for (const e of [...k.getRelations(id, 'mnemonicAssociation'), ...k.getIncomingRelations(id, 'mnemonicAssociation')]) add(e.source === id ? e.target : e.source, 'cue', { edge: e });
  for (const e of [...k.getRelations(id, 'contextualAssociation'), ...k.getIncomingRelations(id, 'contextualAssociation')]) add(e.source === id ? e.target : e.source, 'route', { edge: e });
  for (const e of k.getRelations(id, 'relatedExpression')) add(e.target, 'expression', { edge: e });

  const parts = k.getRelations(id, 'containsCharacter').filter((e) => e.target[0] === 'C');
  for (const e of parts) add(e.target, 'character', { edge: e });
  if (id[0] === 'C') for (const e of k.getRelatedWords(id, 4)) add(e.id, 'word', { through: start.text['zh-CN'] });
  for (const p of parts) {
    const glyph = k.c.entries.get(p.target)!.text['zh-CN'];
    for (const e of k.getRelatedWords(p.target).filter((x) => x.id !== id).slice(0, 2)) add(e.id, 'sameCharacter', { through: glyph });
  }
  if (k.has('MUSIC'))
    for (const v of k.c.songVerses) {
      if (!v.tokens.some((t) => t.entry === id)) continue;
      for (const t of v.tokens) if (t.entry) add(t.entry, 'sameVerse', { through: v.id });
    }
  if (id[0] === 'C' && 'radical' in start) {
    const same = k.getIncomingRelations(start.radical, 'hasRadical').map((e) => k.c.entries.get(e.source)).filter(isVisible).sort(byUse(k.c));
    for (const e of same.filter((x) => x.id !== id).slice(0, 3)) add(e.id, 'sameRadical', { through: start.radical });
  }
  return [...out.values()].slice(0, limit);
}
