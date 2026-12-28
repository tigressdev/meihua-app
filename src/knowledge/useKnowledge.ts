import { useMemo } from 'react';
import { useContent, useContentStore, useSoft } from '../content/ContentProvider';
import type { Domain } from '../content/domains';
import { knowledgeOf, type Knowledge } from './registry';

/** The graph over what has arrived so far; `more` asks for further parts without making the page wait. */
export function useKnowledge(...more: Domain[]): Knowledge {
  const store = useContentStore();
  const c = useContent();
  useSoft('KNOWLEDGE', ...more);
  return useMemo(() => knowledgeOf(c, (d) => store.has(d)), [c, store]);
}

/** Everything a "where does it appear?" question may need. */
export const PLACES: Domain[] = ['TRAVEL', 'SITUATIONS', 'JOURNEY', 'CULTURE', 'MUSIC'];
