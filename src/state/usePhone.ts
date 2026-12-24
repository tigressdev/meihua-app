import { useSyncExternalStore } from 'react';

/** The width at which the four destinations move to the bottom of the screen (styles/app.css). */
const query = typeof window === 'undefined' ? null : window.matchMedia('(max-width: 760px)');
const subscribe = (fn: () => void) => {
  query?.addEventListener('change', fn);
  return () => query?.removeEventListener('change', fn);
};
export const usePhone = () => useSyncExternalStore(subscribe, () => !!query?.matches, () => false);
