// Travel scenes on a phone: layout, use, return, every scene, reading conditions and no network.
// Run through scripts/e2e-all.mjs (suite "scenes").   E2E_ONLY=sizes,use,return   E2E_JSON=<file>   SHOTS=<folder>
import { chromium } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const SHOTS = process.env.SHOTS ?? 'e2e-shots';
mkdirSync(SHOTS, { recursive: true });
const only = (process.env.E2E_ONLY ?? 'sizes,use,return,every-320,every-390,reading,offline').split(',');
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 700) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${String(detail).slice(0, 700)}`}`);
};
const json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const EXT = json('extension/data/travel-extension.json');
const AIR = '/travel/scene-airport';
const browser = await chromium.launch({ executablePath: chrome, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const open = async (w, h, path, extra = {}, base = BASE) => {
  const phone = w <= 760;
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: w, height: h }, locale: 'pt-BR', reducedMotion: 'reduce', isMobile: phone, hasTouch: phone, ...extra });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(base + path);
  await page.locator('main h1').waitFor();
  await page.locator('.scene-phone .deck :is(.audio-btn, .act-none)').waitFor({ timeout: phone && path.startsWith('/travel/scene-') ? 8000 : 1 }).catch(() => {});
  return { ctx, page, errors };
};
const part = async (name, run) => {
  if (!only.includes(name)) return;
  try {
    await run();
  } catch (e) {
    check(`${name} runs to the end`, false, e.stack ?? e);
  }
};
const axe = async (page, name) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  check(`axe: ${name}`, !violations.length, violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`).join(' | '));
};
const text = (l) => l.evaluate((n) => n.textContent.replace(/\s+/g, ''));
const phrase = (page) => page.locator('.deck .act:not(.audio-btn) .sr-only').textContent().then((x) => x.replace(/^: /, ''));
const drawn = (page) => page.waitForFunction(() => { const i = document.querySelector('.sh-art'); return !i || (i.complete && i.naturalWidth > 0); });

/** What is cut, squeezed or too small to touch on the page as it stands. */
const faults = (page) =>
  page.evaluate(() => {
    const out = [];
    const vw = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth > vw + 1) out.push(`page ${document.documentElement.scrollWidth} > ${vw}`);
    for (const b of document.querySelectorAll('.scene-phone :is(button, a), .mh-rail a')) {
      const r = b.getBoundingClientRect();
      if (!r.width || b.closest('details:not([open])')) continue;
      const name = (b.innerText || b.getAttribute('aria-label') || '').slice(0, 20);
      if (r.width < 43.5 || r.height < 43.5) out.push(`small ${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (r.left < -1 || r.right > vw + 1) out.push(`outside ${name}`);
    }
    for (const z of document.querySelectorAll('.signs-zh')) {
      const range = document.createRange();
      range.selectNodeContents(z);
      if (range.getClientRects().length > 1) out.push(`broken ${z.textContent}`);
      const box = z.closest('li').getBoundingClientRect();
      const t = range.getBoundingClientRect();
      if (t.left < box.left - 0.5 || t.right > box.right + 0.5) out.push(`squeezed ${z.textContent}`);
      if (parseFloat(getComputedStyle(z).fontSize) < 17) out.push(`small characters ${z.textContent}`);
    }
    for (const e of document.querySelectorAll('.deck *, .sh-text *')) {
      const s = getComputedStyle(e);
      if (s.textOverflow === 'ellipsis' || s.webkitLineClamp !== 'none') out.push(`ellipsis ${e.className}`);
    }
    return out;
  });

/** How much of a rectangle of the original picture (fractions) stays in sight, not cut and not under the strip or the title. */
const visible = (page, [x0, y0, x1, y1]) =>
  page.evaluate(([a, b, c, d]) => {
    const img = document.querySelector('.sh-art');
    const box = img.getBoundingClientRect();
    const pane = img.parentElement.getBoundingClientRect();
    const strip = document.querySelector('.signs').getBoundingClientRect();
    const k = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);
    const [px, py] = getComputedStyle(img).objectPosition.split(' ').map((v) => parseFloat(v) / 100);
    const ox = box.left + (box.width - img.naturalWidth * k) * px;
    const oy = box.top + (box.height - img.naturalHeight * k) * py;
    const r = { l: ox + a * img.naturalWidth * k, t: oy + b * img.naturalHeight * k, r: ox + c * img.naturalWidth * k, b: oy + d * img.naturalHeight * k };
    const w = Math.min(r.r, box.right) - Math.max(r.l, box.left);
    const h = Math.min(r.b, box.bottom, pane.bottom, strip.top) - Math.max(r.t, box.top);
    return +((Math.max(0, w) * Math.max(0, h)) / ((r.r - r.l) * (r.b - r.t))).toFixed(2);
  }, [x0, y0, x1, y1]);

await part('sizes', async () => {
  for (const [w, h] of [[320, 568], [375, 812], [390, 844], [430, 932], [600, 900], [760, 1000]]) {
    const { ctx, page, errors } = await open(w, h, AIR);
    await drawn(page);
    const bad = await faults(page);
    check(`airport ${w}: nothing cut, squeezed or too small to touch`, !bad.length, bad.join(' | '));
    const passport = await visible(page, [0.02, 0.75, 0.24, 0.96]);
    const suitcase = await visible(page, [0.74, 0.6, 0.91, 0.95]);
    check(`airport ${w}: passport and suitcase stay recognisable`, passport >= 0.7 && suitcase >= 0.7, `${passport} ${suitcase}`);
    const at = await page.evaluate(() => {
      const rail = document.querySelector('.mh-rail').getBoundingClientRect().top;
      return [...document.querySelectorAll('.deck .act')].map((b) => ({ gap: Math.round(rail - b.getBoundingClientRect().bottom), y: scrollY }));
    });
    if (w >= 375 && w <= 430) check(`airport ${w}x${h}: Ouvir and Mostrar of the first phrase are in sight without scrolling`, at.length === 2 && at.every((x) => x.gap >= 0 && x.y === 0) && (await phrase(page)) === '我来旅游。', JSON.stringify(at));
    if (w === 320) {
      await page.locator('.deck .act').last().scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 500);
      await page.waitForTimeout(200);
      check('airport 320x568: the page scrolls to the actions', await page.evaluate(() => scrollY > 0));
      const last = await page.evaluate(async () => {
        scrollTo(0, document.documentElement.scrollHeight);
        await new Promise((r) => setTimeout(r, 200));
        const rail = document.querySelector('.mh-rail').getBoundingClientRect().top;
        const all = [...document.querySelectorAll('.scene-phone :is(a, button, summary)')].map((e) => e.getBoundingClientRect().bottom);
        return rail - Math.max(...all);
      });
      check('airport 320x568: the bar never covers the end of the page', last >= 0, last);
    }
    check(`airport ${w}: itinerary tabs are replaced by the panel`, !(await page.locator('.subnav').isVisible().catch(() => false)));
    check(`airport ${w}: no errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
  for (const [w, h] of [[768, 1024], [1366, 768]]) {
    const { ctx, page } = await open(w, h, AIR);
    await page.locator('.phrase-group').first().waitFor();
    check(`airport ${w}: the wide page keeps its own layout`, (await page.locator('.scene-phone, .signs, .deck').count()) === 0 && (await page.locator('.subnav').isVisible()) && (await page.locator('img.scene-art').count()) === 1);
    await ctx.close();
  }
  // Turning the phone changes the layout and not what is open.
  const { ctx, page } = await open(390, 844, AIR);
  await page.locator('.deck .act').last().click();
  await page.locator('dialog.showcard').waitFor();
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(300);
  check('turning the phone keeps the card open', await page.locator('dialog.showcard').isVisible());
  await ctx.close();
});

await part('use', async () => {
  const { ctx, page, errors } = await open(390, 844, AIR);
  await axe(page, 'airport on the phone');
  // A sign opens under the strip, with its sound and its translation, and nothing else.
  const sign = page.locator('.signs-row button', { hasText: '护照' });
  const answer = page.locator('.signs-answer');
  await sign.click();
  await answer.locator('.lexeme-gloss').waitFor();
  check('sign: the address does not change and no panel covers the scene', new URL(page.url()).pathname === AIR && !(await page.locator('dialog').count()));
  check('sign: the translation and one sound button', (await answer.locator('.lexeme-gloss').innerText()) === 'passaporte' && (await answer.locator('button, a').count()) === 1, await answer.innerText());
  await axe(page, 'open sign');
  await answer.locator('.audio-btn').click();
  await answer.locator('.audio-btn[data-state=playing]').waitFor();
  check('sign: the sound plays and the sign stays open', (await sign.getAttribute('aria-expanded')) === 'true');
  check('sign: when the sound ends the button offers it again', await answer.locator('.audio-btn[data-state=playing]').waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false));
  // Every sign opens, one at a time.
  for (const b of await page.locator('.signs-row button').all()) {
    if ((await b.getAttribute('aria-expanded')) === 'true') await b.click();
    await b.click();
    await page.waitForTimeout(60);
    check(`sign ${await b.locator('.signs-zh').textContent()}: opens, alone, with a translation`, (await page.locator('.signs-row [aria-expanded=true]').count()) === 1 && (await b.getAttribute('aria-expanded')) === 'true' && (await answer.locator('.lexeme-gloss').innerText()).length > 1);
  }
  await page.locator('.signs-row [aria-expanded=true]').click();
  await answer.locator('.lexeme-gloss').waitFor({ state: 'detached' });

  // The deck.
  const seen = [await phrase(page)];
  await page.getByRole('button', { name: 'Próxima frase' }).click();
  seen.push(await phrase(page));
  await page.keyboard.press('ArrowRight');
  seen.push(await phrase(page));
  await page.keyboard.press('ArrowLeft');
  check('deck: buttons and arrow keys move one phrase', new Set(seen).size === 3 && (await phrase(page)) === seen[1], seen.join(' '));
  check('deck: the focus stays on the button used', (await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === 'Próxima frase');
  const cdp = await ctx.newCDPSession(page);
  const drag = async (dx, dy) => {
    const b = await page.locator('.deck-text').boundingBox();
    const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
    const touch = (type, px, py) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }] });
    await touch('touchStart', x, y);
    for (let i = 1; i <= 8; i++) await touch('touchMove', x + (dx * i) / 8, y + (dy * i) / 8);
    await touch('touchEnd');
    await page.waitForTimeout(350);
  };
  await drag(-140, 6);
  check('deck: a swipe to the left brings the next phrase', (await phrase(page)) === seen[2], await phrase(page));
  await drag(140, 6);
  check('deck: a swipe to the right brings the previous one', (await phrase(page)) === seen[1], await phrase(page));
  const y0 = await page.evaluate(() => scrollY);
  await drag(4, -220);
  check('deck: a finger going up scrolls the page and keeps the phrase', (await page.evaluate(() => scrollY)) > y0 + 60 && (await phrase(page)) === seen[1], `${y0} ${await page.evaluate(() => scrollY)}`);
  await page.evaluate(() => scrollTo(0, 0));

  // Sound, card, pocket.
  const listen = page.locator('.deck .audio-btn');
  await listen.click();
  await page.locator('.deck .audio-btn[data-state=playing]').waitFor();
  const done = await page.locator('.deck .audio-btn[data-state=playing]').waitFor({ state: 'detached', timeout: 9000 }).then(() => true, () => false);
  check('deck: the phrase plays to its end and the button returns', done && (await listen.innerText()).includes('Ouvir'));
  const show = page.locator('.deck .act').last();
  await show.click();
  const card = page.locator('dialog.showcard');
  await card.waitFor();
  check('card: opens on the phrase in view', (await card.getAttribute('aria-label') ?? '').includes(seen[1]) || (await text(card)).includes(seen[1]));
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'detached' });
  check('card: closing gives the focus back', await show.evaluate((b) => b === document.activeElement));
  const mark = page.locator('.deck .ib-mark');
  check('pocket: empty at first', (await page.locator('.rows').first().innerText()).includes('vazio'));
  await mark.click();
  await page.locator('.deck .ib-mark[aria-pressed=true]').waitFor();
  const fill = await mark.locator('svg').evaluate((s) => [s, ...s.querySelectorAll('*')].some((n) => getComputedStyle(n).fill !== 'none'));
  check('pocket: the bookmark is filled and the count changes', fill && (await page.locator('.rows').first().innerText()).includes('1 item'));
  await page.reload();
  await page.locator('.deck').waitFor();
  await page.getByRole('button', { name: 'Próxima frase' }).click();
  check('pocket: still there after a reload', await page.locator('.deck .ib-mark[aria-pressed=true]').waitFor().then(() => true, () => false));
  await page.locator('.rows a[href="/pocket"]').click();
  await page.locator('.pocket-card').first().waitFor();
  check('pocket: the phrase is on its page', (await text(page.locator('.pocket-cards'))).includes(seen[1]));
  await page.goto(BASE + AIR);
  await page.getByRole('button', { name: 'Próxima frase' }).click();
  await page.locator('.deck .ib-mark[aria-pressed=true]').click();
  check('pocket: a second touch takes it out', await page.locator('.rows', { hasText: 'vazio' }).first().waitFor().then(() => true, () => false));

  // All phrases, with their groups and a search.
  const sheet = page.locator('dialog.sheet');
  await page.locator('.sec-link').click();
  await sheet.waitFor();
  const groups = await sheet.locator('.phrase-group').count();
  const rows = await sheet.locator('.phrase-row').count();
  check('all phrases: groups and phrases are complete', groups === EXT.find((x) => x.sceneId === 'scene-airport').groups.length && rows === 10, `${groups} ${rows}`);
  await axe(page, 'all phrases');
  for (const [q, want] of [['护照', 1], ['passaporte', 1], ['hu djau', 1], ['xyzxyz', 0]]) {
    await page.locator('#scene-q').fill(q);
    await page.waitForTimeout(80);
    const n = await sheet.locator('.phrase-row').count();
    check(`all phrases: search for "${q}"`, want ? n >= want && n < 10 : n === 0 && (await sheet.innerText()).includes('Nenhum'), n);
  }
  // The first Escape may only empty the search field, as in any browser.
  for (let i = 0; i < 2 && (await sheet.count()); i++) {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
  await sheet.waitFor({ state: 'detached' });
  check('all phrases: closing gives the focus back', await page.locator('.sec-link').evaluate((b) => b === document.activeElement));
  check('use: no errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

await part('return', async () => {
  const { ctx, page, errors } = await open(390, 844, '/travel');
  await page.locator('a[href^="/travel/scene-airport"]').first().click();
  await page.locator('.deck').waitFor();
  check('list → scene', new URL(page.url()).pathname === AIR);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Próxima frase' }).click();
  const at = await phrase(page);
  // The full pages wait in the panel about the scene.
  const about = page.getByRole('button', { name: /Sobre/ });
  await about.click();
  const sheet = page.locator('dialog.sheet');
  await sheet.getByRole('button', { name: 'Abrir fichas completas' }).click();
  const full = sheet.locator('a.lexeme-word[href^="/e/W0268"]');
  await full.click();
  await page.waitForURL(/\/e\/W0268/);
  await page.goBack();
  await sheet.waitFor();
  await page.waitForTimeout(500);
  check('back from the full entry: same phrase, same panel, same word', (await phrase(page)) === at && (await full.evaluate((a) => a === document.activeElement)), `${at} ${await phrase(page)}`);
  await page.keyboard.press('Escape');
  await sheet.waitFor({ state: 'detached' });

  // The language changes the words around, not the place.
  await page.goto(`${BASE}${AIR}?city=W0001`);
  await page.getByRole('button', { name: 'Próxima frase' }).click();
  const zh = await phrase(page);
  await page.locator('.prefs-toggle').click();
  await page.selectOption('#lang-nav', 'en');
  await page.locator('.prefs-toggle').click();
  await page.locator('.deck').waitFor();
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  check('English: names, actions and signs change', /Useful phrases/.test(await page.locator('main').innerText()) && (await page.locator('.signs-row').innerText()).includes('护照') && (await page.locator('.deck .audio-btn').innerText()).includes('Listen'), (await page.locator('main').innerText()).slice(0, 200));
  check('English: the same phrase stays in view', (await phrase(page)) === zh, `${zh} ${await phrase(page)}`);

  // The panel "Go to": other scenes, itinerary, passport, and the city kept.
  await page.locator('.sh-place').click();
  await sheet.waitFor();
  await axe(page, 'panel of places');
  const links = await sheet.locator('a').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
  check('panel: itinerary, passport, travel mode and the 15 scenes', ['/journey', '/passport'].every((x) => links.includes(x)) && links.some((x) => x.startsWith('/travel?city=W0001')) && links.filter((x) => /^\/travel\/scene-/.test(x)).length === 15 && links.filter((x) => /^\/travel\/scene-/.test(x)).every((x) => x.endsWith('?city=W0001')), links.join(' '));
  await sheet.locator('a[href^="/travel/scene-hotel"]').click();
  await page.locator('h1', { hasText: '酒店' }).waitFor();
  await page.waitForTimeout(150);
  check('panel → another scene, which opens at the top without a panel', page.url().includes('scene-hotel?city=W0001') && !(await sheet.count()) && (await page.evaluate(() => scrollY)) === 0);
  await page.locator('.sh a.ib').click();
  await page.waitForURL(/\/travel\?city=W0001$/);
  check('the arrow leads to the list of scenes, with the city', true);
  for (const [name, path] of [['Dicionário|Dictionary', '/dictionary'], ['Música|Music', '/song'], ['Cultura|Culture', '/culture'], ['Jornada|Journey', '/journey']]) {
    await page.goto(BASE + AIR);
    await page.locator('.mh-rail a', { hasText: new RegExp(name) }).click();
    await page.waitForURL((u) => u.pathname.startsWith(path));
    await page.locator('main h1').first().waitFor();
    check(`bar: ${path} is the real page`, (await page.locator('main h1').count()) === 1);
  }
  // Keyboard alone, from the top to the card and back.
  await page.goto(BASE + AIR);
  await page.locator('.deck').waitFor();
  const blind = [];
  let reached = false;
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    const r = await page.evaluate(() => {
      const e = document.activeElement;
      const ring = (x) => { const s = getComputedStyle(x); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; };
      const b = e.getBoundingClientRect();
      const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return { shown: ring(e) || ring(e.parentElement), name: (e.innerText || e.getAttribute('aria-label') || e.id || e.tagName).slice(0, 24), covered: !!top && !e.contains(top) && !top.contains(e), last: e.matches('.deck .act:not(.audio-btn)') };
    });
    if (!r.shown || r.covered) blind.push(`${r.name}${r.covered ? ' (covered)' : ''}`);
    if (r.last) {
      reached = true;
      break;
    }
  }
  check('keyboard: every stop shows its focus, none under the bar', reached && !blind.length, `${reached} ${[...new Set(blind)].join(' | ')}`);
  await page.keyboard.press('Enter');
  check('keyboard: Enter opens the card', await page.locator('dialog.showcard').waitFor().then(() => true, () => false));
  check('return: no errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

for (const w of [320, 390])
  await part(`every-${w}`, async () => {
    const dictionary = json('public/content/dictionary.json');
    const by = new Map(Object.values(dictionary).filter(Array.isArray).flat().map((e) => [e.id, e]));
    const clips = readFileSync(join(root, 'public/content/audio-index.json'), 'utf8');
    const { ctx, page, errors } = await open(w, w === 320 ? 568 : 844, AIR);
    for (const x of EXT) {
      await page.goto(`${BASE}/travel/${x.sceneId}`);
      await page.locator('.deck').waitFor();
      await drawn(page);
      const bad = await faults(page);
      const title = await page.locator('h1').innerText();
      check(`${title} ${w}: nothing cut, squeezed or too small`, !bad.length, bad.join(' | '));
      check(`${title} ${w}: no empty frame, signs complete`, (await page.locator('.art-placeholder').count()) === 0 && (await page.locator('.signs-row button').count()) === x.entryIds.length);
      const want = [...new Set(x.groups.flatMap((g) => g.expressionIds))].filter((id) => by.get(id)?.speaker !== 'staff' && !by.get(id)?.neverAutoShow && !by.get(id)?.personalExample);
      const seen = [];
      const wrong = [];
      await page.locator('.deck [aria-label="Próxima frase"]').focus();
      for (let i = 0; i < want.length; i++) {
        const r = await page.evaluate(() => {
          const d = document.querySelector('.deck');
          const b = d.getBoundingClientRect();
          return { zh: d.querySelector('.act:not(.audio-btn) .sr-only').textContent.replace(/^: /, ''), sound: !!d.querySelector('.audio-btn'), none: !!d.querySelector('.act-none'), out: [...d.querySelectorAll('.deck-text *')].some((n) => n.getBoundingClientRect().right > b.right + 1) };
        });
        seen.push(r.zh);
        const e = by.get(want[i]);
        if (r.zh !== e?.text['zh-CN']) wrong.push(`${want[i]} shows ${r.zh}`);
        if (r.out) wrong.push(`${want[i]} is cut`);
        if (r.sound === r.none || r.sound !== clips.includes(want[i])) wrong.push(`${want[i]} sound ${r.sound} ${r.none}`);
        await page.keyboard.press('ArrowRight');
      }
      check(`${title} ${w}: ${want.length} phrases, all the traveller's own, uncut, with sound or a note`, !wrong.length && (await phrase(page)) === seen[0], wrong.slice(0, 4).join(' | '));
      if (w === 390) await axe(page, `${title} on the phone`);
    }
    check(`every scene ${w}: no errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  });

/** Lowest contrast between a text over the picture and the pixels under it, read from a picture without the text. */
const contrastOver = async (page, selector) => {
  const items = await page.locator(selector).evaluateAll((l) => l.map((n) => { const r = document.createRange(); r.selectNodeContents(n); const b = r.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, color: getComputedStyle(n).color, name: n.textContent }; }));
  const tag = await page.addStyleTag({ content: `.sh-text *{color:transparent!important;transition:none!important}.sh-text svg{visibility:hidden!important}` });
  const png = (await page.screenshot()).toString('base64');
  await tag.evaluate((n) => n.remove());
  return page.evaluate(async ([src, list]) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const c = new OffscreenCanvas(img.width, img.height).getContext('2d');
    c.drawImage(img, 0, 0);
    const k = img.width / innerWidth;
    const lum = (p) => { const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]); };
    return list.map((t) => {
      const ink = lum(t.color.match(/[\d.]+/g).map(Number));
      const d = c.getImageData(t.x * k, t.y * k, t.w * k, t.h * k).data;
      let min = 21;
      for (let i = 0; i < d.length; i += 4) { const bg = lum([d[i], d[i + 1], d[i + 2]]); min = Math.min(min, (Math.max(bg, ink) + 0.05) / (Math.min(bg, ink) + 0.05)); }
      return { name: t.name, min: +min.toFixed(2) };
    });
  }, [png, items]);
};

await part('reading', async () => {
  for (const w of [320, 390, 740])
    for (const s of ['airport', 'hotel', 'food', 'tea']) {
      const { ctx, page } = await open(w, 844, `/travel/scene-${s}`);
      await drawn(page);
      await page.evaluate(() => document.fonts.ready);
      const r = await contrastOver(page, '.sh-place > span:not(.sr-only), .sh-title h1 [lang], .sh-sub > span');
      check(`contrast over the picture, ${s} ${w}: every pixel under the words is at least 4.5`, r.length === 4 && r.every((x) => x.min >= 4.5), JSON.stringify(r));
      await ctx.close();
    }
  // The title on the other side, as a future picture may need: tried on the page itself.
  {
    const { ctx, page } = await open(390, 844, AIR);
    await drawn(page);
    await page.evaluate(() => (document.querySelector('.sh').dataset.clear = 'right'));
    const r = await contrastOver(page, '.sh-place > span:not(.sr-only), .sh-title h1 [lang], .sh-sub > span');
    const side = await page.evaluate(() => { const p = document.querySelector('.sh-pane').getBoundingClientRect(); const t = document.querySelector('.sh-text').getBoundingClientRect(); return t.left - p.left > 60 && t.right <= p.right + 1; });
    check('title on the right side: moves with its veil and stays readable', side && r.every((x) => x.min >= 4.5), `${side} ${JSON.stringify(r)}`);
    // Six signs: a copy of two, to see the second line in the real page.
    const two = await page.evaluate(() => {
      const u = document.querySelector('.signs-row');
      u.classList.add('signs-many');
      for (const li of [...u.children].slice(0, 2)) u.append(li.cloneNode(true));
      const tops = new Set([...u.children].map((li) => Math.round(li.getBoundingClientRect().top)));
      return { rows: tops.size, wide: u.scrollWidth > u.clientWidth + 1 };
    });
    check('six signs: two lines, nothing hidden', two.rows === 2 && !two.wide, JSON.stringify(two));
    await ctx.close();
  }
  // Large text (200%), as set in the phone or the browser.
  for (const w of [320, 390]) {
    const { ctx, page } = await open(w, 844, AIR);
    await page.addStyleTag({ content: 'html{font-size:212.5%!important}' });
    await page.waitForTimeout(250);
    const r = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const cut = [...document.querySelectorAll('.scene-phone :is(h1,h2,p,span,button,a)')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 2 && !e.closest('.sr-only') && !e.closest('details:not([open])') && (b.right > vw + 1 || b.left < -1 || (e.closest('.sh-text') && b.bottom > document.querySelector('.signs').getBoundingClientRect().top + 1)); }).map((e) => e.textContent.slice(0, 20));
      return { page: document.documentElement.scrollWidth - vw, cut };
    });
    await page.screenshot({ path: `${SHOTS}/scene-text200-${w}.png` });
    check(`text at 200%, ${w}: everything is still on the screen`, r.page <= 1 && !r.cut.length, JSON.stringify(r));
    await ctx.close();
  }
  {
    // A page zoom of 200% on a computer reaches this layout too.
    const { ctx, page } = await open(683, 384, AIR, { isMobile: false, hasTouch: false, deviceScaleFactor: 2 });
    const bad = await faults(page);
    check('page zoom of 200% on a computer: complete', !bad.length, bad.join(' | '));
    await ctx.close();
  }
  // Glass only when wanted.
  {
    const { ctx, page } = await open(390, 844, AIR);
    const look = () => page.evaluate(() => ['.signs', '.mh-rail', '.deck'].map((s) => { const c = getComputedStyle(document.querySelector(s)); return { bg: c.backgroundColor, blur: c.backdropFilter }; }));
    const [strip, , deck] = await look();
    check('strip: translucent white with a blur of 20px; the phrase card has no blur', strip.bg === 'rgba(255, 255, 255, 0.87)' && strip.blur === 'blur(20px)' && deck.blur === 'none', JSON.stringify([strip, deck]));
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    const solid = await look();
    check('reduced transparency: solid surfaces without blur', solid.every((x) => x.bg === 'rgb(255, 255, 255)' && x.blur === 'none'), JSON.stringify(solid));
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    check('reduced motion: no transitions', await page.evaluate(() => [...document.querySelectorAll('.ib,.act,.signs-row button')].every((e) => getComputedStyle(e).transitionDuration.split(',').every((d) => parseFloat(d) < 0.02))));
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
    const ms = await page.evaluate(() => [...new Set([...document.querySelectorAll('.ib,.act,.signs-row button')].flatMap((e) => getComputedStyle(e).transitionDuration.split(',').map(parseFloat)))]);
    check('motion: between 160 and 220 ms', ms.every((d) => d >= 0.16 && d <= 0.22), ms.join());
    // What a screen reader is told.
    const tree = await page.locator('main').ariaSnapshot();
    const names = ['heading "入境"', 'button /Aeroporto.*mudar de cena/', 'list "Reconheça os sinais"', 'region "Frases úteis"', 'Frase 1 de 10', 'button "Próxima frase"', 'Adicionar ao bolso'];
    const missing = names.filter((n) => { const m = /^(\w+) \/(.*)\/$/.exec(n); return m ? !new RegExp(`${m[1]} ".*${m[2]}.*"`).test(tree) : !tree.includes(n); });
    check('screen reader: title, place, signs, position and actions have names', !missing.length, `${missing.join(' | ')} in ${tree.slice(0, 500)}`);
    const unnamed = await page.evaluate(() => [...document.querySelectorAll('.scene-phone svg, .mh-rail svg')].filter((s) => s.getAttribute('aria-hidden') !== 'true').length);
    check('screen reader: drawings are silent', unnamed === 0, unnamed);
    await ctx.close();
  }
  // Culture, itinerary and dictionary on the phone.
  for (const [path, sel] of [['/journey', '.dest'], ['/culture', '.topic-card'], ['/dictionary', '.lexeme'], ['/e/W0268', '.acts-entry']])
    for (const w of [320, 390]) {
      const { ctx, page, errors } = await open(w, 844, path);
      await page.locator(sel).first().waitFor();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const small = await page.locator(`${sel} :is(a, button), a${sel}`).evaluateAll((l) => l.filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.width < 43.5 || r.height < 43.5); }).map((e) => e.textContent));
      check(`${path} ${w}: fits, with touch sizes and no errors`, over <= 1 && !small.length && !errors.length, `${over} ${small.join()} ${errors.join()}`);
      if (w === 390) await axe(page, `${path} on the phone`);
      if (path === '/journey' && w === 390) {
        await page.locator('.dest .act-main').click();
        await page.waitForURL(/\/journey\/W0001$/);
        check('/journey: the destination opens the real stop', true);
      }
      if (path.startsWith('/e/') && w === 390) {
        await page.locator('.acts-entry .audio-btn').click();
        check('/e: the word plays', await page.locator('.acts-entry .audio-btn[data-state=playing]').waitFor().then(() => true, () => false));
      }
      await ctx.close();
    }
  for (const [path, sel] of [['/journey', '.dest'], ['/e/W0268', '.acts-entry']]) {
    const { ctx, page } = await open(1366, 768, path);
    check(`${path} on a computer is as before`, (await page.locator(sel).count()) === 0);
    await ctx.close();
  }
});

await part('offline', async () => {
  // Its own server, so that it can be taken away.
  const server = await startServer({ dir: join(root, 'dist'), port: 0 });
  const { ctx, page, errors } = await open(390, 844, '/offline', { serviceWorkers: 'allow' }, server.url);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 200 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 50)); });
  const travel = page.locator('[data-pack="travel"]');
  await travel.getByRole('button', { name: 'Baixar' }).click();
  await page.locator('[data-pack="travel"][data-status="installed"]').waitFor({ timeout: 45000 });
  await ctx.setOffline(true);
  server.close();
  await page.goto(server.url + AIR);
  await page.locator('.deck').waitFor();
  check('flight mode: the scene opens from its address, with its picture', await drawn(page).then(() => true, () => false) && (await page.locator('.sh-art').count()) === 1);
  await page.locator('.deck .audio-btn').click();
  check('flight mode: the phrase plays', await page.locator('.deck .audio-btn[data-state=playing]').waitFor().then(() => true, () => false));
  await page.locator('.deck .ib-mark').click();
  check('flight mode: the pocket accepts it', await page.locator('.deck .ib-mark[aria-pressed=true]').waitFor().then(() => true, () => false));
  await page.locator('.signs-row button').nth(1).click();
  check('flight mode: a sign opens', await page.locator('.signs-answer .lexeme-gloss').waitFor().then(() => true, () => false));
  await page.goto(`${server.url}/travel/scene-rail`);
  await page.locator('.deck').waitFor();
  check('flight mode: another scene opens', (await page.locator('.signs-row button').count()) === 4);
  check('flight mode: no page errors', !errors.filter((e) => !/Failed to load|ERR_/.test(e)).length, errors.join(' | '));
  await ctx.close();
});

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ suite: 'scenes', parts: only, total: results.length, failed: failed.length, results }, null, 1));
process.exit(failed.length ? 1 : 0);
