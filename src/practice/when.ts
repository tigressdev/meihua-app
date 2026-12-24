import { DAY, endOfDay } from '../learning/scheduler';

/** "still today", "tomorrow" or a date, in the reader's own calendar. */
export function whenKey(at: number, now = Date.now()): { key: 'px_whenNow' | 'px_whenTomorrow' | 'px_whenDate'; date?: Date } {
  const tonight = endOfDay(now);
  if (at <= tonight) return { key: 'px_whenNow' };
  if (at <= endOfDay(tonight + DAY / 2)) return { key: 'px_whenTomorrow' };
  return { key: 'px_whenDate', date: new Date(at) };
}
