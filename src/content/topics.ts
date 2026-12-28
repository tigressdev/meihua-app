import type { Entry } from './schemas';

/**
 * Entries that the kit filed elsewhere and that somebody looks for under another topic as well: China and Brazil, and
 * who comes from there, stand under "location" and are the first ones to look for among the nationalities.
 */
const ALSO: Record<string, string> = {
  W0012: 'nationality',
  W0021: 'nationality',
  W0022: 'nationality',
  W0023: 'nationality',
  E0013: 'nationality',
};

export const topicsOf = (e: Pick<Entry, 'id' | 'topic'>): string[] => (ALSO[e.id] ? [e.topic, ALSO[e.id]!] : [e.topic]);
export const inTopic = (e: Pick<Entry, 'id' | 'topic'>, topic: string): boolean => e.topic === topic || ALSO[e.id] === topic;
