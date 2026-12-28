// The readings of Culture (src/routes/album) in a real Chrome: the poems line by line, the tables of China and the
// imperial route, in four languages and on twelve screens, by touch, by keyboard, by search and without a network.
// Run through scripts/e2e-all.mjs (suite "culture").   E2E_ONLY=use,open-ru   E2E_JSON=<file>   SHOTS=<folder>   ENGINE=webkit
import AxeBuilder from '@axe-core/playwright';
import { chromium, webkit } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { layoutFaults, SCREENS, toEnd, underTheBar } from './lib/layout.mjs';
import { openPage } from './lib/pages.mjs';
import { knowsXiaomei } from './lib/visitor.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const SHOTS = process.env.SHOTS ?? join(root, 'e2e-shots');
mkdirSync(SHOTS, { recursive: true });
const LANGS = ['pt-BR', 'en', 'ru', 'zh-CN'];
const only = (process.env.E2E_ONLY ?? [...LANGS.map((l) => `open-${l}`), 'use', 'keys', 'axe', 'offline'].join(',')).split(',');
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 900) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${String(detail).slice(0, 900)}`}`);
};
const READINGS = JSON.parse(readFileSync(join(root, 'src/routes/album/atlas.json'), 'utf8'));
/** Where each group of readings stands. */
const SHELVES = [['/culture/poetry', 'poetry'], ['/culture/food', 'food'], ['/culture/history/north-south', 'history']];
const LABELS = { 'pt-BR': ['Símbolos e leitura', 'Fonte'], en: ['Imagery and interpretation', 'Source'], ru: ['Образы и толкование', 'Источник'], 'zh-CN': ['意象与解读', '出处'] };
const TOUCHED = '.mh-atlas summary, .return-bar a, .mh-rail a';

// ENGINE=webkit: Safari's engine. It has no stored app here, so "offline" stays with Chrome.
const SAFARI = process.env.ENGINE === 'webkit';
const browser = SAFARI ? await webkit.launch() : await chromium.launch({ executablePath: chrome, args: ['--disable-gpu', '--mute-audio'] });
const start = async ({ w = 440, h = 956, lang = 'pt-BR', ...extra } = {}) => {
  const phone = Math.min(w, h) < 600;
  const ctx = await knowsXiaomei(await browser.newContext({ serviceWorkers: 'block', viewport: { width: w, height: h }, locale: 'pt-BR', reducedMotion: 'reduce', isMobile: phone, hasTouch: phone, ...extra }));
  await ctx.addInitScript((l) => localStorage.getItem('meihua.locale.v1') ?? localStorage.setItem('meihua.locale.v1', JSON.stringify({ locale: l, zhHelp: 'pt-BR' })), lang);
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const go = async (path, ready = 'main :is(h1, [role=alert])') => {
    await openPage(page, BASE + path);
    await page.locator(ready).first().waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => 0));
  };
  return { ctx, page, errors, go };
};
const part = async (name, run) => {
  if (!only.includes(name)) return;
  try {
    await run();
  } catch (e) {
    check(`${name} runs to the end`, false, e.stack ?? e);
  }
};
const openAll = (page) => page.evaluate(() => document.querySelectorAll('.mh-atlas details').forEach((d) => (d.open = true)));

// ------------------------------------------------------------------ whole, in each language, on every screen
for (const lang of LANGS)
  await part(`open-${lang}`, async () => {
    const bad = [];
    for (const [w, h, letters] of SCREENS) {
      const s = await start({ w, h, lang });
      for (const [path, topic] of SHELVES) {
        await s.go(path, '.mh-atlas summary');
        if (letters) await s.page.evaluate((n) => (document.documentElement.style.fontSize = `${106.25 * n}%`), letters);
        const out = await s.page.evaluate(layoutFaults, TOUCHED);
        await openAll(s.page);
        out.push(...(await s.page.evaluate(layoutFaults, `${TOUCHED}, .mh-atlas-sources a`)));
        // A verse is read in one breath: it only breaks where five characters do not fit.
        out.push(...(await s.page.evaluate(() => [...document.querySelectorAll('.mh-verse')].filter((v) => { const size = parseFloat(getComputedStyle(v).fontSize); return v.parentElement.clientWidth > 5.6 * size && v.getBoundingClientRect().height > 1.9 * size; }).map((v) => `verse in two lines ${v.textContent}`))));
        await toEnd(s.page);
        out.push(...(await s.page.evaluate(underTheBar)));
        if (out.length) bad.push(`${w}x${h}${letters ? ` ×${letters}` : ''} ${topic}: ${[...new Set(out)].slice(0, 5).join(', ')}`);
        if (!letters && w === 440) {
          await s.page.locator('.mh-atlas').scrollIntoViewIfNeeded();
          await s.page.screenshot({ path: join(SHOTS, `culture-${topic}-${lang}.png`) });
          const shown = await s.page.evaluate(() => [...document.querySelectorAll('.mh-atlas details')].map((d) => {
            const said = (e) => e && [e.closest('[lang]').lang, e.textContent.trim()];
            return {
              name: said(d.querySelector('.mh-atlas-name > [lang]')),
              title: said(d.querySelector('.mh-atlas-title')),
              author: said(d.querySelector('small')),
              body: said(d.querySelector(':scope > p')),
              verses: [...d.querySelectorAll('.mh-verses li')].map((li) => [...li.children].map(said)),
              symbols: [...d.querySelectorAll('.mh-atlas-symbols p')].map((p) => p.textContent),
              source: d.querySelector('.mh-atlas-sources').firstChild.textContent,
              links: [...d.querySelectorAll('.mh-atlas-sources a')].map((a) => [a.href, a.target, a.rel.includes('noopener'), a.textContent.trim()]),
            };
          }));
          const wanted = READINGS.filter((e) => e.topic === topic).map((e) => ({
            name: ['zh-CN', e.zh],
            title: e.title[lang] === e.zh ? null : [lang, e.title[lang]],
            author: e.author ? ['zh-CN', e.author] : null,
            body: [lang, e.body[lang].trim()],
            verses: e.lines.map((l) => [['zh-CN', l.zh], [lang, l.gloss[lang]]]),
            symbols: e.symbols[lang] ? [LABELS[lang][0], e.symbols[lang]] : [],
            source: LABELS[lang][1],
            links: e.sources.map((u) => [new URL(u).href, '_blank', true, new URL(u).hostname.replace(/^www\./, '')]),
          }));
          const off = wanted.findIndex((x, i) => JSON.stringify(x) !== JSON.stringify(shown[i]));
          check(`${lang}: the ${wanted.length} readings of ${topic} are whole, each text marked with its language`, off < 0 && shown.length === wanted.length, `${JSON.stringify(shown[off])} instead of ${JSON.stringify(wanted[off])}`);
        }
      }
      if (s.errors.length) bad.push(s.errors.join(' | '));
      await s.ctx.close();
    }
    check(`${lang}: three pages on ${SCREENS.length} screens, folded and with everything open: nothing sticks out, is cut, in a column, too small or covered`, !bad.length, bad.join(' | '));
  });

// ------------------------------------------------------------------ found by searching, by its address, and with its own letters
await part('use', async () => {
  const index = await (await fetch(`${BASE}/pwa/packs.json`)).json();
  const own = new Set(index.packs.find((p) => p.packageId === 'essential').files.map((i) => index.files[i][0]));
  for (const lang of LANGS) {
    const { page, go, errors, ctx } = await start({ lang, w: 390, h: 844 });
    const letters = [];
    page.on('request', (r) => /\.woff2?$/.test(new URL(r.url()).pathname) && letters.push(new URL(r.url()).pathname));
    await go('/culture', '.topic-tile');
    const all = await page.locator('.topic-tile').count();
    const found = {};
    for (const word of ['梅花', '杜甫', '盐水鸭', '1421']) {
      await page.locator('#culture-q').fill(word);
      await page.waitForFunction((n) => document.querySelectorAll('.topic-tile').length < n, all);
      found[word] = await page.locator('.topic-tile').evaluateAll((l) => l.map((a) => new URL(a.href).pathname));
    }
    check(`${lang}: the search of Culture finds 梅花 and 杜甫 in Poetry, 盐水鸭 in Food and 1421 in History`, found['梅花'].includes('/culture/poetry') && found['杜甫'].includes('/culture/poetry') && found['盐水鸭'].join() === '/culture/food' && found['1421'].join() === '/culture/history/north-south', JSON.stringify(found));
    await page.locator('.topic-tile').click();
    await page.waitForURL('**/culture/history/north-south');
    await page.locator('.mh-atlas details').nth(3).locator('summary').click();
    check(`${lang}: and from there one touch opens the reading`, (await page.locator('.mh-atlas details[open]').count()) === 1 && (await page.locator('.mh-atlas details[open]').innerText()).includes('1421'));
    for (const path of ['/culture/poetry', '/culture/food', '/culture/history', '/culture/history/north-south']) {
      await go(path, '.mh-atlas summary');
      const n = await page.locator('.mh-atlas details').count();
      check(`${lang}: ${path} opens from its own address, with its ${n} readings folded`, n === READINGS.filter((e) => e.topic === path.split('/')[2]).length && !(await page.locator('.mh-atlas details[open]').count()));
      await openAll(page);
      await page.evaluate(() => document.fonts.ready.then(() => 0));
      await page.waitForTimeout(150);
    }
    const others = [...new Set(letters)].filter((x) => !own.has(x));
    check(`${lang}: written with the letters that come with the app, no other font file is asked for`, letters.length > 0 && !others.length, others.join(' '));
    check(`${lang}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
});

// ------------------------------------------------------------------ by keyboard
await part('keys', async () => {
  const { page, go, errors, ctx } = await start({ w: 1366, h: 860 });
  await go('/culture/poetry', '.mh-atlas summary');
  const first = page.locator('.mh-atlas summary').first();
  const now = () => page.evaluate(() => { const e = document.activeElement; const st = getComputedStyle(e); return { tag: e.tagName, text: e.textContent.trim().slice(0, 12), ring: st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) >= 2, open: e.parentElement.open ?? null }; });
  for (let i = 0; i < 40 && !(await first.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press('Tab');
  const a = await now();
  check('Tab reaches the first poem, and the focus is seen', a.tag === 'SUMMARY' && a.text.startsWith('梅花') && a.ring && a.open === false, JSON.stringify(a));
  await page.keyboard.press('Tab');
  const b = await now();
  check('what is folded is passed over: the next stop is the second poem', b.tag === 'SUMMARY' && b.text.startsWith('静夜思'), JSON.stringify(b));
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  check('Enter opens it', (await now()).open === true);
  if (!SAFARI) {
    // Safari's Tab passes over every link.
    await page.keyboard.press('Tab');
    const c = await now();
    check('then comes its source, seen as well', c.tag === 'A' && c.ring && c.text.startsWith('classical'), JSON.stringify(c));
    await page.keyboard.press('Shift+Tab');
  }
  await page.keyboard.press('Space');
  check('Space folds it again, with the focus where it was', (await now()).open === false && (await now()).text.startsWith('梅花'));
  check('keys: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ for who listens, and for who sees little
await part('axe', async () => {
  for (const [lang, w] of [['pt-BR', 440], ['en', 390], ['ru', 390], ['zh-CN', 390], ['pt-BR', 1366]]) {
    const s = await start({ w, h: 900, lang });
    const bad = [];
    for (const [path] of SHELVES) {
      await s.go(path, '.mh-atlas summary');
      for (const opened of [false, true]) {
        if (opened) await openAll(s.page);
        const { violations } = await new AxeBuilder({ page: s.page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        for (const v of violations) bad.push(`${path} ${opened ? 'open' : 'folded'}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' ; ')}`);
      }
    }
    check(`${lang} ${w}: axe finds nothing on the three pages, folded and open`, !bad.length, bad.join(' | '));
    await s.ctx.close();
  }
});

// ------------------------------------------------------------------ without a network
await part('offline', async () => {
  const { page, go, errors, ctx } = await start({ serviceWorkers: 'allow', lang: 'ru' });
  await go('/dictionary', '.results .lexeme');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller).catch(() => {});
  await page.reload();
  await page.locator('.results .lexeme').first().waitFor();
  await ctx.setOffline(true);
  const seen = [];
  for (const [path] of SHELVES) {
    await go(path, '.mh-atlas summary');
    await page.locator('.mh-atlas summary').last().click();
    seen.push([await page.locator('.mh-atlas details').count(), (await page.locator('.mh-atlas details[open] > p').first().innerText()).length > 60]);
  }
  check('flight mode: the three pages open with their readings, never opened before', JSON.stringify(seen) === JSON.stringify([[4, true], [12, true], [7, true]]), JSON.stringify(seen));
  await go('/culture/poetry', '.mh-atlas summary');
  const faces = await page.evaluate(async () => (await document.fonts.load('400 24px "Meihua WenKai"', '白头搔更短浑欲不胜簪')).map((f) => f.status).join());
  check('flight mode: the verses keep their letters', faces === 'loaded', faces);
  await go('/culture', '#culture-q');
  await page.locator('#culture-q').fill('杜甫');
  await page.waitForFunction(() => document.querySelectorAll('.topic-tile').length < 3);
  check('flight mode: and the search finds them', (await page.locator('.topic-tile[href="/culture/poetry"]').count()) === 1);
  check('offline: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

await browser.close();
const failed = results.filter((r) => !r.ok);
if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ total: results.length, results }, null, 1));
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
