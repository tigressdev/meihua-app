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

/** The one place whose words are read character by character, and which the texts call by what it is. */
export const HILL = 'W0002-poi-05';

/** The longest of the words that is inside the name of the place, without being the whole of it. */
export const inName = (zh: string, words: readonly { text: { 'zh-CN': string } }[]) =>
  words.map((e) => e.text['zh-CN']).filter((x) => x !== zh && zh.includes(x)).sort((a, b) => b.length - a.length)[0];

export const wordsPath = (poi: string) => `/dictionary?fromPoi=${encodeURIComponent(poi)}`;

export interface PlaceView {
  meta: Point;
  toWords: string;
  toPlace: string;
}

/** The words to meet at a place of the guide. They are suggestions of vocabulary: no fact about the place. */
export function forPlace<T extends Listed>(poi: string, entries: ReadonlyMap<string, T>) {
  const meta = Object.hasOwn(points, poi) ? points[poi] : undefined;
  if (!meta) return null;
  const items = meta.refs.flatMap((id) => {
    const e = entries.get(id);
    return e && !e.heard && !e.neverAutoShow && !e.personalExample ? [e] : [];
  });
  return { meta, items, toWords: wordsPath(poi), toPlace: `/journey/${meta.cityId}?poi=${encodeURIComponent(poi)}` };
}
