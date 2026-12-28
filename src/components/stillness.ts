/** Keeps things where the reader's finger left them while a list opens and closes around them. */

const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The element that scrolls around this one: a panel, or the page. */
function scrollerOf(el: Element): Element {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY) && p !== document.body && p !== document.documentElement) return p;
  }
  return document.scrollingElement ?? document.documentElement;
}

/** Scrolls so that `el` is again `top` pixels from the top of the screen. Returns what could not be undone. */
export function holdStill(el: HTMLElement, top: number): number {
  const off = el.getBoundingClientRect().top - top;
  if (Math.abs(off) < 0.5) return 0;
  scrollerOf(el).scrollTop += off;
  const left = top - el.getBoundingClientRect().top;
  return Math.abs(left) < 1 ? 0 : left;
}

/** At the very top of a page there is nothing to scroll back: what follows `from` glides to its place instead. */
export function slideFrom(from: HTMLElement, by: number) {
  if (calm()) return;
  let li = from.closest('li')?.nextElementSibling ?? null;
  for (let n = 0; li && n < 24; n++, li = li.nextElementSibling) {
    (li as HTMLElement).animate?.([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
  }
}

/** Only when the answer would open under the bar at the bottom: the page moves just enough to show all of it, and never so far that the word itself leaves. */
export function showPanel(button: HTMLElement): (() => void) | void {
  const timer = window.setTimeout(() => {
    const panel = document.getElementById(button.getAttribute('aria-controls') ?? '');
    const answer = panel?.firstElementChild?.lastElementChild;
    if (!panel || !answer) return;
    const bar = document.querySelector('.mh-rail')?.getBoundingClientRect();
    const floor = !button.closest('dialog') && bar && bar.width > bar.height ? bar.top : window.innerHeight;
    const ceiling = button.closest('dialog') ? 0 : (document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0);
    const hidden = Math.min(answer.getBoundingClientRect().bottom + 10 - floor, button.getBoundingClientRect().top - ceiling);
    if (hidden > 0) scrollerOf(button).scrollBy({ top: hidden, behavior: calm() ? 'instant' : 'smooth' });
  }, calm() ? 0 : 190);
  return () => window.clearTimeout(timer);
}
