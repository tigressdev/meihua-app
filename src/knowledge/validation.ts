import { glyphsOf } from '../content/store';
import { FAMILIES, UX_TRIPLES } from './edges';
import { isEntryId, isVisible } from './nodes';
import { RULES } from './provenance';
import type { Knowledge } from './registry';
import { EdgeSchema } from './schemas';
import type { KnowledgeEdge, RelationType } from './types';

export interface GraphIssue {
  level: 'error' | 'warning' | 'info';
  code: string;
  where: string;
  detail: string;
}

/** Relations that only make sense in one direction: following them must never come back to the start. */
const HIERARCHY: readonly RelationType[] = ['containsCharacter', 'containsComponent', 'hasRadical', 'locatedIn', 'partOf', 'traditionalOf', 'formOf'];

/** Checks the whole graph. Needs every domain. */
export function validateGraph(k: Knowledge): GraphIssue[] {
  const issues: GraphIssue[] = [];
  const say = (level: GraphIssue['level'], code: string, where: string, detail: string) => issues.push({ level, code, where, detail });
  const edges = [...k.all()];
  const out = new Map<string, KnowledgeEdge[]>();
  const ids = new Set<string>();
  for (const { family, ...e } of edges) {
    const parsed = EdgeSchema.safeParse(e);
    if (!parsed.success) say('error', 'bad-edge', e.id, parsed.error.issues[0]?.message ?? '');
    if (ids.has(e.id)) say('error', 'duplicate-id', e.id, family);
    ids.add(e.id);
    if (e.ruleId && !(e.ruleId in RULES)) say('error', 'unknown-rule', e.id, e.ruleId);
    if (e.status === 'pending') say('error', 'pending-in-graph', e.id, 'a guess must never reach the app');
    for (const end of [e.source, e.target]) {
      const hidden = isEntryId(end) && k.c.entries.has(end) && !isVisible(k.c.entries.get(end));
      if (!hidden && !k.getNode(end)) say('error', 'orphan', e.id, `${end} does not exist`);
    }
    const list = out.get(e.source);
    if (list) list.push(e);
    else out.set(e.source, [e]);
  }

  // Cycles, one hierarchical relation at a time.
  for (const type of HIERARCHY) {
    const state = new Map<string, 1 | 2>();
    const visit = (id: string, trail: string[]) => {
      state.set(id, 1);
      for (const e of out.get(id) ?? []) {
        if (e.type !== type) continue;
        if (state.get(e.target) === 1) say('error', 'cycle', [...trail, id, e.target].join(' → '), type);
        else if (!state.has(e.target)) visit(e.target, [...trail, id]);
      }
      state.set(id, 2);
    };
    for (const id of out.keys()) if (!state.has(id)) visit(id, []);
  }

  // The kit's own occurrence index must say the same as the written forms.
  for (const e of [...k.c.words, ...k.c.expressions]) for (const g of glyphsOf(e)) if (!(k.c.graph.occurrences[g] ?? []).includes(e.id)) say('error', 'occurrence-missing', `${g} → ${e.id}`, 'graph.json#occurrences');
  for (const [g, list] of Object.entries(k.c.graph.occurrences)) for (const id of list) if (!k.c.entries.get(id)?.text['zh-CN'].includes(g)) say('error', 'occurrence-wrong', `${g} → ${id}`, 'graph.json#occurrences');

  // Lookups must answer the same from both ends.
  for (const e of edges) {
    if (e.type === 'hasTone' || e.type === 'hasAudio') continue;
    const visible = [e.source, e.target].every((x) => !isEntryId(x) || isVisible(k.c.entries.get(x)));
    if (!visible) continue;
    if (!k.getRelations(e.source, e.type).some((x) => x.id === e.id)) say('error', 'not-found-forwards', e.id, '');
    if (!k.getIncomingRelations(e.target, e.type).some((x) => x.id === e.id)) say('error', 'not-found-backwards', e.id, '');
  }

  // Nobody leads to these and they lead nowhere but to their own spelling and sound.
  const describes: ReadonlySet<RelationType> = new Set(['hasAudio', 'hasTone', 'hasPronunciation', 'containsCharacter', 'hasRadical']);
  const joined = new Set(edges.filter((e) => !describes.has(e.type)).flatMap((e) => [e.source, e.target]));
  for (const e of k.c.entries.values()) if (isVisible(e) && !joined.has(e.id)) say('info', 'spelling-only', e.id, `${e.text['zh-CN']} (${e.topic}): reached by its characters, search and lists, not by a scene, text, route or verse`);
  return issues;
}

export function graphStats(k: Knowledge) {
  const nodes = new Map<string, string>();
  const byType: Record<string, number> = {};
  const byOrigin: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  const byFamily: Record<string, number> = {};
  const degree = new Map<string, number>();
  let edges = 0;
  for (const e of k.all()) {
    edges++;
    byType[e.type] = (byType[e.type] ?? 0) + 1;
    byOrigin[e.origin] = (byOrigin[e.origin] ?? 0) + 1;
    byStatus[e.status] = (byStatus[e.status] ?? 0) + 1;
    byFamily[e.family] = (byFamily[e.family] ?? 0) + 1;
    for (const id of [e.source, e.target]) {
      degree.set(id, (degree.get(id) ?? 0) + 1);
      if (!nodes.has(id)) nodes.set(id, k.getNode(id)?.type ?? 'hidden');
    }
  }
  for (const e of k.c.entries.values()) if (!nodes.has(e.id)) nodes.set(e.id, k.getNode(e.id)?.type ?? 'hidden');
  for (const r of k.c.radicalList) if (!nodes.has(r.id)) nodes.set(r.id, 'radical');
  const nodesByType: Record<string, number> = {};
  for (const t of nodes.values()) nodesByType[t] = (nodesByType[t] ?? 0) + 1;
  const told = FAMILIES.reduce((n, f) => n + [...f.all(k.c, k.has)].length, 0);
  return {
    nodes: nodes.size,
    edges,
    nodesByType,
    byType,
    byOrigin,
    byStatus,
    byFamily,
    toldMoreThanOnce: told - edges,
    uxTriples: UX_TRIPLES,
    mostConnected: [...degree].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 15).map(([id, n]) => ({ id, zh: k.getNode(id)?.zh ?? '', relations: n })),
  };
}
