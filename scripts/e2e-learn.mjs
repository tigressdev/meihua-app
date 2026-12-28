// Meihua 7 in a real Chrome: from a place to its words and back to the same card, the 61 lists of words, what each
// touch sounds, the stamps of the eleven cities and the award, the icon set, and all of it without a network.
// The trip is invented (src/journeyGuide/test/trip.json, in 2031).
// Run through scripts/e2e-all.mjs (suite "learn").   E2E_ONLY=round,places-1   E2E_JSON=<file>   SHOTS=<folder>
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
const LANGS = ['pt-BR', 'en', 'ru', 'zh-CN'];
const ALL = ['round', 'day', 'direct', 'narrow', 'places-1', 'places-2', 'sound', 'stamps', 'kept', 'icons', 'bar', ...LANGS.map((l) => `sizes-${l}`), 'axe', 'keys', 'offline'];
const only = (process.env.E2E_ONLY ?? ALL.join(',')).split(',');
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 900) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${String(detail).slice(0, 900)}`}`);
};
const json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const GUIDE = json('src/journeyGuide/data/guide.json');
const WORDS = json('src/meihuaJourney/places.json');
const STAMPS = json('src/meihuaJourney/stamps.json');
const TRIP = json('src/journeyGuide/test/trip.json');
const CLIPS = json('public/content/audio-index.json').clips;
const PLACES = GUIDE.cities.flatMap((c) => c.places.map((p) => ({ ...p, cityId: c.cityId })));
const HILL = 'W0002-poi-05';
/** Names nobody has listened to yet: their pages say that there is no audio. */
const UNHEARD = ['W0001-poi-04', 'W0001-poi-05', 'W0003-poi-06', 'W0003-poi-13', 'W0003-poi-14', 'W0008-poi-05', 'W0010-poi-02', 'W0011-poi-06', 'W0011-poi-07'];
const words = (poi) => `/dictionary?fromPoi=${poi}`;

// ENGINE=webkit: Safari's engine. It has no sound here and no stored app, so "sound" and "offline" stay with Chrome.
const SAFARI = process.env.ENGINE === 'webkit';
const browser = SAFARI ? await webkit.launch() : await chromium.launch({ executablePath: chrome, args: ['--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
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
const settle = (page, test, arg) => page.waitForFunction(test, arg, { timeout: 8000 });
const bring = async (s) => {
  await s.go('/journey/plan');
  await s.page.getByTestId('trip-input').setInputFiles({ name: 'viagem.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(TRIP)) });
  await s.page.locator('.jg-preview .btn-primary').click();
  await s.page.locator('.jg-cal-day').first().waitFor();
};
/** What of a list of words is on the page, in its order. */
const told = (page) => page.locator('.lexemes-told .lexeme').evaluateAll((l) => l.map((x) => x.dataset.id));
const where = (page) => {
  const u = new URL(page.url());
  return u.pathname + u.search;
};
/** The card, its filter, its day, the way it was scrolled and what has the focus. */
const cardNow = (page) =>
  page.evaluate(() => ({
    open: document.querySelector('.jg-place[data-open]')?.dataset.poi ?? null,
    mood: [...document.querySelectorAll('.jg-moods [aria-pressed=true]')].map((b) => b.textContent.trim()).join(),
    day: [...document.querySelectorAll('.jg-day[aria-pressed=true]')].map((b) => b.textContent.trim()).join(),
    link: Math.round(document.querySelector('.mh-words')?.getBoundingClientRect().top ?? -1),
    focus: document.activeElement?.className ?? '',
    steps: history.length,
  }));
const same = (a, b) => a.open === b.open && a.mood === b.mood && a.day === b.day && Math.abs(a.link - b.link) <= 2;
const toWords = async (page) => {
  await page.locator('.mh-words').evaluate((e) => window.scrollBy(0, e.getBoundingClientRect().top - 420));
  const before = await cardNow(page);
  await page.locator('.mh-words').click();
  await page.locator('.mh-file-back').waitFor();
  return before;
};
/** The last line of the page, once nothing that arrives late makes it longer. */
const toEnd = (page) =>
  page.evaluate(async () => {
    for (let last = 0, still = 0, n = 0; still < 6 && n < 180; n++) {
      const h = document.documentElement.scrollHeight;
      still = h === last ? still + 1 : 0;
      last = h;
      window.scrollTo(0, h);
      await new Promise(requestAnimationFrame);
    }
  });
/** What a city needs beyond the basic content comes almost a second late, until the function returned is called. */
const late = async (page) => {
  const files = /\/content\/(journey|culture)-extension\.json/;
  await page.route(files, async (r) => {
    await new Promise((ok) => setTimeout(ok, 900));
    // Let go already, if the route was taken away meanwhile.
    await r.continue().catch(() => {});
  });
  return () => page.unroute(files);
};
/** The card is back once its link stands still where it was. */
const landed = async (page) => {
  await page.locator('.jg-place[data-open] .mh-words').waitFor();
  await page.evaluate(async () => {
    for (let last = NaN, still = 0, n = 0; still < 6 && n < 120; n++) {
      await new Promise(requestAnimationFrame);
      const y = document.querySelector('.mh-words')?.getBoundingClientRect().top ?? NaN;
      still = Math.abs(y - last) < 0.5 ? still + 1 : 0;
      last = y;
    }
  });
};

// ------------------------------------------------------------------ to the words of a place and back
await part('round', async () => {
  const { page, go, errors, ctx } = await start();
  await go('/journey/W0002', '.jg-place');
  // A filter that the hill is in, and the hill open from the list, the way a person does it.
  await page.locator('.jg-moods button', { hasText: /Natureza/ }).first().click();
  await settle(page, () => document.querySelector('.jg-moods [aria-pressed=true]')?.textContent.includes('Natureza'));
  await page.locator(`.jg-place[data-poi="${HILL}"] .jg-place-btn`).click();
  await page.locator('.jg-place[data-open] .mh-words').waitFor();
  const before = await toWords(page);
  check('the card has its filter and its link to the words', before.open === HILL && /Natureza/.test(before.mood) && before.link > 0, JSON.stringify(before));
  check('the words of the hill open in the dictionary, in the order they were chosen', where(page) === words(HILL) && (await told(page)).join() === WORDS[HILL].refs.join(), `${where(page)} ${(await told(page)).join()}`);
  check('the page starts at its top', (await page.evaluate(() => scrollY)) === 0);
  const head = await page.evaluate(() => ({ h1: document.querySelector('h1').textContent, h2: document.querySelector('.mh-file h2').textContent, back: document.querySelector('.mh-file-back').textContent.trim(), tab: document.querySelector('.mh-rail .selected')?.getAttribute('aria-label') }));
  check('it says which place it is, and the dictionary stays the chosen destination', head.h1 === 'Fichário' && head.h2 === '梅花山' && head.back === 'Voltar à colina' && head.tab === 'Dicionário', JSON.stringify(head));
  await page.screenshot({ path: join(SHOTS, 'learn-hill.png') });

  await page.locator('.mh-file-back').click();
  await landed(page);
  let now = await cardNow(page);
  check('"Voltar à colina" finds the card as it was left: open, same filter, same height', same(before, now), `${JSON.stringify(before)} → ${JSON.stringify(now)}`);
  check('with the focus on the link that was pressed, and no new step in the history', now.focus === 'mh-words' && now.steps === before.steps + 1, JSON.stringify(now));

  await toWords(page);
  await page.goBack();
  await landed(page);
  now = await cardNow(page);
  check("the browser's own Back finds the same", same(before, now) && now.focus === 'mh-words', `${JSON.stringify(before)} → ${JSON.stringify(now)}`);

  // Filters on the way rewrite the address and add no step.
  await toWords(page);
  await page.locator('.mh-folders button', { hasText: 'Caracteres' }).click();
  await settle(page, () => document.querySelectorAll('.lexemes-told .lexeme').length === 3);
  await page.locator('.mh-folders button', { hasText: 'Palavras' }).click();
  await settle(page, () => document.querySelector('.lexemes-told .lexeme')?.dataset.id[0] === 'W');
  await page.locator('.mh-file-back').click();
  await landed(page);
  check('after two filters the way back is still one step', same(before, await cardNow(page)), JSON.stringify(await cardNow(page)));

  // The page of the words read again from the network, and the app with it. What the city needs comes late, so that
  // the city is drawn once without it.
  await toWords(page);
  let onTime = await late(page);
  await page.reload();
  await page.locator('.mh-file-back').waitFor();
  await page.locator('.mh-file-back').click();
  await landed(page);
  await onTime();
  now = await cardNow(page);
  check('after a reload of the words, the way back still finds the card, its filter and its height', same(before, now), `${JSON.stringify(before)} → ${JSON.stringify(now)}`);

  // A full card on the way: back to the list as it was, and from there to the hill.
  await toWords(page);
  await page.locator('.lexemes-study').click();
  await page.locator('.lexemes-told a.lexeme-word').first().waitFor();
  const mountain = page.locator('.lexemes-told .lexeme', { hasText: '山' }).locator('a').first();
  const top = await mountain.evaluate((e) => e.getBoundingClientRect().top);
  await mountain.click();
  await page.locator('.return-bar a').waitFor();
  check('a full card says where it was opened from', (await page.locator('.return-bar a').innerText()).trim().endsWith('梅花山') && new URL(page.url()).searchParams.get('ret') === `poi:${HILL}`, page.url());
  await page.goBack();
  await page.locator('.lexemes-told a.lexeme-word').first().waitFor();
  await settle(page, () => document.activeElement?.classList.contains('lexeme-word'));
  const list = await page.evaluate(() => ({ focus: document.activeElement.closest('.lexeme')?.querySelector('.lexeme-zh').textContent, top: document.activeElement.getBoundingClientRect().top }));
  check('and back from it the list is as it was, at the same word', list.focus === '山' && Math.abs(list.top - top) <= 2, `${JSON.stringify(list)} was ${top}`);
  // The same when the full card was read again from the network, and what the list needs comes late.
  await page.locator('.lexemes-told .lexeme', { hasText: '山' }).locator('a').first().click();
  await page.locator('.return-bar a').waitFor();
  onTime = await late(page);
  await page.reload();
  await page.locator('.return-bar a').waitFor();
  await page.goBack();
  await page.locator('.lexemes-told a.lexeme-word').first().waitFor();
  await onTime();
  const focused = await settle(page, () => document.activeElement?.closest('.lexeme')?.querySelector('.lexeme-zh').textContent === '山').then(() => true, () => false);
  check('also when the card was read again from the network', focused && Math.abs((await page.evaluate(() => document.activeElement.getBoundingClientRect().top)) - top) <= 2);
  await page.locator('.mh-file-back').click();
  await landed(page);
  check('from there the hill is one step away, as it was left', same(before, await cardNow(page)), JSON.stringify(await cardNow(page)));

  // Another place chosen on the page of the words: the button follows it, the browser goes back to where she was.
  await toWords(page);
  await page.locator('.mh-file-head select').selectOption('W0003-poi-02');
  await settle(page, () => document.querySelector('.mh-file h2')?.textContent !== '梅花山');
  check('another place takes the place of this one', where(page) === words('W0003-poi-02') && (await page.locator('.mh-file-back').innerText()).trim() === 'Voltar ao local', where(page));
  await page.locator('.mh-file-back').click();
  await page.locator('.jg-place[data-poi="W0003-poi-02"][data-open]').waitFor();
  check('its button opens the card of that place, in its own city', where(page) === '/journey/W0003?poi=W0003-poi-02', where(page));
  await page.goBack();
  await landed(page);
  now = await cardNow(page);
  check('and one step back is the hill again, without passing by the words', now.open === HILL && /Natureza/.test(now.mood), `${where(page)} ${JSON.stringify(now)}`);
  check('round: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ the day in view comes back too
await part('day', async () => {
  const s = await start({ at: '2031-05-08T01:00:00Z' });
  const { page, go, errors } = s;
  await bring(s);
  await go('/journey/W0003', '.jg-day');
  const day = page.locator('.jg-day', { hasText: '10' }).first();
  await day.click();
  await settle(page, () => document.querySelector('.jg-day[aria-pressed=true]')?.textContent.includes('10'));
  await page.locator('.jg-place[data-poi="W0003-poi-04"] .jg-place-btn').click();
  await page.locator('.jg-place[data-open] .mh-words').waitFor();
  let before = await toWords(page);
  await page.locator('.mh-file-back').click();
  await landed(page);
  check('the card of a day is found on its day, not on today', same(before, await cardNow(page)) && before.day.includes('10'), `${JSON.stringify(before)} → ${JSON.stringify(await cardNow(page))}`);
  // What is optional on that day is behind a fold, which opens again for the card.
  await page.locator('.jg-extras-btn').click();
  await page.locator('.jg-place[data-poi="W0003-poi-07"] .jg-place-btn').click();
  await page.locator('.jg-place[data-poi="W0003-poi-07"][data-open] .mh-words').waitFor();
  before = await toWords(page);
  await page.locator('.mh-file-back').click();
  await landed(page);
  check('so is an optional one, behind its fold', same(before, await cardNow(page)) && before.open === 'W0003-poi-07', `${JSON.stringify(before)} → ${JSON.stringify(await cardNow(page))}`);
  before = await toWords(page);
  await page.reload();
  await page.locator('.mh-file-back').click();
  await landed(page);
  check('also when the app was closed on the way', same(before, await cardNow(page)), `${JSON.stringify(before)} → ${JSON.stringify(await cardNow(page))}`);
  // All of the city, chosen on purpose, is also a choice.
  await page.locator('.jg-day-all').click();
  await settle(page, () => document.querySelector('.jg-day-all').getAttribute('aria-pressed') === 'true');
  before = await toWords(page);
  await page.goBack();
  await landed(page);
  check('and so is the whole city', same(before, await cardNow(page)), `${JSON.stringify(before)} → ${JSON.stringify(await cardNow(page))}`);
  const plan = await page.evaluate(async () => {
    const db = await new Promise((ok) => {
      const r = indexedDB.open('meihua');
      r.onsuccess = () => ok(r.result);
    });
    const all = (n) => new Promise((ok) => {
      const r = db.transaction(n).objectStore(n).getAll();
      r.onsuccess = () => ok(r.result);
    });
    const x = [(await all('journeyVisits')).length, (await all('favorites')).length, (await all('journeyPlans'))[0].days.length];
    db.close();
    return x.join();
  });
  check('looking up words marks nothing as visited, saves nothing and leaves the plan alone', plan === `0,0,${TRIP.days.length}`, plan);
  check('day: no page errors', !errors.length, errors.join(' | '));
  await s.ctx.close();
});

// ------------------------------------------------------------------ straight to the address
await part('direct', async () => {
  const { page, go, errors, ctx } = await start();
  await go('/culture');
  await go(words(HILL), '.mh-file-back');
  const steps = await page.evaluate(() => history.length);
  await page.locator('.mh-file-back').click();
  await page.locator(`.jg-place[data-poi="${HILL}"][data-open]`).waitFor();
  check('from a link, the way back opens the card of the hill', where(page) === `/journey/W0002?poi=${HILL}` && (await page.evaluate(() => history.length)) === steps, where(page));
  await page.goBack();
  await page.waitForURL('**/culture');
  check('and Back from there leaves, instead of going round in circles', where(page) === '/culture', where(page));

  // What is not a place of the guide is the dictionary as always, and the address says so.
  const bad = [];
  for (const x of ['W0001-poi-99', 'W0002-poi-05x', '__proto__', 'constructor', 'https://example.com/', '//example.com', '../journey', '<b>']) {
    await go(`/dictionary?fromPoi=${encodeURIComponent(x)}`, '.results .lexeme');
    await settle(page, () => !location.search.includes('fromPoi')).catch(() => {});
    const left = where(page);
    const n = await page.locator('.results .lexeme').count();
    if (left !== '/dictionary' || n < 60 || (await page.locator('.mh-file').count())) bad.push(`${x}: ${left}, ${n}`);
  }
  check('an id that is not a place opens the usual dictionary', !bad.length, bad.join(' | '));
  // The history may carry a note from elsewhere: it is only believed about the very same place.
  for (const [state, name] of [
    [{ usr: { fromPlace: 'W0001-poi-01' }, key: 'x', idx: 1 }, 'another place'],
    [{ usr: { fromPlace: 'https://example.com' }, key: 'x', idx: 1 }, 'an address'],
  ]) {
    await go(words(HILL), '.mh-file-back');
    await page.evaluate((s) => history.replaceState(s, ''), state);
    await page.reload();
    await page.locator('.mh-file-back').click();
    await page.locator(`.jg-place[data-poi="${HILL}"][data-open]`).waitFor();
    check(`a note about ${name} is not followed`, where(page) === `/journey/W0002?poi=${HILL}`, where(page));
  }
  check('direct: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ one kind, one search, all of it
await part('narrow', async () => {
  const { page, go, errors, ctx } = await start();
  await go(words(HILL), '.lexemes-told .lexeme');
  const chips = await page.locator('.mh-folders button').evaluateAll((l) => l.map((b) => `${b.textContent}${b.getAttribute('aria-pressed') === 'true' ? '*' : ''}`));
  check('it opens on everything, phrases and characters too', chips.join() === 'Todos7*,Caracteres,Palavras,Expressões', chips.join());
  const refs = WORDS[HILL].refs;
  for (const [name, letter, kind] of [['Caracteres', 'C', 'character'], ['Palavras', 'W', 'word'], ['Expressões', 'E', 'expression']]) {
    await page.locator('.mh-folders button', { hasText: name }).click();
    await settle(page, (k) => new URL(location.href).searchParams.get('kind') === k && document.querySelector('.mh-folders [aria-pressed=true] small'), kind);
    const want = refs.filter((r) => r[0] === letter).join();
    // By name and not by number: there are as many characters as words.
    await settle(page, (w) => [...document.querySelectorAll('.lexemes-told .lexeme')].map((x) => x.dataset.id).join() === w, want).catch(() => {});
    check(`${name}: only those of the place, in the same order`, (await told(page)).join() === want, (await told(page)).join());
  }
  await page.locator('.mh-folders button', { hasText: 'Todos' }).click();
  await settle(page, () => document.querySelectorAll('.lexemes-told .lexeme').length === 7);
  await page.locator('#q').fill('花');
  await settle(page, () => document.querySelectorAll('.lexemes-told .lexeme').length < 7);
  const found = await told(page);
  check('a search looks through the words of the place only, and keeps their order', found.length === 2 && found.join() === refs.filter((r) => found.includes(r)).join() && new URL(page.url()).searchParams.get('fromPoi') === HILL, found.join());
  await page.locator('#q').fill('dumpling');
  await page.locator('.mh-file p', { hasText: 'Nada encontrado' }).waitFor({ timeout: 3000 }).catch(() => {});
  check('what is not among them is said', (await page.locator('.lexemes-told').count()) === 0 && (await page.locator('.mh-file-back').count()) === 1, await page.locator('.mh-file').innerText());
  // The last letters and the button in one breath, as when a keyboard for Chinese lets go of a word at the tap.
  await page.evaluate(() => {
    const field = document.querySelector('#q');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, '饺子');
    field.dispatchEvent(new Event('input', { bubbles: true }));
    [...document.querySelectorAll('.mh-file-more button')].find((b) => b.textContent.includes('Ver todo o dicionário')).click();
  });
  await page.locator('.results .lexeme').first().waitFor();
  check('the whole dictionary is one touch away, with the same question', new URL(page.url()).searchParams.get('q') === '饺子' && !page.url().includes('fromPoi') && (await page.locator('.results .lexeme').count()) > 0, page.url());
  await go(words(HILL), '.lexemes-told .lexeme');
  await page.locator('.mh-file-more button', { hasText: 'Ver todo o dicionário' }).click();
  await page.locator('.results .lexeme').first().waitFor();
  check('and without a question it is the usual list of words', where(page) === '/dictionary' && (await page.locator('.results .lexeme').count()) === 80, where(page));
  await go(`${words(HILL)}&topic=music`, '.lexemes-told .lexeme');
  check('a topic in the address narrows the words of the place', (await told(page)).every((id) => refs.includes(id)) && (await page.locator('.mh-folders [aria-pressed=true]').innerText()).startsWith('Música'), (await told(page)).join());
  // The name of the place is saved here as anywhere else.
  await go(words(HILL), '.lexemes-told .lexeme');
  await page.locator('.mh-file-name .mh-bookmark').click();
  await page.locator('.mh-file-name .mh-bookmark[aria-pressed=true]').waitFor();
  await go('/journey/W0002', '.jg-place');
  const marked = page.locator(`.jg-place[data-poi="${HILL}"] .mh-bookmark[aria-pressed=true]`);
  check('the mark on the page of the words is the mark of the place', await marked.waitFor({ timeout: 5000 }).then(() => true, () => false));
  check('narrow: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ the 61 places
for (const [name, from, to] of [['places-1', 0, 31], ['places-2', 31, 61]])
  await part(name, async () => {
    const { page, go, errors, ctx } = await start();
    const bad = [];
    await go(words(PLACES[from].id), '.lexemes-told .lexeme');
    const offered = await page.locator('.mh-file-head option').evaluateAll((l) => l.map((o) => o.value));
    check(`${name}: every place of the guide can be chosen on the page`, offered.length === 61 && PLACES.every((p) => offered.includes(p.id)), offered.length);
    for (const p of PLACES.slice(from, to)) {
      const zh = p.name['zh-CN'];
      await page.locator('.mh-file-head select').selectOption(p.id);
      await settle(page, (n) => document.querySelector('.mh-file h2')?.textContent === n && document.querySelector('.mh-voice')?.dataset.state !== 'waiting', zh).catch(() => {});
      const x = await page.evaluate(() => ({
        name: document.querySelector('.mh-file h2').textContent,
        ids: [...document.querySelectorAll('.lexemes-told .lexeme')].map((e) => e.dataset.id).join(),
        empty: [...document.querySelectorAll('.lexemes-told .lexeme')].filter((e) => !e.querySelector('.lexeme-zh').textContent || !e.querySelector('.lexeme-guide').textContent || !e.querySelector('.lexeme-says').textContent || !e.querySelector('.audio-btn[data-state=idle]')).length,
        voice: document.querySelector('.mh-voice').dataset.state,
        line: document.querySelectorAll('.mh-voice-line path').length,
        back: document.querySelector('.mh-file-back').getAttribute('href'),
        said: document.querySelector('.mh-file-back').textContent.trim(),
        wide: document.documentElement.scrollWidth > innerWidth + 1,
        odd: /undefined|null|NaN/.test(document.querySelector('.page').innerText),
      }));
      const silent = UNHEARD.includes(p.id);
      if (x.name !== zh || x.ids !== WORDS[p.id].refs.join() || x.empty || x.voice !== (silent ? 'none' : 'idle') || x.line !== (silent ? 0 : 2) || x.back !== `/journey/${p.cityId}?poi=${p.id}` || x.said !== (p.id === HILL ? 'Voltar à colina' : 'Voltar ao local') || x.wide || x.odd)
        bad.push(`${p.id} ${JSON.stringify(x)}`);
    }
    check(`${name}: name, sound, words with reading, translation and sound, and the way to the right card`, !bad.length, bad.join(' | '));
    // And on each card the link that leads here.
    const missing = [];
    for (const p of PLACES.slice(from, to)) {
      if (!new URL(page.url()).pathname.endsWith(p.cityId)) await go(`/journey/${p.cityId}`, '.jg-place');
      await page.locator(`.jg-place[data-poi="${p.id}"] .jg-place-btn`).click();
      await page.locator(`.jg-place[data-poi="${p.id}"][data-open] .mh-actions`).waitFor();
      const l = page.locator(`.jg-place[data-poi="${p.id}"] .mh-words`);
      if ((await l.count()) !== 1 || (await l.getAttribute('href')) !== words(p.id) || !(await l.innerText()).includes('Palavras deste lugar')) missing.push(p.id);
    }
    check(`${name}: each open card leads to its own words`, !missing.length, missing.join());
    check(`${name}: no page errors`, !errors.length, errors.join(' | '));
    await ctx.close();
  });

// ------------------------------------------------------------------ what each touch sounds
await part('sound', async () => {
  const { page, go, errors, ctx } = await start();
  const asked = [];
  page.on('request', (r) => /\.mp3$/.test(new URL(r.url()).pathname) && asked.push(new URL(r.url()).pathname));
  const clipOf = (ref) => CLIPS.find((c) => c[2] === 0 && c[3].includes(ref))?.[0];
  await go(words(HILL), '.mh-voice[data-state=idle]');
  await page.locator('.mh-voice').tap();
  await page.locator('.mh-voice[data-state=playing]').waitFor();
  check('the name of the hill is heard in its own recording, not in that of the blossom', asked.length === 1 && asked[0].includes(clipOf(`poi:${HILL}`)) && clipOf(`poi:${HILL}`) !== clipOf('W0106'), asked.join());
  const heard = [];
  for (let i = 0; i < 14; i++) {
    heard.push(parseFloat(await page.locator('.mh-voice-line').evaluate((e) => e.style.getPropertyValue('--heard') || 'NaN')));
    await page.waitForTimeout(70);
  }
  const run = heard.filter((x) => !Number.isNaN(x));
  check('and the line fills up as it is spoken', run.length > 3 && run.every((x, i) => !i || x >= run[i - 1] - 0.01) && run.at(-1) > run[0], heard.join(' '));
  await page.locator('.mh-voice[data-state=idle]').waitFor();
  check('at rest the line is whole again', (await page.locator('.mh-voice-line').evaluate((e) => e.style.getPropertyValue('--heard'))) === '');
  // Anywhere on a card, not only on its sign.
  const bad = [];
  for (const id of WORDS[HILL].refs) {
    asked.length = 0;
    const card = page.locator(`.lexemes-told .lexeme[data-id="${id}"]`);
    await card.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const r = await card.boundingBox();
    await page.touchscreen.tap(r.x + 9, r.y + r.height - 9);
    const on = await card
      .locator('.audio-btn[data-state=playing]')
      .waitFor({ timeout: 4000 })
      .then(
        () => true,
        () => false,
      );
    const playing = await page.locator('[data-state=playing]').count();
    if (!on || playing !== 1 || (asked.length && !asked[0].includes(clipOf(id)))) bad.push(`${id} on=${on} playing=${playing} ${asked.join()}`);
  }
  check('each card sounds from edge to edge, one at a time, each its own recording', !bad.length, bad.join(' | '));
  await page.locator('.mh-voice').tap();
  await page.locator('.mh-voice[data-state=playing]').waitFor();
  check('the name silences the card', (await page.locator('.lexemes-told [data-state=playing]').count()) === 0);
  await page.locator('.mh-voice').tap();
  await page.locator('.mh-voice[data-state=idle]').waitFor();
  check('and a second touch stops it', true);
  // Without the file and without a network the page says so.
  await page.route('**/*.mp3', (r) => r.abort());
  await go(words('W0001-poi-01'), '.mh-voice[data-state=idle]');
  await page.locator('.mh-voice').tap();
  await page.locator('[role=alert].act-error').first().waitFor();
  check('a recording that does not come is said in words', (await page.locator('.mh-voice[data-state=error]').count()) === 1);
  await go(words('W0001-poi-05'), '.mh-voice[data-state=none]');
  check('a name that nobody has listened to yet offers no button', (await page.locator('button.mh-voice').count()) === 0 && (await page.locator('.mh-voice').innerText()).trim() === 'Áudio ainda não disponível', await page.locator('.mh-voice').innerText());
  check('sound: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ eleven stamps and one more
const CITIES = GUIDE.cities.map((c) => c.cityId);
/** The passport as it is drawn: which stamps are inked, in which order, and what is said about them. */
const passport = (page) =>
  page.evaluate(() => {
    const ink = [...document.querySelectorAll('.passport-grid .mh-ink-stamp')];
    return {
      order: ink.map((i) => i.getAttribute('src').split('/').pop().replace(/\.webp$/, '')),
      earned: ink.filter((i) => i.dataset.earned === 'true').length,
      drawn: ink.filter((i) => i.complete && i.naturalWidth > 0).length,
      fresh: document.querySelectorAll('.mh-ink-stamp[data-fresh=true]').length,
      award: document.querySelector('.stamp-award .mh-ink-stamp')?.dataset.earned ?? null,
      said: document.querySelector('main').innerText.replace(/\s+/g, ' '),
    };
  });
const press = async (page, go, id) => {
  await go(`/journey/${id}`, '.stamp-box');
  await page.getByRole('button', { name: /Carimbar visita/ }).click();
  await page.locator('.stamp-set .mh-ink-stamp[data-earned=true]').waitFor();
};
const undo = async (page, go, id) => {
  await go(`/journey/${id}`, '.stamp-box');
  await page.getByRole('button', { name: /Desfazer carimbo/ }).click();
  await page.locator('.stamp-set .mh-ink-stamp[data-earned=false]').waitFor();
};
await part('stamps', async () => {
  const { page, go, errors, ctx } = await start();
  await go('/passport', '.passport-grid .mh-ink-stamp');
  await page.locator('.passport-grid .mh-ink-stamp').last().scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.querySelectorAll('.passport-grid .mh-ink-stamp')].every((i) => i.complete && i.naturalWidth));
  let x = await passport(page);
  const file = (id) => STAMPS.find((s) => s.cityId === id).file.split('/').pop().replace(/\.webp$/, '');
  check('eleven stamps, each its own drawing, in the order of the trip', x.order.length === 11 && x.order.join() === CITIES.map(file).join(), x.order.join());
  check('0 of 11: none is inked, and the award waits', x.earned === 0 && x.drawn === 11 && x.award === 'false' && x.said.includes('0 / 11'), JSON.stringify(x));
  await page.screenshot({ path: join(SHOTS, 'learn-passport-0.png'), fullPage: true });
  for (const id of CITIES.slice(0, 10)) await press(page, go, id);
  await go('/passport', '.passport-grid .mh-ink-stamp');
  x = await passport(page);
  check('10 of 11: the award still waits', x.earned === 10 && x.award === 'false' && x.said.includes('10 / 11'), JSON.stringify(x));
  // The eleventh.
  await go(`/journey/${CITIES[10]}`, '.stamp-box');
  await page.getByRole('button', { name: /Carimbar visita/ }).click();
  await page.locator('.stamp-award .mh-ink-stamp[data-fresh=true]').waitFor();
  check('the last one comes down when it is pressed, and the award with it', (await page.locator('.stamp-set .mh-ink-stamp[data-fresh=true]').count()) === 1 && (await page.locator('.stamp-award').innerText()).includes('Carimbo especial Meihua'));
  await page.screenshot({ path: join(SHOTS, 'learn-award.png') });
  await page.reload();
  await page.locator('.stamp-set .mh-ink-stamp[data-earned=true]').waitFor();
  check('not again when the page is opened', (await page.locator('.mh-ink-stamp[data-fresh=true]').count()) === 0 && (await page.locator('.stamp-award').count()) === 0);
  await go('/passport', '.passport-grid .mh-ink-stamp');
  x = await passport(page);
  check('11 of 11: the award is there, outside the count, and nothing is pressed again on arrival', x.earned === 11 && x.award === 'true' && x.fresh === 0 && x.said.includes('11 / 11') && x.order.length === 11, JSON.stringify(x));
  await page.waitForFunction(() => [...document.querySelectorAll('.mh-ink-stamp')].every((i) => i.complete && i.naturalWidth)).catch(() => {});
  await page.screenshot({ path: join(SHOTS, 'learn-passport-11.png'), fullPage: true });
  // Another order of the trip is another order of the passport, and nothing else.
  await go('/journey', '.stops li');
  await page.getByRole('button', { name: 'Descer: 北京' }).click();
  await go('/passport', '.passport-grid .mh-ink-stamp');
  x = await passport(page);
  check('with the trip in another order the stamps follow, all of them inked', x.order.slice(0, 2).join() === [file(CITIES[1]), file(CITIES[0])].join() && x.earned === 11 && x.award === 'true', x.order.join());
  await go('/journey', '.stops li');
  await page.getByRole('button', { name: 'Restaurar ordem original' }).click();
  await undo(page, go, 'W0007');
  await go('/passport', '.passport-grid .mh-ink-stamp');
  x = await passport(page);
  check('one taken back takes the award with it', x.earned === 10 && x.award === 'false' && x.said.includes('10 / 11'), JSON.stringify(x));
  await press(page, go, 'W0007');
  await go('/passport', '.passport-grid .mh-ink-stamp');
  x = await passport(page);
  check('and pressed again brings it back', x.earned === 11 && x.award === 'true', JSON.stringify(x));
  await page.reload();
  await page.locator('.passport-grid .mh-ink-stamp').first().waitFor();
  await settle(page, () => document.querySelectorAll('.passport-grid [data-earned=true]').length === 11).catch(() => {});
  check('it is all there after a restart', (await passport(page)).earned === 11);
  // The stamp leads to its city; pressing one is a decision taken there.
  await page.locator('.passport-grid a').first().click();
  await page.waitForURL('**/journey/W0001');
  check('a stamp in the passport opens its city', where(page) === '/journey/W0001', where(page));
  check('stamps: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ carried to another device, and three marks that stay apart
await part('kept', async () => {
  const { page, go, errors, ctx } = await start();
  for (const id of ['W0002', 'W0008']) await press(page, go, id);
  await go(`/journey/W0002?poi=${HILL}`, '.jg-place[data-open] .mh-seen');
  let x = await page.evaluate(() => [document.querySelector('.jg-place[data-open] .mh-seen').getAttribute('aria-pressed'), document.querySelector('.jg-place[data-open] .mh-bookmark').getAttribute('aria-pressed')].join());
  check('a stamped city marks none of its places as visited or saved', x === 'false,false', x);
  await page.locator('.jg-place[data-open] .mh-seen').click();
  await page.locator('.jg-place[data-open] .mh-seen[aria-pressed=true]').waitFor();
  await go('/passport', '.passport-grid .mh-ink-stamp');
  check('and a visited place stamps nothing', (await passport(page)).earned === 2);
  // All eleven, saved to a file and brought to a device that has none.
  for (const id of CITIES.filter((x) => !['W0002', 'W0008'].includes(x))) await press(page, go, id);
  await go('/settings', '.backup');
  const [d] = await Promise.all([page.waitForEvent('download'), page.locator('.backup-actions .btn').first().click()]);
  const copy = { name: 'copia.json', mimeType: 'application/json', buffer: readFileSync(await d.path()) };
  const other = await start();
  await other.go('/passport', '.passport-grid .mh-ink-stamp');
  check('another device begins with no stamp', (await passport(other.page)).earned === 0);
  await other.go('/settings', '.backup');
  await other.page.getByTestId('backup-input').setInputFiles(copy);
  await other.page.locator('.backup-preview .btn').first().click();
  await other.page.locator('.backup-preview').waitFor({ state: 'detached' });
  await other.go('/passport', '.passport-grid .mh-ink-stamp');
  await settle(other.page, () => document.querySelectorAll('.passport-grid [data-earned=true]').length > 0).catch(() => {});
  x = await passport(other.page);
  check('the copy brings the eleven, and the award that follows from them, without pressing any', x.earned === 11 && x.fresh === 0 && x.award === 'true', JSON.stringify(x));
  await other.ctx.close();
  check('kept: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ the icons are drawn by the app itself
await part('icons', async () => {
  const { page, go, errors, ctx } = await start();
  const asked = [];
  page.on('request', (r) => /icons?\/|\.svg(\?|$)/.test(r.url()) && !/favicon|icon-|apple|manifest|paifang\.svg\?import/.test(r.url()) && asked.push(r.url()));
  const bad = [];
  for (const path of ['/dictionary', '/journey', `/journey/W0002?poi=${HILL}`, words(HILL), '/passport', '/culture', '/song', '/pocket', '/offline']) {
    await go(path);
    await page.waitForTimeout(150);
    const x = await page.evaluate(() => {
      const out = [];
      for (const svg of document.querySelectorAll('.topbar svg, .mh-rail svg, main svg')) {
        if (!svg.checkVisibility() || svg.closest('.journey-map, .mh-voice-line, .stroke, .hanzi')) continue;
        const r = svg.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const control = svg.closest('button, a, summary');
        if (svg.getAttribute('aria-hidden') !== 'true' && !svg.getAttribute('aria-label') && !svg.querySelector('title')) out.push(`said: ${svg.outerHTML.slice(0, 90)}`);
        if (control && !(control.textContent.trim() || control.getAttribute('aria-label'))) out.push(`nameless: ${control.outerHTML.slice(0, 90)}`);
        const hard = [...svg.querySelectorAll('[stroke], [fill]')].map((e) => e.getAttribute('stroke') ?? e.getAttribute('fill')).filter((v) => /^#|^rgb/.test(v));
        if (hard.length) out.push(`painted: ${hard[0]}`);
      }
      return out;
    });
    if (x.length) bad.push(`${path}: ${[...new Set(x)].slice(0, 3).join(' ; ')}`);
  }
  check('every icon takes the colour of its text, is not read aloud, and its control has a name', !bad.length, bad.join(' | '));
  check('and none is asked of the network', !asked.length, asked.join(' '));
  const rail = await page.locator('.mh-rail a').evaluateAll((l) => l.map((a) => [a.getAttribute('aria-label'), a.querySelector('svg')?.childElementCount > 0, a.getBoundingClientRect().height >= 44].join('·')));
  check('the four destinations have their drawings and 44 px', rail.length === 4 && rail.every((x) => x.endsWith('true·true')), rail.join(' '));
  check('icons: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ every width and letter size, in four languages
const SCREENS = [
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
for (const lang of LANGS)
  await part(`sizes-${lang}`, async () => {
    const bad = [];
    for (const [w, h, letters] of SCREENS) {
      const s = await start({ w, h, lang });
      const tag = `${w}x${h}${letters ? ` ×${letters}` : ''}`;
      for (const [path, ready] of [
        [words(HILL), '.lexemes-told .lexeme'],
        [words('W0011-poi-06'), '.lexemes-told .lexeme'],
        [`/journey/W0002?poi=${HILL}`, '.jg-place[data-open] .mh-words'],
        ['/journey/W0008', '.jg-place'],
        ['/passport', '.passport-grid .mh-ink-stamp'],
        ['/journey', '.stops li'],
      ]) {
        await s.go(path, ready);
        if (letters) await s.page.evaluate((n) => (document.documentElement.style.fontSize = `${106.25 * n}%`), letters);
        const out = await s.page.evaluate(() => {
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
          for (const e of document.querySelectorAll('main :is(p, h1, h2, h3, h4, a, button, .jg-place-names > span)')) {
            const r = e.getBoundingClientRect();
            const size = parseFloat(getComputedStyle(e).fontSize);
            if (e.checkVisibility() && r.width > 2 && r.width < 3 * size && r.height > 5 * size && e.textContent.trim().length > 4) out.push(`column ${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}`);
          }
          // What a finger has to hit.
          for (const e of document.querySelectorAll('.mh-file :is(button, a), .mh-file-head .jg-pick, .mh-folders button, .jg-bar :is(button, a), .mh-actions button, .mh-words, .mh-seen, .jg-place-btn, .mh-rail a, .passport-grid a')) {
            const r = e.getBoundingClientRect();
            if (e.checkVisibility() && r.width && (r.width < 43.5 || r.height < 43.5)) out.push(`small ${name(e)} ${Math.round(r.width)}×${Math.round(r.height)}`);
          }
          return [...new Set(out)];
        });
        // The end of the page stands above the bar at the bottom.
        await toEnd(s.page);
        const under = await s.page.evaluate(() => {
          const rail = document.querySelector('.mh-rail').getBoundingClientRect();
          if (rail.height > innerHeight / 2) return [];
          return [...document.querySelectorAll('main :is(button, a, p)')]
            .filter((e) => e.checkVisibility() && !e.closest('.sr-only') && e.getBoundingClientRect().height)
            .slice(-3)
            .filter((e) => e.getBoundingClientRect().bottom > rail.top + 1)
            .map((e) => `covered ${e.className || e.tagName}`);
        });
        if (out.length || under.length) bad.push(`${tag} ${path}: ${[...out.slice(0, 4), ...under].join(', ')}`);
        if (!letters && [320, 390, 440].includes(w) && path === words(HILL)) {
          await s.page.evaluate(() => window.scrollTo(0, 0));
          await s.page.screenshot({ path: join(SHOTS, `learn-hill-${lang}-${w}.png`) });
        }
      }
      if (s.errors.length) bad.push(s.errors.join(' | '));
      await s.ctx.close();
    }
    check(`${lang}: six pages on ${SCREENS.length} screens, with letters at 100, 150 and 200% and the page at 200%: nothing sticks out, is cut, in a column, too small or covered`, !bad.length, bad.join(' | '));
  });

// ------------------------------------------------------------------ what rests on the bar at the bottom
await part('bar', async () => {
  const off = [];
  const held = new Set();
  for (const [w, h] of [[320, 568], [390, 844], [440, 956]]) {
    // 62 and 34 are what an iPhone 17 Pro Max keeps for itself, as far as Chrome can stand for it.
    for (const bottom of SAFARI ? [0] : [0, 34]) {
      const { ctx, page, go } = await start({ w, h });
      if (bottom) await (await ctx.newCDPSession(page)).send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 62, bottom, left: 0, right: 0 } });
      const tag = `${w} px, ${bottom} kept`;
      await go(words(HILL), '.mh-file-art');
      await settle(page, () => document.querySelector('.mh-file-art').naturalWidth > 0);
      await toEnd(page);
      const end = await page.evaluate(() => ({ rail: document.querySelector('.mh-rail').getBoundingClientRect().top, art: document.querySelector('.mh-file-art').getBoundingClientRect().bottom, vh: innerHeight, foot: document.querySelector('.mh-rail').getBoundingClientRect().bottom }));
      if (end.foot !== end.vh || end.art < end.rail || end.art > end.rail + 8) off.push(`${tag}: drawing ${JSON.stringify(end)}`);
      await go('/dictionary/review', '.px-main');
      await page.locator('.px-main').getByRole('button', { name: 'Começar' }).click();
      await page.locator('.px-session').waitFor();
      // Whatever kind of question comes first, it can be given up.
      if (!(await page.locator('.px-next .btn').count())) await page.getByRole('button', { name: 'Não sei, mostre' }).click();
      await page.locator('.px-next .btn').waitFor();
      const next = await page.evaluate(() => {
        const rail = document.querySelector('.mh-rail').getBoundingClientRect().top;
        const next = document.querySelector('.px-next');
        const at = next.getBoundingClientRect().bottom;
        const button = next.querySelector('.btn').getBoundingClientRect().bottom;
        // Held above the bar only while the page goes on below it.
        next.style.position = 'static';
        const held = next.getBoundingClientRect().bottom > at + 1;
        return { held, gap: rail - at, under: rail - button };
      });
      if (next.held) held.add(w);
      if (next.held && (next.gap > 0.5 || next.under < 8)) off.push(`${tag}: next ${JSON.stringify(next)}`);
      await ctx.close();
    }
  }
  check('the drawing of a place and the button of the practice end on the bar, with and without the margins of an iPhone', !off.length && held.has(320), off.join(' | ') || [...held].join());

  // The list of what can be downloaded comes after the page: its button must not push what is under it. Only a built
  // app has that list.
  const moved = [];
  const built = /json/.test((await fetch(`${BASE}/pwa/packs.json`)).headers.get('content-type') ?? '');
  for (const [w, h, lang] of !built ? [] : [[440, 956, 'pt-BR'], [320, 568, 'ru'], [390, 844, 'zh-CN'], [1366, 768, 'en']]) {
    const { ctx, page, go } = await start({ w, h, lang });
    let send;
    await page.route('**/pwa/packs.json', async (r) => (await new Promise((ok) => (send = ok)), r.continue()));
    for (const id of ['W0001', 'W0002', 'W0004']) {
      await go(`/journey/${id}`, '.jg-place');
      await page.locator('.jg-cover-foot').waitFor();
      const foot = () => page.evaluate(() => document.querySelector('.jg-cover-foot').getBoundingClientRect().height);
      const before = await foot();
      send();
      await page.locator('button.jg-pack').waitFor();
      if (Math.abs((await foot()) - before) > 0.5) moved.push(`${w} ${lang} ${id}: ${before} → ${await foot()}`);
    }
    await ctx.close();
  }
  if (built) check('nothing in a city moves when its download is offered', !moved.length, moved.join(' | '));
  {
    const { ctx, page, go } = await start();
    let send;
    await page.route(/PlaceFile/, async (r) => (await new Promise((ok) => (send = ok)), r.continue()));
    await go(words(HILL), '.page.dict .loading-line');
    const top = () => page.evaluate(() => document.querySelector('.page.dict').getBoundingClientRect().top);
    const before = await top();
    send();
    await page.locator('.mh-file').waitFor();
    check('and the page of the words stands where it began', (await top()) === before, `${before} → ${await top()}`);
    await ctx.close();
  }

  const peeks = [];
  for (const size of [{}, { w: 320, h: 568 }, { w: 1366, h: 768 }]) {
    const { ctx, page, go } = await start(size);
    for (const id of [HILL, 'W0008-poi-02', 'W0003-poi-09']) {
      await go(`/journey/${id.slice(0, 5)}?poi=${id}`, `.jg-place[data-poi="${id}"][data-open]`);
      await landed(page);
      const left = await page.evaluate((x) => {
        const all = [...document.querySelectorAll('.jg-place')];
        const before = all[all.findIndex((p) => p.dataset.poi === x) - 1];
        return before.querySelector('.jg-place-btn').firstElementChild.getBoundingClientRect().bottom - document.querySelector('.jg-bar').getBoundingClientRect().bottom;
      }, id);
      if (left > 0.5) peeks.push(`${size.w ?? 440} ${id}: ${left}`);
    }
    await ctx.close();
  }
  check('an opened place shows nothing of the one before it under the bar at the top', !peeks.length, peeks.join(' | '));
});

// ------------------------------------------------------------------ readers and rules
await part('axe', async () => {
  for (const [lang, w] of [
    ['pt-BR', 440],
    ['en', 390],
    ['ru', 390],
    ['zh-CN', 390],
    ['pt-BR', 1366],
  ]) {
    const s = await start({ w, h: 900, lang });
    const bad = [];
    for (const [path, ready] of [
      [words(HILL), '.lexemes-told .lexeme'],
      [words('W0001-poi-05'), '.lexemes-told .lexeme'],
      [`/journey/W0002?poi=${HILL}`, '.jg-place[data-open] .mh-words'],
      ['/passport', '.passport-grid .mh-ink-stamp'],
      ['/journey', '.stops li'],
    ]) {
      await s.go(path, ready);
      const { violations } = await new AxeBuilder({ page: s.page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
      for (const v of violations) {
        const at = v.nodes.map((n) => n.target.join(' '));
        // A button that went under the bar at the top is no target there, whichever button of the bar covers it.
        const left = v.id !== 'target-size' ? at : await s.page.evaluate((l) => { const bar = document.querySelector('.jg-bar')?.getBoundingClientRect().bottom ?? 0; return l.filter((x) => document.querySelector(x).getBoundingClientRect().bottom > bar); }, at);
        if (left.length) bad.push(`${path}: ${v.id} ${left.slice(0, 2).join(' ; ')}`);
      }
    }
    check(`${lang} ${w}: axe finds nothing on the words, an open place, the passport and the trip`, !bad.length, bad.join(' | '));
    await s.ctx.close();
  }
});
await part('keys', async () => {
  const s = await start({ w: 1366, h: 860 });
  const { page, go, errors } = s;
  await go(`/journey/W0002?poi=${HILL}`, '.jg-place[data-open] .mh-words');
  // The page puts the focus on the card it was asked for; the reader goes on from there.
  await settle(page, () => !!document.activeElement?.closest('.jg-place'));
  await page.locator('.mh-words').focus();
  await page.keyboard.press('Enter');
  await page.locator('.mh-file-back').waitFor();
  const seen = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const x = await page.evaluate(() => {
      const e = document.activeElement;
      const o = getComputedStyle(e);
      const inside = !!e.closest('.page');
      return { inside, name: (e.getAttribute('aria-label') || e.textContent || e.value || '').replace(/\s+/g, ' ').trim().slice(0, 40), ring: o.outlineStyle !== 'none' && parseFloat(o.outlineWidth) >= 2, tag: e.tagName, back: e.classList.contains('mh-file-back'), after: !!e.closest('.mh-file-more') };
    });
    if (x.inside) seen.push(x);
    if (x.back || x.after) break;
  }
  // Safari's Tab passes over every link; on a Mac, Option+Tab reaches them, and this engine has no such key here.
  check('with the keyboard: place, filters, mark, name, each word in its order, and the way back', seen.length === 1 + 4 + 1 + 1 + 7 + 1 && seen[0].tag === 'SELECT' && seen.at(-1)[SAFARI ? 'after' : 'back'], seen.map((x) => x.name).join(' > '));
  check('and the focus is always seen', seen.every((x) => x.ring), seen.filter((x) => !x.ring).map((x) => x.name).join(' | '));
  if (SAFARI) await page.locator('.mh-file-back').focus();
  await page.keyboard.press('Enter');
  await landed(page);
  check('Enter goes back to the link that was pressed', (await cardNow(page)).focus === 'mh-words', JSON.stringify(await cardNow(page)));
  check('keys: no page errors', !errors.length, errors.join(' | '));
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
  // Never opened before: the code of the page, the stamps and the letters came with the app itself.
  await go('/passport', '.passport-grid .mh-ink-stamp');
  await page.locator('.stamp-award').scrollIntoViewIfNeeded();
  const drawn = await page.waitForFunction(() => { const l = [...document.querySelectorAll('.mh-ink-stamp')]; return l.length === 12 && l.every((i) => i.complete && i.naturalWidth > 100); }).then(() => true, () => false);
  check('flight mode: the twelve stamps are drawn', drawn, JSON.stringify(await passport(page)));
  await go(words(HILL), '.lexemes-told .lexeme');
  check('flight mode: the words of the hill are there', (await told(page)).length === 7 && (await page.locator('.mh-file h2').innerText()) === '梅花山');
  const box = await page.evaluate(() => {
    const art = document.querySelector('.mh-file-art');
    return { art: !art || art.hidden || art.naturalWidth > 0, line: document.querySelectorAll('.mh-voice-line path').length };
  });
  check('flight mode: no empty frame where a drawing is not on the device', box.art, JSON.stringify(box));
  const faces = await page.evaluate(async () => (await Promise.all([document.fonts.load('700 40px "Noto Sans SC"', '梅花山入口出'), document.fonts.load('400 30px Marcellus', 'Fichário')])).map((l) => l.length + ':' + l.map((f) => f.status).join()));
  console.log('fonts', faces.join(' | '));
  await page.locator('.mh-voice').tap();
  await page.locator('.mh-voice[data-state=playing], .mh-voice[data-state=offline]').waitFor();
  const kept = await page.locator('.mh-voice').getAttribute('data-state');
  check('flight mode: the name sounds if its recording is on the device, and otherwise the page says so', kept === 'playing' || (await page.locator('[role=alert].act-error').count()) === 1, kept);
  await page.locator('.mh-file-back').click();
  await page.locator(`.jg-place[data-poi="${HILL}"][data-open]`).waitFor();
  check('flight mode: and the card of the hill', where(page) === `/journey/W0002?poi=${HILL}`, where(page));
  await press(page, go, 'W0002');
  await go('/passport', '.passport-grid .mh-ink-stamp[data-earned=true]');
  check('flight mode: a city is stamped', (await passport(page)).earned === 1);
  // With the pack of the city on the device, the page of a place's words has its whole voice.
  await ctx.setOffline(false);
  await go('/journey/W0002', 'button.jg-pack');
  await page.locator('button.jg-pack').click();
  await page.locator('.jg-pack[data-on]').waitFor({ timeout: 60000 });
  await ctx.setOffline(true);
  const quiet = [];
  let heard = 0;
  for (const id of [HILL, 'W0002-poi-01']) {
    await go(words(id), '.lexemes-told .lexeme');
    for (const button of [page.locator('.mh-voice'), ...(await page.locator('.lexemes-told .audio-btn').all())]) {
      await button.click();
      const sounds = await page.waitForFunction((b) => b.dataset.state === 'playing', await button.elementHandle(), { timeout: 5000 }).then(() => true, () => false);
      if (sounds) heard++;
      else quiet.push(`${id} ${await button.innerText()}`);
    }
  }
  check('flight mode: with the pack of the city, the name and every word of its places sound', !quiet.length && heard > 10, `${heard} heard, quiet: ${quiet.join(' | ')}`);
  // Opened again on a small phone, the city keeps the room of what its button will say.
  await page.setViewportSize({ width: 320, height: 693 });
  await page.addInitScript(() => {
    window.__foot = new Set();
    const look = () => {
      const foot = document.querySelector('.jg-cover-foot');
      if (foot && document.fonts.status === 'loaded') window.__foot.add(foot.getBoundingClientRect().height);
      requestAnimationFrame(look);
    };
    look();
  });
  await go('/journey/W0002', '.jg-pack[data-on]');
  await page.waitForTimeout(300);
  const feet = await page.evaluate(() => [...window.__foot]);
  check('a city that is on the device opens with the room of its button', feet.length === 1, feet.join(' → '));
  check('nothing was asked of another site', !away.length, away.join(' '));
  check('offline: no page errors', !errors.length, errors.join(' | '));
  await ctx.close();
});

await browser.close();
const failed = results.filter((r) => !r.ok);
if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ total: results.length, results }, null, 1));
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
