/**
 * The vocabulary of the knowledge layer. It adds no facts: every node is something the content already has,
 * and every relation names the file or the rule it comes from.
 */

/** Kinds that exist in the content today. */
export const NODE_TYPES = [
  'character', 'glyph', 'radical', 'component', 'word', 'expression', 'syllable', 'tone', 'variant',
  'song', 'songLine', 'songToken', 'city', 'landmark', 'scene', 'dialogue', 'dialogueTurn',
  'cultureTopic', 'cultureArticle', 'media', 'audio',
] as const;
/** Kinds with a schema and no data yet: they arrive with future editorial packs. */
export const FUTURE_NODE_TYPES = ['historicalPeriod', 'festival', 'artwork', 'learningItem'] as const;
export type NodeType = (typeof NODE_TYPES)[number] | (typeof FUTURE_NODE_TYPES)[number];

export const RELATION_TYPES = [
  /* writing */
  'containsCharacter', 'containsComponent', 'hasRadical', 'traditionalOf', 'formOf', 'sameGlyph',
  /* sound */
  'hasAudio', 'hasPronunciation', 'hasTone',
  /* song */
  'appearsInSong', 'appearsInLine',
  /* places, scenes, texts */
  'appearsInDialogue', 'usedInScene', 'locatedIn', 'relatedCity', 'mentionedIn', 'describedBy', 'illustratedBy', 'partOf',
  /* study */
  'relatedExpression', 'contextualAssociation', 'mnemonicAssociation',
] as const;
/** Allowed by the schema, with no approved data behind them so far (see reports/wave-5/06-knowledge). */
export const FUTURE_RELATION_TYPES = ['semanticContrast', 'historicalAssociation', 'relatedLandmark'] as const;
/** Answered by a lookup when asked, never stored pair by pair: N words with one character would make N² of them. */
export const COMPUTED_RELATION_TYPES = ['sharesCharacter', 'sharesRadical'] as const;
export type RelationType = (typeof RELATION_TYPES)[number] | (typeof FUTURE_RELATION_TYPES)[number];

/** How a relation reads from its target. Symmetric ones read the same both ways. */
export const INVERSE: Record<RelationType, string> = {
  containsCharacter: 'occursInWord',
  containsComponent: 'componentOf',
  hasRadical: 'radicalOf',
  traditionalOf: 'simplifiedOf',
  formOf: 'hasForm',
  sameGlyph: 'sameGlyph',
  hasAudio: 'audioOf',
  hasPronunciation: 'pronunciationOf',
  hasTone: 'toneOf',
  appearsInSong: 'songHas',
  appearsInLine: 'lineHas',
  appearsInDialogue: 'dialogueHas',
  usedInScene: 'sceneUses',
  locatedIn: 'hasPlace',
  relatedCity: 'cityOf',
  relatedLandmark: 'landmarkOf',
  mentionedIn: 'mentions',
  describedBy: 'describes',
  illustratedBy: 'illustrates',
  partOf: 'hasPart',
  relatedExpression: 'expressionOf',
  contextualAssociation: 'contextualAssociation',
  mnemonicAssociation: 'mnemonicAssociation',
  semanticContrast: 'semanticContrast',
  historicalAssociation: 'historicalAssociation',
};
export const SYMMETRIC: ReadonlySet<RelationType> = new Set(['sameGlyph', 'contextualAssociation', 'mnemonicAssociation', 'semanticContrast', 'historicalAssociation']);

/**
 * source: written down in a content file. derived: follows from a rule in provenance.ts.
 * editorial: an approved study route or note joins the two.
 */
export type Origin = 'source' | 'derived' | 'editorial';
/** Only "pending" is a guess waiting for Helen. It is never shown nor used in an exercise. */
export type RelationStatus = 'approved' | 'derived' | 'pending';

export interface KnowledgeEdge {
  /** `${source}|${type}|${target}`: the same relation told by two files is one relation. */
  id: string;
  source: string;
  target: string;
  type: RelationType;
  origin: Origin;
  /** Where to look it up, e.g. `graph.json#paths[1]`. */
  sourceReference: string;
  ruleId?: string;
  status: RelationStatus;
}

export interface KnowledgeNode {
  id: string;
  type: NodeType;
  /** Chinese to print; empty for things without a name of their own (a clip, a tone). */
  zh: string;
  text?: { 'pt-BR': string; en: string; 'zh-CN': string };
  /** Its page in the app, if it has one. */
  path?: string;
}
