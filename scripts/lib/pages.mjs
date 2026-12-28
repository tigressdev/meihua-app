// Opens pages for the browser suites. One that does not finish in time says what it was still waiting for, so that a
// failure on a busy machine and one of the app can be told apart from the report alone.

const asked = new WeakMap();
/** @param {import('playwright-core').Page} page */
const follow = (page) => {
  const open = new Map();
  asked.set(page, open);
  page.on('request', (r) => open.set(r, Date.now()));
  const over = (r) => open.delete(r);
  page.on('requestfinished', over);
  page.on('requestfailed', over);
  return open;
};

/** @param {import('playwright-core').Page} page @param {string} url */
export async function openPage(page, url) {
  const open = asked.get(page) ?? follow(page);
  open.clear();
  const from = Date.now();
  try {
    return await page.goto(url);
  } catch (e) {
    const waiting = [...open].map(([r, t]) => `${new URL(r.url()).pathname} since ${((t - from) / 1000).toFixed(1)}s`);
    const inside = await Promise.race([
      page.evaluate(() => ({
        state: document.readyState,
        images: [...document.images].filter((i) => !i.complete).map((i) => i.currentSrc || i.src),
        fonts: document.fonts.status,
        shown: document.querySelector('main')?.innerText.slice(0, 60) ?? null,
      })),
      new Promise((done) => setTimeout(done, 3000, 'the page does not answer')),
    ]).catch((x) => String(x));
    throw new Error(`${url} took ${((Date.now() - from) / 1000).toFixed(1)}s. Still asked for: ${waiting.join(', ') || 'nothing'}. Inside: ${JSON.stringify(inside)}. ${e.message}`, { cause: e });
  }
}
