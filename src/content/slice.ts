import type { Content } from './store';
import { componentsOf } from './store';

/**
 * The second guided route of the first slice: 梅 → 每 → 海 → 上海.
 * Each hop is justified by data, never asserted: a shared component edge
 * (graph.components) or a spelling occurrence (graph.occurrences).
 */
export type Hop = { from: string; to: string; via: 'component-of' | 'component-in' | 'occurrence' };

export const COMPONENT_ROUTE = ['梅', '每', '海', '上海'] as const;

export function componentRouteHops(c: Content): Hop[] | null {
  const hops: Hop[] = [];
  for (let i = 0; i < COMPONENT_ROUTE.length - 1; i++) {
    const from = COMPONENT_ROUTE[i]!;
    const to = COMPONENT_ROUTE[i + 1]!;
    if (componentsOf(c, from).includes(to)) hops.push({ from, to, via: 'component-of' });
    else if ((c.graph.components[from] ?? []).includes(to)) hops.push({ from, to, via: 'component-in' });
    else if ((c.graph.occurrences[from] ?? []).includes(c.byGlyph.get(to)?.id ?? '')) hops.push({ from, to, via: 'occurrence' });
    else return null;
  }
  return hops;
}

/** Index of graph.paths that begins at 北风 and runs through 北京, 南京, 北京南站. */
export function songCityPath(c: Content): number {
  const want = ['北风', '北京', '南京', '北京南站'].map((z) => c.byGlyph.get(z)?.id);
  return c.graph.paths.findIndex((p) => want.every((id, i) => p[i] === id));
}
