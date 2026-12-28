// What is wrong with the layout of an open page, for the browser suites. The first two functions run inside the page.

/** What sticks out, is cut, stands in a column of single letters or is too small for a finger. @param {string} targets what has to be touched */
export const layoutFaults = (targets) => {
  const out = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page ${document.documentElement.scrollWidth}`);
  const slides = (x) => x && (/auto|scroll/.test(getComputedStyle(x).overflowX) || slides(x.parentElement));
  const name = (e) => `${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).split(' ')[0]}`;
  for (const e of document.querySelectorAll('main :is(button, a, select, p, h1, h2, h3, h4, summary, li, img), .topbar :is(button, a), .mh-rail a')) {
    if (!e.checkVisibility() || e.closest('.sr-only, [aria-hidden=true]')) continue;
    const r = e.getBoundingClientRect();
    if (!r.width || slides(e)) continue;
    // The drawings and the pictures go on to the edge of the screen on purpose.
    if ((r.left < -1 || r.right > innerWidth + 1) && e.tagName !== 'IMG') out.push(`${name(e)} ${Math.round(r.left)}…${Math.round(r.right)}`);
    const st = getComputedStyle(e);
    // A title that is only there for who listens is one pixel wide.
    if (r.width > 2 && /hidden|clip/.test(st.overflowX) && e.scrollWidth > e.clientWidth + 1 && st.textOverflow !== 'ellipsis' && e.textContent.trim()) out.push(`cut ${name(e)}`);
  }
  // A name set one letter under the other.
  for (const e of document.querySelectorAll('main :is(p, h1, h2, h3, h4, a, button, .jg-place-names > span, .mh-atlas span)')) {
    const r = e.getBoundingClientRect();
    const size = parseFloat(getComputedStyle(e).fontSize);
    if (e.checkVisibility() && r.width > 2 && r.width < 3 * size && r.height > 5 * size && e.textContent.trim().length > 4) out.push(`column ${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  for (const e of document.querySelectorAll(targets)) {
    const r = e.getBoundingClientRect();
    if (e.checkVisibility() && r.width && (r.width < 43.5 || r.height < 43.5)) out.push(`small ${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  return [...new Set(out)];
};

/** At the end of the page: what of its last lines is under the bar at the bottom. */
export const underTheBar = () => {
  const rail = document.querySelector('.mh-rail').getBoundingClientRect();
  if (rail.height > innerHeight / 2) return [];
  return [...document.querySelectorAll('main :is(button, a, p)')]
    .filter((e) => e.checkVisibility() && !e.closest('.sr-only') && e.getBoundingClientRect().height)
    .slice(-3)
    .filter((e) => e.getBoundingClientRect().bottom > rail.top + 1)
    .map((e) => `covered ${e.className || e.tagName}`);
};

/** The last line of the page, once nothing that arrives late makes it longer. */
export const toEnd = (page) =>
  page.evaluate(async () => {
    for (let last = 0, still = 0, n = 0; still < 6 && n < 180; n++) {
      const h = document.documentElement.scrollHeight;
      still = h === last ? still + 1 : 0;
      last = h;
      window.scrollTo(0, h);
      await new Promise(requestAnimationFrame);
    }
  });

/** Twelve screens: phones, a phone on its side, a tablet, a desk, larger letters, and phones with the page at twice its size. */
export const SCREENS = [
  [320, 568],
  [360, 780],
  [390, 844],
  [430, 932],
  [440, 956],
  [844, 390],
  [768, 1024],
  [1366, 768],
  [390, 844, 2],
  [683, 384, 1.5],
  // 390 and 440 px with the page at twice its size.
  [195, 422],
  [220, 478],
];
