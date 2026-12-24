import type { Content } from '../content/store';
import type { Family, Has } from './edges';
import type { KnowledgeEdge } from './types';

interface Index {
  out: Map<string, KnowledgeEdge[]>;
  in: Map<string, KnowledgeEdge[]>;
  size: number;
}

/**
 * Indexes belong to the content they were made from. Content is rebuilt as an object whenever a domain
 * arrives, but its parts keep their identity, so an index made once stays good for the whole visit.
 */
const made = new WeakMap<object, Map<string, Index>>();

export function indexOf(f: Family, c: Content, has: Has): Index {
  const key = [c.journey, has('DICTIONARY') ? c.entries : null, has('KNOWLEDGE') ? c.graph : null, has('JOURNEY') ? c.cityExt : null].filter((x) => !!x);
  // The last part that can change this family's answer.
  const anchor = key.at(-1)! as object;
  let byFamily = made.get(anchor);
  if (!byFamily) made.set(anchor, (byFamily = new Map()));
  let index = byFamily.get(f.id);
  if (!index) {
    index = { out: new Map(), in: new Map(), size: 0 };
    const seen = new Set<string>();
    const add = (m: Map<string, KnowledgeEdge[]>, k: string, e: KnowledgeEdge) => {
      const list = m.get(k);
      if (list) list.push(e);
      else m.set(k, [e]);
    };
    for (const e of f.all(c, has)) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      add(index.out, e.source, e);
      add(index.in, e.target, e);
      index.size++;
    }
    byFamily.set(f.id, index);
  }
  return index;
}
