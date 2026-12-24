import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** Brings a part of a page into view once it exists: its content may still be on the way. */
function reveal(id: string) {
  let frame = 0;
  const until = performance.now() + 4000;
  const look = () => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ block: 'start', behavior: 'auto' });
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    } else if (performance.now() < until) frame = requestAnimationFrame(look);
  };
  look();
  return () => cancelAnimationFrame(frame);
}

/** Back where the reader was, as soon as the page is long enough again. Any gesture of theirs ends the attempt. */
function resume(y: number) {
  let frame = 0;
  const until = performance.now() + 1500;
  const stop = () => cancelAnimationFrame(frame);
  const go = () => {
    window.scrollTo(0, y);
    if (Math.abs(window.scrollY - y) > 1 && performance.now() < until) frame = requestAnimationFrame(go);
  };
  go();
  const gestures = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const;
  for (const g of gestures) window.addEventListener(g, stop, { once: true, passive: true });
  return () => {
    stop();
    for (const g of gestures) window.removeEventListener(g, stop);
  };
}

/**
 * On navigation to a new screen: start at the top and move focus to main so screen
 * readers announce the new content. The first load keeps the natural tab order
 * (skip link first). Line anchors manage their own focus. The browser's Back returns to
 * the height the page was left at, and a page that only rewrites its own address (typing
 * in the search, choosing a filter) moves nothing and keeps the focus.
 */
export function ScrollToTop() {
  const { pathname, search, hash, key } = useLocation();
  const how = useNavigationType();
  const first = useRef(true);
  const page = useRef(pathname);
  const at = useRef(key);
  const heights = useRef(new Map<string, number>());

  useEffect(() => {
    const note = () => heights.current.set(at.current, window.scrollY);
    window.addEventListener('scroll', note, { passive: true });
    return () => window.removeEventListener('scroll', note);
  }, []);
  useLayoutEffect(() => {
    // A rewritten address is the same visit under a new key.
    if (how === 'REPLACE' && page.current === pathname) heights.current.set(key, window.scrollY);
    at.current = key;
  }, [key, how, pathname]);

  useEffect(() => {
    const same = page.current === pathname;
    page.current = pathname;
    if (first.current) {
      first.current = false;
      // An address opened directly at a part of a page: the browser looked before the page was drawn.
      return hash && !hash.startsWith('#line-') && hash !== '#main' ? reveal(decodeURIComponent(hash.slice(1))) : undefined;
    }
    if (how === 'REPLACE' && same && !hash) return;
    // The song page finds and focuses its own lines.
    if (hash.startsWith('#line-')) return;
    if (hash) return reveal(decodeURIComponent(hash.slice(1)));
    document.getElementById('main')?.focus({ preventScroll: true });
    const before = how === 'POP' ? heights.current.get(key) : undefined;
    if (before) return resume(before);
    window.scrollTo(0, 0);
    // The key changes with the address; only a new address counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, search, hash]);
  return null;
}
