import { useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import { say } from '../../components/Toaster';
import { addStrings, useLocale } from '../../i18n/locale';
import { dayLabel } from '../core/chinaTime';
import type { DayView } from '../core/trip';
import type { Outcome } from '../store/journal';
import { JOURNEY_STRINGS } from '../strings';

addStrings(JOURNEY_STRINGS);

/** The words of the journey: everything useLocale gives, plus numbers and days. */
export function useWords() {
  const l = useLocale();
  const { t, locale } = l;
  return useMemo(
    () => ({
      ...l,
      /** "1 lugar", "3 lugares". */
      count: (key: string, n: number, values?: Record<string, string | number>) => t(n === 1 && `${key}_1` in JOURNEY_STRINGS ? `${key}_1` : key, { n, ...values }),
      /** "qua., 7 de mai." */
      day: (date: string, style?: Intl.DateTimeFormatOptions) => dayLabel(date, locale, style),
      /** The moment something was marked, in the time of the device. */
      moment: (at: number) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(at),
    }),
    [l, t, locale],
  );
}

/** Runs a change of the trip and says what became of it, with the way back. False when nothing could be written. */
export function useAct() {
  const { t } = useLocale();
  return useCallback(
    async (work: Promise<Outcome>, done?: string): Promise<boolean> => {
      const r = await work;
      if (r.kept === 'failed') say(t('jg_notKept'));
      else if (r.changed && (done || r.kept === 'memory')) {
        say([done, r.kept === 'memory' ? t('jg_memory') : ''].filter(Boolean).join(' '), { label: t('undo'), run: () => void r.undo() });
      }
      return r.kept !== 'failed';
    },
    [t],
  );
}

/** Closes the panel around `ref` through the browser, which then gives the focus back to the button that opened it. */
export function useShut(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const shut = useCallback(() => {
    const d = ref.current?.closest('dialog');
    if (d?.open && typeof d.close === 'function') d.close();
    else onClose();
  }, [onClose]);
  return { ref, shut };
}

/** Where a day happens, in the order it happens: on a day of travel, from one city to the other. */
export function cityLine(view: DayView, nameOf: (cityId: string) => string): string {
  const [from, to] = [view.from?.cityId, view.to?.cityId];
  if (from && to && from !== to) return [from, ...view.cities.filter((x) => x !== from && x !== to), to].map(nameOf).join(' → ');
  return view.cities.map(nameOf).join(' · ');
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Room for two columns: the summary of the city on the left, the plan on the right. The same widths are in journey.css.
 * Between them the menu of the app stands beside the page, and what is left is narrower than at 800.
 */
const query = typeof window === 'undefined' ? null : (window.matchMedia?.('(min-width: 800px) and (max-width: 860px), (min-width: 1000px)') ?? null);
const subscribe = (fn: () => void) => {
  query?.addEventListener('change', fn);
  return () => query?.removeEventListener('change', fn);
};
export const useWide = () => useSyncExternalStore(subscribe, () => !!query?.matches, () => false);

/** Rounded to what the reading can really tell: tens of metres, then tenths of a kilometre. */
export function metres(m: number, locale: string): string {
  if (m < 1000) return `${m < 100 ? Math.round(m) : Math.round(m / 10) * 10} m`;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(m / 1000)} km`;
}
