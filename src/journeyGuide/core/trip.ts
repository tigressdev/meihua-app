/**
 * The reader's own calendar: days, what is planned for each, and where she sleeps. Everything here is a pure function
 * over plain data, with no screen and no storage, so that another app can use the same rules.
 * It never guesses: a hotel is only a base after she confirmed it and wrote its address, a day without a plan stays
 * empty, and an extra never turns into a commitment by itself.
 */
import { addDays, daysBetween, isDay, TRIP_ZONE } from './chinaTime';
import type { GuideIndex } from './guide';

export const TRIP_SCHEMA = 'meihua.trip/1';
export const PLAN_ID = 'main';
export const MAX_TRIP_BYTES = 300_000;
export const MAX_DAYS = 366;
export const MAX_STAYS = 150;
export const MAX_TEXT = 500;

export interface PlanDay {
  date: string;
  /** Places in the order of the day. A step always comes with the place it belongs to. */
  ids: string[];
  note?: string;
  /** Something moved here on a day of travel: she still has to look at how to get there. */
  review?: true;
}
export type StayStatus = 'review' | 'tentative' | 'confirmed';
export interface Stay {
  id: string;
  cityId: string;
  /** First night. */
  start: string;
  /** Day of leaving; the night of this day is no longer here. */
  end: string;
  title: string;
  /** The name to show in China, as the hotel writes it. */
  zh: string;
  address: string | null;
  status: StayStatus;
}
export interface Trip {
  days: PlanDay[];
  stays: Stay[];
}
export interface Plan extends Trip {
  id: typeof PLAN_ID;
  schema: typeof TRIP_SCHEMA;
  timeZone: typeof TRIP_ZONE;
  /** Kept, but the pages of the journey leave it alone for now. */
  paused: boolean;
  createdAt: number;
  updatedAt: number;
}

// ------------------------------------------------------------------ reading a file

export type TripProblem = 'too-big' | 'not-json' | 'format' | 'newer' | 'zone' | 'days' | 'day' | 'place' | 'repeated' | 'note' | 'stays' | 'stay' | 'marks';
/** `at` says where to look: a date, or the number of the entry. The content itself is never repeated in a message. */
export type TripResult = { ok: true; trip: Trip } | { ok: false; problem: TripProblem; at?: string };

const isRecord = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const isText = (s: unknown): s is string => typeof s === 'string' && s.length <= MAX_TEXT;
/** One line of plain text. */
// eslint-disable-next-line no-control-regex
export const tidy = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/ {2,}/g, ' ').trim();
const STAY_ID = /^[\w.-]{1,60}$/;
export const isStatus = (s: unknown): s is StayStatus => s === 'review' || s === 'tentative' || s === 'confirmed';

/** Ids made from the city and the first night, so that reading the same file again finds the same bases. */
function stayId(s: { cityId: string; start: string }, taken: ReadonlySet<string>): string {
  const base = `${s.cityId}.${s.start}`;
  for (let n = 1; ; n++) {
    const id = n === 1 ? base : `${base}.${n}`;
    if (!taken.has(id)) return id;
  }
}

/**
 * Accepts a file field by field: whatever is not on the list below is left out, and one wrong value refuses the
 * whole file before anything is written.
 */
export function checkTrip(raw: unknown, index: GuideIndex, { noDays = false } = {}): TripResult {
  const no = (problem: TripProblem, at?: string): TripResult => ({ ok: false, problem, ...(at ? { at } : {}) });
  if (!isRecord(raw) || raw.schema !== TRIP_SCHEMA || !Array.isArray(raw.days) || !Array.isArray(raw.stays)) return no('format');
  if (raw.timeZone !== TRIP_ZONE) return no('zone');
  if (raw.days.length > MAX_DAYS || (!raw.days.length && !noDays)) return no('days');
  if (raw.stays.length > MAX_STAYS) return no('stays');
  const days: PlanDay[] = [];
  for (const [i, d] of (raw.days as unknown[]).entries()) {
    const at = isRecord(d) && isDay(d.date) ? d.date : String(i + 1);
    if (!isRecord(d) || !isDay(d.date) || (days.length && days.at(-1)!.date >= d.date) || !Array.isArray(d.ids)) return no('day', at);
    const ids = d.ids as unknown[];
    if (ids.some((id) => typeof id !== 'string' || !index.has(id))) return no('place', at);
    if (new Set(ids).size !== ids.length) return no('repeated', at);
    if (d.note != null && !isText(d.note)) return no('note', at);
    const note = d.note ? tidy(d.note as string) : '';
    days.push({ date: d.date, ids: [...(ids as string[])], ...(note ? { note } : {}), ...(d.review === true ? { review: true } : {}) });
  }
  const stays: Stay[] = [];
  const taken = new Set<string>();
  for (const [i, h] of (raw.stays as unknown[]).entries()) {
    const at = String(i + 1);
    if (!isRecord(h) || typeof h.cityId !== 'string' || !index.city(h.cityId) || !isDay(h.start) || !isDay(h.end) || h.end <= h.start) return no('stay', at);
    if (!isText(h.title) || !isText(h.zh) || (h.address != null && !isText(h.address)) || !isStatus(h.status)) return no('stay', at);
    const own = typeof h.id === 'string' && STAY_ID.test(h.id) && !taken.has(h.id) ? h.id : stayId({ cityId: h.cityId, start: h.start }, taken);
    taken.add(own);
    const address = h.address ? tidy(h.address as string) : '';
    stays.push({ id: own, cityId: h.cityId, start: h.start, end: h.end, title: tidy(h.title), zh: tidy(h.zh), address: address || null, status: h.status });
  }
  return { ok: true, trip: { days, stays } };
}

/** The plan as it is stored. Reading a second file keeps the date of the first. */
export const planOf = (trip: Trip, now: number, before?: Plan | null): Plan => ({
  id: PLAN_ID,
  schema: TRIP_SCHEMA,
  timeZone: TRIP_ZONE,
  days: trip.days,
  stays: trip.stays,
  paused: false,
  createdAt: before?.createdAt ?? now,
  updatedAt: now,
});

/** An empty calendar between two days, both included. Null when the dates make no sense. */
export function blankDays(first: string, last: string): PlanDay[] | null {
  if (!isDay(first) || !isDay(last)) return null;
  const n = daysBetween(first, last) + 1;
  return n >= 1 && n <= MAX_DAYS ? Array.from({ length: n }, (_, i) => ({ date: addDays(first, i), ids: [] })) : null;
}

// ------------------------------------------------------------------ nights

/** A place to come back to: she confirmed it, and there is an address to show. */
export const isBase = (s: Stay): boolean => s.status === 'confirmed' && !!s.address && !!s.zh;
/** What is still open about a stay. */
export const missingIn = (s: Stay): 'address' | 'confirm' | null => (!s.address || !s.zh ? 'address' : s.status !== 'confirmed' ? 'confirm' : null);

const best = (list: Stay[]): Stay | null => [...list].sort((a, b) => Number(isBase(b)) - Number(isBase(a)) || Number(b.status === 'review') - Number(a.status === 'review') || (a.start < b.start ? 1 : -1))[0] ?? null;

/** On a day of changing hotels both exist: where she woke up and where she goes to sleep. Nothing is carried over. */
export const staysAround = (stays: Stay[], date: string): { from: Stay | null; to: Stay | null } => ({
  from: best(stays.filter((s) => s.start < date && date <= s.end)),
  to: best(stays.filter((s) => s.start <= date && date < s.end)),
});

// ------------------------------------------------------------------ one day

/** What occupies one stretch of the day: a visit with its steps, or a choice that is still open. */
export interface Block {
  kind: 'place' | 'choice';
  /** The visit, or the first of the options. */
  id: string;
  /** Everything of the day that belongs to it. It moves as one. */
  ids: string[];
  steps: string[];
  /** Steps the guide knows and this day leaves out. */
  skipped: string[];
  /** The ways to spend this block, when there is more than one. */
  options: string[];
  optional: boolean;
}

export function blocksOf(index: GuideIndex, ids: string[]): Block[] {
  const out: Block[] = [];
  const used = new Set<string>();
  for (const id of ids) {
    if (used.has(id)) continue;
    const head = index.head(id);
    const options = index.options(id);
    const open = options.filter((x) => ids.includes(x));
    if (open.length > 1) {
      const here = ids.filter((x) => open.includes(x));
      here.forEach((x) => used.add(x));
      out.push({ kind: 'choice', id: here[0]!, ids: here, steps: [], skipped: [], options: here, optional: false });
      continue;
    }
    const lead = ids.includes(head) ? head : id;
    const steps = lead === head ? index.steps(head) : [];
    const own = ids.filter((x) => x === lead || steps.includes(x));
    own.forEach((x) => used.add(x));
    out.push({ kind: 'place', id: lead, ids: own, steps: own.filter((x) => x !== lead), skipped: steps.filter((x) => !own.includes(x)), options, optional: index.isOptional(lead) });
  }
  return out;
}

/** How many visits a stretch of the day asks for. A choice that is still open is one, whichever side she takes. */
export const visitsIn = (blocks: Block[]): number => blocks.reduce((n, b) => n + (b.kind === 'choice' ? 1 : b.ids.length), 0);

export interface DayView {
  date: string;
  day: PlanDay | null;
  /** Where the day happens; two on a day of travel. Empty when nothing in the plan says so. */
  cities: string[];
  commitments: Block[];
  optional: Block[];
  from: Stay | null;
  to: Stay | null;
}

export function dayView(plan: Trip, index: GuideIndex, date: string): DayView {
  const day = plan.days.find((d) => d.date === date) ?? null;
  const blocks = blocksOf(index, day?.ids ?? []);
  const { from, to } = staysAround(plan.stays, date);
  const cities = [...(day?.ids ?? []).map((id) => index.cityOf(id)?.cityId), to?.cityId, from?.cityId].filter((x): x is string => !!x);
  return { date, day, cities: [...new Set(cities)], commitments: blocks.filter((b) => !b.optional), optional: blocks.filter((b) => b.optional), from, to };
}

export type Phase = 'before' | 'during' | 'after';
/** From the first to the last thing the plan knows about. Null for a plan without a single date. */
export function phaseOf(plan: Trip, today: string): Phase | null {
  const dates = [...plan.days.map((d) => d.date), ...plan.stays.flatMap((s) => [s.start, s.end])].sort();
  if (!dates.length) return null;
  return today < dates[0]! ? 'before' : today > dates.at(-1)! ? 'after' : 'during';
}

/** The one thing to decide next on a day. */
export type Step =
  | { kind: 'transfer' }
  | { kind: 'choose'; block: Block }
  | { kind: 'stay'; stay: Stay; missing: 'address' | 'confirm' }
  | { kind: 'go'; id: string; left: number }
  | { kind: 'done'; seen: number }
  | { kind: 'free' }
  | { kind: 'past'; seen: number; of: number };

export function nextStep(view: DayView, seen: (id: string) => boolean, today: string): Step {
  const all = view.commitments.flatMap((b) => (b.kind === 'choice' ? (b.ids.some(seen) ? b.ids.filter(seen).slice(0, 1) : [b.id]) : b.ids));
  const visited = all.filter(seen).length;
  if (view.date < today) return { kind: 'past', seen: visited, of: all.length };
  if (view.day?.review) return { kind: 'transfer' };
  const missing = view.to && missingIn(view.to);
  const stay: Step | null = view.to && missing ? { kind: 'stay', stay: view.to, missing } : null;
  // While planning, where to sleep comes first. Out on the street the next door does, and the hotel waits its turn.
  if (stay && view.date > today) return stay;
  for (const b of view.commitments) {
    if (b.kind === 'choice') {
      if (!b.ids.some(seen)) return { kind: 'choose', block: b };
    } else {
      const next = b.ids.find((id) => !seen(id));
      if (next) return { kind: 'go', id: next, left: all.length - visited };
    }
  }
  return stay ?? (all.length ? { kind: 'done', seen: visited } : { kind: 'free' });
}

// ------------------------------------------------------------------ changing the calendar

const onDay = <P extends Trip>(plan: P, date: string, fn: (d: PlanDay) => PlanDay): P => ({ ...plan, days: plan.days.map((d) => (d.date === date ? fn(d) : d)) });
const withIds = (d: PlanDay, ids: string[]): PlanDay => ({ ...d, ids });
const reviewed = (d: PlanDay): PlanDay => {
  const next = { ...d };
  delete next.review;
  return next;
};
export const dayOf = (plan: Trip, id: string): PlanDay | undefined => plan.days.find((d) => d.ids.includes(id));

/** What goes along when a place changes day: its steps, the place it is a step of, the other side of an open choice. */
export function companions(index: GuideIndex, ids: string[], id: string): string[] {
  const head = index.head(id);
  const own = new Set([id, head, ...index.steps(head), ...index.options(id)]);
  return ids.filter((x) => own.has(x));
}

export interface MoveCheck {
  /** Everything that moves together. */
  group: string[];
  /** The way there has to be looked at again: she changes hotels on that day, or is in another city. */
  transfer: 'hotel-change' | 'other-city' | null;
  /** Optional visits of that day, which could give way. */
  optional: string[];
}

/** What to tell her before something lands on a day. Works for a move and for a place that is new to the plan. */
export function moveCheck(plan: Trip, index: GuideIndex, id: string, to: string): MoveCheck {
  const from = dayOf(plan, id);
  const group = from ? companions(index, from.ids, id) : [id];
  const city = index.cityOf(id)?.cityId;
  const citiesOf = (d: PlanDay | undefined) => new Set((d?.ids ?? []).filter((x) => !group.includes(x)).map((x) => index.cityOf(x)?.cityId));
  const day = plan.days.find((d) => d.date === to);
  const around = staysAround(plan.stays, to);
  const there = new Set([...citiesOf(day), around.from?.cityId, around.to?.cityId].filter((x) => !!x));
  const turning = plan.stays.some((s) => s.start === to || s.end === to);
  let transfer: MoveCheck['transfer'] = null;
  if (there.size) transfer = !there.has(city) ? 'other-city' : turning || there.size > 1 ? 'hotel-change' : null;
  else {
    // Nothing is known about that day itself: the nearest planned days on both sides tell where she will be.
    const known = plan.days.filter((d) => d.date !== to && citiesOf(d).size);
    const sides = [known.filter((d) => d.date < to).at(-1), known.find((d) => d.date > to)].filter((d): d is PlanDay => !!d);
    const same = sides.filter((d) => citiesOf(d).has(city)).length;
    if (sides.length) transfer = same === 0 ? 'other-city' : same < sides.length ? 'hotel-change' : null;
  }
  const optional = index.isOptional(index.head(id)) ? [] : blocksOf(index, (day?.ids ?? []).filter((x) => !group.includes(x))).flatMap((b) => (b.optional ? b.ids : []));
  return { group, transfer, optional };
}

/** Takes the whole group to another day, once. On a day of travel the new day asks to be looked at again. */
export function movePlace<P extends Trip>(plan: P, index: GuideIndex, id: string, to: string): P {
  const from = dayOf(plan, id);
  if (!from || from.date === to || !plan.days.some((d) => d.date === to)) return plan;
  const { group, transfer } = moveCheck(plan, index, id, to);
  return {
    ...plan,
    days: plan.days.map((d) => {
      const rest = d.ids.filter((x) => !group.includes(x));
      if (d.date === to) return { ...d, ids: [...rest, ...group], ...(transfer ? { review: true as const } : {}) };
      return rest.length === d.ids.length ? d : withIds(d, rest);
    }),
  };
}

const withStep = (index: GuideIndex, ids: string[], step: string): string[] => {
  const head = index.head(step);
  const order = [head, ...index.steps(head)];
  const before = order.slice(0, order.indexOf(step));
  const at = ids.reduce((last, x, i) => (before.includes(x) ? i : last), -1);
  return at < 0 ? [...ids, step] : [...ids.slice(0, at + 1), step, ...ids.slice(at + 1)];
};

/**
 * Puts a place on a day. A place already planned moves, with its group. A step goes where its place is. One side of a
 * choice takes the place of the other. Steps that are extras stay out until she asks for them.
 */
export function addPlace<P extends Trip>(plan: P, index: GuideIndex, id: string, to: string): P {
  const place = index.place(id);
  if (!place || !plan.days.some((d) => d.date === to)) return plan;
  if (dayOf(plan, id)) return movePlace(plan, index, id, to);
  if (place.partOf) {
    const home = dayOf(plan, place.partOf);
    const base = home ? plan : addPlace(plan, index, place.partOf, to);
    const date = home?.date ?? to;
    return onDay(base, date, (d) => (d.ids.includes(id) ? d : withIds(d, withStep(index, d.ids, id))));
  }
  const { transfer } = moveCheck(plan, index, id, to);
  const others = index.options(id).filter((x) => x !== id);
  const group = [id, ...index.steps(id).filter((x) => !index.isOptional(x))];
  return {
    ...plan,
    days: plan.days.map((d) => {
      const rest = d.ids.filter((x) => !others.includes(x) && !group.includes(x));
      if (d.date === to) return { ...d, ids: [...rest, ...group], ...(transfer ? { review: true as const } : {}) };
      return rest.length === d.ids.length ? d : withIds(d, rest);
    }),
  };
}

/** Leaves a visit out of the day, with its steps; a step alone is only skipped. */
export function takeOut<P extends Trip>(plan: P, index: GuideIndex, id: string): P {
  const day = dayOf(plan, id);
  if (!day) return plan;
  const gone = index.place(id)?.partOf ? [id] : companions(index, day.ids, id);
  return onDay(plan, day.date, (d) => withIds(d, d.ids.filter((x) => !gone.includes(x))));
}

/** Settles a choice: this one stays where the choice was, and the others leave the calendar. */
export function choose<P extends Trip>(plan: P, index: GuideIndex, id: string): P {
  const options = index.options(id);
  const day = plan.days.find((d) => d.ids.some((x) => options.includes(x)));
  if (!day || options.length < 2) return plan;
  const at = day.ids.findIndex((x) => options.includes(x));
  return {
    ...plan,
    days: plan.days.map((d) => {
      const rest = d.ids.filter((x) => !options.includes(x));
      if (d === day) return withIds(d, [...day.ids.slice(0, at).filter((x) => !options.includes(x)), id, ...day.ids.slice(at).filter((x) => !options.includes(x))]);
      return rest.length === d.ids.length ? d : withIds(d, rest);
    }),
  };
}

/** One step up or down among the visits of the same kind; the blocks stay whole. */
export function shift<P extends Trip>(plan: P, index: GuideIndex, id: string, delta: -1 | 1): P {
  const day = dayOf(plan, id);
  if (!day) return plan;
  const blocks = blocksOf(index, day.ids);
  const i = blocks.findIndex((b) => b.ids.includes(id));
  let j = i + delta;
  while (blocks[j] && blocks[j]!.optional !== blocks[i]!.optional) j += delta;
  if (!blocks[j]) return plan;
  const next = [...blocks];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return onDay(plan, day.date, (d) => withIds(d, next.flatMap((b) => b.ids)));
}

export const setNote = <P extends Trip>(plan: P, date: string, note: string): P =>
  onDay(plan, date, (d) => {
    const next = { ...d, note: tidy(note).slice(0, MAX_TEXT) };
    if (!next.note) delete (next as PlanDay).note;
    return next;
  });
/** She looked at the way there. */
export const settleDay = <P extends Trip>(plan: P, date: string): P => onDay(plan, date, reviewed);
/** Nothing planned on this day any more. The note stays. */
export const freeDay = <P extends Trip>(plan: P, date: string): P => onDay(plan, date, (d) => reviewed(withIds(d, [])));
export function addDay<P extends Trip>(plan: P, date: string): P {
  if (!isDay(date) || plan.days.length >= MAX_DAYS || plan.days.some((d) => d.date === date)) return plan;
  return { ...plan, days: [...plan.days, { date, ids: [] }].sort((a, b) => (a.date < b.date ? -1 : 1)) };
}
export const dropDay = <P extends Trip>(plan: P, date: string): P => ({ ...plan, days: plan.days.filter((d) => d.date !== date) });

export type StayDraft = Omit<Stay, 'id'> & { id?: string };
export type StayProblem = 'city' | 'dates' | 'name' | 'zh' | 'address';
/** Why a stay cannot be saved as it is. Confirming asks for more than writing it down. */
export function stayProblem(s: StayDraft, index: GuideIndex): StayProblem | null {
  if (!index.city(s.cityId)) return 'city';
  if (!isDay(s.start) || !isDay(s.end) || s.end <= s.start) return 'dates';
  if (![s.title, s.zh, s.address ?? ''].every(isText) || !(tidy(s.title) || tidy(s.zh))) return 'name';
  if (s.status === 'confirmed' && !tidy(s.zh)) return 'zh';
  if (s.status === 'confirmed' && !tidy(s.address ?? '')) return 'address';
  return null;
}
export function putStay<P extends Trip>(plan: P, draft: StayDraft): P {
  const { id: given, ...rest } = draft;
  const id = given ?? stayId(draft, new Set(plan.stays.map((s) => s.id)));
  const stay: Stay = { ...rest, id, title: tidy(rest.title), zh: tidy(rest.zh), address: tidy(rest.address ?? '') || null };
  return { ...plan, stays: [...plan.stays.filter((s) => s.id !== id), stay].sort((a, b) => (a.start === b.start ? 0 : a.start < b.start ? -1 : 1)) };
}
export const dropStay = <P extends Trip>(plan: P, id: string): P => ({ ...plan, stays: plan.stays.filter((s) => s.id !== id) });

// ------------------------------------------------------------------ what to look at

export type Finding =
  | { kind: 'transfer'; date: string }
  | { kind: 'stay-confirm'; stayId: string }
  | { kind: 'stay-address'; stayId: string }
  | { kind: 'stay-overlap'; stayId: string; date: string }
  | { kind: 'choice'; date: string; ids: string[] }
  | { kind: 'choice-twice'; date: string; ids: string[] }
  | { kind: 'place-twice'; date: string; ids: string[] }
  | { kind: 'step-alone'; date: string; ids: string[] }
  | { kind: 'two-cities'; date: string }
  | { kind: 'no-stay'; dates: string[] };

/** Doubts worth showing before a file is accepted, and later as a to-do list. None of them blocks anything. */
export function reviewTrip(trip: Trip, index: GuideIndex): Finding[] {
  const out: Finding[] = [];
  const seen = new Set<string>();
  for (const d of trip.days) {
    if (d.review) out.push({ kind: 'transfer', date: d.date });
    const again = d.ids.filter((id) => seen.has(id));
    if (again.length) out.push({ kind: 'place-twice', date: d.date, ids: again });
    const other = d.ids.filter((id) => !seen.has(id) && index.options(id).some((x) => x !== id && seen.has(x)));
    if (other.length) out.push({ kind: 'choice-twice', date: d.date, ids: other });
    for (const b of blocksOf(index, d.ids)) if (b.kind === 'choice') out.push({ kind: 'choice', date: d.date, ids: b.ids });
    const alone = d.ids.filter((id) => index.head(id) !== id && !d.ids.includes(index.head(id)));
    if (alone.length) out.push({ kind: 'step-alone', date: d.date, ids: alone });
    if (new Set(d.ids.map((id) => index.cityOf(id)?.cityId)).size > 1) out.push({ kind: 'two-cities', date: d.date });
    d.ids.forEach((id) => seen.add(id));
  }
  const stays = [...trip.stays].sort((a, b) => (a.start < b.start ? -1 : 1));
  stays.forEach((s, i) => {
    const missing = missingIn(s);
    if (missing) out.push({ kind: missing === 'address' ? 'stay-address' : 'stay-confirm', stayId: s.id });
    const before = stays.slice(0, i).find((x) => s.start < x.end);
    if (before) out.push({ kind: 'stay-overlap', stayId: s.id, date: s.start });
  });
  const nights = trip.days.slice(0, -1).map((d) => d.date).filter((date) => !trip.stays.some((s) => s.start <= date && date < s.end));
  if (nights.length) out.push({ kind: 'no-stay', dates: nights });
  return out;
}
