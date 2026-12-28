// The word cards of kit 6 in a real Chrome: dividers by topic, phrases in blocks, what staff answer, the signs of a
// city and the one row of actions of a place. The trip is invented (src/journeyGuide/test/trip.json, in 2031).
// Run through scripts/e2e-all.mjs (suite "cards").   E2E_ONLY=folders,blocks   E2E_JSON=<file>   SHOTS=<folder>
import AxeBuilder from '@axe-core/playwright';
import { chromium, webkit } from 'playwright-core';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPage } from './lib/pages.mjs';
import { knowsXiaomei } from './lib/visitor.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const SHOTS = process.env.SHOTS ?? join(root, 'e2e-shots');
mkdirSync(SHOTS, { recursive: true });
const only = (process.env.E2E_ONLY ?? 'folders,turning,blocks-pt-BR,blocks-en,blocks-ru,blocks-zh-CN,heard,city,row-pt-BR,row-en,row-ru,row-zh-CN,sizes-pt-BR,sizes-en,sizes-ru,sizes-zh-CN,axe-phone,axe-other,offline').split(',');
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 900) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${String(detail).slice(0, 900)}`}`);
};
const json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const TRIP = json('src/journeyGuide/test/trip.json');
const DICTIONARY = json('public/content/dictionary.json');
const LANGS = ['pt-BR', 'en', 'ru', 'zh-CN'];
/** The six phrases that the kit took apart. */
const PHRASES = ['E7001', 'E7002', 'E0013', 'E7004', 'E7009', 'E7011'];
const STAFF = Array.from({ length: 8 }, (_, i) => `E0${225 + i}`);
const zhOf = (id) => [...DICTIONARY.words, ...DICTIONARY.expressions].find((e) => e.id === id).text['zh-CN'];

// ENGINE=webkit: Safari's engine. It has no sound here and no stored app, so "heard" and "offline" stay with Chrome.
const browser = process.env.ENGINE === 'webkit' ? await webkit.launch() : await chromium.launch({ executablePath: chrome, args: ['--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const start = async ({ w = 440, h = 956, lang = 'pt-BR', at = null, ...extra } = {}) => {
  const phone = Math.min(w, h) < 600;
  const ctx = await knowsXiaomei(await browser.newContext({ serviceWorkers: 'block', viewport: { width: w, height: h }, locale: 'pt-BR', reducedMotion: 'reduce', isMobile: phone, hasTouch: phone, ...extra }));
  await ctx.addInitScript((l) => localStorage.getItem('meihua.locale.v1') ?? localStorage.setItem('meihua.locale.v1', JSON.stringify({ locale: l, zhHelp: 'pt-BR' })), lang);
  const page = await ctx.newPage();
  page.setDefaultTimeout(12_000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (at) await page.clock.install({ time: new Date(at) });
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
const folder = (page, name) => page.locator('.mh-folders button').filter({ hasText: name });
const chosen = (page) => page.locator('.mh-folders [aria-pressed=true]').evaluateAll((l) => l.map((b) => b.childNodes[1].textContent));
const shown = (page) => page.locator('.results .lexeme').evaluateAll((l) => l.map((x) => x.dataset.id));
const settle = (page, test, arg) => page.waitForFunction(test, arg, { timeout: 8000 });
/** What sticks out of the window. A row made to slide sideways may go on beyond it. */
const overflow = (page, sel) =>
  page.evaluate((sel) => {
    const out = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`page ${document.documentElement.scrollWidth} > ${innerWidth}`);
    for (const e of document.querySelectorAll(sel)) {
      if (!e.checkVisibility()) continue;
      const r = e.getBoundingClientRect();
      const slides = (x) => x && (/auto|scroll/.test(getComputedStyle(x).overflowX) || slides(x.parentElement));
      if (r.width && (r.left < -1 || r.right > innerWidth + 1) && !slides(e)) out.push(`${e.className || e.tagName} ${Math.round(r.left)}…${Math.round(r.right)}`);
    }
    return out;
  }, sel);

// ------------------------------------------------------------------ the dividers
await part('folders', async () => {
  const { page, go, errors, ctx } = await start();
  await go('/dictionary', '.results .lexeme');
  const names = await page.locator('.mh-folders button').evaluateAll((l) => l.map((b) => b.childNodes[1].textContent));
  check('food and nationalities stand first, after everything', names.slice(0, 3).join() === 'Todos,Comida,Nacionalidades', names.join());
  const bad = [];
  for (let i = 0; i < names.length; i++) {
    const b = page.locator('.mh-folders button').nth(i);
    await b.click();
    await settle(page, (i) => document.querySelectorAll('.mh-folders button')[i].getAttribute('aria-pressed') === 'true', i);
    const x = await page.evaluate((i) => {
      const box = document.querySelector('.mh-folders').getBoundingClientRect();
      const r = document.querySelectorAll('.mh-folders button')[i].getBoundingClientRect();
      return {
        rows: document.querySelectorAll('.results .lexeme').length,
        said: document.querySelector('.dict > [role=status]').textContent,
        face: document.querySelector('.mh-folders [aria-pressed=true] small').textContent,
        inside: r.left >= box.left - 1 && r.right <= box.right + 1,
        high: r.height,
        y: scrollY,
      };
    }, i);
    if (!x.rows || !x.said.startsWith(`${x.face} `) || !x.inside || x.high < 43.5 || x.y !== 0) bad.push(`${names[i]} ${JSON.stringify(x)}`);
  }
  check(`each of the ${names.length} dividers opens on words, says how many, and comes into sight without moving the page`, !bad.length, bad.join(' | '));

  await folder(page, 'Comida').click();
  await settle(page, () => document.querySelector('[data-id=W7018]') || document.querySelector('.dict > .btn'));
  for (let n = 0; n < 5 && (await page.locator('.dict > .btn').count()); n++) await page.locator('.dict > .btn').click();
  const food = await shown(page);
  const dishes = ['W7018', 'W7019', 'W7020', 'W7021', 'W7022', 'W7023', 'W7024', 'W7025', 'W7026', 'W7028'];
  check(
    'the dishes of the cities on the way are filed under food',
    dishes.every((id) => food.includes(id)),
    dishes.filter((id) => !food.includes(id)).join(),
  );

  // The list that was there before still chooses, and the two never disagree.
  await page.locator('.dict-tools button').first().click();
  await page.locator('#dict-topic').selectOption('nationality');
  await settle(page, () => document.querySelector('.mh-folders [aria-pressed=true]').textContent.startsWith('Nacionalidades'));
  check('the native list and the dividers are one choice', new URL(page.url()).searchParams.get('topic') === 'nationality' && (await page.locator('#dict-topic').inputValue()) === 'nationality', page.url());
  await ctx.close();

  // Brazil, China and Russia, and who comes from there, in the four languages.
  const want = { W0022: ['Brasil', 'Brazil', 'Бразилия'], W0012: ['China', 'China', 'Китай'], W7002: ['Rússia', 'Russia', 'Россия'], W7003: ['russo ou russa', 'Russian person', 'россиянин или россиянка'] };
  for (const [i, lang] of LANGS.entries()) {
    const s = await start({ lang });
    await s.go('/dictionary?topic=nationality', '.results .lexeme');
    const ids = await shown(s.page);
    const people = ['W0012', 'W0021', 'W0022', 'W0023', 'W7002', 'W7003'];
    check(
      `${lang}: Brazil, China and Russia are there, and who comes from there`,
      people.every((id) => ids.includes(id)),
      people.filter((id) => !ids.includes(id)).join(),
    );
    const wrong = [];
    for (const [id, gloss] of Object.entries(want)) {
      await s.page.locator(`.lexeme[data-id=${id}] .lexeme-word`).click();
      const said = (await s.page.locator(`.lexeme[data-id=${id}] .lexeme-gloss`).innerText()).trim();
      // A reader of Chinese gets the meaning in the language of their reading help or in English, never the same characters.
      if (lang === 'zh-CN' ? !said || said === zhOf(id) : said !== gloss[i]) wrong.push(`${id} ${said}`);
    }
    check(`${lang}: each with its meaning`, !wrong.length, wrong.join(' | '));
    check(`${lang}: no page errors`, !s.errors.length, s.errors.join(' | '));
    await s.ctx.close();
  }
  check('folders: no page errors', !errors.length, errors.join(' | '));
});

// ------------------------------------------------------------------ from words to phrases, to a search, to a page and back
await part('turning', async () => {
  const { page, go, errors, ctx } = await start();
  await go('/dictionary', '.results .lexeme');
  const kind = (name) => page.locator('.segments button', { hasText: name });
  await folder(page, 'Comida').click();
  await kind('Expressões').click();
  await page.locator('[data-id=E7004]').waitFor();
  check('food stays chosen among the phrases', (await chosen(page)).join() === 'Comida', (await chosen(page)).join());
  await kind('Palavras').click();
  await page.locator('[data-id=W0026], .results .lexeme[data-id^=W]').first().waitFor();
  check('and among the words again', (await chosen(page)).join() === 'Comida' && (await shown(page)).every((id) => id.startsWith('W')));
  await page.reload();
  await page.locator('.results .lexeme').first().waitFor();
  check('and after a reload', (await chosen(page)).join() === 'Comida');

  await go('/dictionary', '.results .lexeme');
  await page.evaluate(() => {
    const press = (sel, text) => [...document.querySelectorAll(sel)].find((b) => b.textContent.includes(text)).click();
    press('.mh-folders button', 'Comida');
    press('.segments button', 'Expressões');
  });
  await page.locator('[data-id=E7004]').waitFor();
  check('two quick taps count as two', /topic=food/.test(page.url()) && /kind=expression/.test(page.url()), page.url());
  await go('/dictionary?topic=food', '.results .lexeme');

  const both = await page.locator('.mh-folders button').evaluateAll((l) => l.map((b) => b.childNodes[1].textContent));
  await kind('Expressões').click();
  await page.locator('[data-id=E7004]').waitFor();
  const phrases = await page.locator('.mh-folders button').evaluateAll((l) => l.map((b) => b.childNodes[1].textContent));
  await kind('Palavras').click();
  const alone = both.find((x) => !phrases.includes(x));
  await folder(page, alone).click();
  await kind('Expressões').click();
  await settle(page, () => document.querySelector('.results .lexeme')?.dataset.id.startsWith('E'));
  check(`a topic that only words have (${alone}) gives way to everything`, (await chosen(page)).join() === 'Todos' && !new URL(page.url()).searchParams.get('topic'), page.url());

  // The way to a full page and back keeps the divider, the word and its place.
  await kind('Palavras').click();
  await folder(page, 'Nacionalidades').click();
  await page.locator('[data-id=W7002] .lexeme-word').waitFor();
  await page.locator('.dict-tools button').nth(1).click();
  await page.locator('.lexeme[data-id=W7002] a').click();
  await page.locator('.entry h1').waitFor();
  await page.goBack();
  await page.locator('.results .lexeme').first().waitFor();
  check('back from a full page, the same divider is open', (await chosen(page)).join() === 'Nacionalidades' && (await shown(page)).includes('W7002'));

  // A search keeps its own dividers.
  await go('/dictionary?q=Brasil', '.results .lexeme');
  const found = await shown(page);
  check(
    'a search for Brasil finds the country, the people and the phrases',
    ['W0022', 'W0023', 'E0013', 'E7002'].every((id) => found.includes(id)),
    found.join(),
  );
  await folder(page, 'Nacionalidades').click();
  await settle(page, (n) => document.querySelectorAll('.results .lexeme').length <= n, found.length);
  const less = await shown(page);
  check('and its dividers narrow what was found', less.length > 0 && less.every((id) => found.includes(id)) && ['W0022', 'E7002'].every((id) => less.includes(id)), less.join());
  await go('/dictionary?q=xyzxyz', '.dict');
  await page.locator('.dict-count').waitFor();
  check('nothing found is said, with no divider to press', (await page.locator('.mh-folders').count()) === 0 && (await page.locator('.dict-count').innerText()).startsWith('0 '));
  check('turning: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ phrases in blocks
for (const lang of LANGS)
  await part(`blocks-${lang}`, async () => {
    for (const [w, h, letters] of [
      [440, 956, 1],
      [320, 693, 1],
      [390, 844, 2],
    ]) {
      const s = await start({ w, h, lang });
      const bad = [];
      for (const topic of ['nationality', 'food']) {
        await s.go(`/dictionary?kind=expression&topic=${topic}`, '.results .lexeme');
        if (letters > 1) await s.page.evaluate((n) => (document.documentElement.style.fontSize = `${106.25 * n}%`), letters);
        for (const id of PHRASES) {
          const row = s.page.locator(`.lexeme[data-id=${id}]`);
          if (!(await row.count())) continue;
          await row.locator('.lexeme-word').evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
          await row.locator('.lexeme-word').click();
          await row.locator('.mh-parts li').first().waitFor();
          // The page moves until the last block stands above the bar at the bottom, and the phrase itself stays in sight.
          const seen = await s.page
            .waitForFunction(
              (id) => {
                const el = document.querySelector(`.lexeme[data-id=${id}]`);
                const bar = document.querySelector('.mh-rail').getBoundingClientRect();
                const top = document.querySelector('.topbar').getBoundingClientRect().bottom;
                const [word, blocks] = [el.querySelector('.lexeme-word').getBoundingClientRect(), el.querySelector('.mh-parts').getBoundingClientRect()];
                return word.top >= top - 1 && (blocks.bottom <= bar.top + 1 || word.top <= top + 1);
              },
              id,
              { timeout: 3000 },
            )
            .then(
              () => true,
              () => false,
            );
          if (!seen) bad.push(`${id} opens out of sight`);
          const x = await row.evaluate((el) => {
            const box = el.getBoundingClientRect();
            const cut = [...el.querySelectorAll('.mh-parts li')].filter((li) => {
              const r = li.getBoundingClientRect();
              return r.left < box.left - 1 || r.right > box.right + 1 || r.bottom > box.bottom + 1 || li.scrollWidth > li.clientWidth + 1 || !li.checkVisibility();
            });
            return {
              zh: [...el.querySelectorAll('.mh-parts b')].map((b) => b.textContent).join(''),
              marked: [...el.querySelectorAll('.mh-parts b')].every((b) => b.lang === 'zh-CN'),
              cut: cut.length,
              wide: document.documentElement.scrollWidth > innerWidth + 1,
            };
          });
          if (x.zh !== zhOf(id).replace(/[^\p{Script=Han}]/gu, '') || x.cut || x.wide || !x.marked) bad.push(`${id} ${JSON.stringify(x)}`);
        }
      }
      check(`${lang} ${w}${letters > 1 ? ' letters twice as large' : ''}: the phrases open in blocks, whole and in order`, !bad.length, bad.join(' | '));
      if (letters === 1) await s.page.screenshot({ path: join(SHOTS, `cards-blocks-${lang}-${w}.png`) });
      check(`${lang} ${w}${letters > 1 ? ' large' : ''}: no page errors`, !s.errors.length, s.errors.join(' | '));
      await s.ctx.close();
    }
    if (lang !== 'pt-BR') return;
    const s = await start();
    await s.go('/dictionary?kind=expression&topic=nationality', '.results .lexeme');
    await s.page.locator('.lexeme[data-id=E7003] .lexeme-word').click();
    await s.page.locator('.lexeme[data-id=E7003] .lexeme-gloss').waitFor();
    check('a phrase that nobody took apart is shown whole', (await s.page.locator('.mh-parts').count()) === 0);
    await s.ctx.close();
  });

// ------------------------------------------------------------------ what staff answer
await part('heard', async () => {
  const { page, go, errors, ctx } = await start();
  const asked = [];
  page.on('request', (r) => /\.mp3/.test(r.url()) && asked.push(new URL(r.url()).pathname));
  const clips = json('public/content/audio-index.json').clips;
  const bad = [];
  for (const id of STAFF) {
    await go(`/e/${id}`, '.entry h1');
    const listen = page.locator('.entry-meta .audio-btn').first();
    await listen.waitFor();
    asked.length = 0;
    await listen.click();
    await page
      .locator('.entry-meta .audio-btn[data-state=playing]')
      .first()
      .waitFor()
      .catch(() => {});
    const clip = clips.find((c) => c[3].includes(id))[0];
    if (!asked.some((a) => a.includes(clip))) bad.push(`${id} asked for ${asked.join()}`);
    if (await page.getByRole('button', { name: /^(Mostrar|Salvar)/ }).count()) bad.push(`${id} is offered as something to say`);
  }
  check('each of the eight answers is heard in its own recording, and none is offered to show or to save', !bad.length, bad.join(' | '));
  await go('/dictionary?kind=expression', '.results .lexeme');
  const all = [];
  for (let n = 0; n < 12 && (await page.locator('.dict > .btn').count()); n++) await page.locator('.dict > .btn').click();
  all.push(...(await shown(page)));
  check('none of them is among the phrases of the dictionary', all.length > 200 && !all.some((id) => STAFF.includes(id)), all.filter((id) => STAFF.includes(id)).join());

  // In the scenes they are only ever the other side of a talk.
  const scenes = json('public/content/core.json').scenes ?? [];
  const paths = scenes.length ? scenes.map((x) => `/travel/${x.id}`) : ['scene-airport', 'scene-train', 'scene-hotel', 'scene-boat', 'scene-shopping'].map((x) => `/travel/${x}`);
  const offered = [];
  for (const path of paths) {
    await page.goto(BASE + path);
    if (
      !(await page
        .locator('.deck, .phrase-text')
        .first()
        .waitFor({ timeout: 4000 })
        .then(
          () => true,
          () => false,
        ))
    )
      continue;
    const zh = await page.evaluate(() => [...document.querySelectorAll('.deck [lang="zh-CN"]')].map((x) => x.textContent.replace(/\s/g, '')).join('|'));
    for (const id of STAFF) if (zh.includes(zhOf(id))) offered.push(`${path} ${id}`);
  }
  check('no scene gives them to the traveller as a phrase', !offered.length, offered.join(' | '));
  check('heard: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ a city with and without a plan
await part('city', async () => {
  const s = await start({ at: '2031-05-02T02:00:00Z' });
  const { page, go, errors } = s;
  const names = () => page.locator('.jg-tools button').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label')));
  const signs = () =>
    page.locator('.jg-tools button').evaluateAll((l) =>
      l.map((b) => {
        const r = b.getBoundingClientRect();
        return [Math.round(r.width), Math.round(r.height), Math.round(r.top), b.innerText.trim()];
      }),
    );
  await page.addInitScript(() => {
    window.__room = false;
    new MutationObserver(() => (window.__room ||= !!document.querySelector('.jg-strip-wait'))).observe(document, { subtree: true, childList: true });
  });
  await go('/journey/W0001', '.jg-place');
  await settle(page, () => document.querySelector('.jg-tools button')?.getAttribute('aria-label').includes(': '));
  check('without a plan no room is kept for one, so the list does not jump', (await page.evaluate(() => window.__room)) === false);
  const bare = await names();
  check('without a plan there are three signs, each with a name', bare.length === 3 && /^Hoje: Sem plano/.test(bare[0]) && bare.every((x) => x.length > 5), bare.join(' | '));
  const at = await signs();
  check(
    'of 44 px or more, in one row and without words',
    at.every((x) => x[0] >= 44 && x[1] >= 44 && x[2] === at[0][2] && !x[3]),
    JSON.stringify(at),
  );
  check('and nothing else asks for a plan', (await page.locator('.jg-strip').count()) === 0);
  await page.screenshot({ path: join(SHOTS, 'cards-city-bare.png') });
  await page.locator('.jg-tools button').first().click();
  await page.waitForURL('**/journey/plan');
  await page.locator('.jg-start').first().waitFor();
  const ways = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
  check('the calendar opens the page of the plan, to import one or to start from nothing', ways.includes('Importar plano') && ways.includes('Começar em branco') && (await page.getByTestId('trip-input').count()) === 1, ways.slice(0, 300));
  await page.goBack();
  await page.locator('.jg-place').first().waitFor();
  check('and the way back is the city', new URL(page.url()).pathname === '/journey/W0001');

  await go('/journey/plan');
  await page.getByTestId('trip-input').setInputFiles({ name: 'viagem.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(TRIP)) });
  await page.locator('.jg-preview .btn-primary').click();
  await page.locator('.jg-cal-day').first().waitFor();
  await go('/journey/W0004', '.jg-day');
  await settle(page, () => document.querySelectorAll('.jg-tools button')[1]?.getAttribute('aria-label').includes(': '));
  check('with one, the next opening keeps its room', (await page.evaluate(() => localStorage.getItem('meihua.trip'))) === '1');
  const full = await names();
  check('with a plan they say the day and the hotel', /^Hoje: 2 de mai/.test(full[0]) && /Falta confirmar/.test(full[1]) && (await page.locator('.jg-strip').count()) === 1, full.join(' | '));
  check('a hotel that needs something carries a mark', (await page.locator('.jg-tools button').nth(1).getAttribute('data-warn')) === 'true');
  await page.screenshot({ path: join(SHOTS, 'cards-city-plan.png') });
  await page.locator('.jg-tools button').first().click();
  await settle(page, () => document.activeElement?.id === 'jg-trip');
  check('the calendar leads to the day, in the same page', new URL(page.url()).pathname === '/journey/W0004');

  await go('/journey/plan');
  await page.locator('.jg-copies .btn', { hasText: 'Pausar plano' }).click();
  await page.locator('.jg-ask .btn', { hasText: 'Retomar plano' }).waitFor();
  await go('/journey/W0004', '.jg-place');
  await settle(page, () => document.querySelector('.jg-tools button')?.getAttribute('aria-label').includes(': '));
  const paused = await names();
  check('a paused plan says so and keeps the hotel', /^Hoje: Plano em pausa/.test(paused[0]) && /Falta confirmar|Hotel/.test(paused[1]) && (await page.locator('.jg-day').count()) === 0, paused.join(' | '));
  await page.screenshot({ path: join(SHOTS, 'cards-city-paused.png') });
  check('city: no page errors', !errors.length, errors.join(' | '));
  await s.ctx.close();
});

// ------------------------------------------------------------------ an open place: three equal actions, one way to save, the credit in sight
for (const lang of LANGS)
  await part(`row-${lang}`, async () => {
    const bad = [];
    const words = [];
    const sizes = [
      [320, 693],
      [360, 780],
      [375, 812],
      [390, 844],
      [402, 874],
      [430, 932],
      [440, 956],
    ];
    for (const [w, h] of sizes) {
      const s = await start({ w, h, lang });
      for (const id of ['W0001-poi-01', 'W0001-poi-04']) {
        await s.go(`/journey/${id.slice(0, 5)}?poi=${id}`, '.jg-place[data-open] .mh-actions');
        await settle(s.page, () => !document.querySelector('.mh-actions .act-wait'));
        for (const seen of [false, true]) {
          if (seen) {
            await s.page.locator('.mh-seen').click();
            await s.page.locator('.mh-seen[aria-pressed=true]').waitFor();
          }
          const x = await s.page.evaluate(() => {
            const card = document.querySelector('.jg-place[data-open]').getBoundingClientRect();
            const all = [...document.querySelectorAll('.jg-place[data-open] .mh-seen, .mh-actions :is(.act, .act-none)')];
            const at = all.map((e) => e.getBoundingClientRect());
            // Line by line, how many buttons stand beside each other under the name.
            const lines = new Map();
            all.forEach((e, i) => e.matches('.act') && lines.set(Math.round(at[i].top), (lines.get(Math.round(at[i].top)) ?? 0) + 1));
            const note = document.querySelector('.mh-actions .act-none')?.getBoundingClientRect();
            const name = (e) => (e.getAttribute('aria-label') || e.textContent).replace(/\s+/g, ' ').trim();
            return {
              n: all.length,
              lines: [...lines.entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]).join('+'),
              note: !note || (note.top >= Math.max(...all.filter((e) => e.matches('.act')).map((e) => e.getBoundingClientRect().bottom)) - 1 && note.height < 40),
              small: all.filter((e, i) => e.tagName === 'BUTTON' && (at[i].width < 43.5 || at[i].height < 43.5)).length,
              out: at.filter((r) => r.left < card.left || r.right > card.right).length,
              over: at.some((r, i) => at.some((q, j) => j > i && r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1)),
              // Words that give way to their sign stay for screen readers, out of sight and out of the way.
              cut: all.filter((e, i) =>
                [...e.children].some((x) => {
                  const r = x.getBoundingClientRect();
                  return r.width && getComputedStyle(x).position !== 'absolute' && (r.left < at[i].left - 1 || r.right > at[i].right + 1);
                }),
              ).length,
              // And the letters of a button never touch its edge.
              tight: all
                .map((e, i) => {
                  const it = document.createNodeIterator(e, NodeFilter.SHOW_TEXT);
                  let gap = 99;
                  for (let t = it.nextNode(); t; t = it.nextNode()) {
                    if (!t.data.trim() || t.parentElement.closest('.sr-only') || getComputedStyle(t.parentElement).position === 'absolute') continue;
                    const r = document.createRange();
                    r.selectNodeContents(t);
                    for (const q of r.getClientRects()) gap = Math.min(gap, q.left - at[i].left, at[i].right - q.right);
                  }
                  return Math.round(gap);
                })
                .filter((gap, i) => gap < (all[i].matches('.act-none') ? 0 : 6)).length,
              nameless: all.filter((e) => !name(e)).length,
              nested: document.querySelectorAll('.jg-place[data-open] button :is(button, a)').length,
              saves: document.querySelectorAll('.jg-place[data-open] .mh-bookmark').length,
              words: [...document.querySelectorAll('.mh-actions .act-word')].filter((e) => getComputedStyle(e).position !== 'absolute').length,
            };
          });
          words.push(`${w}:${x.words}`);
          // Never a last one alone: where three do not fit, the first takes a line and the two others share the next.
          const fits = id === 'W0001-poi-04' ? ['2'] : w >= 375 ? ['3'] : ['3', '1+2'];
          if (x.n !== 4 || !fits.includes(x.lines) || !x.note || x.small || x.out || x.over || x.cut || x.tight || x.nameless || x.nested || x.saves !== 1) bad.push(`${id} ${w} ${seen ? 'seen' : ''} ${JSON.stringify(x)}`);
        }
        if (id === 'W0001-poi-01') {
          const c = await s.page.evaluate(() => {
            const d = document.querySelector('.jg-place[data-open] .mh-rights');
            const s = d.querySelector('summary');
            return { closed: !d.open, said: s.innerText.trim(), high: s.getBoundingClientRect().height, size: parseFloat(getComputedStyle(s).fontSize) };
          });
          if (!c.closed || !/Saad Akhtar.* · CC BY/.test(c.said) || c.high < 43.5 || c.size < 12) bad.push(`credit ${w} ${JSON.stringify(c)}`);
          await s.page.locator('.jg-place[data-open] .mh-rights summary').first().click();
          const links = await s.page.locator('.jg-place[data-open] .mh-rights[open] a').evaluateAll((l) => l.filter((a) => a.checkVisibility()).map((a) => new URL(a.href).host));
          if (links.join() !== 'creativecommons.org,commons.wikimedia.org') bad.push(`source ${w} ${links.join()}`);
          const wide = await overflow(s.page, '.jg-place[data-open] *:not(.sr-only):not(.sr-only *)');
          if (wide.length) bad.push(`${w} ${wide.slice(0, 3).join()}`);
        }
      }
      if (s.errors.length) bad.push(s.errors.join(' | '));
      await s.ctx.close();
    }
    check(`${lang} ${sizes.map((x) => x[0]).join(', ')}: show, listen and map side by side, visited under the name; one way to save; author and licence in sight, source inside`, !bad.length, bad.join(' | '));
    check(`${lang}: each keeps its word beside its sign, on every phone`, words.every((x) => x.endsWith(':2')), words.join(' '));
  });

// ------------------------------------------------------------------ the dictionary on every screen
for (const lang of LANGS)
  await part(`sizes-${lang}`, async () => {
    const bad = [];
    for (const [w, h, letters] of [
      [320, 693],
      [360, 780],
      [390, 844],
      [430, 932],
      [440, 956],
      [844, 390],
      [768, 1024],
      [1366, 768],
      [390, 844, 2],
      [683, 384, 1.5],
    ]) {
      const s = await start({ w, h, lang });
      for (const path of ['/dictionary?topic=food', '/dictionary?kind=expression&topic=nationality', '/journey/W0001']) {
        await s.go(path, path.startsWith('/dict') ? '.results .lexeme' : '.jg-place');
        if (letters) await s.page.evaluate((n) => (document.documentElement.style.fontSize = `${106.25 * n}%`), letters);
        const out = await overflow(s.page, 'main :is(button, a, select, p, h1, h2, summary):not(.sr-only):not(.sr-only *)');
        const small = await s.page.locator('.dict-bar button, .mh-folders button, .jg-tools button').evaluateAll((l) =>
          l
            .filter((b) => {
              const r = b.getBoundingClientRect();
              return r.width < 43.5 || r.height < 43.5;
            })
            .map((b) => b.textContent || b.ariaLabel),
        );
        if (out.length || small.length) bad.push(`${w}x${h}${letters ? ` ×${letters}` : ''} ${path}: ${[...out.slice(0, 3), ...small].join(', ')}`);
      }
      if (!letters && [320, 390, 430, 440].includes(w)) {
        await s.go('/dictionary?topic=food', '.results .lexeme');
        await s.page.screenshot({ path: join(SHOTS, `cards-dictionary-${lang}-${w}.png`) });
      }
      if (s.errors.length) bad.push(s.errors.join(' | '));
      await s.ctx.close();
    }
    check(`${lang}: nothing sticks out from 320 to 1366 px, with letters at 100, 150 and 200%`, !bad.length, bad.join(' | '));
  });

// ------------------------------------------------------------------ readers and rules
const axe = async (list) => {
  for (const [lang, w] of list) {
    const s = await start({ w, h: w > 600 ? 860 : 900, lang });
    const bad = [];
    const scan = async (where) => {
      const { violations } = await new AxeBuilder({ page: s.page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      for (const v of violations)
        bad.push(
          `${where}: ${v.id} ${v.nodes
            .slice(0, 2)
            .map((n) => n.target.join(' '))
            .join(' ; ')}`,
        );
    };
    await s.go('/dictionary?topic=food', '.results .lexeme');
    await scan('words');
    await s.go('/dictionary?kind=expression&topic=nationality', '.results .lexeme');
    await s.page.locator('.lexeme[data-id=E7002] .lexeme-word').click();
    await s.page.locator('.lexeme[data-id=E7002] .mh-parts').waitFor();
    await scan('a phrase in blocks');
    await s.go('/journey/W0001?poi=W0001-poi-01', '.jg-place[data-open] .mh-rights');
    await s.page.locator('.jg-place[data-open] .mh-rights summary').first().click();
    await scan('a place with its credit open');
    check(`${lang} ${w}: axe finds nothing on the dividers, the blocks and an open place`, !bad.length, bad.join(' | '));
    await s.ctx.close();
  }
};
await part('axe-phone', () =>
  axe([
    ['pt-BR', 440],
    ['en', 390],
    ['ru', 390],
  ]),
);
await part('axe-other', async () => {
  await axe([
    ['zh-CN', 390],
    ['pt-BR', 1366],
  ]);
  // With the keyboard alone.
  const s = await start({ w: 1366, h: 860 });
  await s.go('/dictionary', '.results .lexeme');
  await folder(s.page, 'Todos').focus();
  await s.page.keyboard.press('Tab');
  await s.page.keyboard.press('Enter');
  await settle(s.page, () => document.querySelector('.mh-folders [aria-pressed=true]').textContent.startsWith('Comida'));
  const ring = await s.page.evaluate(() => {
    const o = getComputedStyle(document.activeElement);
    return [document.activeElement.textContent, o.outlineStyle, parseFloat(o.outlineWidth)];
  });
  check('the dividers are chosen with the keyboard, and the focus is seen', ring[0].startsWith('Comida') && ring[1] !== 'none' && ring[2] >= 2, ring.join());
  await s.ctx.close();
});

// ------------------------------------------------------------------ without a network
await part('offline', async () => {
  const { page, go, errors, ctx } = await start({ serviceWorkers: 'allow' });
  const away = [];
  page.on('request', (r) => !r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url()) && away.push(r.url()));
  await go('/dictionary', '.results .lexeme');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
  await settle(page, () => !!navigator.serviceWorker.controller).catch(() => {});
  await page.reload();
  await page.locator('.results .lexeme').first().waitFor();
  await ctx.setOffline(true);
  await go('/dictionary?kind=expression&topic=nationality', '.results .lexeme');
  await page.locator('.lexeme[data-id=E7002] .lexeme-word').click();
  await page.locator('.lexeme[data-id=E7002] .mh-parts').waitFor();
  check('flight mode: the dividers and the blocks are there', (await chosen(page)).join() === 'Nacionalidades' && (await page.locator('.mh-parts li').count()) === 4);
  const faces = await page.evaluate(async () => {
    const get = async (font, text) => (await document.fonts.load(font, text)).map((f) => f.status).join();
    return [await get('500 14px Roboto', 'Comida'), await get('400 14px Roboto', 'Национальности')];
  });
  check(
    'flight mode: the letters of the controls are on the device, Latin and Cyrillic',
    faces.every((x) => x === 'loaded'),
    faces.join(' | '),
  );
  await go('/journey/W0001?poi=W0001-poi-01', '.jg-place[data-open] .mh-actions');
  check('flight mode: the row of actions is there', (await page.locator('.mh-actions button').count()) >= 3);
  check('nothing was asked of another site', !away.length, away.join(' '));
  check('offline: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

await browser.close();
const failed = results.filter((r) => !r.ok);
if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ total: results.length, results }, null, 1));
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
