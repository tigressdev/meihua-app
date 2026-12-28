// Every main page at every size of the brief, portrait and landscape: nothing cut, nothing covered, targets
// large enough, Chinese never shrunk. Plus the card to show, the on-screen keyboard and keyboard focus.
// Run through scripts/e2e-all.mjs (suite "mobile").   E2E_ONLY=390x844,card-phone   E2E_JSON=<file>   SHOTS=<folder>
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { knowsXiaomei } from './lib/visitor.mjs';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const SHOTS = process.env.SHOTS ?? 'e2e-shots';
mkdirSync(SHOTS, { recursive: true });
const only = (process.env.E2E_ONLY ?? '390x844,card-phone,keyboard').split(',');
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 700) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${String(detail).slice(0, 700)}`}`);
};

const ROUTES = {
  dictionary: '/dictionary',
  hanzi: '/hanzi',
  radicals: '/radicals',
  radical: '/radical/R085',
  pronunciation: '/pronunciation',
  entry: '/e/W0320',
  phrase: '/e/E0087',
  search: '/search?q=porta',
  song: '/song',
  connections: '/routes',
  walk: '/routes?de=W0001&via=C0044.W0108',
  journey: '/journey',
  city: '/journey/W0001',
  passport: '/passport',
  travel: '/travel?city=W0001',
  scene: '/travel/scene-hotel',
  culture: '/culture',
  topic: '/culture/history',
  article: '/culture/history/north-south',
  pocket: '/pocket',
  downloads: '/offline',
  settings: '/settings',
  practice: '/dictionary/review',
  question: '/dictionary/review?s=mobile-1',
  assembling: '/dictionary/review?s=mobile-2',
  summary: '/dictionary/review?s=mobile-3',
};

const browser = await chromium.launch({ executablePath: chrome, args: ['--disable-gpu'] });
const seed = {
  // A pocket and favourites with something in them, so that their pages are judged full, not empty.
  favorites: ['entry:W0304', 'city:W0001', 'landmark:forbidden', 'article:north-south', 'entry:E0087', 'song:v03'],
  travelPocket: ['entry:E0087', 'entry:E0108', 'entry:E0142', 'entry:E0061'],
};
const fill = (page) =>
  page.evaluate(
    (s) =>
      new Promise((done, fail) => {
        const r = indexedDB.open('meihua');
        r.onerror = () => fail(r.error);
        r.onsuccess = () => {
          const tx = r.result.transaction(['favorites', 'travelPocket', 'sessions'], 'readwrite');
          s.favorites.forEach((id, i) => tx.objectStore('favorites').put({ id, addedAt: i, updatedAt: i, pinned: i === 1 }));
          s.travelPocket.forEach((id, i) => tx.objectStore('travelPocket').put({ id, addedAt: i, updatedAt: i, position: i }));
          const now = Date.now();
          const session = (id, queue, more = {}) => tx.objectStore('sessions').put({ id, createdAt: now, updatedAt: now, finishedAt: null, plan: { mode: 'today', size: 5, seed: 7 }, queue, position: 0, answers: [], activeMs: 0, ...more });
          session('mobile-1', ['recognition|W0106', 'recognition|W0001']);
          session('mobile-2', ['assembly|E0014', 'recognition|W0001']);
          session('mobile-3', ['recognition|W0106'], { position: 1, finishedAt: now, answers: [{ key: 'recognition|W0106', entityId: 'W0106', skill: 'visualRecognition', correct: false, independent: false }] });
          tx.oncomplete = () => (r.result.close(), done());
        };
      }),
    seed,
  );

/** What is wrong with the page as it is laid out now. */
const inspect = () => {
  const vw = document.documentElement.clientWidth;
  const out = { overflow: 0, wide: [], clipped: [], small: [], tiny: [], zoom: [], covered: '' };
  out.overflow = document.documentElement.scrollWidth - vw;
  const shown = (el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return s.visibility !== 'hidden' && s.display !== 'none' && r.width > 1 && r.height > 1 && !el.closest('[hidden],.sr-only,.skip,[aria-hidden="true"]');
  };
  const slides = (el) => {
    for (let p = el; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return true;
    return false;
  };
  const name = (el) => `${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(' ').slice(0, 2).join('.')} "${(el.innerText ?? el.value ?? '').trim().slice(0, 24)}"`;
  for (const el of document.querySelectorAll('main *, header *, nav *')) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !slides(el)) out.wide.push(`${name(el)} ${Math.round(r.left)}…${Math.round(r.right)}`);
    const s = getComputedStyle(el);
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (ownText && s.overflow === 'hidden' && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2)) out.clipped.push(name(el));
    if (ownText && el.closest('[lang^="zh"]') && /[\u3400-\u9fff]/.test(el.textContent) && parseFloat(s.fontSize) < 13) out.tiny.push(`${name(el)} ${s.fontSize}`);
  }
  // Links inside a running text are exempt (WCAG 2.5.8); everything that stands alone is not.
  for (const el of document.querySelectorAll('button, select, input:not([type=file]), summary, nav a, a.btn, a.entry-link, a.glyph-link, a.task-tile, a.topic-tile, .lexeme-word, .text-btn')) {
    if (!shown(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 43.5 || r.width < 43.5) out.small.push(`${name(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  // An iPhone zooms the whole page when a field with smaller type gets the focus.
  for (const el of document.querySelectorAll('select, textarea, input:not([type=file], [type=checkbox], [type=radio], [type=range])')) if (shown(el) && parseFloat(getComputedStyle(el).fontSize) < 16) out.zoom.push(`${name(el)} ${getComputedStyle(el).fontSize}`);
  return out;
};

for (const spec of only.filter((x) => /^\d+x\d+$/.test(x))) {
  const [width, height] = spec.split('x').map(Number);
  const touch = width < 1000;
  const ctx = await knowsXiaomei(await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, locale: 'pt-BR', reducedMotion: 'reduce', hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/dictionary`);
  await page.locator('.results li').first().waitFor();
  await page.waitForTimeout(150);
  await fill(page);
  const bad = { overflow: [], wide: [], clipped: [], small: [], tiny: [], zoom: [], covered: [], motion: [] };
  for (const [key, path] of Object.entries(ROUTES)) {
    await page.goto(BASE + path);
    await page.locator('main h1').first().waitFor({ state: 'attached' });
    await page.waitForFunction(() => !document.querySelector('main .loading-line'), null, { timeout: 8000 }).catch(() => {});
    if (key === 'song') await page.locator('.karaoke-list, .lyric-lines').first().waitFor({ timeout: 8000 }).catch(() => {});
    if (['dictionary', 'search', 'hanzi', 'radical', 'city', 'article', 'pronunciation'].includes(key)) await page.locator('.lexeme-word').first().click().catch(() => {});
    if (key === 'scene') await page.locator('details.dialogue summary').first().click().catch(() => {});
    await page.waitForTimeout(60);
    const r = await page.evaluate(inspect);
    if (r.overflow > 1) bad.overflow.push(`${key} +${r.overflow}px`);
    for (const k of ['wide', 'clipped', 'small', 'tiny', 'zoom']) if (r[k].length) bad[k].push(`${key}: ${[...new Set(r[k])].slice(0, 3).join('; ')}`);
    // At the very end of the page, the last thing must sit above the fixed bottom bar.
    const covered = await page.evaluate(async () => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      const rail = document.querySelector('.mh-rail');
      if (!rail || getComputedStyle(rail).position !== 'fixed') return '';
      const top = rail.getBoundingClientRect().top;
      const all = [...document.querySelectorAll('main .page *')].filter((e) => e.checkVisibility() && e.getClientRects().length && !e.closest('[hidden],.sr-only') && getComputedStyle(e).position !== 'absolute');
      const low = Math.max(...all.map((e) => e.getBoundingClientRect().bottom));
      return low > top + 1 ? `${Math.round(low - top)}px` : '';
    });
    if (covered) bad.covered.push(`${key} ${covered}`);
    const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
    if (moving) bad.motion.push(key);
  }
  const n = Object.keys(ROUTES).length;
  const at = `at ${spec}`;
  check(`${n} pages: no sideways scroll ${at}`, !bad.overflow.length, bad.overflow.join(' | '));
  check(`${n} pages: nothing sticks out of the screen ${at}`, !bad.wide.length, bad.wide.join(' | '));
  check(`${n} pages: no text cut off ${at}`, !bad.clipped.length, bad.clipped.join(' | '));
  check(`${n} pages: controls are at least 44 px ${at}`, !bad.small.length, bad.small.join(' | '));
  check(`${n} pages: Chinese is never tiny ${at}`, !bad.tiny.length, bad.tiny.join(' | '));
  check(`${n} pages: fields do not make an iPhone zoom ${at}`, !bad.zoom.length, bad.zoom.join(' | '));
  check(`${n} pages: the bottom bar covers nothing ${at}`, !bad.covered.length, bad.covered.join(' | '));
  check(`${n} pages: nothing moves with reduced motion ${at}`, !bad.motion.length, bad.motion.join(', '));

  // Four destinations, search, language and travel mode are one or two taps away at every size.
  await page.goto(`${BASE}/dictionary`);
  // The page is there before the app has drawn anything on it.
  for (const l of [page.locator('.mh-rail a').last(), page.locator('#q')]) await l.waitFor({ timeout: 8000 }).catch(() => {});
  check(`four destinations ${at}`, (await page.locator('.mh-rail a').count()) === 4 && (await page.locator('.mh-rail a').last().isVisible()));
  check(`search and travel mode in the top bar ${at}`, (await page.locator('#q').isVisible()) && (await page.locator('.travel-shortcut').isVisible()));
  if (!(await page.locator('#lang').isVisible())) await page.locator('.prefs-toggle').click();
  check(`language within reach ${at}`, (await page.locator('#lang').isVisible()) || (await page.locator('#lang-nav').isVisible()));
  check(`no script error ${at}`, !errors.length, errors.join(' | '));
  await ctx.close();
}

const cardSizes = [
  ...(only.includes('card-phone') ? [[320, 568], [360, 800], [390, 844], [430, 932]] : []),
  ...(only.includes('card-wide') ? [[844, 390], [667, 375], [768, 1024], [1366, 768]] : []),
];
if (cardSizes.length) {
  for (const [w, h] of cardSizes) {
    const ctx = await knowsXiaomei(await browser.newContext({ serviceWorkers: 'block', viewport: { width: w, height: h }, locale: 'pt-BR', reducedMotion: 'reduce', hasTouch: w < 1000 }));
    const page = await ctx.newPage();
    await page.goto(`${BASE}/travel/scene-hotel`);
    await page.getByRole('button', { name: /^Mostrar/ }).first().click();
    const card = page.locator('dialog.showcard');
    await card.waitFor({ timeout: 5000 });
    let worst = { size: 999, out: [] };
    const position = async () => (await card.locator('.showcard-nav .small').innerText()).split('/').map(Number);
    const total = (await position())[1];
    if (!(total > 10)) throw new Error(`the deck has ${total} cards`);
    const texts = new Set();
    for (let i = 0; i < total; i++) {
      const r = await card.evaluate((d) => {
        const zh = d.querySelector('#showcard-zh');
        const vw = innerWidth, vh = innerHeight;
        const out = [...d.querySelectorAll('button, .showcard-line, .showcard-own')].filter((e) => {
          const b = e.getBoundingClientRect();
          const hang = e.classList.contains('showcard-hang') ? parseFloat(getComputedStyle(e).fontSize) / 2 : 0;
          return b.width && (b.left < -1 || b.right > vw + 1 + hang || b.top < -1 || b.bottom > vh + 1);
        });
        return { size: parseFloat(getComputedStyle(zh).fontSize), out: out.map((e) => e.innerText.slice(0, 20)), text: zh.textContent };
      });
      texts.add(r.text);
      if (r.size < worst.size) worst = { ...worst, size: r.size, text: r.text };
      if (r.out.length) worst.out.push(`${r.text}: ${r.out.join(',')}`);
      if (i < total - 1) await page.keyboard.press('ArrowRight');
    }
    check(`card: ${total} phrases fit at ${w}x${h}, smallest type ${worst.size}px`, !worst.out.length && worst.size >= 40 && texts.size === total, `${texts.size} seen; ${worst.out.slice(0, 3).join(' | ')}`);
    if (w === 390) {
      await page.keyboard.press('ArrowLeft');
      check('card: arrow keys move back', (await position())[0] === total - 1);
      await card.getByRole('button', { name: 'Tradução' }).click();
      check('card: the translation can be hidden', (await card.locator('.showcard-own').count()) === 0);
      await card.getByRole('button', { name: /^Salvar/ }).click();
      await card.getByRole('button', { name: /^Adicionar ao bolso/ }).click();
      await page.screenshot({ path: `${SHOTS}/card-390.png` });
      await page.keyboard.press('Escape');
      await card.waitFor({ state: 'detached' });
      const back = await page.evaluate(() => document.activeElement?.textContent ?? '');
      check('card: closing returns the focus to its button', back.includes('Mostrar'), back);
      await page.goto(`${BASE}/pocket`);
      await page.locator('.pocket-card').first().waitFor({ timeout: 5000 }).catch(() => {});
      check('card: saved from the card, found in the pocket', (await page.locator('.pocket-card').count()) === 1 && (await page.locator('.fav-row').count()) === 1);
    }
    await ctx.close();
  }
}

if (only.includes('keyboard')) {
  // The on-screen keyboard takes about half of the height: the field in use must stay visible.
  const ctx = await knowsXiaomei(await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'pt-BR', reducedMotion: 'reduce', hasTouch: true, isMobile: true }));
  const page = await ctx.newPage();
  for (const [path, field] of [['/dictionary', '#q'], ['/travel', '#travel-q'], ['/culture', 'main input[type=search]']]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + path);
    await page.locator(field).first().waitFor();
    await page.locator(field).first().click();
    await page.setViewportSize({ width: 390, height: 430 });
    await page.evaluate(() => document.activeElement?.scrollIntoView({ block: 'nearest' }));
    const seen = await page.evaluate(() => {
      const r = document.activeElement.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + 20, r.top + r.height / 2);
      return r.top >= 0 && r.bottom <= innerHeight && (el === document.activeElement || document.activeElement.parentElement.contains(el));
    });
    check(`on-screen keyboard: the field stays visible on ${path}`, seen);
  }
  await ctx.close();

  // Keyboard alone: every stop of the Tab key shows where it is.
  const desk = await knowsXiaomei(await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 768 }, locale: 'pt-BR', reducedMotion: 'reduce' }));
  const p2 = await desk.newPage();
  for (const path of ['/dictionary', '/travel/scene-hotel', '/culture/history/north-south', '/settings', '/pocket']) {
    await p2.goto(BASE + path);
    await p2.locator('main h1').first().waitFor({ state: 'attached' });
    await p2.waitForTimeout(150);
    const blind = [];
    for (let i = 0; i < 28; i++) {
      await p2.keyboard.press('Tab');
      const r = await p2.evaluate(() => {
        const e = document.activeElement;
        if (!e || e === document.body) return null;
        const seen = (x) => {
          const s = getComputedStyle(x);
          return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2;
        };
        const b = e.getBoundingClientRect();
        return { ok: seen(e) || (e.parentElement && seen(e.parentElement)), size: b.width > 0, name: `${e.tagName} ${(e.innerText || e.getAttribute('aria-label') || e.id || '').slice(0, 24)}` };
      });
      if (r && (!r.ok || !r.size)) blind.push(r.name);
    }
    check(`keyboard: the focus is always visible on ${path}`, !blind.length, [...new Set(blind)].join(' | '));
  }
  // The compact menu: opens, moves inside, closes and gives the focus back.
  await p2.goto(`${BASE}/travel/scene-hotel`);
  const more = p2.getByRole('button', { name: /^Mais ações/ }).first();
  await more.focus();
  await p2.keyboard.press('Enter');
  const inside = await p2.evaluate(() => !!document.activeElement?.closest('.item-menu'));
  await p2.keyboard.press('Escape');
  const back = await p2.evaluate(() => document.activeElement?.getAttribute('aria-expanded'));
  check('keyboard: the compact menu opens, takes the focus and returns it', inside && back === 'false', `${inside} ${back}`);
  await desk.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ suite: 'mobile', parts: only, total: results.length, failed: failed.length, results }, null, 1));
process.exit(failed.length ? 1 : 0);
