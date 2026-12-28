// The readings of Culture (src/routes/album) in a real Chrome: the poems line by line, the tables of China, the
// imperial route and the album of symbols, with their drawings, in four languages and on twelve screens, by touch, by
// keyboard, by search, there and back, and without a network.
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
const only = (process.env.E2E_ONLY ?? [...LANGS.map((l) => `open-${l}`), 'use', 'album', 'keys', 'axe', 'offline'].join(',')).split(',');
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 900) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${String(detail).slice(0, 900)}`}`);
};
const READINGS = JSON.parse(readFileSync(join(root, 'src/routes/album/atlas.json'), 'utf8'));
/** Where each group of readings stands. */
const SHELVES = [['/culture/poetry', 'poetry'], ['/culture/food', 'food'], ['/culture/history/north-south', 'history'], ['/culture', 'symbols']];
const LABELS = {
  'pt-BR': ['Símbolos e leitura', 'Para pensar hoje', 'Fonte', 'Ilustração Meihua'],
  en: ['Imagery and interpretation', 'To think about today', 'Source', 'Meihua illustration'],
  ru: ['Образы и толкование', 'Повод задуматься сегодня', 'Источник', 'Иллюстрация Meihua'],
  'zh-CN': ['意象与解读', '今天想一想', '出处', '梅花插图'],
};
const TOUCHED = '.mh-atlas summary, .mh-atlas-on, .return-bar a, .mh-rail a';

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
const openAlbum = (page) => page.evaluate(() => { const d = document.querySelector('.mh-album details'); if (d) d.open = true; return !!d; });
/** Runs in the page: every drawing in sight arrives, keeps its proportions, stays on its paper, is no taller than the screen allows, and has no name for who listens. */
const drawings = async () => {
  const out = [];
  let n = 0;
  for (const i of document.querySelectorAll('.mh-ink img')) {
    if (!i.checkVisibility()) continue;
    n++;
    const name = new URL(i.src).pathname.split('/').pop().replace(/-.*/, '');
    i.loading = 'eager';
    await i.decode().catch(() => out.push(`not drawn ${name}`));
    const r = i.getBoundingClientRect();
    const paper = i.parentElement.getBoundingClientRect();
    if (Math.abs(r.width / r.height - i.naturalWidth / i.naturalHeight) > 0.03) out.push(`squeezed ${name} ${Math.round(r.width)}×${Math.round(r.height)}`);
    if (r.left < paper.left - 1 || r.right > paper.right + 1 || r.top < paper.top - 1 || r.bottom > paper.bottom + 1) out.push(`off its paper ${name}`);
    if (r.height > 16 * parseFloat(getComputedStyle(document.documentElement).fontSize) + 1) out.push(`tall ${name} ${Math.round(r.height)}`);
    if (i.getAttribute('alt') !== '') out.push(`named ${name}`);
  }
  return { n, out };
};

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
        const drawn = READINGS.filter((e) => e.topic === topic && e.art).length + (topic === 'symbols' ? 1 : 0);
        if (await openAlbum(s.page)) out.push(...(await s.page.evaluate(layoutFaults, TOUCHED)));
        const small = await s.page.evaluate(drawings);
        await openAll(s.page);
        out.push(...(await s.page.evaluate(layoutFaults, `${TOUCHED}, .mh-atlas-sources a`)));
        const large = await s.page.evaluate(drawings);
        out.push(...small.out, ...large.out);
        if (small.n !== drawn || large.n !== drawn) out.push(`${small.n} and ${large.n} drawings instead of ${drawn}`);
        // A verse is read in one breath: it only breaks where five characters do not fit.
        out.push(...(await s.page.evaluate(() => [...document.querySelectorAll('.mh-verse')].filter((v) => { const size = parseFloat(getComputedStyle(v).fontSize); return v.parentElement.clientWidth > 5.6 * size && v.getBoundingClientRect().height > 1.9 * size; }).map((v) => `verse in two lines ${v.textContent}`))));
        await toEnd(s.page);
        out.push(...(await s.page.evaluate(underTheBar)));
        if (out.length) bad.push(`${w}x${h}${letters ? ` ×${letters}` : ''} ${topic}: ${[...new Set(out)].slice(0, 5).join(', ')}`);
        if (!letters && w === 440) {
          await s.page.locator('.mh-atlas').scrollIntoViewIfNeeded();
          await s.page.screenshot({ path: join(SHOTS, `culture-${topic}-${lang}.png`) });
          const shown = await s.page.evaluate((topic) => [...document.querySelectorAll(`.mh-atlas details[data-topic="${topic}"]`)].map((d) => {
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
              drawn: d.querySelector('.mh-atlas-sources > span')?.textContent ?? null,
            };
          }), topic);
          const wanted = READINGS.filter((e) => e.topic === topic).map((e) => ({
            name: ['zh-CN', e.zh],
            title: e.title[lang] === e.zh ? null : [lang, e.title[lang]],
            author: e.author ? [topic === 'symbols' ? 'zh-Latn-pinyin' : 'zh-CN', e.author] : null,
            body: [lang, e.body[lang].trim()],
            verses: e.lines.map((l) => [['zh-CN', l.zh], [lang, l.gloss[lang]]]),
            symbols: e.symbols[lang] ? [LABELS[lang][topic === 'symbols' ? 1 : 0], e.symbols[lang]] : [],
            source: LABELS[lang][2],
            links: e.sources.map((u) => [new URL(u).href, '_blank', true, new URL(u).hostname.replace(/^www\./, '')]),
            drawn: e.art ? LABELS[lang][3] : null,
          }));
          const off = wanted.findIndex((x, i) => JSON.stringify(x) !== JSON.stringify(shown[i]));
          check(`${lang}: the ${wanted.length} readings of ${topic} are whole, each text marked with its language`, off < 0 && shown.length === wanted.length, `${JSON.stringify(shown[off])} instead of ${JSON.stringify(wanted[off])}`);
        }
      }
      if (s.errors.length) bad.push(s.errors.join(' | '));
      await s.ctx.close();
    }
    check(`${lang}: four pages on ${SCREENS.length} screens, folded and with everything open: every drawing in its place, and nothing sticks out, is cut, in a column, too small or covered`, !bad.length, bad.join(' | '));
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
    for (const word of ['梅花', '杜甫', '盐水鸭', '麻婆豆腐', '红绳', 'Yuè Lǎo', 'pinheiro', 'лотос', 'zzz', '1421']) {
      await page.locator('#culture-q').fill(word);
      await page.waitForFunction((n) => document.querySelectorAll('.topic-tile').length < n, all);
      found[word] = await page.evaluate(() => ({
        topics: [...document.querySelectorAll('.topic-tile')].map((a) => new URL(a.href).pathname),
        symbols: [...document.querySelectorAll('.mh-album details[data-topic]')].filter((d) => d.checkVisibility()).map((d) => d.querySelector('[lang="zh-CN"]').textContent).join(' '),
        said: document.querySelector('main [role=status]').textContent.trim(),
        nothing: [...document.querySelectorAll('main .page > p, main.page > p')].filter((p) => p.checkVisibility() && !p.matches('.muted, .sr-only')).length,
      }));
    }
    const topicsOf = (w) => found[w].topics.join();
    check(`${lang}: the search of Culture finds 梅花 and 杜甫 in Poetry, 盐水鸭 and 麻婆豆腐 in Food and 1421 in History`, found['梅花'].topics.includes('/culture/poetry') && found['杜甫'].topics.includes('/culture/poetry') && topicsOf('盐水鸭') === '/culture/food' && topicsOf('麻婆豆腐') === '/culture/food' && topicsOf('1421') === '/culture/history/north-south', JSON.stringify(found));
    check(`${lang}: and the symbols by 红绳, Yuè Lǎo, pinheiro, лотос and 梅花, in an album that opens by itself`, found['红绳'].symbols === '红绳' && found['Yuè Lǎo'].symbols === '红绳' && found.pinheiro.symbols === '梅花 竹 松柏' && found['лотос'].symbols === '莲花 菊花' && found['梅花'].symbols === '梅花' && !found['麻婆豆腐'].symbols, JSON.stringify(found));
    check(`${lang}: how many were found is said, and only nothing at all is called nothing`, found['红绳'].said === `1 / ${all + 9}` && found.zzz.said === `0 / ${all + 9}` && found.zzz.nothing === 1 && Object.entries(found).every(([w, x]) => w === 'zzz' || !x.nothing), JSON.stringify(found));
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
    await go('/culture', '.mh-album summary');
    await openAll(page);
    await page.evaluate(() => document.fonts.ready.then(() => 0));
    await page.waitForTimeout(150);
    const others = [...new Set(letters)].filter((x) => !own.has(x));
    check(`${lang}: written with the letters that come with the app, no other font file is asked for`, letters.length > 0 && !others.length, others.join(' '));
    check(`${lang}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
});

// ------------------------------------------------------------------ the album of symbols, there and back
await part('album', async () => {
  const { page, go, errors, ctx } = await start();
  const pictures = [];
  page.on('request', (r) => /\/assets\/.*\.webp$/.test(new URL(r.url()).pathname) && pictures.push(new URL(r.url()).pathname));
  await go('/culture', '.mh-album summary');
  await page.waitForTimeout(300);
  check('the closed album asks for one drawing, and not for all of them', new Set(pictures).size === 1, pictures.join(' '));
  const at = () => page.evaluate(() => ({ path: location.pathname, y: Math.round(scrollY), album: document.querySelector('.mh-album details')?.open ?? null, open: [...document.querySelectorAll('.mh-atlas details[data-topic][open]')].map((d) => `${d.dataset.topic} ${d.querySelector('[lang="zh-CN"]').textContent}`) }));
  const row = (zh) => page.locator('.mh-album details[data-topic]').filter({ has: page.locator(`.mh-atlas-name > [lang="zh-CN"]:text-is("${zh}")`) });
  /** A touch, and the moment after it: the browser tells the page a little later what was opened or closed. */
  const touch = async (summary) => {
    const told = summary.evaluate((e) => new Promise((done) => {
      const d = e.parentElement;
      const was = d.open;
      d.addEventListener('toggle', () => d.open !== was && setTimeout(done));
    }));
    await summary.tap();
    await told;
  };
  const cover = page.locator('.mh-album summary').first();
  await touch(cover);
  check('one touch opens it: nine symbols, folded', (await page.locator('.mh-album details[data-topic]').count()) === 9 && !(await at()).open.length && (await at()).album);
  await touch(row('梅花').locator('summary'));
  const link = row('梅花').locator('.mh-atlas-on');
  await link.scrollIntoViewIfNeeded();
  const before = await at();
  check('and another one the plum blossom', before.open.join() === 'symbols 梅花', JSON.stringify(before));
  await link.tap();
  await page.waitForURL('**/culture/poetry');
  const read = page.locator('.mh-atlas details[data-topic=poetry][open]');
  await read.waitFor();
  // The new page is drawn first and goes to its top right after.
  await page.waitForFunction(() => scrollY === 0, null, { timeout: 2000 }).catch(() => {});
  const poem = await at();
  check('its link leads to the poem of 王安石, open at its four verses', poem.open.join() === 'poetry 梅花' && (await read.locator('.mh-verses > li').count()) === 4 && (await read.locator('small').innerText()).startsWith('王安石') && poem.y === 0, JSON.stringify(poem));
  // What was folded there by hand stays folded when she comes back to it.
  await touch(read.locator('summary'));
  await page.goBack();
  await page.waitForURL('**/culture');
  await page.waitForFunction((y) => Math.abs(scrollY - y) < 3, before.y).catch(() => {});
  const back = await at();
  check('going back finds the album and the symbol open, at the same height', back.album && back.open.join() === before.open.join() && Math.abs(back.y - before.y) < 3, JSON.stringify([before, back]));
  await page.goForward();
  await page.waitForURL('**/culture/poetry');
  await page.locator('details[data-topic=poetry] summary').first().waitFor();
  check('and forward again, the poem as it was left: folded', !(await at()).open.length, JSON.stringify(await at()));
  await page.goBack();
  await page.waitForURL('**/culture');
  await page.waitForFunction((y) => Math.abs(scrollY - y) < 3, before.y).catch(() => {});
  // Any other way out of the index keeps it too.
  const tile = page.locator('.topic-tile').nth(4);
  await tile.scrollIntoViewIfNeeded();
  const lower = await at();
  await tile.tap();
  await page.waitForFunction(() => location.pathname !== '/culture');
  await page.locator('main h1').waitFor();
  await page.goBack();
  await page.waitForFunction((y) => location.pathname === '/culture' && Math.abs(scrollY - y) < 3, lower.y).catch(() => {});
  const again = await at();
  check('the same after another topic, much further down', lower.y > before.y && Math.abs(again.y - lower.y) < 3 && again.album && again.open.join() === lower.open.join(), JSON.stringify([lower, again]));
  // A search opens the album, and leaves it as it was.
  await page.locator('#culture-q').fill('лотос');
  const during = await at();
  await page.locator('#culture-q').fill('');
  const after = await at();
  check('a search shows its own symbols, and leaves the album as it was before', during.album && after.album && after.open.join() === 'symbols 梅花', JSON.stringify([during, after]));
  await touch(cover);
  await page.locator('#culture-q').fill('лотос');
  const forced = await at();
  await page.locator('#culture-q').fill('');
  check('closed by hand it opens for a search, and closes again after it', forced.album && !(await at()).album, JSON.stringify([forced, await at()]));
  check('album: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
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
  await go('/culture', '.mh-album summary');
  await page.locator('#culture-q').focus();
  await page.keyboard.press('Tab');
  const album = await now();
  check('in the index, the album comes after the search, closed', album.tag === 'SUMMARY' && album.text.startsWith('Símbolos') && album.ring && album.open === false, JSON.stringify(album));
  if (!SAFARI) {
    await page.keyboard.press('Tab');
    const next = await now();
    check('closed, it is one stop: after it come the topics', next.tag === 'A' && next.text.startsWith('História'), JSON.stringify(next));
    await page.keyboard.press('Shift+Tab');
  }
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  const plum = await now();
  await page.keyboard.press('Space');
  check('open, each symbol is a stop, and the second one opens', plum.tag === 'SUMMARY' && plum.text.startsWith('梅花') && plum.ring && plum.open === false && (await now()).open === true, JSON.stringify(plum));
  if (!SAFARI) {
    await page.keyboard.press('Tab');
    const link = await now();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/culture/poetry');
    check('then its link, and Enter goes to the poem', link.tag === 'A' && link.ring && link.text.startsWith('Leitura'), JSON.stringify(link));
  }
  check('keys: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ for who listens, and for who sees little
await part('axe', async () => {
  for (const [lang, w] of [['pt-BR', 440], ['en', 390], ['ru', 390], ['zh-CN', 390], ['pt-BR', 1366]]) {
    const s = await start({ w, h: 900, lang });
    const bad = [];
    for (const [path, topic] of SHELVES) {
      await s.go(path, '.mh-atlas summary');
      for (const opened of [false, true]) {
        if (opened) await openAll(s.page);
        else if (topic === 'symbols') await openAlbum(s.page);
        const { violations } = await new AxeBuilder({ page: s.page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
        for (const v of violations) bad.push(`${path} ${opened ? 'open' : 'folded'}: ${v.id} ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' ; ')}`);
      }
    }
    check(`${lang} ${w}: axe finds nothing on the four pages, folded and open`, !bad.length, bad.join(' | '));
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
  const lost = [];
  for (const [path, topic] of SHELVES) {
    await go(path, '.mh-atlas summary');
    if (await openAlbum(page)) await page.locator('.mh-album details[data-topic] summary').last().waitFor();
    await page.locator('.mh-atlas summary').last().click();
    const d = await page.evaluate(drawings);
    lost.push(...d.out);
    seen.push([await page.locator(`.mh-atlas details[data-topic=${topic}]`).count(), (await page.locator('.mh-atlas details[data-topic][open] > p').first().innerText()).length > 60, d.n]);
  }
  check('flight mode: the four pages open with their readings, never opened before', JSON.stringify(seen.map((x) => x.slice(0, 2))) === JSON.stringify([[4, true], [12, true], [7, true], [9, true]]), JSON.stringify(seen));
  check('flight mode: and with every drawing', !lost.length && seen.map((x) => x[2]).join() === '4,12,0,10', JSON.stringify([seen, lost]));
  await go('/culture/poetry', '.mh-atlas summary');
  const faces = await page.evaluate(async () => (await document.fonts.load('400 24px "Meihua WenKai"', '白头搔更短浑欲不胜簪')).map((f) => f.status).join());
  check('flight mode: the verses keep their letters', faces === 'loaded', faces);
  await go('/culture', '#culture-q');
  await page.locator('#culture-q').fill('杜甫');
  await page.waitForFunction(() => document.querySelectorAll('.topic-tile').length < 3);
  check('flight mode: and the search finds them', (await page.locator('.topic-tile[href="/culture/poetry"]').count()) === 1);
  await page.locator('#culture-q').fill('红绳');
  await page.locator('.mh-album details[data-topic]').first().waitFor();
  check('flight mode: the red thread too', (await page.locator('.mh-album details[data-topic]').count()) === 1);
  check('offline: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

await browser.close();
const failed = results.filter((r) => !r.ok);
if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ total: results.length, results }, null, 1));
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
