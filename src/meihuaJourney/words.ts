import places from './places.json';

interface Point {
  cityId: string;
  zh: string;
  /** Characters, words and phrases of the dictionary, in the order to meet them. */
  refs: string[];
}
interface Listed {
  id: string;
  /** What only an attendant says, and what is kept for people to look up: never put in front of anyone. */
  heard?: boolean;
  neverAutoShow?: boolean;
  personalExample?: boolean;
}
const points: Readonly<Record<string, Point>> = places;

/** The words to meet at a place of the guide. They are suggestions of vocabulary: no fact about the place. */
export function forPlace<T extends Listed>(poi: string, entries: ReadonlyMap<string, T>) {
  const meta = Object.hasOwn(points, poi) ? points[poi] : undefined;
  if (!meta) return null;
  const items = meta.refs.flatMap((id) => {
    const e = entries.get(id);
    return e && !e.heard && !e.neverAutoShow && !e.personalExample ? [e] : [];
  });
  return { meta, items, toWords: `/dictionary?fromPoi=${encodeURIComponent(poi)}`, toPlace: `/journey/${meta.cityId}?poi=${encodeURIComponent(poi)}` };
}
