import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { say } from '../components/Toaster';
import { useLocale } from '../i18n/locale';
import { startPersistence } from '../persistence/start';
import type { Step } from './copy';
import { currentTour, hasHistory, hideTour, offerTour, openTour, rereadTour, useTour } from './state';

const load = () => import('./Tour');
const Tour = lazy<ComponentType>(() => load().catch(() => ({ default: NotHere })));

/** The tour's code could not be read, without a network and before the app was stored: say so and leave the page alone. */
function NotHere() {
  const { t } = useLocale();
  useEffect(() => {
    hideTour();
    say(t('notOnDevice'));
  }, [t]);
  return null;
}

/** The app opened by its front door: not a link to somewhere, a search, a reload or a tab brought back. Read before the router rewrites the address. */
const frontDoor = (() => {
  if (typeof window === 'undefined') return false;
  const { pathname, search, hash } = window.location;
  const how = (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type ?? 'navigate';
  return ['/', '/dictionary'].includes(pathname) && !search && !hash && how === 'navigate';
})();

/** Marks the history entry that the tour adds, so that Back closes the tour instead of leaving the page. */
const isTourEntry = (state: unknown) => !!(state as { tour?: boolean } | null)?.tour;
/** Asked from the browser and not from the router, which may still be drawing the entry it has just added. */
export const onTourEntry = () => isTourEntry((window.history.state as { usr?: unknown } | null)?.usr);
export function useTourEntry() {
  const { pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  return () => {
    if (!onTourEntry()) void navigate({ pathname, search, hash }, { state: { ...(state as object | null), tour: true } });
  };
}
export function useOpenTour() {
  const enter = useTourEntry();
  return (step: Step) => {
    enter();
    openTour(step);
  };
}

/** Decides once whether to invite, and draws the tour over whatever page is there. */
export function TourHost() {
  const { open } = useTour();
  const { pathname, search } = useLocation();
  /** Nobody has used the app on this device, and the tour's code has arrived. */
  const [stranger, setStranger] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (!frontDoor || currentTour().saved) return;
    let gone = false;
    // Somebody who already began to use the page is not interrupted.
    busy.current = false;
    const note = () => {
      busy.current = true;
    };
    window.addEventListener('pointerdown', note, { once: true });
    window.addEventListener('keydown', note, { once: true });
    // Preferences and progress may still be coming back from the durable copy.
    void startPersistence()
      .then(hasHistory)
      .then(async (known) => {
        if (!known && (await load().catch(() => null)) && !gone) setStranger(true);
      });
    return () => {
      gone = true;
      window.removeEventListener('pointerdown', note);
      window.removeEventListener('keydown', note);
    };
  }, []);

  // Over the dictionary, not before it: on a slow connection the front door is still being left when the rest is known.
  useEffect(() => {
    if (!stranger || pathname !== '/dictionary' || search || busy.current) return;
    rereadTour();
    if (!currentTour().saved) offerTour();
  }, [stranger, pathname, search]);

  return open ? (
    <Suspense fallback={null}>
      <Tour />
    </Suspense>
  ) : null;
}
