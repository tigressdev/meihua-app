import type { Domain } from '../content/domains';
import type { Content } from '../content/store';
import type { Entry } from '../content/schemas';
import { FAMILIES, type Family, type Has } from './edges';
import { indexOf } from './indexes';
import { canonicalId, isEntryId, isVisible, nodeOf } from './nodes';
import { getLearningConnections, type LearningConnection } from './recommendations';
import * as pick from './selectors';
import { findContextPath, type PathStep } from './traversal';
import type { KnowledgeEdge, KnowledgeNode, RelationType } from './types';

/**
 * The one way to ask "what is connected to this?". It reads the content that has already arrived (`has`)
 * and never triggers a download: with fewer domains there are fewer answers, not errors.
 * Entries that may not surface by themselves (staff answers, personal samples, medical claims) are left out.
 */
export class Knowledge {
  constructor(
    readonly c: Content,
    readonly has: Has = () => true,
  ) {}

  /** Two snapshots with the same domains give the same answers. */
  get families(): Family[] {
    return FAMILIES.filter((f) => f.domains.every((d) => this.has(d)));
  }

  getNode(id: string): KnowledgeNode | null {
    return nodeOf(this.c, this.has, id);
  }

  /** Relations that start at this node. */
  getRelations(id: string, ...types: RelationType[]): KnowledgeEdge[] {
    return this.#edges('out', canonicalId(id), types);
  }

  /** Relations that point at this node. */
  getIncomingRelations(id: string, ...types: RelationType[]): KnowledgeEdge[] {
    return this.#edges('in', canonicalId(id), types);
  }

  #edges(side: 'out' | 'in', id: string, types: RelationType[]): KnowledgeEdge[] {
    if (isEntryId(id) && !isVisible(this.c.entries.get(id))) return [];
    const seen = new Set<string>();
    const out: KnowledgeEdge[] = [];
    for (const f of this.families) {
      if (types.length && !types.some((t) => f.types.includes(t))) continue;
      const list = f[side] ? f[side](this.c, id, this.has) : (indexOf(f, this.c, this.has)[side].get(id) ?? []);
      for (const e of list) {
        if (seen.has(e.id) || (types.length && !types.includes(e.type))) continue;
        const other = side === 'out' ? e.target : e.source;
        if (isEntryId(other) && !isVisible(this.c.entries.get(other))) continue;
        seen.add(e.id);
        out.push(e);
      }
    }
    return out;
  }

  /** Every relation, hidden entries included. For reports and tests, not for a page. */
  *all(): Iterable<KnowledgeEdge & { family: string }> {
    const seen = new Set<string>();
    for (const f of this.families)
      for (const e of f.all(this.c, this.has)) {
        if (seen.has(e.id)) continue;
        seen.add(e.id);
        yield { ...e, family: f.id };
      }
  }

  getRelatedWords = (characterId: string, limit = Infinity): Entry[] => pick.wordsWithCharacter(this, characterId).slice(0, limit);
  getWordsByRadical = (radicalId: string) => pick.wordsByRadical(this, radicalId);
  getOccurrences = (entryId: string) => pick.occurrences(this, entryId);
  getSongOccurrences = (entryId: string) => pick.songOccurrences(this, entryId);
  getRelatedCities = (entryId: string) => pick.relatedCities(this, entryId);
  getRelatedScenes = (entryId: string) => pick.relatedScenes(this, entryId);
  getRelatedArticles = (entryId: string) => pick.relatedArticles(this, entryId);
  getLearningConnections = (entryId: string, limit = 8): LearningConnection[] => getLearningConnections(this, entryId, limit);
  findContextPath = (sourceId: string, targetId: string, maxSteps = 6): PathStep[] | null => findContextPath(this, sourceId, targetId, maxSteps);
}

export const knowledgeOf = (c: Content, has?: (d: Domain) => boolean) => new Knowledge(c, has);
