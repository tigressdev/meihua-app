import type { PlaceName } from '../pocket/items';
import { guide } from './data';
import { wordsOf } from './words';

/** Every place of the guide by its id, for the pocket. Loaded only when something saved there is one of them. */
export const placeNames: ReadonlyMap<string, PlaceName> = new Map(
  guide.guide.cities.flatMap((c) => c.places.map((p) => [p.id, { cityId: c.cityId, zh: p.name['zh-CN'], pt: p.name['pt-BR'], en: wordsOf(p, 'en').name }] as const)),
);
