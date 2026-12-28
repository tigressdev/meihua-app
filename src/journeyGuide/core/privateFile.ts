/**
 * The private file: the whole trip in one place, for the reader alone. The general backup never contains any of it,
 * and this file is only written when she asks. It also reads a bare trip file (meihua.trip/1), which is how a calendar
 * prepared elsewhere comes in.
 */
import { TRIP_ZONE } from './chinaTime';
import { goodError, validPoint, type Target } from './geo';
import type { GuideIndex } from './guide';
import { checkTrip, MAX_TEXT, MAX_TRIP_BYTES, PLAN_ID, tidy, TRIP_SCHEMA, type Plan, type Trip, type TripProblem } from './trip';

/** One visit she ticked off. It says nothing about the passport: a stamp is another decision. */
export interface Visit {
  planId: typeof PLAN_ID;
  poiId: string;
  at: number;
}
/** The one point she marked at a base. `id` names the base: stay:<id>, or city:<id> where no hotel is confirmed. */
export interface Pin extends Target {
  id: string;
  verification: 'user-pin';
  label: string;
  at: number;
}

export const PRIVATE_FORMAT = 'meihua-private';
const VERSION = 1;
const PIN_ID = /^(stay:[\w.-]{1,60}|city:W\d{4})$/;

export interface PrivateData {
  plan: Pick<Plan, 'days' | 'stays' | 'paused'> | null;
  visits: Visit[];
  pins: Pin[];
}
export type PrivateResult = ({ ok: true; kind: 'backup' | 'trip'; paused: boolean; trip: Trip | null } & Pick<PrivateData, 'visits' | 'pins'>) | { ok: false; problem: TripProblem; at?: string };

export function writePrivate({ plan, visits, pins }: PrivateData, now = new Date()): { name: string; text: string } {
  const trip = plan && { schema: TRIP_SCHEMA, timeZone: TRIP_ZONE, days: plan.days, stays: plan.stays, paused: plan.paused };
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const file = { format: PRIVATE_FORMAT, version: VERSION, createdAt: now.toISOString(), trip, visits: visits.map(({ poiId, at }) => ({ poiId, at })), pins };
  return { name: `private-meihua-${day}.json`, text: JSON.stringify(file, null, 1) };
}

const time = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0;

export function readPrivate(text: string, index: GuideIndex): PrivateResult {
  if (new TextEncoder().encode(text).length > MAX_TRIP_BYTES) return { ok: false, problem: 'too-big' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, problem: 'not-json' };
  }
  const file = raw as Record<string, unknown> | null;
  if (file?.format !== PRIVATE_FORMAT) {
    const r = checkTrip(raw, index);
    return r.ok ? { ok: true, kind: 'trip', paused: false, trip: r.trip, visits: [], pins: [] } : r;
  }
  if (typeof file.version !== 'number' || file.version > VERSION) return { ok: false, problem: 'newer' };
  if (!Array.isArray(file.visits) || !Array.isArray(file.pins) || file.visits.length > 1000 || file.pins.length > 200) return { ok: false, problem: 'marks' };
  let trip: Trip | null = null;
  if (file.trip != null) {
    const r = checkTrip(file.trip, index, { noDays: true });
    if (!r.ok) return r;
    trip = r.trip;
  }
  const visits: Visit[] = [];
  for (const v of file.visits as Record<string, unknown>[]) {
    if (typeof v?.poiId !== 'string' || !index.has(v.poiId) || !time(v.at)) return { ok: false, problem: 'marks' };
    visits.push({ planId: PLAN_ID, poiId: v.poiId, at: v.at });
  }
  const pins: Pin[] = [];
  for (const p of file.pins as Record<string, unknown>[]) {
    const { id, lat, lon, crs, accuracy, label, at } = p ?? {};
    const point = { lat, lon, crs } as Pin;
    if (typeof id !== 'string' || !PIN_ID.test(id) || !validPoint(point) || !goodError(accuracy) || !time(at) || typeof label !== 'string' || label.length > MAX_TEXT) return { ok: false, problem: 'marks' };
    pins.push({ id, lat: point.lat, lon: point.lon, crs: 'WGS84', accuracy, verification: 'user-pin', label: tidy(label), at });
  }
  return { ok: true, kind: 'backup', paused: (file.trip as { paused?: unknown } | null)?.paused === true, trip, visits, pins };
}
