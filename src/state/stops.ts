import { useContent } from '../content/ContentProvider';
import type { JourneyStop } from '../content/schemas';
import { effectiveOrder, useProgress } from './progress';

/** The stops in the reader's own order, or in the order of the route while nothing was moved. */
export function useOrderedStops(): JourneyStop[] {
  const c = useContent();
  const p = useProgress();
  const ids = effectiveOrder(p.order, c.journey.map((s) => s.city));
  return ids.map((id) => c.journey.find((s) => s.city === id)!).filter(Boolean);
}
