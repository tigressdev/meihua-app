import { canonicalId } from './nodes';
import type { Knowledge } from './registry';
import type { KnowledgeEdge, RelationType } from './types';

/** Panels open inside panels only this deep; further on, the reader goes to the full page. */
export const MAX_DEPTH = 3;

/** Relations worth walking, the most telling first. Sound, tone and pictures describe a node, they lead nowhere. */
const WALK: readonly RelationType[] = [
  'mnemonicAssociation', 'contextualAssociation', 'relatedExpression', 'describedBy', 'locatedIn', 'relatedCity', 'traditionalOf', 'containsCharacter',
  'containsComponent', 'sameGlyph', 'appearsInLine', 'mentionedIn', 'usedInScene', 'appearsInDialogue', 'partOf', 'hasRadical', 'formOf', 'appearsInSong',
];
const RANK = new Map(WALK.map((t, i) => [t, i]));

export interface PathStep {
  from: string;
  to: string;
  edge: KnowledgeEdge;
  /** False when the relation is read backwards (北 → 北风 follows "北风 contains 北"). */
  forward: boolean;
}

export function neighbours(k: Knowledge, id: string): PathStep[] {
  const from = canonicalId(id);
  const steps = [
    ...k.getRelations(from, ...WALK).map((edge) => ({ from, to: edge.target, edge, forward: true })),
    ...k.getIncomingRelations(from, ...WALK).map((edge) => ({ from, to: edge.source, edge, forward: false })),
  ];
  return steps.sort((a, b) => RANK.get(a.edge.type)! - RANK.get(b.edge.type)! || a.to.localeCompare(b.to));
}

/** The shortest chain of relations between two nodes, or null. Each node is visited once, so cycles end by themselves. */
export function findContextPath(k: Knowledge, sourceId: string, targetId: string, maxSteps = 6): PathStep[] | null {
  const source = canonicalId(sourceId);
  const target = canonicalId(targetId);
  if (source === target) return [];
  const cameBy = new Map<string, PathStep | null>([[source, null]]);
  let edgeOfSearch = [source];
  for (let step = 0; step < maxSteps && edgeOfSearch.length; step++) {
    const next: string[] = [];
    for (const id of edgeOfSearch)
      for (const s of neighbours(k, id)) {
        if (cameBy.has(s.to)) continue;
        cameBy.set(s.to, s);
        if (s.to === target) {
          const path: PathStep[] = [];
          for (let at: PathStep | null | undefined = s; at; at = cameBy.get(at.from)) path.unshift(at);
          return path;
        }
        next.push(s.to);
      }
    edgeOfSearch = next;
  }
  return null;
}

/** Can this node be opened inside the ones already open? Not twice, and not too deep. */
export const canExpand = (trail: readonly string[], id: string) => trail.length < MAX_DEPTH && !trail.includes(canonicalId(id));
