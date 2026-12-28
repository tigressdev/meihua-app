import type { GuideIndex, Place } from '../journeyGuide/core/guide';
import type { Trip } from '../journeyGuide/core/trip';

/** Where the tour ends: 南京 and its 梅花山. */
export const NANJING = 'W0002';
export const NAME = '梅花';
const HILL = { id: 'W0002-poi-05', zh: '梅花山' };

/** The hill by its id, or by its city and Chinese name if the guide ever renumbers it. Nothing else will do. */
export function hillOf(guide: GuideIndex): Place | undefined {
  const byId = guide.place(HILL.id);
  if (byId?.name['zh-CN'] === HILL.zh && guide.cityOf(HILL.id)?.cityId === NANJING) return byId;
  return guide.city(NANJING)?.places.find((p) => p.name['zh-CN'] === HILL.zh);
}

/** Whether the reader's own trip goes through Nanjing: a visit there, or a night. */
export const onRoute = (trip: Trip, guide: GuideIndex): boolean =>
  trip.stays.some((s) => s.cityId === NANJING) || trip.days.some((d) => d.ids.some((id) => guide.cityOf(id)?.cityId === NANJING));
