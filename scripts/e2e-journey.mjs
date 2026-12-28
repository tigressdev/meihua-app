// The journey guide in a real Chrome: the 61 places, the calendar, the hotels, the way back to a point, use without a
// network, and what must never leave the device. The trip is invented (src/journeyGuide/test/trip.json, in 2031).
// Run through scripts/e2e-all.mjs (suite "journey").   E2E_ONLY=places-1,calendar   E2E_JSON=<file>   SHOTS=<folder>
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { openPage } from './lib/pages.mjs';
import { knowsXiaomei } from './lib/visitor.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const SHOTS = process.env.SHOTS ?? join(root, 'e2e-shots');
mkdirSync(SHOTS, { recursive: true });
const only = (process.env.E2E_ONLY ?? 'places-1,places-2,places-3,routes,files,calendar,days,hotels,return,gestures,sizes-phone,sizes-small,sizes-wide,letters,languages,axe,privacy,offline,upgrade,rollback,photos-1,photos-2,photos-gate,viewer,photos-offline').split(',');
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 900) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${String(detail).slice(0, 900)}`}`);
};
const json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const GUIDE = json('src/journeyGuide/data/guide.json');
const TRIP = json('src/journeyGuide/test/trip.json');
const PLACES = GUIDE.cities.flatMap((c) => c.places);
const placeOf = (id) => PLACES.find((p) => p.id === id);
/** The reference each name is played by: the word of the dictionary that is exactly it, or a clip of its own. */
const WORD_CLIPS = { 'W0001-poi-06': 'W0057', 'W0002-poi-03': 'W0059', 'W0002-poi-07': 'W0061', 'W0003-poi-01': 'W0071', 'W0003-poi-02': 'W0078', 'W0003-poi-08': 'W0073' };
/** Names nobody has listened to yet, with more than one possible reading. Their cards say that there is no audio. */
const UNHEARD = ['W0001-poi-04', 'W0001-poi-05', 'W0003-poi-06', 'W0003-poi-13', 'W0003-poi-14', 'W0008-poi-05', 'W0010-poi-02', 'W0011-poi-06', 'W0011-poi-07'];
const RECORDED = Object.fromEntries(PLACES.filter((p) => !UNHEARD.includes(p.id)).map((p) => [p.id, WORD_CLIPS[p.id] ?? `poi:${p.id}`]));
/** The same trip with every hotel checked, for the days that are about something else. */
const SETTLED = { ...TRIP, stays: TRIP.stays.map((s) => ({ ...s, address: s.address ?? '示例大道8号', status: 'confirmed' })) };
/** Everything in the invented trip that would be personal in a real one. */
const PERSONAL = TRIP.stays.flatMap((s) => [s.title, s.zh, s.address]).filter(Boolean).concat(TRIP.days.map((d) => d.note).filter(Boolean));

const browser = await chromium.launch({ executablePath: chrome, args: ['--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
/** A new visitor. `at` sets the clock, which then runs on; `lang` is the language of the interface. */
const start = async ({ w = 390, h = 844, lang = 'pt-BR', at = null, base = BASE, from = browser, ...extra } = {}) => {
  const phone = Math.min(w, h) < 600;
  const ctx = await knowsXiaomei(await from.newContext({ serviceWorkers: 'block', viewport: { width: w, height: h }, locale: 'pt-BR', reducedMotion: 'reduce', isMobile: phone, hasTouch: phone, ...extra }));
  await ctx.addInitScript((l) => localStorage.getItem('meihua.locale.v1') ?? localStorage.setItem('meihua.locale.v1', JSON.stringify({ locale: l, zhHelp: 'pt-BR' })), lang);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  if (at) await page.clock.install({ time: new Date(at) });
  const go = async (path) => {
    await openPage(page, base + path);
    await page.locator('main :is(h1, [role=alert])').first().waitFor();
  };
  return { ctx, page, errors, go, base };
};
const part = async (name, run) => {
  if (!only.includes(name)) return;
  try {
    await run();
  } catch (e) {
    check(`${name} runs to the end`, false, e.stack ?? e);
  }
};
const asFile = (x, name = 'viagem.json') => ({ name, mimeType: 'application/json', buffer: Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)) });
/** Reads a trip in through the page, the way she does. */
const bring = async (s, trip = TRIP) => {
  await s.go('/journey/plan');
  await s.page.getByTestId('trip-input').setInputFiles(asFile(trip));
  await s.page.locator('.jg-preview .btn-primary').click();
  await s.page.locator('.jg-cal-day').first().waitFor();
};
/** The three stores of the trip, as they are on the disk. */
const kept = (page) =>
  page.evaluate(async () => {
    const db = await new Promise((ok, no) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const all = (n) => new Promise((ok) => { const r = db.transaction(n).objectStore(n).getAll(); r.onsuccess = () => ok(r.result); });
    const [plans, visits, pins, favorites] = [await all('journeyPlans'), await all('journeyVisits'), await all('journeyPins'), await all('favorites')];
    db.close();
    return { plan: plans[0] ?? null, plans: plans.length, visits: visits.map((v) => v.poiId), pins, favorites: favorites.map((f) => f.id) };
  });
const idsOn = (k, date) => k.plan.days.find((d) => d.date === date)?.ids.join() ?? 'no such day';
/** Waits for the disk: a change is shown only after it was written, but the page may still be drawing it. */
const until = async (page, test, ms = 4000) => {
  let k = await kept(page);
  for (let t = 0; t < ms && !test(k); t += 100) {
    await page.waitForTimeout(100);
    k = await kept(page);
  }
  return k;
};
const text = (l) => l.innerText().then((x) => x.replace(/\s+/g, ' ').trim());
/** What can be seen of a card to show: without the copy for screen readers, and in one line. */
const plain = (l) => l.evaluate((el) => { const c = el.cloneNode(true); c.querySelectorAll('.sr-only').forEach((x) => x.remove()); return c.textContent.replace(/\s/g, ''); });
const said = (page) => page.locator('.toast').last();
/** What a sign without words says to whoever cannot see it. */
const nameOf = (l) => l.getAttribute('aria-label');
const card = (page, id) => page.locator(`.jg-place[data-poi="${id}"]`);
const openCard = async (page, id) => {
  if (!(await card(page, id).getAttribute('data-open'))) await card(page, id).locator('.jg-place-btn').click();
  await page.locator(`.jg-place[data-poi="${id}"][data-open]`).waitFor();
};
const dialogs = (page) => page.locator('dialog[open]');
const clean = (errors) => errors.filter((e) => !/Failed to load resource|ERR_|net::/.test(e));
const saveOf = async (page, press) => {
  const [d] = await Promise.all([page.waitForEvent('download'), press()]);
  return { name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') };
};

// ------------------------------------------------------------------ the 61 places, one by one
for (const [name, cities] of [['places-1', GUIDE.cities.slice(0, 4)], ['places-2', GUIDE.cities.slice(4, 10)], ['places-3', GUIDE.cities.slice(10)]]) {
  await part(name, async () => {
    const clips = json('public/content/audio-index.json').clips.filter(([, , voice]) => voice === 0);
    const s = await start();
    const { page } = s;
    const asked = [];
    page.on('request', (r) => /\.mp3$/.test(new URL(r.url()).pathname) && asked.push(r.url()));
    for (const city of cities) {
      const id = city.cityId;
      await s.go(`/journey/${id}`);
      await page.locator('.jg-place').first().waitFor();
      const listed = await page.locator('.jg-place').evaluateAll((l) => l.map((x) => x.dataset.poi));
      check(`${id}: every place of the guide, in the order of the guide`, listed.join() === city.places.map((p) => p.id).join(), listed.join());
      const steps = await page.evaluate(() => history.length);
      const wrong = { card: [], sound: [], show: [], map: [], sources: [] };
      for (const p of city.places) {
        const c = card(page, p.id);
        const title = c.locator('.jg-place-btn');
        await openCard(page, p.id);
        const got = await c.evaluate((el) => ({
          zh: el.querySelector('.jg-place-zh').textContent,
          pt: el.querySelector('.jg-place-pt').textContent,
          text: el.querySelector('.jg-place-in').textContent,
          sources: [...el.querySelectorAll('.jg-sources a')].map((a) => a.href),
          safe: [...el.querySelectorAll('.jg-sources a')].every((a) => a.target === '_blank' && a.rel.includes('noopener')),
          open: document.querySelectorAll('.jg-place[data-open]').length,
          query: new URLSearchParams(location.search).get('poi'),
          steps: history.length,
        }));
        if (got.zh !== p.name['zh-CN'] || got.pt !== p.name['pt-BR']) wrong.card.push(`${p.id} is called ${got.zh} / ${got.pt}`);
        for (const k of ['visitNotePt', 'planningTipPt', 'contextPt']) if (!got.text.includes(p[k])) wrong.card.push(`${p.id} without ${k}`);
        if (got.open !== 1 || got.query !== p.id || got.steps !== steps) wrong.card.push(`${p.id}: ${got.open} open, poi=${got.query}, history ${steps}→${got.steps}`);
        if (!got.safe || got.sources.join() !== [...new Set(p.sourceUrls)].map((u) => new URL(u).href).join()) wrong.sources.push(`${p.id}: ${got.sources.join(' ')}`);

        const listen = c.locator('.acts .audio-btn');
        if ((await listen.count()) !== (RECORDED[p.id] ? 1 : 0)) wrong.sound.push(`${p.id} has ${await listen.count()} sound buttons`);
        else if (RECORDED[p.id]) {
          asked.length = 0;
          await listen.click();
          await c.locator('.acts .audio-btn[data-state=playing]').waitFor({ timeout: 15000 }).catch(() => wrong.sound.push(`${p.id} does not play`));
          const own = clips.find(([, , , refs]) => refs.includes(RECORDED[p.id]))[0];
          if (!asked.some((u) => decodeURIComponent(u).includes(own))) wrong.sound.push(`${p.id} played ${asked.join(' ')}, not ${own}`);
        }

        const show = c.locator('.acts .act').first();
        await show.click();
        const shown = await plain(page.locator('.jg-driver .showcard-main'));
        if (shown !== p.name['zh-CN'].replace(/\s/g, '')) wrong.show.push(`${p.id} shows ${shown}`);
        await page.keyboard.press('Escape');
        await dialogs(page).waitFor({ state: 'detached' });
        if (!(await show.evaluate((b) => b === document.activeElement))) wrong.show.push(`${p.id}: the focus did not come back`);

        await c.locator('.acts .act').last().click();
        const ways = await page.locator('.sheet .jg-ways a').evaluateAll((l) => l.map((a) => ({ href: a.href, target: a.target, rel: a.rel, policy: a.referrerPolicy })));
        const [amap, apple] = ways.map((w) => new URL(w.href));
        const good =
          ways.length === 2 &&
          ways.every((w) => w.target === '_blank' && w.rel.includes('noreferrer') && w.policy === 'no-referrer') &&
          amap.origin === 'https://uri.amap.com' && amap.pathname === '/search' && amap.searchParams.get('keyword') === p.name['zh-CN'] && amap.searchParams.get('city') === city.searchArea &&
          [...amap.searchParams.keys()].sort().join() === 'callnative,city,keyword' &&
          apple.origin === 'https://maps.apple.com' && apple.searchParams.get('q') === p.queryZh && [...apple.searchParams.keys()].join() === 'q';
        if (!good) wrong.map.push(`${p.id}: ${ways.map((w) => decodeURIComponent(w.href)).join(' ')}`);
        await page.keyboard.press('Escape');
        await dialogs(page).waitFor({ state: 'detached' });
        await title.click();
        await page.waitForFunction(() => !document.querySelector('.jg-place[data-open]'));
      }
      check(`${id}: names, notes and address of ${city.places.length} cards; one open at a time`, !wrong.card.length, wrong.card.join(' | '));
      check(`${id}: a sound only where the exact name was recorded`, !wrong.sound.length, wrong.sound.join(' | '));
      check(`${id}: Mostrar shows the Chinese name alone and gives the focus back`, !wrong.show.length, wrong.show.join(' | '));
      check(`${id}: the maps get the name and the city in words, never a position`, !wrong.map.length, wrong.map.join(' | '));
      check(`${id}: the sources are the ones of the guide`, !wrong.sources.length, wrong.sources.join(' | '));

      const moods = [];
      for (const [i, m] of GUIDE.moods.entries()) {
        // All, Saved, then the moods of the guide.
        await page.locator('.jg-moods button').nth(i + 2).click();
        const want = city.places.filter((p) => p.moods.includes(m.id)).map((p) => p.id);
        const now = await page.evaluate(() => ({ ids: [...document.querySelectorAll('.jg-place')].map((x) => x.dataset.poi), said: document.querySelector('.jg-count [role=status]').textContent, on: document.querySelectorAll('.jg-moods [aria-pressed=true]').length }));
        if (now.ids.join() !== want.join() || now.said !== `${want.length} de ${city.places.length} lugares` || now.on !== 1) moods.push(`${m.id}: ${now.ids.join()} "${now.said}" ${now.on}`);
      }
      await page.locator('.jg-count .link-btn').click();
      if ((await page.locator('.jg-place').count()) !== city.places.length) moods.push('Mostrar tudo does not clear');
      check(`${id}: seven filters, each with its count, and the way out of them`, !moods.length, moods.join(' | '));
    }
    check(`${name}: no page errors`, !clean(s.errors).length, s.errors.join(' | '));
    await s.ctx.close();
  });
}

// ------------------------------------------------------------------ addresses, and coming back
await part('routes', async () => {
  const s = await start();
  const { page } = s;
  await s.go('/journey');
  check('the itinerary keeps its map and its eleven stops', (await page.locator('.journey-map svg').count()) === 1 && (await page.locator('.stops > li').count()) === 11);
  check('the itinerary leads to the calendar and to getting ready', (await page.locator('.jg-rows a').evaluateAll((l) => l.map((a) => a.getAttribute('href')).join())) === '/journey/plan,/journey/prepare');
  check('without a plan the next stop is the first one without a stamp', (await page.locator('.dest h2').innerText()).includes('北京'));
  await page.evaluate(() => localStorage.setItem('meihua.here', 'W0009'));
  await page.reload();
  await page.locator('.dest h2').waitFor();
  check('"Estou em" decides the next stop', (await page.locator('.dest h2').innerText()).includes('广州'), await page.locator('.dest').innerText());
  await page.locator('.stops a[href="/journey/W0003"]').click();
  await page.locator('.jg-place').first().waitFor();
  await openCard(page, 'W0003-poi-05');
  await page.goBack();
  await page.locator('.stops').waitFor();
  check('one step back from an open card is the itinerary', new URL(page.url()).pathname === '/journey');

  for (const id of ['W0003-poi-09', 'W0004-poi-06', 'W0011-poi-08']) {
    await s.go(`/journey/${id.slice(0, 5)}?poi=${id}`);
    await page.locator(`.jg-place[data-poi="${id}"][data-open]`).waitFor();
    await page.waitForFunction((x) => document.activeElement?.closest('.jg-place')?.dataset.poi === x, id).catch(() => {});
    const at = await card(page, id).evaluate((el) => ({ top: el.getBoundingClientRect().top, bar: document.querySelector('.jg-bar').getBoundingClientRect().bottom, focus: el.contains(document.activeElement) }));
    check(`a link to ${id} opens it, in sight and with the focus`, at.focus && at.top >= at.bar - 1 && at.top < 500, JSON.stringify(at));
  }
  await page.reload();
  await page.locator('.jg-place[data-poi="W0011-poi-08"][data-open]').waitFor();
  check('a reload finds the same card open', true);
  await card(page, 'W0011-poi-08').locator('.jg-place-close').click();
  await page.waitForFunction(() => !location.search);
  check('closing it cleans the address and gives the focus to its title', await card(page, 'W0011-poi-08').locator('.jg-place-btn').evaluate((b) => b === document.activeElement));

  await s.go('/journey/W0003?poi=W0004-poi-01');
  const lost = page.locator('.jg-lost');
  await lost.waitFor();
  check('a place of another city says where it is', (await lost.innerText()).includes('Zhangjiajie'));
  await lost.locator('a').click();
  await page.locator('.jg-place[data-poi="W0004-poi-01"][data-open]').waitFor();
  check('and leads there', new URL(page.url()).pathname === '/journey/W0004');
  await s.go('/journey/W0003?poi=nada');
  check('an unknown place is said, and the city stays', (await lost.innerText()).length > 10 && (await page.locator('.jg-place').count()) === 15);
  await lost.locator('button').click();
  await page.waitForFunction(() => !location.search);
  check('and it can be dismissed', (await lost.count()) === 0);
  await s.go('/journey/W9999');
  check('an unknown city is said, with the way back', (await page.locator('main [role=alert]').count()) === 1 && (await page.locator('main .page a[href="/journey"]').count()) === 1);

  await s.go('/journey/W0003');
  await page.locator('.jg-bar select').selectOption('W0007');
  await page.waitForURL('**/journey/W0007');
  await page.locator('main h1', { hasText: '桂林' }).waitFor();
  await page.locator('.jg-place[data-poi="W0007-poi-01"]').waitFor();
  check('the city can be changed from the bar', (await page.locator('.jg-place').count()) === 2 && (await plain(page.locator('main h1'))).includes('桂林'));
  for (const [path, sel] of [['/journey/plan', '.jg-start'], ['/journey/prepare', '.jg-checks > li'], ['/passport', '.passport-grid li'], ['/travel?city=W0003', 'main h1'], ['/dictionary', '.results li']]) {
    await s.go(path);
    check(`${path} opens from its address`, await page.locator(sel).first().waitFor().then(() => true, () => false));
  }
  await s.go('/journey/W0005');
  check('a city leads to its stamp book and to travel mode', (await page.locator('.jg-city a[href="/passport"]').count()) === 1 && (await page.locator('.jg-city a[href="/travel?city=W0005"]').count()) === 1);

  // A favourite of a place, from the card to the pocket and back.
  await s.go('/journey/W0003?poi=W0003-poi-13');
  const mark = card(page, 'W0003-poi-13').locator('.mh-bookmark');
  await mark.click();
  await page.locator('.jg-place[data-poi="W0003-poi-13"] .mh-bookmark[aria-pressed=true]').waitFor();
  await until(page, (k) => k.favorites.length === 1);
  await s.go('/pocket');
  const row = page.locator('.fav-row', { hasText: '上海中心大厦' });
  await row.waitFor();
  await row.locator('a').first().click();
  await page.locator('.jg-place[data-poi="W0003-poi-13"][data-open]').waitFor();
  check('a saved place is in the pocket by its own name and opens its card', new URL(page.url()).search === '?poi=W0003-poi-13', page.url());
  check('routes: no page errors', !clean(s.errors).length, s.errors.join(' | '));
  await s.ctx.close();
});

// ------------------------------------------------------------------ files that come in and go out
await part('files', async () => {
  const s = await start();
  const { page } = s;
  await s.go('/journey/plan');
  await page.locator('.jg-start').first().waitFor();
  const day = (i, more) => ({ ...TRIP, days: TRIP.days.map((d, n) => (n === i ? { ...d, ...more } : d)) });
  const stay = (i, more) => ({ ...TRIP, stays: TRIP.stays.map((x, n) => (n === i ? { ...x, ...more } : x)) });
  const bad = [
    ['cut short', JSON.stringify(TRIP).slice(0, 300), 'não pode ser lido'],
    ['of something else', { hello: 1 }, 'não é um plano'],
    ['of another schema', { ...TRIP, schema: 'meihua.trip/9' }, 'não é um plano'],
    ['in another time zone', { ...TRIP, timeZone: 'America/Sao_Paulo' }, 'horário da China'],
    ['without days', { ...TRIP, days: [] }, 'não tem dias'],
    ['with a day that does not exist', day(1, { date: '2031-02-30' }), 'data errada'],
    ['with a day twice', day(1, { date: '2031-05-02' }), 'data errada'],
    ['with days out of order', { ...TRIP, days: [...TRIP.days].reverse() }, 'data errada'],
    ['with a place the guide does not have', day(2, { ids: ['W0003-poi-99'] }), 'lugar que este guia não tem'],
    ['with a place twice on a day', day(2, { ids: ['W0003-poi-01', 'W0003-poi-01'] }), 'duas vezes'],
    ['with a note that is too long', day(2, { note: 'x'.repeat(501) }), 'nota é longa'],
    ['with a stay that ends before it begins', stay(0, { end: '2031-05-01' }), 'hospedagem tem'],
    ['with a stay in an unknown state', stay(0, { status: 'booked' }), 'hospedagem tem'],
    ['with a stay in an unknown city', stay(0, { cityId: 'W0999' }), 'hospedagem tem'],
    ['that is too big', { ...TRIP, more: 'x'.repeat(300_000) }, 'grande demais'],
    ['from a newer version', { format: 'meihua-private', version: 9, trip: null, visits: [], pins: [] }, 'versão mais nova'],
    ['with damaged points', { format: 'meihua-private', version: 1, trip: TRIP, visits: [], pins: [{ id: 'city:W0003', lat: 31, lon: 121, crs: 'GCJ02', accuracy: 10, label: 'x', at: 1 }] }, 'danificados'],
  ];
  const wrong = [];
  for (const [name, file, want] of bad) {
    await page.getByTestId('trip-input').setInputFiles(asFile(file));
    const alert = page.locator('.jg-import [role=alert]');
    const got = await alert.filter({ hasText: want }).waitFor({ timeout: 4000 }).then(() => text(alert), async () => `nothing like "${want}": ${await alert.innerText().catch(() => 'no message')}`);
    if (!got.includes(want) || (await page.locator('.jg-preview').count())) wrong.push(`${name}: ${got}`);
    if (got.includes('hospedagem') && /Exemplo|示例/.test(got)) wrong.push(`${name}: repeats what is in the file`);
  }
  check(`${bad.length} broken files are refused, each with its reason`, !wrong.length, wrong.join(' | '));
  const none = await kept(page);
  check('and none of them left anything behind', !none.plan && !none.visits.length && !none.pins.length, JSON.stringify(none));

  // What is not on the list does not come in.
  const loaded = { ...TRIP, owner: 'SEGREDO-DONO', days: TRIP.days.map((d, i) => (i ? d : { ...d, extra: 'SEGREDO-DIA' })), stays: TRIP.stays.map((x, i) => (i ? x : { ...x, bookingCode: 'SEGREDO-RESERVA', phone: 'SEGREDO-FONE' })) };
  await page.getByTestId('trip-input').setInputFiles(asFile(loaded));
  const preview = page.locator('.jg-preview');
  await preview.waitFor();
  const shown = await text(preview);
  const visits = TRIP.days.reduce((n, d) => n + d.ids.length, 0);
  check('a good file is shown before anything is kept', shown.includes('10 dias, de 2 de maio de 2031 a 11 de maio de 2031') && shown.includes(`${visits} visitas planejadas`) && shown.includes('3 hospedagens') && !(await kept(page)).plan, shown);
  check('the preview says what will still need a look', ['Conferir a hospedagem com a reserva', 'Falta o endereço', 'Escolher'].every((x) => shown.includes(x)) || (await preview.locator('ul').nth(1).locator('li').count()) >= 3, shown);
  await preview.locator('.btn-quiet').click();
  check('Cancelar leaves no trace', (await preview.count()) === 0 && !(await kept(page)).plan);
  await page.getByTestId('trip-input').setInputFiles(asFile(loaded));
  await preview.locator('.btn-primary').click();
  await page.locator('.jg-cal-day').first().waitFor();
  const first = await kept(page);
  check('accepted, the whole trip is kept', first.plans === 1 && first.plan.days.length === 10 && first.plan.stays.length === 3 && first.plan.stays[1].address === '示例街22号');
  check('fields the app does not know are left out', !JSON.stringify(first).includes('SEGREDO'), JSON.stringify(first.plan.stays[0]));

  // Something of each kind, so that the copy has something to carry.
  await s.go('/journey/W0008');
  await openCard(page, 'W0008-poi-01');
  await card(page, 'W0008-poi-01').locator('.mh-seen').click();
  await card(page, 'W0008-poi-01').locator('.mh-bookmark').click();
  await page.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); });
    const tx = db.transaction('journeyPins', 'readwrite');
    tx.objectStore('journeyPins').put({ id: 'stay:W0008.2031-05-05', lat: 24.77, lon: 110.49, crs: 'WGS84', accuracy: 12, verification: 'user-pin', label: 'Pousada Exemplo Rio', at: 1_900_000_000_000 });
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  });
  await until(page, (k) => k.visits.length === 1 && k.favorites.length === 1);

  // The general backup knows nothing of the trip.
  await s.go('/settings');
  const general = await saveOf(page, () => page.locator('.backup-actions button').first().click());
  const told = [...PERSONAL, 'journeyPlans', 'journeyVisits', 'journeyPins', '2031-05'].filter((x) => general.text.includes(x));
  check('the general backup carries no calendar, hotel, visit or point', JSON.parse(general.text).format === 'meihua-backup' && !told.length, told.join(', '));
  check('it does carry the favourite, and the page says where the trip is copied', general.text.includes('poi:W0008-poi-01') && (await page.locator('.backup a[href="/journey/plan#private"]').count()) === 1);

  // The private copy: asked for, said to be private, complete.
  await s.go('/journey/plan');
  await page.locator('.jg-copies').waitFor();
  await page.locator('.jg-copies > .jg-ways > button').first().click();
  const warn = page.locator('.jg-copies .jg-ask');
  check('the private copy says first that it holds the hotels', /hot[eé]is|hospedagens|endereços/i.test(await warn.innerText()), await warn.innerText());
  const copy = await saveOf(page, () => warn.locator('.btn-primary').click());
  const data = JSON.parse(copy.text);
  check('the private copy is a complete file with a name that says so', /^private-meihua-\d{4}-\d\d-\d\d\.json$/.test(copy.name) && data.format === 'meihua-private' && data.trip.stays.length === 3 && data.visits.length === 1 && data.pins.length === 1, copy.name);

  // Everything erased, then back from the copy.
  const erase = page.locator('.jg-copies > .btn-quiet').last();
  await erase.click();
  await page.locator('.jg-copies > .jg-ask .btn').first().click();
  await page.locator('.jg-start').first().waitFor();
  const gone = await kept(page);
  check('erasing the trip takes calendar, hotels, visits and points; the favourite stays', !gone.plan && !gone.visits.length && !gone.pins.length && gone.favorites.join() === 'poi:W0008-poi-01', JSON.stringify(gone));
  await page.getByTestId('trip-input').setInputFiles(asFile(copy.text, copy.name));
  await preview.waitFor();
  check('the copy says what it holds', /1 lugares? já visitados?/.test(await text(preview)) && /1 pontos? de retorno/.test(await text(preview)), await text(preview));
  await preview.locator('.btn-primary').click();
  await page.locator('.jg-cal-day').first().waitFor();
  const back = await kept(page);
  check('and brings all of it back', back.plan.days.length === 10 && back.plan.stays.length === 3 && back.visits.join() === 'W0008-poi-01' && back.pins.length === 1);

  // A disk that fails half way: nothing changes.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...a) {
      if (this.name === 'journeyPins') throw new DOMException('full', 'QuotaExceededError');
      return put.apply(this, a);
    };
  });
  await page.locator('.jg-copies .jg-more > summary').click();
  await page.getByTestId('trip-input').setInputFiles(asFile({ ...data, trip: { ...data.trip, days: data.trip.days.slice(0, 2) }, visits: [{ poiId: 'W0003-poi-01', at: 5 }] }));
  await preview.waitFor();
  check('a second file says what it replaces', (await text(preview)).includes('Substitui o calendário de agora (10 dias, 3 hospedagens)'), await text(preview));
  await preview.locator('.btn-primary').click();
  await said(page).filter({ hasText: 'Nada mudou' }).waitFor();
  const same = await kept(page);
  check('a write that fails half way changes nothing at all', JSON.stringify(same) === JSON.stringify(back), JSON.stringify(same).slice(0, 300));
  check('files: no page errors', !clean(s.errors).length, s.errors.join(' | '));
  await s.ctx.close();
});

// ------------------------------------------------------------------ changing the calendar
await part('calendar', async () => {
  const s = await start({ at: '2031-05-01T02:00:00Z' });
  const { page } = s;
  await bring(s);
  const whole = await kept(page);
  const row = (date) => page.locator(`#dia-${date}`);
  const openDay = async (date) => {
    if ((await row(date).locator('h3 button').getAttribute('aria-expanded')) !== 'true') await row(date).locator('h3 button').click();
    await row(date).locator('.jg-cal-body').waitFor();
  };
  const menu = async (date, id, word) => {
    const visit = row(date).locator('.jg-visit', { has: page.locator(`a[href$="poi=${id}"]`) });
    await visit.locator('.item-menu-wrap > button').click();
    await visit.locator('.item-menu').getByRole('button', { name: word, exact: true }).click();
  };
  const undo = async () => {
    await page.locator('.toast .toast-action').last().click();
    const k = await until(page, (x) => JSON.stringify(x.plan.days) === JSON.stringify(whole.plan.days));
    return JSON.stringify(k.plan.days) === JSON.stringify(whole.plan.days);
  };
  const once = (k) => {
    const all = k.plan.days.flatMap((d) => d.ids);
    return new Set(all).size === all.length;
  };
  const group = 'W0004-poi-02,W0004-poi-04,W0004-poi-05,W0004-poi-06';

  // A place moves with its steps, and only once.
  await openDay('2031-05-03');
  check('a place and its steps are one visit of the day', (await row('2031-05-03').locator('.jg-visits > li').count()) === 1 && (await row('2031-05-03').locator('.jg-visit-steps > li').count()) === 3);
  await menu('2031-05-03', 'W0004-poi-04', 'Mudar de dia');
  const sheet = page.locator('dialog.sheet[open]');
  await sheet.waitFor();
  check('moving a step says what goes along', (await sheet.innerText()).includes('Vão junto') && (await sheet.innerText()).includes('Montanha Tianzi'), await sheet.innerText());
  await sheet.locator('.jg-daylist button', { hasText: /4 de mai/ }).click();
  let k = await until(page, (x) => idsOn(x, '2031-05-04') === group);
  check('the whole group moves, once', idsOn(k, '2031-05-04') === group && idsOn(k, '2031-05-03') === '' && once(k) && !k.plan.days[2].review, JSON.stringify(k.plan.days));
  check('and it can be undone', await undo());

  // A day of changing hotels asks to be looked at again.
  await openDay('2031-05-03');
  await menu('2031-05-03', 'W0004-poi-02', 'Mudar de dia');
  await sheet.locator('.jg-daylist button', { hasText: /5 de mai/ }).click();
  check('a day of travel is said before the move', (await sheet.innerText()).includes('muda de hotel'), await sheet.innerText());
  await sheet.locator('.btn-primary').click();
  k = await until(page, (x) => x.plan.days[3].review === true);
  check('and stays marked until she has looked', k.plan.days[3].review === true && k.plan.days[3].ids.length === 7 && once(k));
  await openDay('2031-05-05');
  await row('2031-05-05').locator('.jg-ask button', { hasText: 'Já conferi' }).click();
  k = await until(page, (x) => !x.plan.days[3].review);
  check('Já conferi settles it', !k.plan.days[3].review && k.plan.days[3].ids.length === 7);
  await page.evaluate(async (plan) => {
    const db = await new Promise((ok) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); });
    const tx = db.transaction('journeyPlans', 'readwrite');
    tx.objectStore('journeyPlans').put(plan);
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  }, whole.plan);
  await s.go('/journey/plan');
  await page.locator('.jg-cal-day').first().waitFor();

  // A busy day offers to let the optional visits go; it never does it by itself.
  await openDay('2031-05-07');
  await menu('2031-05-07', 'W0003-poi-01', 'Mudar de dia');
  await sheet.locator('.jg-daylist button', { hasText: /9 de mai/ }).click();
  const offer = await sheet.innerText();
  check('a day with optional visits offers to take them off, by name', offer.includes('Quer tirá-los') && offer.includes('Passeio à margem de Pudong') && offer.includes('Balsa urbana pelo Huangpu'), offer);
  await sheet.getByRole('button', { name: 'Pôr e tirar os opcionais' }).click();
  k = await until(page, (x) => idsOn(x, '2031-05-09') === 'W0003-poi-01');
  check('and does so only when asked', idsOn(k, '2031-05-09') === 'W0003-poi-01' && idsOn(k, '2031-05-07') === 'W0003-poi-02,W0003-poi-03' && k.plan.days[7].note === 'Sem compromisso marcado', JSON.stringify(k.plan.days[7]));
  check('undone in one step as well', await undo());

  // One side of a choice.
  await openDay('2031-05-05');
  const raft = row('2031-05-05').locator('.jg-choice');
  check('two ways to spend the same hours count as one visit', (await raft.locator('.jg-options > li').count()) === 2 && (await row('2031-05-05').locator('h3').innerText()).includes('2 visitas'), await row('2031-05-05').locator('h3').innerText());
  await raft.locator('.jg-options button').nth(1).click();
  k = await until(page, (x) => !idsOn(x, '2031-05-05').includes('poi-03'));
  check('taking one lets the other go, in the same place of the day', idsOn(k, '2031-05-05') === 'W0008-poi-04,W0008-poi-01', idsOn(k, '2031-05-05'));
  check('the choice can be undone', await undo());

  // Steps left out and taken in, order, notes, another place, another day.
  await openDay('2031-05-03');
  await menu('2031-05-03', 'W0004-poi-06', 'Pular etapa');
  k = await until(page, (x) => !idsOn(x, '2031-05-03').includes('poi-06'));
  check('a step can be left out on its own', idsOn(k, '2031-05-03') === 'W0004-poi-02,W0004-poi-04,W0004-poi-05');
  await row('2031-05-03').locator('.jg-skipped button').click();
  k = await until(page, (x) => idsOn(x, '2031-05-03') === group);
  check('and taken in again, in its place', idsOn(k, '2031-05-03') === group, idsOn(k, '2031-05-03'));
  await openDay('2031-05-07');
  await menu('2031-05-07', 'W0003-poi-01', 'Depois');
  k = await until(page, (x) => idsOn(x, '2031-05-07').startsWith('W0003-poi-02'));
  check('the order of the day can be changed', idsOn(k, '2031-05-07') === 'W0003-poi-02,W0003-poi-01,W0003-poi-03', idsOn(k, '2031-05-07'));
  await openDay('2031-05-06');
  await row('2031-05-06').locator('.jg-addplace select').selectOption('W0008-poi-02');
  await row('2031-05-06').locator('.jg-addplace button').click();
  k = await until(page, (x) => idsOn(x, '2031-05-06') === 'W0008-poi-02');
  check('a place of the guide goes onto a free day', idsOn(k, '2031-05-06') === 'W0008-poi-02' && once(k));
  check('and is no longer offered for another', (await row('2031-05-06').locator('.jg-addplace option[value="W0008-poi-02"]').count()) === 0);
  await row('2031-05-06').locator('.jg-note textarea').fill('Comprar água <b>&');
  await page.clock.runFor(1500);
  k = await until(page, (x) => x.plan.days[4].note === 'Comprar água <b>&');
  check('a note is kept while she writes', k.plan.days[4].note === 'Comprar água <b>&', k.plan.days[4].note);
  await page.locator('section[aria-labelledby=calendar] > .btn-quiet').click();
  k = await until(page, (x) => x.plan.days.length === 11);
  check('a day can be added at the end', k.plan.days.at(-1).date === '2031-05-12');
  await row('2031-05-12').locator('.jg-cal-foot .btn-quiet').click();
  k = await until(page, (x) => x.plan.days.length === 10);
  check('and an empty one taken away', k.plan.days.length === 10);
  const before = await kept(page);
  await page.reload();
  await page.locator('.jg-cal-day').first().waitFor();
  check('all of it is there after a reload', JSON.stringify(await kept(page)) === JSON.stringify(before) && (await page.locator('.jg-cal-day').count()) === 10);

  // Two quick taps are two changes.
  await s.go('/journey/W0007');
  for (const id of ['W0007-poi-01', 'W0007-poi-02']) {
    await openCard(page, id);
    await card(page, id).locator('.mh-seen').click();
  }
  k = await until(page, (x) => x.visits.length === 2);
  check('visits are kept apart from the stamp and from the order of the cities', k.visits.length === 2 && (await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('meihua.progress') ?? '{}'); return !(p.stamps?.length) && !p.order; })));
  check('the summary counts them and the stamp waits for her', (await text(page.locator('.jg-summary'))).includes('2 de 2 lugares visitados') && (await page.locator('.stamp-state').innerText()).includes('Visita não registrada'), await text(page.locator('.jg-summary')));
  check('calendar: no page errors', !clean(s.errors).length, s.errors.join(' | '));

  // Started from two dates, without a file.
  const blank = await start({ at: '2031-05-01T02:00:00Z' });
  await blank.go('/journey/plan');
  const form = blank.page.locator('.jg-start form');
  await form.locator('input[type=date]').first().fill('2031-06-10');
  await form.locator('input[type=date]').nth(1).fill('2031-06-01');
  await form.locator('button[type=submit]').click();
  check('dates the wrong way round are said', (await form.locator('[role=alert]').innerText()).includes('último dia'));
  await form.locator('input[type=date]').nth(1).fill('2031-06-12');
  await form.locator('button[type=submit]').click();
  await blank.page.locator('.jg-cal-day').first().waitFor();
  check('two dates are enough for a calendar', (await kept(blank.page)).plan.days.map((d) => d.date).join() === '2031-06-10,2031-06-11,2031-06-12');
  await blank.ctx.close();
  await s.ctx.close();
});

// ------------------------------------------------------------------ what day it is, and what it asks for
await part('days', async () => {
  // Half a minute before midnight in China, on a phone that still lives in São Paulo time.
  const s = await start({ at: '2031-05-04T15:59:20Z', timezoneId: 'America/Sao_Paulo' });
  const { page } = s;
  await bring(s, SETTLED);
  const title = () => text(page.locator('#jg-trip'));
  await s.go('/journey/W0004');
  await page.locator('.jg-next').waitFor();
  check('the day is the one in China, not the one on the phone', (await title()) === 'Dia 3 de 10', await title());
  check('a day without visits is free, and stays empty', (await text(page.locator('.jg-next'))).includes('Dia livre') && (await page.locator('.jg-places .jg-place').count()) === 0, await text(page.locator('.jg-strip')));
  await page.clock.runFor(50_000);
  await page.waitForFunction(() => document.querySelector('#jg-trip').textContent.trim() !== 'Dia 3 de 10').catch(() => {});
  check('an open page turns the day at midnight in China', (await title()) === 'Dia 4 de 10', await title());
  // The fifth of May: she leaves one city and sleeps in another.
  check('on a day of travel both cities are one tap apart', (await text(page.locator('.jg-elsewhere'))).includes('Yangshuo'), await text(page.locator('.jg-strip')));
  const ends = await text(page.locator('.jg-dayinfo'));
  check('where she leaves from and where she goes back to are two hotels', /De onde saio Hotel Exemplo Montanha/.test(ends) && /Para onde volto Pousada Exemplo Rio/.test(ends), ends);
  await page.locator('.jg-tools button').nth(1).click();
  const hotels = await page.locator('dialog .jg-stay').evaluateAll((l) => l.map((x) => x.textContent.replace(/\s+/g, ' ')));
  check('the hotel button shows both, the one of tonight first', hotels.length === 2 && hotels[0].includes('Para onde volto') && hotels[0].includes('示例河畔客栈') && hotels[1].includes('De onde saio') && hotels[1].includes('示例山景酒店'), hotels.join(' | '));
  await page.keyboard.press('Escape');
  await page.locator('.jg-elsewhere a').click();
  await page.waitForURL('**/journey/W0008');
  await page.locator('.jg-next').waitFor();
  check('a choice that is still open comes before the visits', (await text(page.locator('.jg-next'))).includes('Escolha uma das opções') && (await page.locator('.jg-next .jg-options > li').count()) === 2);
  check('it counts as one visit', (await text(page.locator('.jg-count'))).startsWith('2 visitas'), await text(page.locator('.jg-count')));

  // The itinerary knows the day too.
  await s.go('/journey');
  // The card is drawn before the trip was read from the disk: what is checked is the card that knows it.
  const knows = () => page.locator('.dest .jg-elsewhere').first().waitFor().catch(() => {});
  await knows();
  check('the next stop is the city of today', (await page.locator('.dest h2').innerText()).includes('张家界') || (await page.locator('.dest h2').innerText()).includes('阳朔'), await text(page.locator('.dest')));
  check('the other city of the day is named', (await page.locator('.dest .jg-elsewhere').count()) === 1);
  await page.evaluate(() => localStorage.setItem('meihua.here', 'W0009'));
  await page.reload();
  await knows();
  check('"Estou em" still wins, and the plan of today is said', (await page.locator('.dest h2').innerText()).includes('广州') && (await text(page.locator('.dest'))).includes('O plano de hoje está em'), await text(page.locator('.dest')));
  await s.ctx.close();

  const on = async (at, path, trip = SETTLED) => {
    const x = await start({ at });
    await bring(x, trip);
    await x.go(path);
    await x.page.locator('.jg-next').waitFor();
    return x;
  };
  // A day with nothing but optional visits.
  const slow = await on('2031-05-09T02:00:00Z', '/journey/W0003');
  const extras = slow.page.locator('.jg-extras-btn');
  check('optional visits do not turn into a commitment', (await text(slow.page.locator('.jg-next'))).includes('Dia livre') && (await extras.getAttribute('aria-expanded')) === 'false' && (await slow.page.locator('.jg-places .jg-place').count()) === 0, await text(slow.page.locator('.jg-next')));
  await extras.click();
  check('they wait in a fold of their own', (await slow.page.locator('#jg-extras .jg-place').count()) === 2);

  // What is settled for today stays in sight under any filter.
  await slow.page.locator('.jg-day-all').click();
  await slow.ctx.close();
  const busy = await on('2031-05-07T02:00:00Z', '/journey/W0003');
  const day = ['W0003-poi-01', 'W0003-poi-02', 'W0003-poi-03'];
  const seen = () => busy.page.locator('.jg-places .jg-place').evaluateAll((l) => l.map((x) => x.dataset.poi));
  const lostOnes = [];
  for (const whole of [false, true]) {
    if (whole) await busy.page.locator('.jg-day-all').click();
    for (let i = 1; i <= 7; i++) {
      await busy.page.locator('.jg-moods button').nth(i).click();
      const now = await seen();
      if (!day.every((x) => now.includes(x)) || new Set(now).size !== now.length) lostOnes.push(`${whole ? 'whole city' : 'day'} ${GUIDE.moods[i - 1].id}: ${now.join()}`);
    }
    await busy.page.locator('.jg-moods button').first().click();
  }
  check('a filter never hides what is planned for today, nor shows it twice', !lostOnes.length, lostOnes.join(' | '));
  check('a filter changes no visit and no stamp', !(await kept(busy.page)).visits.length && (await busy.page.locator('.stamp-state').innerText()).includes('Visita não registrada'));

  // Ticked off one by one: the next one comes up, and the last one speaks of the stamp without giving it.
  await busy.page.locator('.jg-day', { hasText: 'Hoje' }).click();
  const next = busy.page.locator('.jg-next');
  const order = [];
  for (const id of day) {
    order.push(await next.locator('.jg-next-zh').innerText());
    await openCard(busy.page, id);
    await card(busy.page, id).locator('.mh-seen').click();
    await busy.page.locator(`.jg-place[data-poi="${id}"][data-seen]`).waitFor();
  }
  check('the next visit follows the order of the day', order.join() === day.map((id) => placeOf(id).name['zh-CN']).join(), order.join());
  check('after the last one, the day is done', (await text(next)).includes('Tudo visitado neste dia'), await text(next));
  check('visits never stamp the city by themselves', (await busy.page.locator('.stamp-state').innerText()).includes('Visita não registrada') && !(await busy.page.evaluate(() => JSON.parse(localStorage.getItem('meihua.progress') ?? '{}').stamps?.length)));
  await busy.ctx.close();

  // Where to sleep, while it is open: first when planning, last when she is out on the street.
  const open = await on('2031-05-07T02:00:00Z', '/journey/W0003', TRIP);
  check('out on the street the next door comes before the hotel', (await text(open.page.locator('.jg-next'))).includes('外滩'), await text(open.page.locator('.jg-next')));
  await open.page.locator('.jg-day').nth(3).click();
  check('a day still to come asks first where she will sleep', (await text(open.page.locator('.jg-next'))).includes('Confira onde você dorme'), await text(open.page.locator('.jg-next')));
  await open.ctx.close();

  for (const [at, want] of [['2031-04-30T02:00:00Z', 'Faltam 2 dias'], ['2031-05-01T02:00:00Z', 'Falta 1 dia'], ['2031-05-11T02:00:00Z', 'Dia 10 de 10'], ['2031-05-20T02:00:00Z', 'Viagem encerrada']]) {
    const x = await on(at, '/journey/W0003');
    check(`${at.slice(0, 10)}: ${want}`, (await text(x.page.locator('#jg-trip'))) === want, await text(x.page.locator('.jg-strip')));
    await x.ctx.close();
  }
  check('days: no page errors', ![s, slow, busy].flatMap((x) => clean(x.errors)).length, [s, slow, busy].flatMap((x) => x.errors).join(' | '));
});

// ------------------------------------------------------------------ hotels
await part('hotels', async () => {
  const s = await start({ at: '2031-05-02T02:00:00Z' });
  const { page } = s;
  await bring(s);
  await s.go('/journey/W0004');
  const tool = page.locator('.jg-tools button').nth(1);
  await page.waitForFunction(() => document.querySelectorAll('.jg-tools button')[1]?.getAttribute('aria-label').includes(': '));
  check('a hotel that was not checked says so', (await nameOf(tool)).includes('Falta confirmar') && (await tool.getAttribute('data-warn')) === 'true', await nameOf(tool));
  await tool.click();
  const stay = page.locator('dialog .jg-stay').first();
  check('and cannot be shown to a driver yet', (await stay.innerText()).includes('Falta conferir com a reserva') && !(await stay.innerText()).includes('Mostrar ao motorista'));
  await stay.locator('.act-main').click();
  const form = page.locator('dialog .jg-form');
  check('the form asks for no booking code, document or password', (await form.locator('input, select, textarea').count()) === 7 && (await form.innerText()).includes('Não escreva aqui código de reserva'));
  await form.locator('input[type=checkbox]').check();
  await form.locator('button[type=submit]').click();
  await page.locator('dialog .jg-stay', { hasText: 'Mostrar ao motorista' }).waitFor();
  let k = await kept(page);
  check('her word makes it a base', k.plan.stays[0].status === 'confirmed' && k.plan.stays.length === 3);
  const show = stay.locator('.act-main');
  await show.click();
  const driver = page.locator('.jg-driver');
  check('the driver sees the name and the address, and nothing else', (await plain(driver.locator('.showcard-main'))) === '示例山景酒店示例路1号' && (await driver.locator('button').count()) === 1, await driver.innerText());
  const box = await driver.evaluate((d) => { const r = d.getBoundingClientRect(); return [r.width, r.height, innerWidth, innerHeight]; });
  check('on the whole screen', box[0] >= box[2] - 1 && box[1] >= box[3] - 1, box.join());
  await page.screenshot({ path: `${SHOTS}/journey-driver.png` });
  await page.keyboard.press('Escape');
  check('Escape closes the card only, and the focus is on its button', (await dialogs(page).count()) === 1 && (await show.evaluate((b) => b === document.activeElement)));
  await stay.getByRole('button', { name: 'Mapa' }).click();
  const links = await page.locator('dialog.sheet[open]').last().locator('a').evaluateAll((l) => l.map((a) => decodeURIComponent(a.href)));
  check('a map gets the name of the hotel, not its address', links.length === 2 && links.every((l) => l.includes('示例山景酒店') && !l.includes('示例路')), links.join(' '));
  check('and the page says what will be shared', (await page.locator('dialog.sheet[open]').last().innerText()).includes('O nome do seu hotel vai para o aplicativo'));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  check('the hotel is named in the city now', (await nameOf(tool)).includes('Hotel Exemplo Montanha') && !(await tool.getAttribute('data-warn')), await nameOf(tool));

  // Without an address it is no base, whatever is ticked.
  await s.go('/journey/W0003');
  await page.waitForFunction(() => document.querySelectorAll('.jg-tools button')[1]?.getAttribute('aria-label').includes(': '));
  check('a hotel without an address says what is missing', (await nameOf(tool)).includes('Falta endereço'), await nameOf(tool));
  await tool.click();
  await page.locator('dialog .jg-stay .act-main').first().click();
  await form.locator('input[type=checkbox]').check();
  await form.locator('button[type=submit]').click();
  check('confirming asks for the address, and goes to the field', (await form.locator('[role=alert]').innerText()).includes('falta o endereço') && (await form.locator('textarea').evaluate((x) => x === document.activeElement)));
  await form.locator('textarea').fill('示例大道8号\n示例区');
  await form.locator('button[type=submit]').click();
  k = await until(page, (x) => x.plan.stays[2].status === 'confirmed');
  check('with it, the hotel is kept, on one line', k.plan.stays[2].address === '示例大道8号 示例区' && k.plan.stays[2].status === 'confirmed', JSON.stringify(k.plan.stays[2]));
  await page.keyboard.press('Escape');

  // A new one, a wrong date, and one taken away.
  await s.go('/journey/plan#stays');
  await page.locator('section[aria-labelledby=stays] > .btn-quiet').click();
  await form.locator('input[type=date]').first().fill('2031-05-11');
  await form.locator('input[type=date]').nth(1).fill('2031-05-10');
  await form.locator('input[type=text]').first().fill('Pernoite de exemplo');
  await form.locator('button[type=submit]').click();
  check('leaving before arriving is refused', (await form.locator('[role=alert]').innerText()).includes('dia de saída'));
  await form.locator('input[type=date]').nth(1).fill('2031-05-12');
  await form.locator('button[type=submit]').click();
  k = await until(page, (x) => x.plan.stays.length === 4);
  check('a stay can be added with a name alone, and waits for the rest', k.plan.stays[3].title === 'Pernoite de exemplo' && k.plan.stays[3].status !== 'confirmed' && k.plan.stays[3].address === null);
  const mine = page.locator('section[aria-labelledby=stays] .jg-stay', { hasText: 'Pernoite de exemplo' });
  await mine.locator('.act-main').click();
  await form.locator('.btn-quiet', { hasText: 'Excluir hospedagem' }).click();
  await form.locator('.pack-ask .btn').first().click();
  await until(page, (x) => x.plan.stays.length === 3);
  await said(page).filter({ hasText: 'Hospedagem excluída' }).waitFor();
  await page.locator('.toast .toast-action').last().click();
  k = await until(page, (x) => x.plan.stays.length === 4);
  check('one can be deleted, and the deletion undone', k.plan.stays.length === 4 && k.plan.stays[3].title === 'Pernoite de exemplo');

  // Paused, the cities are as they are without a plan; the hotel is still there.
  await page.locator('.jg-copies .btn', { hasText: 'Pausar plano' }).click();
  await until(page, (x) => x.plan.paused);
  await s.go('/journey/W0004');
  await page.locator('.jg-place').first().waitFor();
  check('a paused plan leaves the whole city, and the hotel within reach', (await page.locator('.jg-place').count()) === 6 && (await page.locator('.jg-day').count()) === 0 && (await nameOf(tool)).includes('Hotel Exemplo Montanha'), await nameOf(tool));
  check('hotels: no page errors', !clean(s.errors).length, s.errors.join(' | '));
  await s.ctx.close();

  // A hotel without any calendar.
  const alone = await start();
  await alone.go('/journey/W0001');
  await alone.page.locator('.jg-tools button').nth(1).click();
  await alone.page.locator('dialog .btn-primary').click();
  const f2 = alone.page.locator('dialog .jg-form');
  await f2.locator('input[lang="zh-CN"]').fill('示例酒店');
  await f2.locator('textarea').fill('示例胡同3号');
  await f2.locator('input[type=checkbox]').check();
  await f2.locator('button[type=submit]').click();
  const lone = await until(alone.page, (x) => x.plan?.stays.length === 1);
  check('a hotel can be kept without a calendar', lone.plan.stays[0].cityId === 'W0001' && lone.plan.stays[0].status === 'confirmed' && lone.plan.days.length === 0);
  await alone.ctx.close();
});

// ------------------------------------------------------------------ the way back to a point
await part('return', async () => {
  const HOTEL = { latitude: 24.7701, longitude: 110.4902, accuracy: 18 };
  const spy = () => {
    window.__asked = Number(sessionStorage.getItem('asked') ?? 0);
    const g = Geolocation.prototype;
    const real = g.getCurrentPosition;
    g.getCurrentPosition = function (...a) {
      sessionStorage.setItem('asked', String(++window.__asked));
      return window.__fake ? window.__fake(...a) : real.apply(this, a);
    };
    g.watchPosition = function () {
      sessionStorage.setItem('watched', 'yes');
      return 1;
    };
  };
  const away = [];
  const watch = (x) => x.page.on('request', (r) => !r.url().startsWith(x.base) && !/^(data|blob):/.test(r.url()) && away.push(r.url()));

  // Without permission: nothing is asked before the tap, and the address is the way out.
  const no = await start();
  await no.ctx.addInitScript(spy);
  watch(no);
  await bring(no);
  for (const p of ['/dictionary', '/journey', '/journey/W0003', '/journey/prepare', '/journey/W0008']) await no.go(p);
  const locate = (x) => x.page.locator('.jg-tools button').nth(2).click();
  await locate(no);
  const panel = (x) => x.page.locator('.jg-return');
  await panel(no).waitFor();
  check('no page and no panel asks for the position by itself', (await no.page.evaluate(() => window.__asked)) === 0);
  check('without a mark there is nothing to measure to, and no distance is shown', (await panel(no).locator('.jg-far').count()) === 0 && !(await panel(no).innerText()).includes('Medir'), await panel(no).innerText());
  await panel(no).locator('.btn-primary').click();
  await panel(no).locator('.jg-pend').waitFor();
  check('a refusal is explained and offers the address first', (await panel(no).innerText()).includes('não deu permissão') && (await panel(no).locator('.btn-primary').innerText()).includes('Mostrar endereço'), await panel(no).innerText());
  check('it was asked exactly once', (await no.page.evaluate(() => window.__asked)) === 1);
  await panel(no).locator('.btn-primary').click();
  check('and the address opens', (await no.page.locator('.jg-driver').innerText()).includes('示例街22号'));
  await no.ctx.close();

  const s = await start({ permissions: ['geolocation'], geolocation: HOTEL });
  const { page, ctx } = s;
  await ctx.addInitScript(spy);
  watch(s);
  await bring(s);
  await s.go('/journey/W0008');
  await locate(s);
  const p = panel(s);
  const main = p.locator('.jg-ways .btn-primary');
  await main.click();
  await p.locator('.jg-reading', { hasText: 'erro estimado' }).waitFor();
  check('a reading is shown with its error before it is kept', (await text(p.locator('.jg-reading'))).includes('18 m') && !(await kept(page)).pins.length, await p.innerText());
  await main.click();
  let k = await until(page, (x) => x.pins.length === 1);
  const pin = k.pins[0];
  check('the mark belongs to the confirmed hotel, in WGS84, made by hand', pin.id === `stay:${k.plan.stays[1].id}` && pin.crs === 'WGS84' && pin.verification === 'user-pin' && pin.lat === HOTEL.latitude && pin.lon === HOTEL.longitude && pin.accuracy === 18, JSON.stringify(pin));

  await ctx.setGeolocation({ latitude: HOTEL.latitude + 0.01, longitude: HOTEL.longitude, accuracy: 22 });
  await main.click();
  await p.locator('.jg-far').waitFor();
  const far = await text(p.locator('.jg-reading'));
  check('the distance is in a straight line, with its margin', far.startsWith('1,1 km em linha reta') && far.includes('Margem de 40 m') && far.includes('Não é rota nem tempo a pé'), far);
  await page.screenshot({ path: `${SHOTS}/journey-distance.png` });
  await ctx.setGeolocation({ ...HOTEL, latitude: HOTEL.latitude + 0.0002 });
  await main.click();
  await p.locator('.jg-reading', { hasText: 'margem de erro' }).waitFor();
  check('inside the margin no number is given', (await p.locator('.jg-far').count()) === 0);
  await ctx.setGeolocation({ ...HOTEL, accuracy: 300 });
  await main.click();
  await p.locator('.jg-pend', { hasText: 'impreciso demais' }).waitFor();
  check('a weak signal gives no distance', (await p.locator('.jg-far').count()) === 0);
  await ctx.setGeolocation(null);
  await p.getByRole('button', { name: 'Tentar de novo' }).click();
  await p.locator('.jg-pend', { hasText: 'não encontrou a posição' }).waitFor();
  check('a phone that cannot tell offers another try', (await p.getByRole('button', { name: 'Tentar de novo' }).count()) === 1);
  const fake = (body) => page.evaluate((b) => (window.__fake = new Function('ok', 'no', 'how', b)), body);
  await fake('setTimeout(() => no({ code: 3 }), 20)');
  await p.getByRole('button', { name: 'Tentar de novo' }).click();
  await p.locator('.jg-pend', { hasText: 'não respondeu a tempo' }).waitFor();
  check('no answer in time leaves the mark as it was', JSON.stringify((await kept(page)).pins) === JSON.stringify([pin]));
  await fake('ok({ coords: { latitude: 24.78, longitude: 110.49, accuracy: 10 }, timestamp: Date.now() - 120000 })');
  await p.getByRole('button', { name: 'Tentar de novo' }).click();
  await p.locator('.jg-pend', { hasText: 'posição antiga' }).waitFor();
  check('an old position is not used', true);
  const how = await page.evaluate(() => new Promise((ok) => { window.__fake = (yes, no, o) => ok(o); [...document.querySelectorAll('.jg-return button')].find((b) => b.textContent.includes('Tentar de novo')).click(); }));
  check('the device is asked for a fresh and precise reading, within a limit', how.enableHighAccuracy === true && how.maximumAge === 0 && how.timeout === 16000, JSON.stringify(how));
  check('while it looks there is a way out', (await p.getByRole('button', { name: 'Cancelar' }).count()) === 1);
  await p.getByRole('button', { name: 'Cancelar' }).click();

  // A reading does not outlive the moment: the app in the background, and a minute gone by.
  await fake('ok({ coords: { latitude: 24.78, longitude: 110.49, accuracy: 10 }, timestamp: Date.now() })');
  await main.click();
  await p.locator('.jg-far').waitFor();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await p.locator('.jg-reading', { hasText: 'venceu' }).waitFor();
  check('back from the background, the distance is gone', (await p.locator('.jg-far').count()) === 0);
  await page.clock.install({ time: new Date() });
  await main.click();
  await p.locator('.jg-far').waitFor();
  await page.clock.fastForward(61_000);
  await p.locator('.jg-reading', { hasText: 'venceu' }).waitFor();
  check('after a minute it expires', (await p.locator('.jg-far').count()) === 0);

  // An answer that comes after she left is thrown away.
  await fake('window.__late = () => ok({ coords: { latitude: 24.78, longitude: 110.49, accuracy: 10 }, timestamp: Date.now() })');
  await main.click();
  await page.keyboard.press('Escape');
  await dialogs(page).waitFor({ state: 'detached' });
  await page.evaluate(() => window.__late());
  await locate(s);
  await p.waitFor();
  check('an answer that arrives after closing is ignored', (await p.locator('.jg-far').count()) === 0 && (await p.locator('.jg-reading').innerText()).trim() === '');

  // Another mark over the first one: asked, and only then replaced.
  await fake('ok({ coords: { latitude: 24.7711, longitude: 110.4911, accuracy: 9 }, timestamp: Date.now() })');
  await p.locator('.jg-more > summary').click();
  await p.locator('.jg-more').getByRole('button', { name: 'Marcar onde estou' }).click();
  await p.locator('.jg-reading', { hasText: 'erro estimado de 9 m' }).waitFor();
  await main.click();
  await p.locator('.pack-ask', { hasText: 'Trocar o ponto marcado' }).waitFor();
  check('replacing the mark is asked first', JSON.stringify((await kept(page)).pins) === JSON.stringify([pin]));
  await p.locator('.pack-ask .btn').first().click();
  k = await until(page, (x) => x.pins[0]?.lat === 24.7711);
  check('and done when she says so', k.pins.length === 1 && k.pins[0].lat === 24.7711 && k.pins[0].accuracy === 9);
  await page.keyboard.press('Escape');

  // On the day she changes hotels each base has its own mark, and a file holds only one.
  await s.go('/journey/plan#stays');
  await page.locator('section[aria-labelledby=stays] .jg-stay', { hasText: 'Hotel Exemplo Montanha' }).locator('.act-main').click();
  await page.locator('dialog .jg-form input[type=checkbox]').check();
  await page.locator('dialog .jg-form button[type=submit]').click();
  await until(page, (x) => x.plan.stays[0].status === 'confirmed');
  await s.go('/journey/W0008');
  await page.locator('.jg-day').nth(1).click();
  await locate(s);
  const bases = p.locator('xpath=ancestor::dialog').locator('.jg-either button');
  check('both bases of the day are offered', (await bases.count()) === 2 && (await bases.first().innerText()).includes('Pousada Exemplo Rio') && (await bases.nth(1).innerText()).includes('Hotel Exemplo Montanha'));
  await bases.nth(1).click();
  check('the other base has no mark of its own yet', (await p.innerText()).includes('Marcar onde estou') && !(await p.innerText()).includes('Marcado em'), await p.innerText());
  await fake('ok({ coords: { latitude: 29.3451, longitude: 110.5512, accuracy: 11 }, timestamp: Date.now() })');
  await main.click();
  await p.locator('.jg-reading', { hasText: 'erro estimado' }).waitFor();
  await main.click();
  k = await until(page, (x) => x.pins.length === 2);
  check('it gets one, and the first stays', k.pins.length === 2 && k.pins.some((x) => x.lat === 24.7711) && k.pins.some((x) => x.lat === 29.3451));
  await p.locator('.jg-more > summary').click();
  const file = await saveOf(page, () => p.getByRole('button', { name: 'Exportar GPX' }).click());
  check('the GPX file holds this point and nothing of the other base', file.name === 'ponto-pessoal.gpx' && (file.text.match(/<wpt /g) ?? []).length === 1 && file.text.includes('lat="29.3451" lon="110.5512"') && file.text.includes('Hotel Exemplo Montanha') && !file.text.includes('Pousada') && !file.text.includes('示例'), file.text);
  await p.getByRole('button', { name: 'Apagar ponto' }).click();
  await p.locator('.jg-more .pack-ask .btn').first().click();
  k = await until(page, (x) => x.pins.length === 1);
  check('a point can be erased by itself', k.pins.length === 1 && k.pins[0].lat === 24.7711);
  check('nothing was followed, and nothing was sent anywhere', !(await page.evaluate(() => sessionStorage.getItem('watched'))) && !away.length, away.join(' '));
  check('return: no page errors', !clean(s.errors).length, s.errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ under the finger
await part('gestures', async () => {
  const s = await start({ at: '2031-05-07T02:00:00Z' });
  const { page } = s;
  await s.ctx.addInitScript(() => {
    window.__clips = [];
    const Real = window.Audio;
    window.Audio = function (...a) {
      const el = new Real(...a);
      window.__clips.push(el);
      return el;
    };
  });
  await s.go('/journey/W0003');
  await page.locator('.jg-place').first().waitFor();
  const url = page.url();
  const topOf = (l) => l.evaluate((el) => el.getBoundingClientRect().top);
  const playing = () => page.evaluate(() => window.__clips.filter((a) => !a.paused).length);

  await openCard(page, 'W0003-poi-01');
  await card(page, 'W0003-poi-01').locator('.audio-btn').first().click();
  await card(page, 'W0003-poi-01').locator('.acts .audio-btn[data-state=playing]').waitFor({ timeout: 15000 });
  check('playing the name keeps the card open and the page where it is', page.url() === `${url}?poi=W0003-poi-01` && (await playing()) === 1);
  const later = card(page, 'W0003-poi-02').locator('.jg-place-btn');
  await later.scrollIntoViewIfNeeded();
  const y = await topOf(later);
  await later.click();
  await page.locator('.jg-place[data-poi="W0003-poi-02"][data-open]').waitFor();
  check('opening another card leaves its title under the finger', Math.abs((await topOf(later)) - y) <= 2, `${y} → ${await topOf(later)}`);
  check('the sound of the card that closed is not left playing without a button', (await playing()) === 0);

  // Word, save, visit: nothing leaves the page or moves it.
  const c = card(page, 'W0003-poi-02');
  const word = c.locator('.lexeme-word').first();
  await word.scrollIntoViewIfNeeded();
  const before = { url: page.url(), n: await page.evaluate(() => history.length) };
  await word.click();
  await c.locator('.lexeme[data-open] .lexeme-gloss').waitFor();
  const save = c.locator('.mh-bookmark');
  await save.scrollIntoViewIfNeeded();
  const s1 = await topOf(save);
  await save.click();
  await c.locator('.mh-seen').click();
  await page.locator('.jg-place[data-poi="W0003-poi-02"]:has(.mh-seen[aria-pressed=true]) .mh-bookmark[aria-pressed=true]').waitFor();
  check('a word, a favourite and a visit change neither the address nor the scroll', page.url() === before.url && (await page.evaluate(() => history.length)) === before.n && Math.abs((await topOf(save)) - s1) <= 2, `${page.url()} ${s1} → ${await topOf(save)}`);
  const moods = page.locator('.jg-moods');
  await moods.scrollIntoViewIfNeeded();
  const m0 = await topOf(moods);
  await page.locator('.jg-moods button').nth(5).click();
  await page.waitForFunction(() => document.querySelector('.jg-count [role=status]').textContent.includes(' de '));
  check('a filter leaves the row of filters where it was', Math.abs((await topOf(moods)) - m0) <= 2 && new URL(page.url()).pathname === '/journey/W0003', `${m0} → ${await topOf(moods)}`);
  await page.locator('.jg-moods button').first().click();

  // Every button and link has a name, and none sits inside a summary.
  await bring(s);
  await s.go('/journey/W0003?poi=W0003-poi-01');
  await page.locator('.jg-place[data-open]').waitFor();
  const nameless = await page.evaluate(() => {
    const name = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim() || (el.labels?.[0]?.textContent ?? '').trim() || (el.querySelector('img')?.alt ?? '');
    return {
      none: [...document.querySelectorAll('main :is(button, a, select, input)')].filter((el) => el.checkVisibility() && !name(el)).map((el) => el.outerHTML.slice(0, 120)),
      nested: document.querySelectorAll('summary :is(button, a, input), button :is(button, a), a :is(button, a)').length,
      toggles: [...document.querySelectorAll('.jg-moods button, .mh-seen, .mh-bookmark, .jg-day')].filter((b) => !['true', 'false'].includes(b.getAttribute('aria-pressed'))).length,
    };
  });
  check('every control has a name, and none is inside another', !nameless.none.length && !nameless.nested && !nameless.toggles, JSON.stringify(nameless));

  // With the keyboard alone.
  const tool = page.locator('.jg-tools button').nth(1);
  await tool.focus();
  await page.keyboard.press('Enter');
  const sheet = page.locator('dialog.sheet[open]');
  await sheet.waitFor();
  check('a sheet takes the focus inside', await page.evaluate(() => !!document.activeElement.closest('dialog')));
  await page.keyboard.press('Escape');
  await dialogs(page).waitFor({ state: 'detached' });
  check('Escape closes it and the focus is back on its button', await tool.evaluate((b) => b === document.activeElement));
  await tool.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  const ring = await tool.evaluate((b) => { const o = getComputedStyle(b); return { style: o.outlineStyle, width: parseFloat(o.outlineWidth) }; });
  check('the focus can be seen', ring.style !== 'none' && ring.width >= 2, JSON.stringify(ring));
  const menu = card(page, 'W0003-poi-01').locator('.item-menu-wrap');
  await menu.locator('> button').click();
  await menu.locator('.item-menu button').first().waitFor();
  await page.keyboard.press('Escape');
  check('Escape closes a menu without closing the card', (await menu.locator('.item-menu button').count()) === 0 && (await page.locator('.jg-place[data-poi="W0003-poi-01"][data-open]').count()) === 1);
  const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);
  check('nothing moves with reduced motion', moving === 0, moving);
  check('gestures: no page errors', !clean(s.errors).length, s.errors.join(' | '));
  await s.ctx.close();

  // With motion allowed, nothing takes longer than a blink.
  const quick = await start({ reducedMotion: 'no-preference' });
  await quick.go('/journey/W0003?poi=W0003-poi-01');
  await quick.page.locator('.jg-place[data-open]').waitFor();
  const slow = await quick.page.evaluate(() => [...document.querySelectorAll('.jg-city, .jg-city *')].flatMap((el) => {
    const c = getComputedStyle(el);
    const longest = Math.max(...`${c.transitionDuration},${c.animationDuration}`.split(',').map((x) => parseFloat(x) * (x.trim().endsWith('ms') ? 1 : 1000)));
    const own = [...el.classList].some((x) => x.startsWith('jg-'));
    return own && longest > 160 ? [`${el.className} ${longest}ms`] : [];
  }));
  check('transitions of the guide last 160 ms at most', !slow.length, [...new Set(slow)].slice(0, 5).join(' | '));
  await quick.ctx.close();
});

// ------------------------------------------------------------------ every size
/** What is cut, squeezed, too small to touch or too small to read, on the page or in the sheet that is open. */
const faults = (page) =>
  page.evaluate(() => {
    const out = [];
    const vw = document.documentElement.clientWidth;
    const over = document.documentElement.scrollWidth - vw;
    if (over > 1) out.push(`page +${over}px`);
    const box = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document.querySelector('main');
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      return el.checkVisibility({ visibilityProperty: true }) && r.width > 1 && r.height > 1 && !el.closest('[hidden], .sr-only, [aria-hidden="true"]');
    };
    const slides = (el) => {
      for (let p = el; p && p !== document.body; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) return true;
      return false;
    };
    const name = (el) => `${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(' ').slice(0, 2).join('.')} "${(el.innerText ?? el.value ?? '').trim().slice(0, 24)}"`;
    if (box.matches('dialog') && box.scrollWidth > box.clientWidth + 1) out.push(`sheet +${box.scrollWidth - box.clientWidth}px`);
    for (const el of box.querySelectorAll('*')) {
      if (!shown(el)) continue;
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      if ((r.right > vw + 1 || r.left < -1) && !slides(el)) out.push(`outside ${name(el)} ${Math.round(r.left)}…${Math.round(r.right)}`);
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (own && s.overflow === 'hidden' && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2)) out.push(`cut ${name(el)}`);
      if (own && s.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) out.push(`shortened ${name(el)}`);
      if (own && el.closest('[lang^="zh"]') && /[\u3400-\u9fff]/.test(el.textContent) && parseFloat(s.fontSize) < 13) out.push(`tiny ${name(el)} ${s.fontSize}`);
      if (own && parseFloat(s.fontSize) < 12) out.push(`small print ${name(el)} ${s.fontSize}`);
      if (el.matches('button, select, textarea, input:not([type=file], [type=checkbox]), summary, .btn, .act, .jg-pack, .lexeme-word') && (r.width < 43.5 || r.height < 43.5)) out.push(`small ${name(el)} ${Math.round(r.width)}×${Math.round(r.height)}`);
      if (el.matches('select, textarea, input:not([type=file], [type=checkbox])') && parseFloat(s.fontSize) < 16) out.push(`zooms ${name(el)} ${s.fontSize}`);
    }
    return [...new Set(out)];
  });
/** The end of the page, or of the sheet, is above the bar at the bottom and inside the screen. */
const ending = (page) =>
  page.evaluate(async () => {
    const d = [...document.querySelectorAll('dialog[open]')].at(-1);
    const wait = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    if (d) {
      for (const el of [d, ...d.querySelectorAll('*')]) if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = el.scrollHeight;
      await wait();
      const last = [...d.querySelectorAll('button, a, input, label')].filter((e) => e.checkVisibility() && e.getClientRects().length).at(-1);
      const r = last.getBoundingClientRect();
      return r.bottom > innerHeight + 1 ? `the end of the sheet is ${Math.round(r.bottom - innerHeight)}px too low` : '';
    }
    // The end of a page at rest. One opened at a place still goes to it once the trip was read from the disk, and grows
    // while its pictures arrive: on a slow machine that happens after the first scroll. A covered end stays covered.
    for (let still = 0, before = '', until = performance.now() + 4000; still < 5 && performance.now() < until; ) {
      scrollTo(0, document.documentElement.scrollHeight);
      await wait();
      await new Promise((ok) => setTimeout(ok, 40));
      const at = `${document.documentElement.scrollHeight} ${Math.round(scrollY)}`;
      still = at === before && scrollY + innerHeight > document.documentElement.scrollHeight - 2 ? still + 1 : 0;
      before = at;
    }
    const rail = document.querySelector('.mh-rail');
    const bar = rail && getComputedStyle(rail).position === 'fixed' ? rail.getBoundingClientRect() : null;
    const floor = bar && bar.width > bar.height ? bar.top : innerHeight;
    const low = Math.max(...[...document.querySelectorAll('main .page :is(a, button, p, summary)')].filter((e) => e.checkVisibility() && e.getClientRects().length && !e.closest('[hidden], .sr-only')).map((e) => e.getBoundingClientRect().bottom));
    return low > floor + 1 ? `the bar covers ${Math.round(low - floor)}px` : '';
  });
const SIZES = {
  'sizes-phone': [[390, 844], [440, 956]],
  'sizes-small': [[320, 568], [844, 390]],
  // 1366 pixels at 200 % are 683 of the page.
  'sizes-wide': [[768, 1024], [1440, 900], [683, 384]],
};
for (const [name, list] of Object.entries(SIZES))
  await part(name, () =>
    Promise.all(
      list.map(async ([w, h]) => {
        const s = await start({ w, h, at: '2031-05-07T02:00:00Z' });
        const { page } = s;
        const bad = [];
        const look = async (what, end = true) => {
          await page.evaluate(() => document.fonts.ready);
          const f = await faults(page);
          const e = end ? await ending(page) : '';
          if (f.length || e) bad.push(`${what}: ${[...f.slice(0, 4), e].filter(Boolean).join('; ')}`);
        };
        const sheet = async (what, press) => {
          await press();
          await dialogs(page).last().waitFor();
          await look(what);
        };
        const shut = async (n = 1) => {
          for (let i = 0; i < n; i++) await page.keyboard.press('Escape');
        };
        await s.go('/journey/W0011?poi=W0011-poi-06');
        await page.locator('.jg-place[data-open]').waitFor();
        await look('a city without a plan, the longest name open');
        await sheet('the longest name, to show', () => card(page, 'W0011-poi-06').locator('.acts .act').first().click());
        await shut();
        await s.go('/journey/plan');
        await page.locator('.jg-start').first().waitFor();
        await look('an empty plan');
        await page.getByTestId('trip-input').setInputFiles(asFile(TRIP));
        await page.locator('.jg-preview').waitFor();
        await look('what is in the file');
        await page.locator('.jg-preview .btn-primary').click();
        await page.locator('.jg-cal-day').first().waitFor();
        for (const d of ['2031-05-08', '2031-05-07']) {
          const b = page.locator(`#dia-${d} h3 button`);
          if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click();
          await page.locator(`#dia-${d} .jg-cal-body`).waitFor();
          await look(`the plan with ${d} open`);
        }
        await s.go('/journey');
        await page.locator('.jg-rows').waitFor();
        await look('the itinerary');
        await s.go('/journey/W0003?poi=W0003-poi-13');
        await page.locator('.jg-place[data-open]').waitFor();
        await look('Shanghai with the plan, the tower open');
        await page.evaluate(() => scrollTo(0, 0));
        await sheet('the hotel', () => page.locator('.jg-tools button').nth(1).click());
        await sheet('the form of the hotel', () => page.locator('dialog .jg-stay .act-main').first().click());
        await shut(2);
        await sheet('the way back', () => page.locator('.jg-tools button').nth(2).click());
        await shut();
        await sheet('the maps', () => card(page, 'W0003-poi-13').locator('.acts .act').last().click());
        await shut();
        await sheet('which day', () => card(page, 'W0003-poi-13').locator('.jg-inplan-day').click());
        await shut();
        await s.go('/journey/prepare');
        await page.locator('.jg-checks > li').first().waitFor();
        await look('getting ready');
        check(`${w}×${h}: 13 screens without sideways scroll, cut text, small targets or a covered end`, !bad.length, bad.join(' | '));
        const zoom = await page.locator('meta[name=viewport]').getAttribute('content');
        check(`${w}×${h}: the page can be enlarged, and there are no errors`, !/user-scalable\s*=\s*(no|0)|maximum-scale/.test(zoom) && !clean(s.errors).length, `${zoom} ${s.errors.join(' | ')}`);
        await s.ctx.close();
      }),
    ),
  );

await part('letters', async () => {
  // Letters at twice the size, set in the browser the way somebody who needs them does it.
  const large = await chromium.launch({ executablePath: chrome, args: ['--disable-gpu', '--blink-settings=defaultFontSize=32,defaultFixedFontSize=26'] });
  for (const [w, h] of [[390, 844], [768, 1024]]) {
    const s = await start({ w, h, at: '2031-05-07T02:00:00Z', from: large });
    const { page } = s;
    await bring(s);
    const bad = [];
    for (const [path, ready] of [['/journey', '.jg-rows'], ['/journey/W0003?poi=W0003-poi-13', '.jg-place[data-open]'], ['/journey/plan', '.jg-cal-day'], ['/journey/prepare', '.jg-checks > li']]) {
      await s.go(path);
      await page.locator(ready).first().waitFor();
      const f = (await faults(page)).filter((x) => /^(page|outside|cut|shortened)/.test(x));
      if (f.length) bad.push(`${path}: ${f.slice(0, 5).join('; ')}`);
    }
    const size = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    check(`${w}×${h}: with letters at twice the size nothing is lost`, size > 32 && !bad.length, `${size}px ${bad.join(' | ')}`);
    await s.ctx.close();
  }
  await large.close();
});

// ------------------------------------------------------------------ the three languages
await part('languages', async () => {
  const { JOURNEY_STRINGS } = await import('../src/journeyGuide/strings.ts');
  const own = (lang) => Object.values(JOURNEY_STRINGS).filter((v) => v['pt-BR'] !== v[lang] && !v['pt-BR'].includes('{') && v['pt-BR'].length > 3);
  const WORDS = json('src/journeyGuide/data/places.i18n.json').places;
  const PAGES = ['/journey', '/journey/W0003?poi=W0003-poi-01', '/journey/W0011?poi=W0011-poi-04', '/journey/plan', '/journey/prepare'];
  for (const [lang, city] of [['en', 'Shanghai'], ['zh-CN', '上海']]) {
    const s = await start({ lang, at: '2031-05-07T02:00:00Z' });
    const { page } = s;
    await bring(s);
    const left = [];
    const plain = [];
    for (const path of PAGES) {
      await s.go(path);
      await page.waitForTimeout(150);
      const lines = await page.evaluate(() => {
        const out = [];
        const walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
        for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.textContent.trim() && n.parentElement.checkVisibility()) out.push([n.textContent.trim(), n.parentElement.closest('[lang]').lang]);
        return out;
      });
      if (lang === 'en') for (const v of own('en')) if (lines.some(([t, l]) => t === v['pt-BR'] && l !== 'pt-BR')) left.push(`${path}: ${v['pt-BR']}`);
      // Whatever the guide only has in Portuguese says so to a screen reader.
      for (const p of PLACES) for (const k of ['visitNotePt', 'planningTipPt', 'contextPt']) if (lines.some(([t, l]) => t === p[k] && l !== 'pt-BR')) plain.push(`${p.id} ${k}`);
      if (lang === 'zh-CN') for (const p of PLACES) if (lines.some(([t]) => t === p.name['pt-BR'])) plain.push(`${p.id} shows its Portuguese name`);
    }
    check(`${lang}: no line of the interface is left in Portuguese by mistake`, !left.length, [...new Set(left)].slice(0, 8).join(' | '));
    check(`${lang}: the notes in Portuguese are marked as Portuguese`, !plain.length, [...new Set(plain)].slice(0, 8).join(' | '));
    await s.go('/journey/W0003?poi=W0003-poi-01');
    await page.locator('.jg-place[data-open]').waitFor();
    // What to look at comes first, in the language of the page: the city guide has it in all of them.
    const look = page.locator('.jg-place[data-open] .jg-place-in h4 + p').first();
    const bund = PLACES.find((p) => p.id === 'W0003-poi-01').relatedHighlightId;
    const observe = json('public/content/journey-extension.json').flatMap((x) => x.highlights).find((x) => x.id === bund).observe[lang];
    check(`${lang}: what to look at is in the language of the page`, (await look.getAttribute('lang')) === lang && (await look.innerText()) === observe, await look.innerText());
    // The long texts have an English version, which readers of Chinese get as well, marked as English.
    const notes = await page.locator('.jg-place[data-open] .jg-place-in h4 + p').evaluateAll((l) => l.map((e) => [e.innerText, e.lang]));
    const { visit, tip, context } = WORDS['W0003-poi-01'].en;
    check(`${lang}: the notes are in English and say so`, [visit, tip, context].every((x) => notes.some(([text, l]) => text === x && l === 'en')) && (await page.locator('main').innerText()).includes(city), JSON.stringify(notes));
    const bad = await faults(page);
    check(`${lang}: nothing is cut`, !bad.length, bad.slice(0, 5).join(' | '));
    check(`${lang}: no page errors`, !clean(s.errors).length, s.errors.join(' | '));
    await s.ctx.close();
  }
});

// ------------------------------------------------------------------ axe
await part('axe', async () => {
  const s = await start({ at: '2031-05-07T02:00:00Z' });
  const { page } = s;
  const axe = async (name) => {
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    check(`axe: ${name}`, !violations.length, violations.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.html.slice(0, 160)).join(' ')}`).join(' | '));
  };
  await s.go('/journey/W0004');
  await page.locator('.jg-place').first().waitFor();
  await axe('a city without a plan');
  await s.go('/journey/plan');
  await page.locator('.jg-start').first().waitFor();
  await axe('an empty plan');
  await bring(s);
  await page.locator('#dia-2031-05-08 h3 button').click();
  await axe('the plan with a day open');
  await s.go('/journey');
  await page.locator('.jg-rows').waitFor();
  await axe('the itinerary');
  await s.go('/journey/W0003?poi=W0003-poi-01');
  await page.locator('.jg-place[data-open]').waitFor();
  await page.locator('.jg-place[data-open] details').first().evaluate((d) => (d.open = true));
  await axe('a day of the plan with a card open');
  await page.locator('.jg-tools button').nth(1).click();
  await axe('the hotel');
  await page.locator('dialog .jg-stay .act-main').first().click();
  await page.locator('dialog .jg-form input[type=checkbox]').check();
  await page.locator('dialog .jg-form button[type=submit]').click();
  await axe('the form with something missing');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('.jg-tools button').nth(2).click();
  await axe('the way back');
  await page.keyboard.press('Escape');
  await page.locator('.jg-place[data-open] .acts .act').first().click();
  await axe('the card for the driver');
  await page.keyboard.press('Escape');
  await page.locator('.jg-place[data-open] .acts .act').last().click();
  await axe('the maps');
  await page.keyboard.press('Escape');
  await s.go('/journey/prepare');
  await page.locator('.jg-checks > li').first().waitFor();
  await axe('getting ready');
  await s.ctx.close();
});

// ------------------------------------------------------------------ what never leaves the device
await part('privacy', async () => {
  const server = await startServer({ dir: dist, port: 0 });
  const s = await start({ base: server.url, serviceWorkers: 'allow', permissions: ['geolocation'], geolocation: { latitude: 24.7701, longitude: 110.4902, accuracy: 18 } });
  const { page, ctx } = s;
  const sent = [];
  ctx.on('request', (r) => sent.push({ url: r.url(), body: r.postData() ?? '', referer: r.headers().referer ?? '', by: r.method() }));
  const talk = [];
  page.on('console', (m) => talk.push(m.text()));
  const opened = [];
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1|localhost)/, (r) => {
    opened.push({ url: r.request().url(), referer: r.request().headers().referer ?? '' });
    return r.fulfill({ status: 200, contentType: 'text/html', body: '<title>map</title>' });
  });
  await bring(s);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 200 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 50)); });
  // A whole day of use: pages, card, hotel, position, note, copy, days.
  for (const p of ['/journey', '/journey/W0008', '/journey/W0003', '/journey/prepare', '/offline', '/settings', '/pocket', '/journey/plan']) {
    await s.go(p);
    await page.waitForTimeout(120);
  }
  await page.locator('#dia-2031-05-06 h3 button').click();
  await page.locator('#dia-2031-05-06 textarea').fill('SEGREDO da nota');
  await until(page, (k) => k.plan.days[4].note === 'SEGREDO da nota');
  await s.go('/journey/W0008');
  await page.locator('.jg-day').nth(1).click();
  await page.locator('.jg-tools button').nth(1).click();
  await page.locator('dialog .jg-stay .act-main').first().click();
  await page.locator('.jg-driver').waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.locator('.jg-tools button').nth(2).click();
  await page.locator('.jg-return .jg-ways .btn-primary').click();
  await page.locator('.jg-reading', { hasText: 'erro estimado' }).waitFor();
  await page.locator('.jg-return .jg-ways .btn-primary').click();
  await until(page, (k) => k.pins.length === 1);
  await page.keyboard.press('Escape');
  await page.reload();
  await page.locator('.jg-next').waitFor();

  const secrets = [...PERSONAL, 'SEGREDO', '24.7701', '110.4902'];
  const leaks = (list) => secrets.filter((x) => list.some((t) => t.includes(x) || t.includes(encodeURIComponent(x)) || t.includes(encodeURI(x))));
  const outside = sent.filter((r) => !r.url.startsWith(server.url) && !/^(blob|data):/.test(r.url));
  check(`${sent.length} requests in a day of use: none leaves the app`, !outside.length, outside.map((r) => r.url).join(' '));
  check('no request carries a hotel, a note, a date or a position', !leaks(sent.flatMap((r) => [r.url, r.body, r.referer])).length && !sent.some((r) => r.url.includes('2031-05')) && sent.every((r) => r.by === 'GET' || r.by === 'HEAD'), leaks(sent.flatMap((r) => [r.url, r.body, r.referer])).join(', '));
  check('the address of the page says nothing about the plan', !leaks([page.url()]).length && new URL(page.url()).search === '');
  const stored = await page.evaluate(async () => {
    const out = [];
    for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) out.push(r.url);
    return { cached: out, local: JSON.stringify({ ...localStorage }), session: JSON.stringify({ ...sessionStorage }), title: document.title, state: JSON.stringify(history.state) };
  });
  check('none of it is in the caches, the simple storage or the title', !leaks([...stored.cached, stored.local, stored.session, stored.title, stored.state]).length, leaks([...stored.cached, stored.local, stored.session, stored.title, stored.state]).join(', '));
  check('none of it is written to the console', !leaks(talk).length, talk.join(' | '));

  // Out to a map, only by touching the link, and only with the name.
  await openCard(page, 'W0008-poi-01').catch(async () => {
    await page.locator('.jg-day-all').click();
    await openCard(page, 'W0008-poi-01');
  });
  await card(page, 'W0008-poi-01').locator('.acts .act').last().click();
  await page.waitForTimeout(300);
  check('opening the panel of the maps asks nothing of them', !opened.length, opened.map((x) => x.url).join(' '));
  const [tab] = await Promise.all([ctx.waitForEvent('page'), page.locator('.sheet .jg-ways a').first().click()]);
  await tab.waitForLoadState();
  await page.waitForTimeout(200);
  const [first] = opened;
  check('the link takes the name and the city, and does not say where it comes from', opened.length >= 1 && new URL(first.url).searchParams.get('keyword') === '工农桥' && !first.referer && !leaks([first.url]).length, JSON.stringify(opened));
  await tab.close();

  // The published files themselves.
  const inBuild = execFileSync(process.execPath, ['-e', `
    const { readdirSync, readFileSync } = require('node:fs'); const { join } = require('node:path');
    const secrets = ${JSON.stringify(PERSONAL)}; const hits = [];
    const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (/\\.(js|css|html|json|map|txt|webmanifest)$/.test(e.name)) { const t = readFileSync(p, 'utf8'); for (const s of secrets) if (t.includes(s)) hits.push(e.name + ': ' + s); if (e.name.endsWith('.map')) hits.push(e.name); } } };
    walk(process.argv[1]); console.log(hits.join('\\n'));`, dist], { encoding: 'utf8' }).trim();
  check('the published files hold no trip, not even the invented one, and no source maps', !inBuild, inBuild);
  const policy = (await fetch(`${server.url}/journey`)).headers.get('permissions-policy');
  check('only the app itself may ask for the position', policy === 'geolocation=(self)', policy);
  check('privacy: no page errors', !clean(s.errors).length, s.errors.join(' | '));
  await ctx.close();
  server.close();
});

// ------------------------------------------------------------------ in China, without internet
// ------------------------------------------------------------------ the photographs of the places
const PHOTOS = json('src/journeyGuide/data/photos.json');
const SCENES = json('src/journeyGuide/data/scenic.json');
const MEDIA = new Map([...json('src/data/media-manifest.json'), ...json('src/data/media-scenic.json')].map((m) => [m.id, m]));
/** The picture in the gate of the closed card: the landscape chosen for it, or a photograph that shows the place. */
const gateOf = (id) => (SCENES[id]?.gate ? SCENES[id].media : PHOTOS[id]?.use === 'subject' ? PHOTOS[id].media : null);
const drawn = (img) => img.evaluate(async (el) => { el.scrollIntoView({ block: 'center' }); el.loading = 'eager'; for (let i = 0; i < 80 && !(el.complete && el.naturalWidth); i++) await new Promise((r) => setTimeout(r, 50)); return el.naturalWidth; }).catch(() => 0);
for (const [name, cities] of [['photos-1', GUIDE.cities.slice(0, 7)], ['photos-2', GUIDE.cities.slice(7)]]) {
  await part(name, async () => {
    const s = await start({ w: 440, h: 956 });
    const { page } = s;
    const away = [];
    page.on('request', (r) => /^https?:/.test(r.url()) && !r.url().startsWith(BASE) && away.push(r.url()));
    for (const city of cities) {
      await s.go(`/journey/${city.cityId}`);
      await page.locator('.jg-place').first().waitFor();
      const bad = [];
      for (const p of city.places) {
        const scene = SCENES[p.id];
        const links = scene?.gate ? [scene, PHOTOS[p.id]] : [PHOTOS[p.id], scene];
        const gate = MEDIA.get(gateOf(p.id));
        const c = card(page, p.id);
        const small = c.locator('.mh-portal-photo');
        if (gate) {
          if (!(await small.count()) || (await small.getAttribute('src')) !== gate.thumbnailSrc || !(await drawn(small))) bad.push(`${p.id}: the small photo is not there`);
        } else if ((await c.locator('.mh-portal').count()) || !(await c.locator('.jg-place-ic svg').count())) bad.push(`${p.id}: should keep its icon`);
        await openCard(page, p.id);
        const wanted = links.filter(Boolean);
        const figs = c.locator('.jg-photo');
        // The photograph that the landscape took the place of is kept, folded, further down.
        const folded = !!(scene?.gate && scene.fold && PHOTOS[p.id]);
        const other = c.locator('.mh-otherview');
        if ((await other.count()) !== (folded ? 1 : 0)) bad.push(`${p.id}: ${await other.count()} other views`);
        else if (folded) {
          if (await figs.nth(1).locator('img').isVisible()) bad.push(`${p.id}: the other view starts open`);
          await other.locator(':scope > summary').click();
        }
        if ((await figs.count()) !== Math.max(1, wanted.length)) bad.push(`${p.id}: ${await figs.count()} large photos`);
        if (!wanted.length && (!(await figs.first().innerText()).includes('Ilustração') || !(await drawn(figs.locator('img'))) || (await figs.locator('a').count()))) bad.push(`${p.id}: the drawing is not said to be one`);
        for (const [n, link] of wanted.entries()) {
        const m = MEDIA.get(link.media);
        const note = link.note?.['pt-BR'] ?? link.note;
        const fig = figs.nth(n);
        const big = fig.locator('img');
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (wide > 0) bad.push(`${p.id}: the open card is ${wide}px wider than the screen`);
        if (!(await drawn(big))) bad.push(`${p.id}: the large photo does not open`);
        const got = await fig.evaluate((el) => ({ text: el.textContent, links: [...el.querySelectorAll('a')].map((a) => a.href), alt: el.querySelector('img').alt }));
        if (!got.text.includes(m.author) || !got.text.includes(m.license) || !got.links.includes(m.licenseUrl) || !got.links.includes(new URL(m.sourcePage).href)) bad.push(`${p.id}: credit is ${got.text} ${got.links}`);
        if (!got.alt || (note && !got.text.includes(note))) bad.push(`${p.id}: does not say what it shows`);
        if ((await c.locator(`.jg-more img[src*="${link.media}"]`).count()) !== (folded && n === 1 ? 1 : 0)) bad.push(`${p.id}: the same photo twice`);
        }
      }
      const shown = city.places.map((p) => gateOf(p.id));
      if (shown.some((x, i) => x && x === shown[i - 1])) bad.push('the same small photo twice in a row');
      check(`${city.cityId}: photographs of ${shown.filter(Boolean).length} of ${city.places.length} places in the gate, each large one with its credit`, !bad.length, bad.join(' | '));
    }
    check(`${name}: no picture comes from another site`, !away.length, away.join(' '));
    check(`${name}: no script errors`, !clean(s.errors).length, s.errors.join(' | '));
    await s.ctx.close();
  });
}
await part('photos-gate', async () => {
  // Every width: the gate takes about a third, the words stay clear of it, nothing is cut or pushed out.
  for (const [w, h] of [[320, 568], [390, 844], [440, 956], [768, 1024], [1440, 900]]) {
    const s = await start({ w, h });
    const bad = [];
    for (const id of ['W0002', 'W0003', 'W0011']) {
      await s.go(`/journey/${id}`);
      await s.page.locator('.jg-place').first().waitFor();
      bad.push(...(await s.page.evaluate(() => {
        const out = [];
        for (const b of document.querySelectorAll('.jg-place-btn')) {
          const box = b.getBoundingClientRect();
          const names = b.querySelector('.jg-place-names');
          const gate = b.querySelector('.mh-portal')?.getBoundingClientRect();
          const who = b.closest('.jg-place').dataset.poi;
          if (names.scrollWidth > names.clientWidth + 1 || names.getBoundingClientRect().right > box.right) out.push(`${who}: words cut`);
          if (gate && (gate.right > names.getBoundingClientRect().left || gate.top < box.top || gate.bottom > box.bottom + 1)) out.push(`${who}: words over the gate`);
          if (gate && box.width < 500 && (gate.width / box.width < 0.27 || gate.width / box.width > 0.37)) out.push(`${who}: gate is ${(gate.width / box.width).toFixed(2)} of the card`);
          if (box.height < 72) out.push(`${who}: ${box.height} high`);
        }
        const starts = new Set([...document.querySelectorAll('.jg-place-names')].map((x) => Math.round(x.getBoundingClientRect().left)));
        if (starts.size > 1) out.push(`names start at ${[...starts]}`);
        if (document.documentElement.scrollWidth > innerWidth) out.push('page wider than the screen');
        return out;
      })).map((x) => `${id} ${x}`));
    }
    check(`${w}px: gates and names side by side`, !bad.length, bad.join(' | '));
    if (w === 440) await s.page.screenshot({ path: join(SHOTS, 'journey-photos-440.png') });
    await s.ctx.close();
  }
  // Letters at twice the size, a missing file, and the other languages.
  const s = await start({ w: 390, h: 844 });
  const { page } = s;
  await s.go('/journey/W0002');
  await page.addStyleTag({ content: 'html{font-size:200%!important}' });
  const wide = await page.evaluate(() => [...document.querySelectorAll('.jg-place-btn')].filter((b) => b.scrollWidth > b.clientWidth + 1).length + (document.documentElement.scrollWidth > innerWidth ? 1 : 0));
  check('letters at 200%: nothing is pushed out', !wide, wide);
  const btn = card(page, 'W0002-poi-03').locator('.jg-place-btn');
  check('a screen reader hears the names, not the picture', (await btn.locator('.mh-portal').getAttribute('aria-hidden')) === 'true' && !/Entrada do Templo|Pavilhão Juxing/.test(await btn.innerText()));
  const steps = await page.evaluate(() => history.length);
  await openCard(page, 'W0002-poi-03');
  await card(page, 'W0002-poi-03').locator('.lexeme-word').first().click();
  await card(page, 'W0002-poi-03').locator('.lexeme [aria-expanded=true]').first().waitFor();
  check('the words of the open place still open in place', new URL(page.url()).pathname === '/journey/W0002' && (await page.evaluate(() => history.length)) === steps);
  // A device that was updated without a network has the photograph of before and not the landscape.
  await page.route('**/culture/scenic/**/atlas-203.webp', (r) => r.abort());
  await s.go('/journey/W0002');
  const lost = card(page, 'W0002-poi-03');
  await lost.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => /journey-w0002-poi-03/.test(document.querySelector('.jg-place[data-poi="W0002-poi-03"] .mh-portal-photo')?.src ?? ''));
  check('a landscape that is not there: the gate shows the photograph of the place', (await drawn(lost.locator('.mh-portal-photo'))) > 0);
  await openCard(page, 'W0002-poi-03');
  await page.waitForFunction(() => document.querySelectorAll('.jg-place[data-open] .jg-photo').length === 1);
  check('and so does the open card, unfolded and with its own credit', (await drawn(lost.locator('.jg-photo img'))) > 0 && (await lost.locator('.jg-photo').innerText()).includes('Entrada do Templo') && (await lost.locator('.jg-photo').innerText()).includes(MEDIA.get('journey-w0002-poi-03').author) && !(await lost.locator('.mh-otherview').count()), await lost.locator('.jg-photo').innerText());
  await page.route('**/culture/**/journey-w0002-poi-03.webp', (r) => r.abort());
  await page.route('**/culture/journey-w0002-poi-03.webp', (r) => r.abort());
  await s.go('/journey/W0002');
  await lost.scrollIntoViewIfNeeded();
  await lost.locator('.jg-place-ic svg').waitFor();
  await openCard(page, 'W0002-poi-03');
  await page.waitForFunction(() => !document.querySelector('.jg-place[data-open] .jg-photo'));
  check('a missing file: the icon is back, and nobody is credited for a picture that is not there', !(await lost.locator('.mh-portal, .jg-photo').count()) && (await page.locator('.mh-portal').count()) === 6);
  await s.ctx.close();
  for (const [lang, want, of] of [
    ['en', ['Juxing Pavilion at night, Fuzimiao', 'Context view. Use the map for the exact location.', 'Another view', 'Entrance of the Confucius Temple in Nanjing'], 'en'],
    ['ru', ['Вечерний павильон Цзюйсин в Фуцзымяо', 'Для ориентира. Точное место указано на карте.', 'Другой ракурс', 'Вход в Храм Конфуция в Нанкине'], 'ru'],
    ['zh-CN', ['夫子庙聚星亭夜景', '图片仅供参考，具体位置请查看地图。', '更多实景', '夫子庙'], 'zh-CN'],
  ]) {
    const o = await start({ lang });
    await o.go('/journey/W0002');
    await openCard(o.page, 'W0002-poi-03');
    const place = o.page.locator('.jg-place[data-open]');
    await place.locator('.mh-otherview > summary').click();
    const said = await place.evaluate((el) => { const [a, b] = el.querySelectorAll('.jg-photo'); const s = [...a.querySelectorAll('figcaption > span')].slice(0, 2); const o = b.querySelector('figcaption > span'); return { text: [s[0].textContent, s[1].textContent, el.querySelector('.mh-otherview > summary').textContent, o.textContent], lang: [s[0].lang, s[1].lang, o.lang] }; });
    check(`${lang}: the captions of both photographs are marked with the language they are in`, said.text.join('|') === want.join('|') && said.lang.every((x) => x === of), JSON.stringify(said));
    const found = (await new AxeBuilder({ page: o.page }).include('.jg-places').analyze()).violations.map((v) => `${v.id}: ${v.nodes[0]?.html.slice(0, 120)}`);
    check(`${lang}: no accessibility faults in the list`, !found.length, found.join(' | '));
    await o.ctx.close();
  }
});
await part('viewer', async () => {
  for (const [w, h] of [[320, 568], [390, 844], [1440, 900]]) {
    const s = await start({ w, h });
    const { page } = s;
    const large = [];
    page.on('request', (r) => /culture\/scenic\/reading\//.test(r.url()) && large.push(r.url()));
    await s.go('/journey/W0003');
    await openCard(page, 'W0003-poi-15');
    const c = card(page, 'W0003-poi-15');
    const pic = c.locator('.mh-zoomable').first();
    await drawn(pic.locator('img'));
    check(`${w}px viewer: the large file waits for the touch`, !large.length, large.join(' '));
    await pic.focus();
    await page.keyboard.press('Enter');
    const v = page.locator('dialog.mh-viewer');
    await v.waitFor();
    await page.waitForFunction(() => /reading/.test(document.querySelector('.mh-viewer-stage img').src));
    const fit = await page.evaluate(() => { const i = document.querySelector('.mh-viewer-stage img').getBoundingClientRect(); const s = document.querySelector('.mh-viewer-stage').getBoundingClientRect(); return { inside: i.left >= s.left - 1 && i.right <= s.right + 1 && i.top >= s.top - 1 && i.bottom <= s.bottom + 1, w: i.width, over: document.querySelector('.mh-viewer').scrollWidth - innerWidth }; });
    check(`${w}px viewer: the whole picture fits`, fit.inside && fit.over <= 0 && fit.w > 200, JSON.stringify(fit));
    if (w === 390) await page.screenshot({ path: join(SHOTS, 'journey-viewer-390.png') });
    await page.keyboard.press('+');
    await page.keyboard.press('+');
    const grown = await page.locator('.mh-viewer-stage img').evaluate((el) => el.getBoundingClientRect().width);
    const moved = await page.locator('.mh-viewer-stage').evaluate((el) => { const a = el.scrollLeft; el.scrollBy(60, 0); return { a, b: el.scrollLeft, room: el.scrollWidth - el.clientWidth }; });
    check(`${w}px viewer: grows to twice the size and scrolls`, Math.abs(grown / fit.w - 2) < 0.02 && (moved.room <= 0 || moved.b > moved.a), JSON.stringify({ grown, ...moved }));
    const text = await v.innerText();
    check(`${w}px viewer: caption, author, licence and what it is not`, ['Pérola Oriental', 'Thiago Hirai', 'CC BY 2.0', 'não é a balsa'].every((x) => text.includes(x)), text);
    const found = (await new AxeBuilder({ page }).include('.mh-viewer').analyze()).violations.map((x) => `${x.id}: ${x.nodes[0]?.html.slice(0, 120)}`);
    check(`${w}px viewer: no accessibility faults`, !found.length, found.join(' | '));
    await page.keyboard.press('Escape');
    await v.waitFor({ state: 'detached' });
    check(`${w}px viewer: Escape closes it and the focus is back on the picture`, await pic.evaluate((el) => el === document.activeElement));
    await pic.click();
    await v.getByRole('button', { name: 'Fechar' }).click();
    await v.waitFor({ state: 'detached' });
    check(`${w}px viewer: no script errors`, !clean(s.errors).length, s.errors.join(' | '));
    await s.ctx.close();
  }
});
await part('photos-offline', async () => {
  const server = await startServer({ dir: dist, port: 0 });
  const s = await start({ base: server.url, serviceWorkers: 'allow', w: 440, h: 956 });
  const { page, ctx } = s;
  await s.go('/journey/W0005');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 200 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 50)); });
  await page.locator('.jg-pack').click();
  await page.locator('.jg-pack[data-on]').waitFor({ timeout: 40000 });
  await ctx.setOffline(true);
  server.close();
  await s.go('/journey/W0005');
  const c = card(page, 'W0005-poi-01');
  const small = await drawn(c.locator('.mh-portal-photo'));
  await openCard(page, 'W0005-poi-01');
  check('flight mode: the small and the large photo come from the pack', small > 0 && /atlas-501/.test(await c.locator('.mh-portal-photo').getAttribute('src')) && (await drawn(c.locator('.jg-photo img').first())) > 0, small);
  await c.locator('.mh-otherview > summary').click();
  check('flight mode: and so does the other view', (await drawn(c.locator('.mh-otherview img'))) > 0);
  await s.go('/journey/W0009');
  await page.locator('.jg-place').first().waitFor();
  for (const p of await page.locator('.jg-place').all()) await p.scrollIntoViewIfNeeded();
  const icons = await page.waitForFunction(() => !document.querySelector('.mh-portal') && document.querySelectorAll('.jg-place-ic svg').length === 5, null, { timeout: 8000 }).then(() => true, () => false);
  check('flight mode: a city that was not downloaded shows its icons', icons, `${await page.locator('.mh-portal').count()} gates`);
  await page.close();
  const again = await ctx.newPage();
  await again.goto(`${server.url}/journey/W0005`);
  check('flight mode: closed and opened again, the photo is there', (await drawn(again.locator('.mh-portal-photo').first())) > 0);
  check('photos-offline: no script errors', !clean(s.errors).length, s.errors.join(' | '));
  await ctx.close();
});

await part('offline', async () => {
  const server = await startServer({ dir: dist, port: 0 });
  const s = await start({ base: server.url, serviceWorkers: 'allow', at: '2031-05-07T02:00:00Z', permissions: ['geolocation'], geolocation: { latitude: 31.2401, longitude: 121.4902, accuracy: 15 } });
  const { page, ctx } = s;
  await s.go('/journey/W0003');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; for (let i = 0; i < 200 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 50)); });
  const chip = page.locator('.jg-pack');
  const onDevice = () => page.locator('.jg-pack[data-on]').waitFor({ timeout: 40000 }).then(() => true, () => false);

  // The download of the city, from the city. Interrupted, it says so and goes on where it was.
  await chip.waitFor();
  check('the city says how much there is to download', /Baixar \d+(,\d)? MB/.test(await text(chip)), await text(chip));
  server.state.delay = 25;
  await chip.click();
  await page.locator('.jg-pack .spin').waitFor();
  for (let i = 0; i < 100 && (await page.evaluate(async () => (await (await caches.open('meihua-packs-v1')).keys()).length)) < 12; i++) await page.waitForTimeout(40);
  await ctx.setOffline(true);
  await page.waitForFunction(() => !document.querySelector('.jg-pack .spin'), null, { timeout: 15000 });
  const halfway = await page.evaluate(async () => (await (await caches.open('meihua-packs-v1')).keys()).length);
  check('a lost connection stops it with a way to go on', halfway >= 12 && !/No aparelho/.test(await text(chip)), `${halfway} files, ${await text(chip)}`);
  await ctx.setOffline(false);
  server.state.delay = 0;
  server.state.log = [];
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  if (!(await page.locator('.jg-pack .spin, .jg-pack[data-on]').first().waitFor({ timeout: 3000 }).then(() => true, () => false))) await page.locator('button.jg-pack').click();
  check('it is completed without starting over', (await onDevice()) && server.state.log.filter((r) => /\.(mp3|webp)$/.test(r.path)).length <= json('dist/pwa/packs.json').packs.find((p) => p.packageId === 'city-W0003').files.length - halfway + 8, server.state.log.length);
  await s.go('/journey/W0004');
  await chip.click();
  check('Zhangjiajie is downloaded as well', await onDevice(), await text(chip));
  await bring(s);

  // From here on there is no network and no server.
  await ctx.setOffline(true);
  server.close();
  for (const [id, n] of [['W0003', 15], ['W0004', 6]]) {
    await s.go(`/journey/${id}`);
    await page.locator('.jg-next').waitFor();
    if (await page.locator('.jg-all').count()) await page.locator('.jg-all').click();
    await page.waitForFunction((x) => document.querySelectorAll('.jg-place').length >= x, n).catch(() => {});
    const art = await page.waitForFunction(() => document.querySelector('.city-hero-art')?.naturalWidth > 0, null, { timeout: 5000 }).then(() => true, () => false);
    check(`flight mode: ${id} opens from its address with its places and its picture`, (await page.locator('.jg-place').count()) === n && art, `${await page.locator('.jg-place').count()} places, picture ${art}`);
  }
  await s.go('/journey/W0003?poi=W0003-poi-01');
  await page.locator('.jg-place[data-open]').waitFor();
  const c = card(page, 'W0003-poi-01');
  await c.locator('.acts .audio-btn').click();
  check('flight mode: the name of the Bund is heard', await c.locator('.acts .audio-btn[data-state=playing]').waitFor().then(() => true, () => false));
  await c.locator('.jg-more > summary').first().click();
  check('flight mode: its photo is there', await page.waitForFunction(() => document.querySelector('.jg-place[data-open] details[open] img')?.naturalWidth > 0, null, { timeout: 5000 }).then(() => true, () => false));
  await c.locator('.acts .act').last().click();
  check('flight mode: the maps are named for what they are', (await page.locator('.sheet').innerText()).includes('Você está sem conexão'));
  await page.keyboard.press('Escape');
  await c.locator('.mh-seen').click();
  await until(page, (k) => k.visits.length === 1);
  await page.locator('.jg-day').nth(1).click();
  await page.locator('.jg-tools button').nth(2).click();
  await page.locator('.jg-return .jg-ways .btn-primary').click();
  // The clock of this visit is in 2031 and the one of the device is not: the reading counts as an old one.
  check('flight mode: the device is asked without a network', await page.locator('.jg-return .jg-pend, .jg-return .jg-reading p').first().waitFor().then(() => true, () => false));
  await page.keyboard.press('Escape');
  await s.go('/journey/plan');
  await page.locator('.jg-cal-day').first().waitFor();
  const hotel = page.locator('.jg-stay', { hasText: 'Pousada Exemplo Rio' });
  await hotel.locator('.act-main').click();
  check('flight mode: the hotel can be shown to a driver', (await page.locator('.jg-driver').innerText()).includes('示例街22号'));
  await page.keyboard.press('Escape');
  await page.reload();
  await page.locator('.jg-cal-day').first().waitFor();
  const k = await kept(page);
  check('flight mode: calendar and visits are there after a reload', k.plan.days.length === 10 && k.visits.join() === 'W0003-poi-01');
  await s.go('/journey/prepare');
  await page.locator('.jg-checks > li').first().waitFor();
  check('flight mode: the list of preparations opens', (await page.locator('.jg-checks > li').count()) === 8);
  await s.go('/journey/W0002');
  await page.locator('.jg-place').first().waitFor();
  const theirs = card(page, 'W0002-poi-07');
  await openCard(page, 'W0002-poi-07');
  await theirs.locator('.acts .audio-btn').click();
  await theirs.locator('[role=alert]').waitFor();
  check('flight mode: a city that was not downloaded still opens, and a missing voice says why', (await page.locator('.jg-place').count()) === 7 && /ainda não foi baixado/.test(await theirs.locator('[role=alert]').innerText()), await theirs.locator('[role=alert]').innerText());
  await page.close();
  const again = await ctx.newPage();
  await again.goto(`${server.url}/journey`);
  await again.locator('.jg-rows').waitFor();
  check('flight mode: closed and opened again, the trip is there', (await again.locator('.stops > li').count()) === 11);
  check('offline: no script errors', !clean(s.errors).length, s.errors.join(' | '));
  await ctx.close();

  // No room on the phone: said before anything is fetched, with the way to see more.
  const back = await startServer({ dir: dist, port: 0 });
  const tight = await start({ base: back.url, serviceWorkers: 'allow' });
  await tight.ctx.addInitScript(() => {
    const real = navigator.storage.estimate.bind(navigator.storage);
    navigator.storage.estimate = async () => { const e = await real(); return { ...e, quota: (e.usage ?? 0) + 1_000_000 }; };
  });
  await tight.go('/journey/W0003');
  await tight.page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await tight.page.locator('button.jg-pack').click();
  await tight.page.locator('.jg-pack', { hasText: 'Ver problema' }).waitFor();
  await tight.page.locator('.jg-pack').click();
  await tight.page.waitForURL('**/offline#city-W0003');
  check('without room the city says there is a problem and leads to it', (await tight.page.locator('[data-pack="city-W0003"] [role=alert]').innerText()).includes('Não há espaço'));
  await tight.ctx.close();
  back.close();
});

// ------------------------------------------------------------------ from the version before
await part('upgrade', async () => {
  // The database as the version before left it, with something in it.
  const old = (hold) =>
    new Promise((ok, no) => {
      const r = indexedDB.open('meihua', 1);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('settings', { keyPath: 'key' });
        db.createObjectStore('progress', { keyPath: 'id' });
        const ev = db.createObjectStore('learningEvents', { keyPath: 'eventId' });
        ev.createIndex('byTime', 'timestamp');
        ev.createIndex('byEntity', 'entityId');
        db.createObjectStore('learningState', { keyPath: 'key' });
        db.createObjectStore('sessions', { keyPath: 'id' });
        db.createObjectStore('favorites', { keyPath: 'id' });
        db.createObjectStore('travelPocket', { keyPath: 'id' });
        db.createObjectStore('recentEntries', { keyPath: 'id' });
        db.createObjectStore('bookmarks', { keyPath: 'id' });
        db.createObjectStore('downloadPackages', { keyPath: 'packageId' });
        db.createObjectStore('assetMetadata', { keyPath: 'url' });
        db.createObjectStore('contentVersions', { keyPath: 'id' });
        db.createObjectStore('backups', { keyPath: 'id' });
      };
      r.onerror = () => no(r.error);
      r.onsuccess = () => {
        const db = r.result;
        const tx = db.transaction(['favorites', 'travelPocket'], 'readwrite');
        tx.objectStore('favorites').put({ id: 'city:W0001', addedAt: 1, updatedAt: 1, pinned: true });
        tx.objectStore('travelPocket').put({ id: 'entry:E0087', addedAt: 1, updatedAt: 1, position: 1 });
        tx.oncomplete = () => {
          if (hold) window.__held = db;
          else db.close();
          ok(true);
        };
      };
    });
  const s = await start();
  const { page } = s;
  // A page of this address without the app: the database is made before the app ever opens it.
  await page.goto(`${s.base}/content/situations.json`);
  await page.evaluate(old, false);
  await bring(s);
  const now = await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('meihua'); r.onsuccess = () => { const db = r.result; const g = db.transaction('favorites').objectStore('favorites').getAll(); g.onsuccess = () => { ok({ version: db.version, stores: [...db.objectStoreNames], favorites: g.result }); db.close(); }; }; }));
  check('an older database grows by three stores and keeps the rest', now.version === 2 && ['journeyPlans', 'journeyVisits', 'journeyPins'].every((x) => now.stores.includes(x)) && now.stores.length === 16 && now.favorites[0]?.id === 'city:W0001' && now.favorites[0].pinned === true, JSON.stringify(now));
  await page.reload();
  await page.locator('.jg-cal-day').first().waitFor();
  check('and the second time there is nothing left to do', (await kept(page)).plan.days.length === 10);
  await s.ctx.close();

  // A window of the version before that does not let go: said in words, and over as soon as it is closed.
  const two = await start();
  const other = await two.ctx.newPage();
  await other.goto(`${two.base}/content/situations.json`);
  await other.evaluate(old, true);
  await two.page.goto(`${two.base}/journey/plan`);
  const wait = two.page.locator('.jg-notice', { hasText: 'Outra janela do Meihua' });
  check('while another window holds the older version, the page says so', await wait.waitFor().then(() => true, () => false), await two.page.locator('main').innerText());
  await other.close();
  check('and goes on by itself when it is closed', await two.page.locator('.jg-start').first().waitFor().then(() => true, () => false));
  await two.ctx.close();

  // A backup of the version before, brought in by this one.
  const b = await start();
  await b.go('/settings');
  const file = { format: 'meihua-backup', version: 1, createdAt: '2026-12-20T10:00:00.000Z', data: { settings: {}, progress: { v: 1, stamps: ['W0001'], known: [], order: null, routesSeen: [] }, favorites: [{ id: 'entry:W0304', addedAt: 5, updatedAt: 5, pinned: false }], travelPocket: [], recentEntries: [], bookmarks: [], learningEvents: [], learningState: [], sessions: [] } };
  await b.page.getByTestId('backup-input').setInputFiles(asFile(file, 'meihua-backup.json'));
  await b.page.locator('.backup-preview .backup-actions button').first().click();
  const k = await until(b.page, (x) => x.favorites.length === 1);
  check('a backup of the version before is still read', k.favorites.join() === 'entry:W0304' && !k.plan, JSON.stringify(k));
  await b.ctx.close();
});

// ------------------------------------------------------------------ switched off
await part('rollback', async () => {
  const temp = mkdtempSync(join(tmpdir(), 'meihua-rollback-'));
  try {
    const vite = join(root, 'node_modules/vite/bin/vite.js');
    execFileSync(process.execPath, [vite, 'build', '--outDir', join(temp, 'dist'), '--emptyOutDir', '--logLevel', 'error'], { cwd: root, stdio: 'pipe', env: { ...process.env, VITE_JOURNEY_GUIDE: 'off', MEIHUA_PUBLIC: '1' } });
    const server = await startServer({ dir: dist, port: 0 });
    const s = await start({ base: server.url });
    const { page } = s;
    await bring(s);
    const plan = JSON.stringify(await kept(page));
    server.state.dir = join(temp, 'dist');
    await s.go('/journey');
    check('switched off, the itinerary is the one of before', (await page.locator('.stops > li').count()) === 11 && (await page.locator('.jg-rows, .jg-now').count()) === 0 && (await page.locator('.dest').count()) === 1);
    await s.go('/journey/W0003');
    check('so is the page of a city', (await page.locator('article.highlight').count()) > 0 && (await page.locator('.jg-place, .jg-bar').count()) === 0 && (await page.locator('.stamp-box').count()) === 1);
    await page.goto(`${server.url}/journey/plan`);
    await page.locator('main').waitFor();
    await page.waitForTimeout(400);
    check('the pages of the plan are not there, and the app says so', (await page.locator('.jg-plan').count()) === 0 && (await page.locator('main').innerText()).trim().length > 0, await page.locator('main').innerText());
    check('the trip stays on the device, untouched', JSON.stringify(await kept(page)) === plan);
    server.state.dir = dist;
    await s.go('/journey/plan');
    await page.locator('.jg-cal-day').first().waitFor();
    check('switched on again, it is all there', JSON.stringify(await kept(page)) === plan);
    check('rollback: no script errors', !clean(s.errors).length, s.errors.join(' | '));
    await s.ctx.close();
    server.close();
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ suite: 'journey', parts: only, total: results.length, failed: failed.length, results }, null, 1));
process.exit(failed.length ? 1 : 0);
