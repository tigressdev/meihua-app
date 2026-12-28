/** Dates of a trip are days in China, whatever time zone the phone is in. No library, no screen: usable in any app. */
export const TRIP_ZONE = 'Asia/Shanghai';
const DAY = 86_400_000;
/** China keeps one time all year round. */
const OFFSET = 8 * 3_600_000;

/** The day in China at a given moment, as YYYY-MM-DD. */
export function chinaDate(at: Date | number = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TRIP_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** A real day of the calendar, written YYYY-MM-DD. */
export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
/** Whole days from `a` to `b`; negative when `b` comes first. */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
/** Milliseconds until the day changes in China: a page left open moves on to the new one. */
export const untilTomorrow = (now = Date.now()) => DAY - ((now + OFFSET) % DAY);

/** A day of the trip in words. The day is already the Chinese one, so it is written without converting it again. */
export const dayLabel = (day: string, locale: string, style: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...style }).format(new Date(`${day}T00:00:00Z`));
