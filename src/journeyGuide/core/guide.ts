/**
 * The guide: what to do at 61 places of the eleven cities (data/guide.json, kept exactly as it was delivered).
 * This file knows its shape and how places depend on each other. It draws nothing and stores nothing.
 */
export type MoodId = 'history' | 'design' | 'nature' | 'tech' | 'taste' | 'slow' | 'photo';
/** `base` and `prioridade` make up the plan. `extra` and `alternativa` are never commitments. */
export type Priority = 'base' | 'prioridade' | 'extra' | 'alternativa';

export interface Mood {
  id: MoodId;
  label: { 'pt-BR': string; en: string; 'zh-CN': string };
  icon: string;
}
export interface Place {
  id: string;
  name: { 'pt-BR': string; 'zh-CN': string };
  /** The search in one line, with the city in it. */
  queryZh: string;
  /** No entrance has been checked on the ground yet, so none has coordinates. */
  coordinates: null;
  verification: 'search-only';
  visitNotePt: string;
  planningTipPt: string;
  contextPt: string;
  /** To read, not to add up. */
  durationLabelPt: string;
  priorityPt: Priority;
  sourceUrls: string[];
  moods: MoodId[];
  relatedHighlightId: string | null;
  /** A step of another place: it goes where that place goes. */
  partOf?: string;
  /** One of several ways to spend the same block of the day. */
  chooseOne?: string;
}
export interface GuideCity {
  cityId: string;
  city: string;
  searchArea: string;
  theme: string;
  artId: string;
  highlightIds: string[];
  places: Place[];
}
export interface Guide {
  schema: 'meihua.guide/1';
  revision: string;
  language: 'pt-BR';
  moods: Mood[];
  cities: GuideCity[];
}

export class GuideIndex {
  readonly guide: Guide;
  readonly #places = new Map<string, { place: Place; city: GuideCity }>();
  readonly #cities = new Map<string, GuideCity>();
  readonly #steps = new Map<string, string[]>();
  readonly #choices = new Map<string, string[]>();

  constructor(guide: Guide) {
    this.guide = guide;
    const add = (map: Map<string, string[]>, key: string, id: string) => map.set(key, [...(map.get(key) ?? []), id]);
    for (const city of guide.cities) {
      this.#cities.set(city.cityId, city);
      for (const place of city.places) {
        this.#places.set(place.id, { place, city });
        if (place.partOf) add(this.#steps, place.partOf, place.id);
        if (place.chooseOne) add(this.#choices, place.chooseOne, place.id);
      }
    }
  }
  place = (id: string): Place | undefined => this.#places.get(id)?.place;
  city = (cityId: string): GuideCity | undefined => this.#cities.get(cityId);
  cityOf = (id: string): GuideCity | undefined => this.#places.get(id)?.city;
  has = (id: string) => this.#places.has(id);
  /** The steps of a place, in the order of the guide. */
  steps = (id: string): string[] => this.#steps.get(id) ?? [];
  /** Every way to spend the same block, this one included; empty for a place without alternatives. */
  options = (id: string): string[] => {
    const key = this.place(id)?.chooseOne;
    return key ? (this.#choices.get(key) ?? []) : [];
  };
  /** The place that takes this one along: itself, or the one it is a step of. */
  head = (id: string): string => this.place(id)?.partOf ?? id;
  /** Could be left out without missing the plan. One side of a choice is the choice itself, so it counts. */
  isOptional = (id: string): boolean => {
    const p = this.place(id);
    return !!p && !p.chooseOne && (p.priorityPt === 'extra' || p.priorityPt === 'alternativa');
  };
}

/** A filter of intentions. It hides and shows; it never reorders, and it says nothing about accessibility. */
export const byMood = (places: Place[], mood: MoodId | null): Place[] => (mood ? places.filter((p) => p.moods.includes(mood)) : places);

/** The sight of the city's page is this very place, not merely something nearby or on the same subject. */
export const isSameSpot = (place: Pick<Place, 'name'>, title: { 'zh-CN': string }): boolean => {
  const [a, b] = [place.name['zh-CN'], title['zh-CN']];
  return !!b && (a.includes(b) || b.includes(a));
};

// ------------------------------------------------------------------ checking the file

/** What the app already has, so that the guide cannot point at something that is not there. */
export interface Known {
  /** city → its artwork and the sights of its page. */
  cities: ReadonlyMap<string, { art: string; highlights: readonly string[] }>;
  icons: readonly string[];
}
const MOODS: readonly string[] = ['history', 'design', 'nature', 'tech', 'taste', 'slow', 'photo'];
const PRIORITIES: readonly string[] = ['base', 'prioridade', 'extra', 'alternativa'];
const HAN = /[\u3400-\u9fff]/;

/** Everything wrong with a guide file, in words. Run by the tests and before every build; empty means it is good. */
export function guideProblems(raw: unknown, known?: Known): string[] {
  const out: string[] = [];
  const bad = (where: string, what: string) => out.push(`${where}: ${what}`);
  const text = (s: unknown): s is string => typeof s === 'string' && s.trim().length > 0;
  const g = raw as Guide;
  if (g?.schema !== 'meihua.guide/1' || g.language !== 'pt-BR' || !Array.isArray(g.cities) || !Array.isArray(g.moods)) return ['guide: not a meihua.guide/1 file'];
  if (g.moods.map((m) => m.id).join() !== MOODS.join()) bad('moods', 'not the seven expected, in order');
  for (const m of g.moods) {
    if (![m.label?.['pt-BR'], m.label?.en, m.label?.['zh-CN']].every(text)) bad(m.id, 'label missing in one language');
    if (known && !known.icons.includes(m.icon)) bad(m.id, `no drawing called ${m.icon}`);
  }
  const all = g.cities.flatMap((c) => c.places.map((p) => ({ c, p })));
  const ids = all.map((x) => x.p.id);
  if (new Set(ids).size !== ids.length) bad('places', 'an id appears twice');
  if (known && [...known.cities.keys()].sort().join() !== g.cities.map((c) => c.cityId).sort().join()) bad('cities', 'not the cities of the itinerary');
  for (const c of g.cities) {
    if (!text(c.searchArea) || !HAN.test(c.searchArea)) bad(c.cityId, 'no search area in Chinese');
    const k = known?.cities.get(c.cityId);
    if (k && k.art !== c.artId) bad(c.cityId, `artwork ${c.artId} is not the one of the itinerary (${k.art})`);
    for (const h of c.highlightIds) if (k && !k.highlights.includes(h)) bad(c.cityId, `unknown sight ${h}`);
  }
  for (const { c, p } of all) {
    if (!new RegExp(`^${c.cityId}-poi-\\d{2}$`).test(p.id)) bad(p.id, `id outside its city ${c.cityId}`);
    if (!text(p.name?.['pt-BR']) || !text(p.name?.['zh-CN']) || !HAN.test(p.name['zh-CN'])) bad(p.id, 'name missing');
    if (!text(p.queryZh) || !HAN.test(p.queryZh)) bad(p.id, 'no search in Chinese');
    if (![p.visitNotePt, p.planningTipPt, p.contextPt, p.durationLabelPt].every(text)) bad(p.id, 'a text is missing');
    if (!PRIORITIES.includes(p.priorityPt)) bad(p.id, `unknown priority ${p.priorityPt}`);
    if (!p.moods?.length || p.moods.some((m) => !MOODS.includes(m))) bad(p.id, 'unknown or no mood');
    // Nobody has stood at these doors with a receiver: a coordinate here would be invented.
    if (p.coordinates !== null || p.verification !== 'search-only') bad(p.id, 'has a position that was not verified');
    if (!p.sourceUrls?.length || p.sourceUrls.some((u) => !/^https:\/\/[^\s]+$/.test(u))) bad(p.id, 'no https source');
    if (p.relatedHighlightId && !c.highlightIds.includes(p.relatedHighlightId)) bad(p.id, `sight ${p.relatedHighlightId} is not of this city`);
    if (p.partOf) {
      const head = c.places.find((x) => x.id === p.partOf);
      if (!head) bad(p.id, `is part of ${p.partOf}, which is not in this city`);
      else if (head.partOf || head.chooseOne) bad(p.id, `is part of ${p.partOf}, which is itself a step or a choice`);
    }
    if (p.chooseOne && c.places.filter((x) => x.chooseOne === p.chooseOne).length < 2) bad(p.id, `is the only option of ${p.chooseOne}`);
  }
  return out;
}
