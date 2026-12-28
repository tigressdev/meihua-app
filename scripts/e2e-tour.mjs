// The first visit with Xiaomei: who is invited, the four steps in the four languages, every way out and where it leads.
// Run through scripts/e2e-all.mjs (suite "tour").   E2E_ONLY=invite,leave   E2E_JSON=<file>   SHOTS=<folder>   ENGINE=webkit
import { chromium, webkit } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOUR_KEY } from './lib/visitor.mjs';
import { startServer } from './serve.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const SHOTS = process.env.SHOTS ?? 'e2e-shots';
mkdirSync(SHOTS, { recursive: true });
const only = (process.env.E2E_ONLY ?? 'invite,chosen,quiet,steps-pt-BR,steps-en,steps-ru,steps-zh-CN,sizes-phone,sizes-wide,letters,leave,resume,arrive,trip,sound,storage,offline').split(',');
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 700) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${String(detail).slice(0, 700)}`}`);
};
const json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const COPY = json('src/tour/tour.json');
const TRIP = json('src/journeyGuide/test/trip.json');
const HILL = 'W0002-poi-05';
const WORD = 'W0106';
const isWebkit = process.env.ENGINE === 'webkit';
const browser = isWebkit ? await webkit.launch() : await chromium.launch({ executablePath: chrome, args: ['--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });

const start = async ({ w = 390, h = 844, lang = 'pt-BR', base = BASE, from = browser, ...extra } = {}) => {
  const phone = Math.min(w, h) < 600;
  const ctx = await from.newContext({ serviceWorkers: 'block', viewport: { width: w, height: h }, locale: lang, reducedMotion: 'reduce', isMobile: phone, hasTouch: phone, ...extra });
  const errors = [];
  const tab = async () => {
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => errors.push(e.message));
    return page;
  };
  const page = await tab();
  const go = async (path, p = page) => {
    await p.goto(base + path);
    await p.locator('main h1, main h2').first().waitFor();
  };
  return { ctx, page, errors, tab, go };
};
const tour = (page) => page.locator('dialog.mh-tour[open]');
/** Left: written down and taken off the page, not only closed. */
const gone = (page) => page.locator('dialog.mh-tour').waitFor({ state: 'detached' });
const invited = (page) => tour(page).waitFor({ timeout: 10000 });
/** Long enough for an invitation to have come: it only waits for what is on the device. */
const notInvited = async (page) => {
  await page.waitForTimeout(900);
  return (await tour(page).count()) === 0;
};
const kept = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), TOUR_KEY);
const go = (page) => tour(page).locator('.mh-tour-acts .btn-primary').click();
const back = (page) => tour(page).locator('.mh-tour-acts .link-btn').click();
const toStep = async (page, n) => {
  for (let i = 0; i < n; i++) await go(page);
  await tour(page).locator(`.mh-tour-step[data-step="${n}"]`).waitFor();
};
/** Everything that is hers on the device. The tour may not change any of it. */
const hers = (page) =>
  page.evaluate(async (key) => {
    const db = await new Promise((ok, no) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const out = {};
    for (const s of ['progress', 'favorites', 'travelPocket', 'learningState', 'sessions', 'downloadPackages', 'journeyPlans', 'journeyVisits', 'journeyPins'])
      if (db.objectStoreNames.contains(s)) out[s] = await new Promise((ok) => { const r = db.transaction(s).objectStore(s).getAll(); r.onsuccess = () => ok(r.result); });
    db.close();
    return JSON.stringify([out, Object.entries(localStorage).filter(([k]) => k !== key).sort()]);
  }, TOUR_KEY);
const putPlan = (page, trip) =>
  page.evaluate(async (trip) => {
    const db = await new Promise((ok) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); });
    const tx = db.transaction('journeyPlans', 'readwrite');
    tx.objectStore('journeyPlans').put({ ...trip, stays: trip.stays.map((s, i) => ({ id: `s${i}`, ...s })), id: 'main', paused: false, createdAt: 1, updatedAt: 1 });
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  }, trip);
/** What is cut, off the screen or too small to touch. */
const faults = (page) =>
  tour(page).evaluate(async (d) => {
    const out = [];
    if (d.scrollWidth > d.clientWidth + 1) out.push(`${d.scrollWidth - d.clientWidth}px wider than the screen`);
    for (const e of d.querySelectorAll('button, select')) {
      e.scrollIntoView({ block: 'nearest' });
      const r = e.getBoundingClientRect();
      const name = (e.innerText || e.id).slice(0, 24).replace(/\s+/g, ' ');
      if (r.width < 43.5 || r.height < 43.5) out.push(`small ${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) out.push(`outside ${name}`);
      const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (!e.contains(at)) out.push(`covered ${name} by ${at?.className}`);
      if (e.tagName === 'BUTTON' && e.scrollWidth > e.clientWidth + 1) out.push(`cut ${name}`);
    }
    d.scrollTop = 0;
    for (const i of d.querySelectorAll('img')) {
      for (let n = 0; n < 100 && !i.naturalWidth; n++) await new Promise((r) => setTimeout(r, 50));
      if (!i.naturalWidth) out.push(`no picture ${i.src}`);
      await i.decode().catch(() => {});
      const box = i.getBoundingClientRect();
      if (/xiaomei/.test(i.src) && Math.abs(box.width / box.height - i.naturalWidth / i.naturalHeight) > 0.02) out.push(`Xiaomei is cropped: ${box.width}x${box.height}`);
    }
    return out;
  });
const part = async (name, run) => {
  if (!only.includes(name)) return;
  try {
    await run();
  } catch (e) {
    check(`${name} runs to the end`, false, e.stack ?? e);
  }
};

// ------------------------------------------------------------------ who is invited
await part('invite', async () => {
  for (const door of ['/', '/dictionary']) {
    const { ctx, page, go: visit, tab, errors } = await start();
    await visit(door);
    await invited(page);
    check(`${door}: the invitation comes over the dictionary`, new URL(page.url()).pathname === '/dictionary' && (await page.locator('.results li').count()) > 0);
    check(`${door}: it is written down as offered`, JSON.stringify(await kept(page)) === '{"status":"offered","step":0}', JSON.stringify(await kept(page)));
    const other = await tab();
    await visit(door, other);
    check(`${door}: another tab does not invite again`, await notInvited(other));
    await page.reload();
    check(`${door}: a reload does not either, and nothing asks to go on with what was not begun`, (await notInvited(page)) && !(await page.locator('.mh-tour-resume').count()));
    await visit(door);
    check(`${door}: nor does the next visit`, await notInvited(page));
    check(`${door}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  // A slow connection: the dictionary arrives long after the device was asked.
  const slow = await start();
  await slow.ctx.route('**/content/dictionary.json', async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue(); });
  await slow.page.goto(`${BASE}/`);
  await invited(slow.page);
  check('on a slow connection the invitation still comes, over the dictionary', (await slow.page.locator('.results li').count()) > 0 && new URL(slow.page.url()).pathname === '/dictionary', slow.page.url());
  await slow.ctx.close();
  // Two tabs opened together: the invitation is written before it is drawn, so only one can win.
  const { ctx, page, tab } = await start();
  const other = await tab();
  await Promise.all([page.goto(`${BASE}/`), other.goto(`${BASE}/`)]);
  await page.waitForTimeout(1500);
  check('two tabs at once: at most one invites', (await tour(page).count()) + (await tour(other).count()) === 1, `${await tour(page).count()} + ${await tour(other).count()}`);
  await ctx.close();
});

await part('chosen', async () => {
  // The language of the app is the one she chose, not the one of the browser, and choosing it is not yet using the app.
  for (const [lang, chosen] of [['pt-BR', 'en'], ['en', 'ru'], ['ru', 'zh-CN'], ['zh-CN', 'pt-BR']]) {
    const { ctx, page, go: visit, tab } = await start({ lang });
    await visit('/settings');
    await page.locator('#set-lang').selectOption(chosen);
    await page.waitForFunction((l) => document.documentElement.lang === l, chosen);
    await page.close();
    const next = await tab();
    await visit('/', next);
    await invited(next);
    check(`a browser in ${lang}, the app set to ${chosen}: the invitation follows the app`, (await tour(next).locator('h2').textContent()) === COPY[chosen][0][0] && (await tour(next).locator('select').inputValue()) === chosen);
    await ctx.close();
  }
});

await part('quiet', async () => {
  for (const path of ['/dictionary?q=porta', '/dictionary?kind=expression', '/travel', '/travel/scene-airport', '/journey/W0003', '/journey', '/e/W0001', '/song', '/settings', '/dictionary#main']) {
    const { ctx, page, go: visit } = await start();
    await visit(path);
    check(`${path}: a link keeps its destination, without an invitation`, (await notInvited(page)) && (await kept(page)) === null && page.url().endsWith(path), page.url());
    await ctx.close();
  }
  const { ctx, page, go: visit, tab } = await start();
  await visit('/journey/W0001');
  await page.getByRole('button', { name: 'Carimbar visita' }).click();
  await visit('/');
  check('with progress on the device there is no invitation', (await notInvited(page)) && (await kept(page)) === null);
  await visit('/settings');
  check('the preferences offer it', await page.getByRole('button', { name: COPY['pt-BR'][0][2] }).isVisible());
  // Safari may clear localStorage: the durable copy still knows that somebody was here, and in which language.
  await page.locator('#set-lang').selectOption('en');
  await page.waitForTimeout(300);
  await page.evaluate(() => localStorage.clear());
  await page.close();
  const again = await tab();
  await visit('/', again);
  check('progress that comes back from the durable copy counts too', await notInvited(again));
  await ctx.close();

  const busy = await start();
  await busy.page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => window.dispatchEvent(new PointerEvent('pointerdown')) && setInterval(() => window.dispatchEvent(new PointerEvent('pointerdown')), 5)));
  await busy.go('/');
  check('somebody who already began to use the page is not interrupted', await notInvited(busy.page));
  await busy.ctx.close();
});

// ------------------------------------------------------------------ the four steps, in the four languages
for (const lang of ['pt-BR', 'en', 'ru', 'zh-CN'])
  await part(`steps-${lang}`, async () => {
    const rows = COPY[lang];
    const { ctx, page, go: visit, errors } = await start({ lang });
    const asked = [];
    page.on('request', (r) => asked.push(r.url()));
    await visit('/');
    await invited(page);
    const before = await hers(page);
    for (let n = 0; n < 4; n++) {
      if (n) await go(page);
      const d = tour(page);
      await d.locator(`.mh-tour-step[data-step="${n}"]`).waitFor();
      const got = await d.evaluate((e) => ({
        title: e.querySelector('h2').textContent, body: e.querySelector('h2 + p').textContent, go: e.querySelector('.btn-primary').textContent, back: e.querySelector('.mh-tour-acts .link-btn').textContent,
        count: e.querySelector('.mh-tour-foot p').textContent, focus: e.querySelector('h2') === document.activeElement, name: document.getElementById(e.getAttribute('aria-labelledby'))?.textContent,
        exit: e.querySelector('.mh-tour-foot .link-btn')?.textContent, zh: [...e.querySelectorAll('h2 + p [lang="zh-CN"]')].map((x) => x.textContent).join(), page: document.documentElement.lang,
      }));
      check(`${lang}, step ${n + 1}: the words are the delivered ones`, [got.title, got.body, got.go, got.back].join('|') === rows[n].slice(0, 4).join('|'), JSON.stringify(got));
      check(`${lang}, step ${n + 1}: the dialog has the title as its name, the focus is on it, and the step is told`, got.focus && got.name === rows[n][0] && got.count.includes(`${n + 1} / 4`) && got.page === lang, JSON.stringify(got));
      check(`${lang}, step ${n + 1}: a way out in words`, n ? got.exit === rows[3][4] : got.back === rows[0][3], got.exit);
      if (n === 3 && lang !== 'zh-CN') check(`${lang}: Chinese inside the sentence is marked as Chinese`, got.zh === '梅花,山', got.zh);
      if (n === 2) {
        const chars = d.locator('.mh-tour-chars button');
        check(`${lang}: the meanings wait for a tap`, (await chars.allTextContents()).join('|') === '梅+|花+', (await chars.allTextContents()).join('|'));
        await chars.nth(0).click();
        await chars.nth(1).click();
        const both = await chars.evaluateAll((l) => l.map((b) => `${b.textContent} ${b.getAttribute('aria-expanded')}`));
        check(`${lang}: each character shows its meaning`, both.join('|') === `梅${rows[2][4]} true|花${rows[2][5]} true`, both.join('|'));
        await chars.nth(0).click();
        check(`${lang}: and hides it again`, (await chars.nth(0).getAttribute('aria-expanded')) === 'false');
      }
      const bad = await faults(page);
      check(`${lang}, step ${n + 1}: nothing cut or too small at 390 px`, !bad.length, bad.join(' | '));
      if (!isWebkit) {
        const { violations } = await new AxeBuilder({ page }).include('dialog.mh-tour').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        check(`axe: ${lang}, step ${n + 1}`, !violations.length, violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`).join(' | '));
      }
      await page.screenshot({ path: join(SHOTS, `tour-${lang}-${n + 1}.png`) });
    }
    // Another language in the middle: same step, and it stays on the way back.
    const to = lang === 'en' ? 'ru' : 'en';
    await tour(page).locator('select').selectOption(to);
    await page.waitForFunction((t) => document.querySelector('.mh-tour h2').textContent === t, COPY[to][3][0]);
    check(`${lang} → ${to}: the step stays`, (await tour(page).locator('.mh-tour-step').getAttribute('data-step')) === '3');
    await tour(page).locator('select').selectOption('auto');
    await page.waitForFunction((t) => document.querySelector('.mh-tour h2').textContent === t, rows[3][0]);
    check(`${lang}: nothing was heard without asking and nothing came from another site`, !asked.some((u) => /\.mp3/.test(u) || (/^http/.test(u) && !u.startsWith(BASE))), asked.filter((u) => /\.mp3/.test(u)).join());
    await tour(page).locator('.mh-tour-foot .link-btn').click();
    const after = (await hers(page)).replace(/\["meihua\.locale\.v2","[^\]]*\],?/, '').replace(/,\]/, ']');
    check(`${lang}: progress, saved places and trip are as they were`, after === before, `${before} → ${after}`);
    check(`${lang}: finished`, (await kept(page)).status === 'completed' && !(await tour(page).count()));
    check(`${lang}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  });

const sizes = async (list) => {
  for (const [w, h, name] of list)
    for (const lang of ['pt-BR', 'ru', 'zh-CN']) {
      const { ctx, page, go: visit } = await start({ w, h, lang });
      await visit('/');
      await invited(page);
      const bad = [];
      for (let n = 0; n < 4; n++) {
        if (n) await go(page);
        await tour(page).locator(`.mh-tour-step[data-step="${n}"]`).waitFor();
        if (n === 2) for (const b of await tour(page).locator('.mh-tour-chars button').all()) await b.click();
        bad.push(...(await faults(page)).map((x) => `step ${n + 1}: ${x}`));
        if (lang === 'pt-BR') await page.screenshot({ path: join(SHOTS, `tour-${w}x${h}-${n + 1}.png`) });
      }
      check(`${name ?? `${w}x${h}`} ${lang}: every step fits, with every button in reach`, !bad.length, bad.join(' | '));
      await ctx.close();
    }
};
await part('sizes-phone', () => sizes([[320, 568], [360, 800], [430, 932], [195, 422, '390 px at 200%']]));
await part('sizes-wide', () => sizes([[844, 390], [768, 1024], [1366, 768], [683, 384, '1366 px at 200%']]));

// Letters at twice the size, set in the browser the way somebody who needs them does it.
await part('letters', async () => {
  const large = await chromium.launch({ executablePath: chrome, args: ['--disable-gpu', '--blink-settings=defaultFontSize=32,defaultFixedFontSize=26'] });
  for (const [w, h] of [[390, 844], [440, 956], [1366, 768]])
    for (const lang of ['pt-BR', 'ru']) {
      const { ctx, page, go: visit } = await start({ w, h, lang, from: large });
      await visit('/');
      await invited(page);
      const bad = [];
      for (let n = 0; n < 4; n++) {
        if (n) await go(page);
        await tour(page).locator(`.mh-tour-step[data-step="${n}"]`).waitFor();
        bad.push(...(await faults(page)).map((x) => `step ${n + 1}: ${x}`));
        if (lang === 'ru' && w === 390) await page.screenshot({ path: join(SHOTS, `tour-letters-${n + 1}.png`) });
      }
      check(`${w}×${h} ${lang}: with letters at twice the size every step is whole and every button in reach`, !bad.length, bad.join(' | '));
      await ctx.close();
    }
  await large.close();
});

// ------------------------------------------------------------------ every way out
await part('leave', async () => {
  for (const step of [0, 1, 2, 3])
    for (const how of ['Escape', 'words', 'Back']) {
      if (how === 'Back' && step === 0) continue;
      const { ctx, page, go: visit } = await start({ w: 1024, h: 800 });
      await visit('/');
      await invited(page);
      await toStep(page, step);
      if (how === 'Escape') await page.keyboard.press('Escape');
      else if (how === 'Back') await page.goBack();
      else if (step) await tour(page).locator('.mh-tour-foot .link-btn').click();
      else await back(page);
      await gone(page);
      const k = await kept(page);
      const want = how === 'words' && step === 3 ? 'completed' : 'dismissed';
      const free = await page.evaluate(() => { document.querySelector('.results button').focus(); return document.activeElement.matches('.results button'); });
      check(`step ${step + 1}, ${how}: back on the dictionary, usable, and written down`, new URL(page.url()).pathname === '/dictionary' && k.status === want && k.step === step && free, `${page.url()} ${JSON.stringify(k)} ${free}`);
      await page.waitForTimeout(150);
      check(`step ${step + 1}, ${how}: the page can go on without the tour coming back`, !(await tour(page).count()) && !(await page.evaluate(() => history.state?.usr?.tour)));
      await ctx.close();
    }
  // From the preferences: the focus returns to the button that opened it, and Back does not leave the page behind.
  const { ctx, page, go: visit } = await start({ w: 1024, h: 800 });
  await visit('/settings');
  const button = page.getByRole('button', { name: COPY['pt-BR'][0][2] });
  await button.click();
  await invited(page);
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
  // Tab may pass through the browser's own controls, never through the page behind.
  check('while it is open the focus stays out of the page behind', await page.evaluate(() => !!document.activeElement.closest('dialog.mh-tour') || document.activeElement === document.body));
  await page.keyboard.press('Escape');
  await gone(page);
  check('Escape gives the focus back to the button', await button.evaluate((b) => b === document.activeElement));
  await button.click();
  await toStep(page, 2);
  await back(page);
  check('the way back inside the tour is one step', (await tour(page).locator('.mh-tour-step').getAttribute('data-step')) === '1');
  await page.goBack();
  await gone(page);
  check('Back closes it on the same page', new URL(page.url()).pathname === '/settings');
  const again = page.getByRole('button', { name: COPY['pt-BR'][3][5] });
  check('afterwards the preferences offer to see it again', await again.isVisible());
  await again.click();
  check('and it begins at the beginning', (await tour(page).locator('.mh-tour-step').getAttribute('data-step')) === '0');
  await ctx.close();
});

await part('resume', async () => {
  const { ctx, page, go: visit, tab } = await start({ lang: 'en' });
  await visit('/');
  await invited(page);
  await toStep(page, 2);
  await page.reload();
  check('cut short: nothing opens by itself', await notInvited(page));
  const line = page.locator('.mh-tour-resume');
  check('the dictionary offers the rest, and says how far it went', /Step 3 of 4/.test(await line.innerText()), await line.innerText());
  await page.screenshot({ path: join(SHOTS, 'tour-resume.png') });
  await visit('/settings');
  check('so do the preferences', await page.getByRole('button', { name: 'Continue the tour' }).isVisible());
  await visit('/dictionary');
  await line.getByRole('button', { name: 'Continue the tour' }).click();
  check('it goes on where it stopped', (await tour(page).locator('.mh-tour-step').getAttribute('data-step')) === '2');
  await page.reload();
  await line.getByRole('button', { name: 'Close' }).click();
  check('the line can be sent away', !(await line.count()) && (await kept(page)).status === 'dismissed');
  await page.close();
  const next = await tab();
  await visit('/', next);
  check('and stays away', (await notInvited(next)) && !(await next.locator('.mh-tour-resume').count()));
  await ctx.close();
});

// ------------------------------------------------------------------ where it leads
await part('arrive', async () => {
  const { ctx, page, go: visit, errors } = await start();
  await visit('/');
  await invited(page);
  await toStep(page, 3);
  const before = await hers(page);
  await go(page);
  const card = page.locator(`.jg-place[data-poi="${HILL}"][data-open]`);
  await card.waitFor();
  check('the hill opens in Nanjing', new URL(page.url()).pathname === '/journey/W0002' && (await card.locator('.jg-place-zh').innerText()) === '梅花山');
  await page.waitForFunction((id) => document.activeElement?.dataset?.poi === id, HILL).catch(() => {});
  const seen = await card.evaluate((e) => ({ focus: document.activeElement === e, top: e.getBoundingClientRect().top, high: innerHeight }));
  check('with the focus on it, in view', seen.focus && seen.top > 0 && seen.top < seen.high / 2, JSON.stringify(seen));
  const hint = card.locator('.mh-tour-hint');
  check('Save and Map are explained there', (await hint.innerText()).includes('Salvar') && (await hint.innerText()).includes('Mapa'));
  await page.screenshot({ path: join(SHOTS, 'tour-hill.png') });
  await hint.getByRole('button').click();
  check('the hints go away, and the focus stays on the card', !(await hint.count()) && (await page.evaluate(() => document.activeElement.className)) === 'jg-place-btn');
  check('nothing was saved, visited or stamped', (await hers(page)) === before, await hers(page));
  check('no map was opened', ctx.pages().length === 1 && !(await page.locator('dialog[open]').count()));
  await page.goBack();
  await page.locator('.results li').first().waitFor();
  check('Back leads to the dictionary, without the tour', new URL(page.url()).pathname === '/dictionary' && !(await tour(page).count()) && (await kept(page)).status === 'completed');
  await page.goForward();
  await card.waitFor();
  check('the hints are not repeated', !(await hint.count()));

  await visit('/settings');
  await page.getByRole('button', { name: COPY['pt-BR'][3][5] }).click();
  await toStep(page, 3);
  await back(page);
  const word = page.locator(`.lexeme[data-id="${WORD}"]`);
  await word.locator('.lexeme-gloss').waitFor();
  check('the other way opens 梅花 in the dictionary', new URL(page.url()).pathname === '/dictionary' && (await word.locator('.lexeme-gloss').innerText()) === 'flor de ameixeira' && (await word.locator('.lexeme-zh').innerText()) === '梅花');
  await page.waitForFunction((id) => document.activeElement?.closest('.lexeme')?.dataset.id === id, WORD).catch(() => {});
  check('with the focus on the word', await word.evaluate((e) => e.contains(document.activeElement)));
  await page.screenshot({ path: join(SHOTS, 'tour-word.png') });
  await page.goBack();
  await page.locator('.settings-page').waitFor();
  check('and Back returns to the preferences', !(await tour(page).count()));
  await visit(`/e/${WORD}`);
  await page.locator('main a[href^="/song"]').first().waitFor().catch(() => {});
  check('the full page of the word leads to the song, and plays nothing', (await page.locator('main a[href^="/song"]').count()) > 0 && (await page.evaluate(() => [...document.querySelectorAll('audio')].every((a) => a.paused))));
  check('arrive: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

await part('trip', async () => {
  for (const [name, trip, title] of [
    ['a trip without Nanjing', TRIP, { 'pt-BR': 'Uma parada em Nanjing', en: 'A stop in Nanjing', ru: 'Остановка в Нанкине', 'zh-CN': '南京一站' }],
    ['a trip through Nanjing', { ...TRIP, days: TRIP.days.map((d, i) => (i === 2 ? { ...d, ids: [HILL] } : d)) }, Object.fromEntries(Object.entries(COPY).map(([l, r]) => [l, r[3][0]]))],
  ]) {
    const { ctx, page, go: visit } = await start();
    await visit('/settings');
    await page.waitForTimeout(300);
    await putPlan(page, trip);
    await page.reload();
    await page.getByRole('button', { name: COPY['pt-BR'][0][2] }).click();
    await toStep(page, 3);
    const got = {};
    for (const l of Object.keys(title)) {
      await tour(page).locator('select').selectOption(l);
      await page.waitForFunction((t) => document.querySelector('.mh-tour h2').textContent === t, title[l], { timeout: 4000 }).catch(() => {});
      got[l] = await tour(page).locator('h2').innerText();
    }
    check(`${name}: the title fits it, in the four languages`, JSON.stringify(got) === JSON.stringify(title), JSON.stringify(got));
    await tour(page).locator('select').selectOption('pt-BR');
    const before = await hers(page);
    await go(page);
    await page.locator(`.jg-place[data-poi="${HILL}"][data-open]`).waitFor();
    check(`${name}: the hill opens, and the trip is as it was`, (await hers(page)) === before);
    await ctx.close();
  }
});

// ------------------------------------------------------------------ the sound
await part('sound', async () => {
  const { ctx, page, go: visit } = await start();
  const clips = json('public/content/audio-index.json').clips.filter(([, , voice, refs]) => voice === 0 && refs.includes(WORD));
  check('梅花 has a recording', clips.length === 1);
  const asked = [];
  page.on('request', (r) => /\.mp3$/.test(new URL(r.url()).pathname) && asked.push(r.url()));
  await visit('/');
  await invited(page);
  await toStep(page, 2);
  const listen = tour(page).getByRole('button', { name: /^Ouvir/ });
  await listen.waitFor();
  check('nothing is asked for before the tap', !asked.length, asked.join());
  check('the reading is the one of the dictionary', (await tour(page).locator('.lexeme-guide').innerText()) === 'mêi huá');
  await listen.click();
  const playing = tour(page).locator('.audio-btn[data-state=playing]');
  check('a tap plays it, with the sign that it sounds', await playing.waitFor({ timeout: 6000 }).then(() => playing.locator('.mh-player-wave').isVisible(), () => false));
  // WebKit fetches sound by itself: Playwright neither sees nor stops those requests.
  if (!isWebkit) check('and it is the recording of the word, from the app itself', asked.length > 0 && asked.every((u) => u.startsWith(BASE) && u.includes(clips[0]?.[0])), asked.join());
  await go(page);
  check('going on stops it', await page.evaluate(() => [...document.querySelectorAll('audio')].every((a) => a.paused)));
  await ctx.close();

  const lost = await start();
  await lost.ctx.route('**/content/audio-index.json', async (r) => {
    const body = json('public/content/audio-index.json');
    await r.fulfill({ json: { ...body, clips: body.clips.map(([a, b, c, refs]) => [a, b, c, refs.filter((x) => x !== WORD)]) } });
  });
  await lost.go('/');
  await invited(lost.page);
  await toStep(lost.page, 2);
  await tour(lost.page).locator('.mh-tour-sound[data-audio=missing]').waitFor();
  check('without a recording there is no button, and the reading stays', !(await tour(lost.page).locator('.audio-btn').count()) && (await tour(lost.page).locator('.mh-tour-sound').innerText()).includes('mêi huá'));
  await go(lost.page);
  check('and the tour goes on', (await tour(lost.page).locator('.mh-tour-step').getAttribute('data-step')) === '3');
  await lost.ctx.close();

  if (isWebkit) return;
  const cut = await start();
  await cut.ctx.route('**/*.mp3', (r) => r.abort());
  await cut.go('/');
  await invited(cut.page);
  await toStep(cut.page, 2);
  await tour(cut.page).getByRole('button', { name: /^Ouvir/ }).click();
  await tour(cut.page).getByRole('alert').waitFor();
  await go(cut.page);
  check('a recording that does not arrive says so and does not hold the tour', (await tour(cut.page).locator('.mh-tour-step').getAttribute('data-step')) === '3');
  await cut.ctx.close();
});

// ------------------------------------------------------------------ a device that keeps nothing, and no network
await part('storage', async () => {
  const { ctx, page, errors } = await start();
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    Object.defineProperty(window, 'indexedDB', { value: undefined });
  });
  await page.goto(`${BASE}/`);
  await page.locator('main h1, main h2').first().waitFor().catch(() => {});
  check('the app opens with storage blocked', !errors.length && (await page.locator('.results li').count()) > 0, errors.join(' | '));
  await invited(page);
  await toStep(page, 1);
  await page.keyboard.press('Escape');
  await gone(page);
  await page.locator('.mh-rail a, .mh-mobile-rail a').filter({ hasText: 'Cultura' }).first().click();
  await page.locator('main h1').waitFor();
  await page.goBack();
  check('without storage the answer lasts as long as the page', await notInvited(page));
  check('storage: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

await part('offline', async () => {
  const server = await startServer({ dir: join(root, 'dist'), port: 0 });
  const { ctx, page, go: visit, errors } = await start({ base: server.url, serviceWorkers: 'allow' });
  await visit('/');
  await invited(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 300 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 50)); });
  await tour(page).locator('.mh-tour-acts .link-btn').click();
  await ctx.setOffline(true);
  server.close();
  await visit('/settings');
  await page.getByRole('button').filter({ hasText: /Começar o passeio/ }).click();
  const bad = [];
  for (let n = 0; n < 4; n++) {
    if (n) await go(page);
    await tour(page).locator(`.mh-tour-step[data-step="${n}"]`).waitFor();
    bad.push(...(await faults(page)));
  }
  check('without a network every step has its drawing', !bad.length, bad.join(' | '));
  await go(page);
  await page.locator(`.jg-place[data-poi="${HILL}"][data-open]`).waitFor();
  check('and the hill opens', true);
  check('offline: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ total: results.length, results }, null, 1));
process.exit(failed ? 1 : 0);
