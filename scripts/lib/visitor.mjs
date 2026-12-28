// Everybody the other suites play has already turned the first visit with Xiaomei down: it is only offered in scripts/e2e-tour.mjs.
export const TOUR_KEY = 'meihua.tour.xiaomei.v1';
/** @template {import('playwright-core').BrowserContext} C @param {C} ctx @returns {Promise<C>} */
export async function knowsXiaomei(ctx) {
  await ctx.addInitScript((key) => {
    try {
      if (localStorage.getItem(key) === null) localStorage.setItem(key, '{"status":"dismissed","step":0}');
    } catch {
      /* storage is blocked in this test */
    }
  }, TOUR_KEY);
  return ctx;
}
