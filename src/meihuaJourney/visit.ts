import { isDay } from '../journeyGuide/core/chinaTime';

const KEY = 'meihua.words.visit';

/**
 * The card of a place as it was when its words were opened: the filter, the day and the height of the page are there
 * on the way back. It lasts for this session, and it is a note about a page, never an address to go to.
 */
export interface Visit {
  /** The step of the history that the card is on. */
  at: string;
  poi: string;
  mood: string | null;
  /** A date, or the word for "all of the city". */
  day: string | null;
  /** How far down the screen the link to the words was. */
  top: number;
}

let last: Visit | null = null;

export function keepVisit(v: Visit) {
  last = v;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* private session: it is still known until the app is closed */
  }
}

/** The card that this step of the history was left on. Reading it changes nothing: a page may be drawn twice before it is seen. */
export function visitAt(at: string): Visit | null {
  const v = last ?? stored();
  return v?.at === at ? v : null;
}

/** For when the card is back on the screen: the next arrival at that step is a new one. */
export function dropVisit() {
  last = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing was kept */
  }
}

function stored(): Visit | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<Visit> | null;
    if (typeof v?.at !== 'string' || typeof v.poi !== 'string' || !Number.isFinite(v.top)) return null;
    return { at: v.at, poi: v.poi, mood: typeof v.mood === 'string' ? v.mood : null, day: v.day === 'whole' || isDay(v.day) ? (v.day ?? null) : null, top: v.top! };
  } catch {
    return null;
  }
}

/** What the link to the words leaves with the new step: the place whose card is the step before. */
export const fromPlace = (poi: string) => ({ fromPlace: poi });
export const cameFrom = (state: unknown, poi: string) => (state as { fromPlace?: unknown } | null)?.fromPlace === poi;
