import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * On navigation to a new screen: start at the top and move focus to main so screen
 * readers announce the new content. The first load keeps the natural tab order
 * (skip link first). Line anchors manage their own focus.
 */
export function ScrollToTop() {
  const { pathname, search, hash } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (hash) return;
    window.scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [pathname, search, hash]);
  return null;
}
