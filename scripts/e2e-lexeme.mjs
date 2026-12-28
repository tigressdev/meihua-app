// Words consulted where they stand: the eleven points of the brief of 2026-12-24, in a real browser with the real
// files. Run through scripts/e2e-all.mjs (suite "lexeme").
//   E2E_ONLY=places,rules,keeps,links,320,375,390,430,440,large,offline   E2E_JSON=<file>   SHOTS=<folder>
import { chromium } from 'playwright-core';
import { AxeBuilder } from '@axe-core/playwright';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { knowsXiaomei } from './lib/visitor.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const only = (process.env.E2E_ONLY ?? 'places,rules,cells,speeds,keeps,links,320,375,390,430,440,large,offline').split(',');
const SHOTS = process.env.SHOTS ?? join(root, 'e2e-shots');
mkdirSync(SHOTS, { recursive: true });
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 600) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${String(detail).slice(0, 600)}`}`);
};
const browser = await chromium.launch({ executablePath: chrome, args: ['--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const open = async (path, { width = 440, height = 956, ...extra } = {}) => {
  const ctx = await knowsXiaomei(await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, locale: 'pt-BR', hasTouch: width < 1000, isMobile: width < 1000, ...extra }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await go(page, path);
  return { ctx, page, errors };
};
const go = async (page, path) => {
  await page.goto(BASE + path);
  await page.locator('main :is(.lexeme-word, .signs-row button, h1)').first().waitFor({ state: 'attached' });
  await page.waitForFunction(() => !document.querySelector('main .loading-line'), null, { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready.then(() => 0));
};
const part = async (name, run) => {
  if (only.includes(name)) await run();
};
const top = (l) => l.evaluate((e) => e.getBoundingClientRect().top);
/** The state that opening a word must not touch. */
const place = (page) => page.evaluate(() => ({ url: location.href, steps: history.length }));
const same = (a, b) => a.url === b.url && a.steps === b.steps;
/** Puts a word near the middle of the screen, away from the bars. */
const centre = async (page, l) => {
  await l.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await page.waitForTimeout(60);
};

/** Where a thing comes to rest. On a slow machine an answer is still unfolding after any fixed pause. */
const rest = async (page, l) => {
  let was = await top(l);
  for (let still = 0, t = 0; still < 5 && t < 5000; t += 60) {
    await page.waitForTimeout(60);
    const y = await top(l);
    still = y === was ? still + 1 : 0;
    was = y;
  }
  return was;
};

/** Every kind of page where a word used to lead away. The group is the list whose words close one another. */
const PLACES = {
  dictionary: ['/dictionary', '.results'],
  search: ['/dictionary?q=porta', '.results'],
  characters: ['/hanzi', '.lexemes-grid'],
  radicals: ['/radicals', '.lexemes-grid'],
  radical: ['/radical/R085', 'main .lexemes:has(li:nth-child(2))'],
  'entry page': ['/e/W0001', 'main .lexemes:has(li:nth-child(2))'],
  city: ['/journey/W0001', 'main .lexemes:has(li:nth-child(2))'],
  'culture topic': ['/culture/painting', 'main .lexemes:has(li:nth-child(2))'],
  article: ['/culture/history/north-south', 'main .lexemes:has(li:nth-child(2))'],
  'travel, in a city': ['/travel?city=W0001', '.here .lexemes'],
  scene: ['/travel/scene-airport', '.signs'],
  pronunciation: ['/pronunciation', 'main .lexemes:has(li:nth-child(2))'],
};

await part('places', async () => {
  await Promise.all(
    Object.entries(PLACES).map(async ([name, [path, group]]) => {
      const { ctx, page, errors } = await open(path);
      const list = page.locator(group).first();
      const words = list.locator('button[aria-expanded]');
      await words.first().waitFor();
      const before = await place(page);
      const [a, b] = [words.nth(0), words.nth(1)];
      await centre(page, a);
      await a.tap();
      check(`${name}: a word opens below itself`, (await a.getAttribute('aria-expanded')) === 'true');
      const panel = list.locator(`[id="${await a.getAttribute('aria-controls')}"]`);
      await panel.locator('.lexeme-gloss').waitFor();
      check(`${name}: 1. the address and the history stay`, same(before, await place(page)));
      check(`${name}: the sound, the translation and nothing else`, (await panel.locator('button, a, select, input').count()) === 1 && (await panel.locator('.audio-btn').count()) === 1 && (await panel.locator('.lexeme-gloss').innerText()).trim().length > 0 && !(await page.locator('dialog').count()));
      check(`${name}: nothing plays by itself`, !(await page.locator('[data-state=playing], [data-state=loading]').count()));
      const play = panel.locator('.audio-btn');
      if (await play.isEnabled()) {
        await play.tap();
        await page.waitForTimeout(120);
        check(`${name}: 2. playing leaves the word open`, (await a.getAttribute('aria-expanded')) === 'true' && ['playing', 'loading', 'idle'].includes(await play.getAttribute('data-state')), await play.getAttribute('data-state'));
      }
      await page.waitForTimeout(220);
      // On the screen before it is measured: otherwise the tap itself brings it there, which is not the page moving.
      await centre(page, b);
      const y = await top(b);
      await b.tap();
      // From the first frame to the last, the word under the finger stays where it was.
      const moved = await b.evaluate(async (e, from) => {
        let most = 0;
        for (const end = performance.now() + 450; performance.now() < end; ) {
          await new Promise(requestAnimationFrame);
          most = Math.max(most, Math.abs(e.getBoundingClientRect().top - from));
        }
        return most;
      }, y);
      const atTop = await page.evaluate(() => scrollY < 1);
      check(`${name}: 7. the word stays under the finger while another closes`, moved <= 2 || atTop, `${moved}px`);
      check(`${name}: 3. only one word is open in the group`, (await list.locator('button[aria-expanded=true]').count()) === 1 && (await b.getAttribute('aria-expanded')) === 'true');
      await b.tap();
      await page.waitForTimeout(300);
      check(`${name}: a second tap closes it, and still nothing moved`, (await list.locator('button[aria-expanded=true]').count()) === 0 && !(await list.locator('.lexeme-gloss').count()) && same(before, await place(page)));
      check(`${name}: no script error`, !errors.length, errors.join(' | '));
      await ctx.close();
    }),
  );
});

await part('rules', async () => {
  // Position: far down a long list, and right above the bottom bar.
  const { ctx, page } = await open('/dictionary');
  const word = (n) => page.locator('.results .lexeme-word').nth(n);
  await centre(page, word(20));
  await word(20).tap();
  const [y, scroll] = [await rest(page, word(24)), await page.evaluate(() => scrollY)];
  await word(24).tap();
  const yDown = await rest(page, word(24));
  check('7. opening a word further down keeps it at the same height', Math.abs(yDown - y) <= 1 && scroll > 200, `${yDown} ${y}`);
  const yUp = await rest(page, word(22));
  await word(22).tap();
  const yUpAfter = await rest(page, word(22));
  check('7. and a word further up', Math.abs(yUpAfter - yUp) <= 1, `${yUpAfter} ${yUp}`);
  await word(22).tap();
  await rest(page, word(30));
  await page.evaluate(() => {
    const bar = document.querySelector('.mh-rail').getBoundingClientRect().top;
    const w = document.querySelectorAll('.results .lexeme-word')[30];
    scrollBy({ top: w.getBoundingClientRect().bottom - bar + 4, behavior: 'instant' });
  });
  await word(30).tap();
  await page.waitForTimeout(700);
  const seen = await page.evaluate(() => document.querySelector('.lexeme[data-open] .lexeme-answer').getBoundingClientRect().bottom <= document.querySelector('.mh-rail').getBoundingClientRect().top);
  check('an answer that would open behind the bottom bar is brought into view', seen);

  // Speed: the one chosen in the preferences.
  await page.addInitScript(() => {
    window.__rates = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.__rates.push([new URL(this.src).pathname, this.playbackRate]);
      return play.call(this);
    };
  });
  await go(page, '/settings');
  await page.getByRole('button', { name: '0,75×' }).last().tap();
  await go(page, '/dictionary');
  await word(0).tap();
  await page.locator('.lexeme[data-open] .audio-btn').tap();
  await page.waitForFunction(() => window.__rates.length);
  const [src, rate] = (await page.evaluate(() => window.__rates))[0];
  check('the local MP3 plays at the global speed', rate === 0.75 && /^\/audio\/.+\.mp3$/.test(src), `${src} ${rate}`);

  // Language and phonetics.
  const face = async () => [await word(0).innerText(), await page.locator('.lexeme[data-open] .lexeme-gloss').innerText()].map((x) => x.replace(/\s+/g, ' ').trim()).join(' · ');
  check('4. and 5. Portuguese: own phonetics and Portuguese translation', (await face()) === '北京 bêi djing · Pequim', await face());
  await page.locator('.prefs-toggle').tap();
  await page.selectOption('#lang-nav', 'en');
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  await page.locator('.prefs-toggle').tap();
  const en = await face();
  check('4. and 5. English: the open word changes with the language, phonetics too', / · Beijing$/.test(en) && !en.includes('bêi') && !/[āēīōūǎěǐǒǔ]|[a-z][1-5]\b/.test(en), en);
  await ctx.close();

  // Keyboard, and what a screen reader is told.
  const desk = await open('/dictionary', { width: 1366, height: 768 });
  const b = desk.page.locator('.results .lexeme-word').first();
  await b.focus();
  await desk.page.keyboard.press('Enter');
  await desk.page.waitForTimeout(250);
  check('keyboard: Enter opens and the focus stays', (await b.getAttribute('aria-expanded')) === 'true' && (await b.evaluate((e) => e === document.activeElement)));
  await desk.page.keyboard.press('Tab');
  check('keyboard: Tab goes from the word to its sound', await desk.page.evaluate(() => document.activeElement.classList.contains('audio-btn')));
  await desk.page.keyboard.press('Tab');
  check('keyboard: and then to the next word', await desk.page.evaluate(() => document.activeElement === document.querySelectorAll('.results .lexeme-word')[1]));
  const axe = await new AxeBuilder({ page: desk.page }).analyze();
  check('axe: dictionary with an open word', !axe.violations.length, axe.violations.map((v) => `${v.id}: ${v.nodes[0].target}`).join(' | '));
  await desk.ctx.close();

  // Without movement, for whoever asked the device for it.
  const calm = await open('/dictionary', { reducedMotion: 'reduce' });
  const times = await calm.page.evaluate(() => [...document.querySelectorAll('.lexeme-panel, .lexeme-chevron, .lexeme-word')].map((e) => getComputedStyle(e).transitionDuration).filter((d) => d.split(',').some((x) => parseFloat(x) > 0.02)));
  check('reduced motion: words open without a transition', !times.length, times.slice(0, 3).join());
  await calm.ctx.close();
});

await part('cells', async () => {
  // Characters and radicals: the answer has a line of its own, so the other cells of the row stay as they were.
  for (const path of ['/hanzi', '/radicals']) for (const width of [320, 390, 440, 1366]) {
    const { ctx, page } = await open(path, { width, height: 844, reducedMotion: 'reduce' });
    const grid = page.locator('.lexemes-grid').first();
    const cells = grid.locator('.lexeme-word');
    await cells.first().waitFor();
    const boxes = () => cells.evaluateAll((l) => l.slice(0, 24).map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top + scrollY, r.width, r.height].map(Math.round); }));
    const before = await boxes();
    const bad = [];
    for (const i of [0, 1, 2, 4]) {
      await centre(page, cells.nth(i));
      await cells.nth(i).click();
      await page.waitForTimeout(40);
      const now = await boxes();
      const row = before.map((b, j) => [b, j]).filter(([b]) => b[1] === before[i][1]).map(([, j]) => j);
      const off = now[row[0]][1] - before[row[0]][1];
      if (row.some((j) => now[j].join() !== [before[j][0], before[j][1] + off, before[j][2], before[j][3]].join())) bad.push(`${i}: the row changed`);
      const r = await page.evaluate(() => { const p = document.querySelector('.lexemes-grid .lexeme-panel[data-open]').getBoundingClientRect(); const w = document.activeElement.getBoundingClientRect(); const g = document.querySelector('.lexemes-grid').getBoundingClientRect(); return { under: p.top - w.bottom, wide: p.width - g.width, high: p.height, focus: document.activeElement.getAttribute('aria-expanded') }; });
      if (r.under < 0 || r.under > 16 || Math.abs(r.wide) > 1 || r.high > 130 || r.focus !== 'true') bad.push(`${i}: ${JSON.stringify(r)}`);
    }
    check(`${path} ${width}: the row keeps its shape, one band under it, focus on the cell`, !bad.length, bad.join(' | '));
    if (width === 390) { const axe = await new AxeBuilder({ page }).include('.lexemes-grid').analyze(); check(`axe: ${path} with an open cell`, !axe.violations.length, axe.violations.map((v) => v.id).join()); }
    await ctx.close();
  }
});

await part('speeds', async () => {
  for (const speed of ['0,75×', '0,9×', '1×']) {
    const { ctx, page } = await open('/settings');
    await page.getByRole('button', { name: speed, exact: true }).last().tap();
    await go(page, '/dictionary');
    const words = page.locator('.results .lexeme-word');
    await centre(page, words.nth(20));
    await page.evaluate(() => { window.__a = []; const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.__a.push(this); return play.call(this); }; });
    const moves = [];
    const still = async (l, act) => { const y = await top(l); await act(); await page.waitForTimeout(320); moves.push(Math.abs((await top(l)) - y)); };
    await still(words.nth(20), () => words.nth(20).tap());
    await still(words.nth(22), () => words.nth(22).tap());
    const sound = page.locator('.lexeme[data-open] .audio-btn');
    await still(sound, () => sound.tap());
    await page.waitForFunction(() => window.__a.length && !window.__a[0].paused);
    const rate = await page.evaluate(() => window.__a[0].playbackRate);
    await still(sound, () => sound.tap());
    const paused = await page.evaluate(() => window.__a[0].paused);
    await still(words.nth(22), () => words.nth(22).tap());
    check(`${speed}: open, switch, play, pause and close without a jump`, rate === parseFloat(speed.replace(',', '.')) && paused && moves.every((m) => m <= 1.5), `${rate} ${paused} ${moves}`);
    await ctx.close();
  }
});

await part('keeps', async () => {
  // 9. What the reader has saved is the same after a tour of words, in the database and in the older copy.
  const { ctx, page } = await open('/journey/W0001');
  await page.getByRole('button', { name: /Carimbar visita/ }).first().tap();
  await page.evaluate(
    () =>
      new Promise((done, fail) => {
        const r = indexedDB.open('meihua');
        r.onerror = () => fail(r.error);
        r.onsuccess = () => {
          const tx = r.result.transaction(['favorites', 'travelPocket', 'sessions'], 'readwrite');
          ['entry:W0304', 'city:W0001', 'entry:E0087'].forEach((id, i) => tx.objectStore('favorites').put({ id, addedAt: i, updatedAt: i, pinned: i === 1 }));
          ['entry:E0087', 'entry:E0061'].forEach((id, i) => tx.objectStore('travelPocket').put({ id, addedAt: i, updatedAt: i, position: i }));
          tx.objectStore('sessions').put({ id: 'kept-1', createdAt: 1, updatedAt: 1, finishedAt: 1, plan: { mode: 'today', size: 5, seed: 7 }, queue: ['recognition|W0106'], position: 1, answers: [], activeMs: 0 });
          tx.oncomplete = () => (r.result.close(), done());
        };
      }),
  );
  const kept = () =>
    page.evaluate(
      () =>
        new Promise((done) => {
          const r = indexedDB.open('meihua');
          r.onsuccess = async () => {
            const names = ['favorites', 'travelPocket', 'sessions', 'progress'];
            const tx = r.result.transaction(names);
            const all = await Promise.all(names.map((n) => new Promise((ok) => { const g = tx.objectStore(n).getAll(); g.onsuccess = () => ok(g.result); })));
            r.result.close();
            done(JSON.stringify([all, localStorage.getItem('meihua.progress')]));
          };
        }),
    );
  await page.waitForTimeout(400);
  const before = await kept();
  for (const path of ['/dictionary', '/journey/W0001', '/travel/scene-airport']) {
    await go(page, path);
    const b = page.locator(':is(.lexeme-word, .signs-row button)[aria-expanded]');
    for (const n of [0, 1, 1]) await b.nth(n).tap();
  }
  await page.waitForTimeout(400);
  const after = await kept();
  check('9. stamps, favourites, pocket and practice are untouched', after === before && before.includes('W0304') && before.includes('kept-1'), `${before.slice(0, 250)} → ${after.slice(0, 250)}`);

  // Favourites and recent words answer in place too.
  await go(page, '/pocket');
  const fav = page.locator('.fav-row .lexeme').first();
  await fav.waitFor();
  const at = await place(page);
  await fav.locator('.lexeme-word').tap();
  check('favourites: a saved word opens in place', (await fav.locator('.lexeme-gloss').innerText()).length > 1 && same(at, await place(page)));
  const recent = page.locator('.lexemes .lexeme-word[aria-expanded]').last();
  await recent.tap();
  check('recent words: they open in place', (await recent.getAttribute('aria-expanded')) === 'true' && same(at, await place(page)));

  // An exercise does not give its answer away: no word can be opened before the attempt.
  await go(page, '/e/W0106');
  await page.evaluate(() => scrollTo({ top: 300, behavior: 'instant' }));
  await page.locator('.practice-link').first().tap();
  await page.locator('.px').waitFor({ timeout: 8000 }).catch(() => {});
  check('practice: it starts at the top of the page', await page.evaluate(() => scrollY < 120), await page.evaluate(() => scrollY));
  check('practice: nothing to look up before answering', (await page.locator('.px').count()) === 1 && !(await page.locator('main .lexeme-word, main .lexeme-gloss').count()));
  await ctx.close();
});

await part('links', async () => {
  // 10. Addresses that were shared or saved before.
  const { ctx, page, errors } = await open('/dictionary');
  for (const [path, want, says] of [
    ['/e/W0053?ret=city:W0001', /\/e\/W0053\?ret=city:W0001$/, '故宫'],
    // A character of the course has its page among the entries; any other keeps its own.
    ['/g/%E6%A2%85', /\/e\/C0041$/, '梅'],
    ['/g/%E6%84%9B', /\/(g|e)\//, '愛'],
    ['/radical/R085', /\/radical\/R085$/, '水'],
    ['/routes?de=W0001&via=C0044.W0108', /\/routes\?de=W0001&via=C0044\.W0108$/, '北京'],
    ['/dictionary?kind=expression&q=%E6%95%85%E5%AE%AB', /kind=expression/, '我想去故宫'],
    ['/search?q=janela', /\/dictionary\?q=janela$/, '窗'],
    ['/journey/W0002', /\/journey\/W0002$/, '南京'],
    ['/culture/history/north-south', /\/culture\/history\/north-south$/, '故宫'],
    ['/travel/scene-airport?city=W0001', /scene-airport\?city=W0001$/, '入境'],
  ]) {
    await go(page, path);
    await page.waitForFunction((s) => document.querySelector('main').textContent.replace(/\s+/g, '').includes(s), says, { timeout: 6000 }).catch(() => {});
    check(`10. ${path} still opens`, want.test(page.url()) && (await page.locator('main').innerText()).replace(/\s+/g, '').includes(says), page.url());
  }
  // Structure still navigates: a city leads to its itinerary; full pages open when they are asked for.
  await go(page, '/journey');
  await page.locator('a[href="/journey/W0001"]').first().tap();
  await page.waitForURL(/\/journey\/W0001$/);
  check('a city still leads to its page', true);
  await go(page, '/dictionary');
  await page.getByRole('button', { name: 'Abrir fichas completas' }).tap();
  await page.locator('.results a.lexeme-word').first().tap();
  await page.waitForURL(/\/e\/W0001$/);
  await page.goBack();
  await page.locator('.results').waitFor();
  check('a full page opens on purpose, and Back returns to the dictionary', new URL(page.url()).pathname === '/dictionary');
  // The search: one field, live, and Back does not walk through the letters.
  const steps = await page.evaluate(() => history.length);
  await page.locator('#q').tap();
  await page.locator('#q').pressSequentially('janela', { delay: 25 });
  await page.locator('.results', { hasText: '窗' }).waitFor();
  check('search: answers while typing, in one step of the history, without losing the field', (await page.evaluate(() => history.length)) <= steps + 1 && (await page.evaluate(() => document.activeElement.id)) === 'q');
  check('search: the bottom bar leaves room for the keyboard', !(await page.locator('.mh-rail').isVisible()));
  await page.keyboard.press('Enter');
  check('search: Enter puts the keyboard away', (await page.evaluate(() => document.activeElement.id)) !== 'q');
  check('no script error', !errors.length, errors.join(' | '));
  await ctx.close();
});

/** Overflow, cut text and small targets with words open. */
const fits = (page) =>
  page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad = [];
    if (document.documentElement.scrollWidth > vw) bad.push(`page +${document.documentElement.scrollWidth - vw}`);
    for (const e of document.querySelectorAll('.lexeme *, .signs *, .dict-bar *, .segments *, .topbar *')) {
      const r = e.getBoundingClientRect();
      if (r.width > 1 && !e.closest('.sr-only') && (r.right > vw + 1 || r.left < -1)) bad.push(`outside ${e.className} ${Math.round(r.left)}…${Math.round(r.right)}`);
    }
    for (const e of document.querySelectorAll('main :is(.lexeme-word, .audio-btn, .segments button, .ib, .text-btn), .mh-rail a, .subnav a')) {
      const r = e.getBoundingClientRect();
      if (r.width > 1 && !e.closest('.sr-only') && (r.height < 43.5 || r.width < 43.5)) bad.push(`small ${e.className || e.textContent} ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
    for (const e of document.querySelectorAll('.segments button, .text-btn, .lexeme-word, .lexeme-gloss')) if (e.scrollWidth > e.clientWidth + 1) bad.push(`cut ${e.textContent}`);
    return [...new Set(bad)].slice(0, 5);
  });
const tour = async (width, height, zoom, tag) => {
  const { ctx, page, errors } = await open('/dictionary', { width, height });
  for (const [name, [path, group]] of Object.entries(PLACES)) {
    await go(page, path);
    if (zoom) await page.addStyleTag({ content: `html{font-size:${106.25 * zoom}%!important}` });
    await page.locator(`${group} button[aria-expanded]`).first().tap();
    await page.waitForTimeout(260);
    const bad = await fits(page);
    check(`${tag}: 11. ${name} fits with a word open`, !bad.length, bad.join(' | '));
    if (name === 'dictionary') await page.screenshot({ path: `${SHOTS}/lexeme-${tag.replace(/\W+/g, '-')}.png` });
    if (name === 'dictionary' && !zoom) {
      const tabs = await page.locator('.subnav').evaluate((n) => ({ over: n.scrollWidth - n.clientWidth, more: n.dataset.more }));
      check(`${tag}: the five tabs are whole`, tabs.over <= 0 && !tabs.more, JSON.stringify(tabs));
    }
  }
  if (!zoom) {
    await go(page, '/dictionary');
    const whole = await page.evaluate(() => { const bar = document.querySelector('.mh-rail').getBoundingClientRect().top; return [...document.querySelectorAll('.results .lexeme')].filter((x) => x.getBoundingClientRect().bottom <= bar).length; });
    if (height >= 800) check(`${tag}: at least six whole words on the first screen`, whole >= 6, whole);
    else console.log(`      ${tag}: ${whole} whole words on the first screen`);
    if (width === 440) check(`440: ${whole} whole words on the first screen`, whole >= 6, whole);
    // The end of a list clears the bar.
    const gap = await page.evaluate(async () => {
      scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      await new Promise((r) => setTimeout(r, 120));
      const last = [...document.querySelectorAll('main :is(li, button)')].at(-1).getBoundingClientRect().bottom;
      return Math.round(document.querySelector('.mh-rail').getBoundingClientRect().top - last);
    });
    check(`${tag}: the end of the list stays above the bar`, gap >= 8, gap);
  }
  check(`${tag}: no script error`, !errors.length, errors.join(' | '));
  await ctx.close();
};
for (const [w, h] of [[320, 568], [375, 812], [390, 844], [430, 932], [440, 956]]) await part(String(w), () => tour(w, h, 0, String(w)));
await part('large', async () => {
  await Promise.all([tour(440, 956, 1.5, 'text at 150%'), tour(390, 844, 2, 'text at 200%')]);
});

await part('offline', async () => {
  // 6. Its own server, so that it can be taken away.
  const { startServer } = await import('./serve.mjs');
  const server = await startServer({ dir: join(root, 'dist'), port: 0 });
  const ctx = await knowsXiaomei(await browser.newContext({ viewport: { width: 440, height: 956 }, locale: 'pt-BR', hasTouch: true, isMobile: true }));
  const page = await ctx.newPage();
  await page.goto(`${server.url}/offline`);
  await page.locator('.app-state[data-state="ready"]').waitFor({ timeout: 40000 });
  await page.locator('[data-pack="travel"]').getByRole('button', { name: 'Baixar' }).tap();
  await page.locator('[data-pack="travel"][data-status="installed"]').waitFor({ timeout: 60000 });
  await ctx.setOffline(true);
  server.close();
  await page.goto(`${server.url}/travel/scene-airport`);
  const sign = page.locator('.signs-row button').first();
  await sign.tap();
  await page.locator('.signs-answer .audio-btn').tap();
  check('6. without a network a word opens, translates and plays', await page.locator('.signs-answer .audio-btn[data-state=playing]').waitFor({ timeout: 6000 }).then(() => true, () => false));
  // A clip that was not downloaded: the button says so, the translation is still there.
  await page.goto(`${server.url}/dictionary?q=${encodeURIComponent('窗')}`);
  let state = '';
  const words = page.locator('.results .lexeme-word');
  await words.first().waitFor();
  for (let i = 0; i < Math.min(12, await words.count()) && state !== 'offline'; i++) {
    await words.nth(i).tap();
    await page.waitForTimeout(120);
    await page.locator('.lexeme[data-open] .audio-btn').tap();
    await page.waitForTimeout(500);
    state = (await page.locator('.lexeme[data-open] .audio-btn').getAttribute('data-state')) ?? '';
  }
  check('6. a sound that is not on the device: the translation still answers', state === 'offline' && (await page.locator('.lexeme[data-open] .lexeme-gloss').innerText()).length > 1, state);
  await ctx.close();
});

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ suite: 'lexeme', parts: only, total: results.length, failed: failed.length, results }, null, 1));
process.exit(failed.length ? 1 : 0);
