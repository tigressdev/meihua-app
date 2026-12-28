// The app without a network, in a real Chrome with its real service worker, against the production build.
// Each part has its own server and its own browser profile. Run through scripts/e2e-all.mjs (suite "offline").
//   E2E_ONLY=install,resume,update   E2E_JSON=<file>   SHOTS=<folder>   CHROME_PATH=<chrome>
import { chromium } from 'playwright-core';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { knowsXiaomei } from './lib/visitor.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const only = (process.env.E2E_ONLY ?? 'install,resume,update,limits').split(',');
const SHOTS = process.env.SHOTS ?? join(root, 'e2e-shots');
mkdirSync(SHOTS, { recursive: true });
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 600) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${String(detail).slice(0, 600)}`}`);
};
const packs = JSON.parse(readFileSync(join(dist, 'pwa/packs.json'), 'utf8'));
const packFiles = (id) => packs.packs.find((p) => p.packageId === id).files.map((i) => packs.files[i][0]);

const browser = await chromium.launch({ executablePath: chrome, args: ['--disable-gpu', '--autoplay-policy=no-user-gesture-required'] });
const open = async (server, viewport = { width: 390, height: 844 }, extra = {}) => {
  const ctx = await knowsXiaomei(await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'pt-BR', reducedMotion: 'reduce', ...extra }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { ctx, page, errors, url: server.url };
};
const ready = (page) => page.evaluate(async () => {
  await navigator.serviceWorker.ready;
  for (let i = 0; i < 200 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 50));
  return !!navigator.serviceWorker.controller;
});
const status = (page, id, want, timeout = 60000) => page.locator(`[data-pack="${id}"][data-status="${want}"]`).waitFor({ timeout }).then(() => true, () => false);
/** A clip through the real <audio> element: loads, plays, jumps. */
const tryAudio = (page, url, at) =>
  page.evaluate(async ([src, t]) => {
    const a = new Audio(src);
    a.muted = true;
    a.preload = 'auto';
    const ev = (n) => new Promise((ok, no) => { a.addEventListener(n, ok, { once: true }); a.addEventListener('error', () => no(new Error(`media error ${a.error?.code}`)), { once: true }); setTimeout(() => no(new Error(`no ${n}`)), 8000); });
    try {
      await Promise.all([ev('loadedmetadata'), a.load()]);
      const to = t ?? a.duration / 2;
      const seeked = ev('seeked');
      a.currentTime = to;
      await seeked;
      await a.play();
      await new Promise((r) => setTimeout(r, 250));
      a.pause();
      return { duration: a.duration, asked: to, at: a.currentTime };
    } catch (e) {
      return { error: String(e.message ?? e) };
    }
  }, [url, at]);

// ------------------------------------------------------------------ install, download, live offline
if (only.includes('install')) {
  const server = await startServer({ dir: dist, port: 0 });
  server.state.log = [];
  const { ctx, page, errors } = await open(server);
  await page.goto(`${server.url}/`);
  await page.waitForURL('**/dictionary');
  await page.locator('.results li').first().waitFor();
  check('first visit: the service worker takes over', await ready(page));
  // Only the drawings of the app itself: three of the first visit with Xiaomei, the twelve stamps, which one page shows together,
  // and those of the readings of Culture, which come with their words.
  const stamps = packs.files.filter(([u]) => u.startsWith('/meihua/stamps/'));
  const ink = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.webp')).map((f) => [`/assets/${f}`, statSync(join(dist, 'assets', f)).size]);
  const own = new Set([...stamps, ...ink].map(([u]) => u));
  const pictures = server.state.log.filter((r) => /\.(mp3|webp)$/.test(r.path)).map((r) => r.path);
  const heavy = pictures.filter((p) => !own.has(p));
  check('first visit downloads no sound or picture on its own', heavy.length <= 3, heavy.join(', '));
  check('the twelve stamps weigh less than half a megabyte', stamps.length === 12 && stamps.reduce((n, [, bytes]) => n + bytes, 0) < 500 * 1024, stamps.join(' '));
  const weight = ink.reduce((n, [, bytes]) => n + bytes, 0);
  check('the 25 drawings of Culture come once and weigh less than a megabyte', ink.length === 25 && weight < 1024 * 1024 && ink.every(([u]) => pictures.filter((p) => p === u).length === 1), `${ink.length} files, ${weight} bytes`);

  const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
  check('manifest: name, start and colours', manifest.name === 'Meihua' && manifest.start_url === '/dictionary' && manifest.display === 'standalone' && manifest.theme_color === '#F7F6F2' && manifest.background_color === '#F7F6F2' && manifest.lang === 'pt-BR', JSON.stringify(manifest));
  const icons = await page.evaluate(async (list) => {
    const out = [];
    for (const src of list) {
      const img = new Image();
      img.src = src;
      await img.decode().catch(() => {});
      out.push([src, img.naturalWidth]);
    }
    return out;
  }, [...manifest.icons.map((i) => i.src), await page.locator('link[rel=apple-touch-icon]').getAttribute('href')]);
  check('icons load at 192, 512, 512 maskable and 180', icons.map((i) => i[1]).join() === '192,512,512,180', JSON.stringify(icons));
  const cdp = await ctx.newCDPSession(page);
  const install = await cdp.send('Page.getInstallabilityErrors').catch(() => null);
  const installErrors = (install?.installabilityErrors ?? []).filter((e) => e.errorId !== 'in-incognito');
  check('Chrome finds nothing against installing it', installErrors.length === 0, JSON.stringify(installErrors));

  // Essential pack: complete, and asked of the worker itself.
  await page.goto(`${server.url}/offline`);
  await page.locator('.app-state[data-state="ready"]').waitFor({ timeout: 30000 }).catch(() => {});
  check('downloads page says the app is stored', (await page.locator('.app-state').getAttribute('data-state')) === 'ready', await page.locator('.app-state').innerText());
  const cached = await page.evaluate(async () => {
    const name = (await caches.keys()).find((k) => k.startsWith('meihua-app-'));
    return (await (await caches.open(name)).keys()).length;
  });
  check('every file of the app is in the cache', cached === packs.packs.find((p) => p.packageId === 'essential').files.length + 1, cached);

  // Travel pack, from the page, with its button.
  const travel = page.locator('[data-pack="travel"]');
  const clipsInTravel = packFiles('travel').filter((u) => u.endsWith('.mp3')).length;
  check('travel pack shows its real size', new RegExp(`\\b\\d+(,\\d)? MB · ${clipsInTravel} áudios`).test(await travel.innerText()), await travel.innerText());
  await travel.getByRole('button', { name: 'Baixar' }).click();
  check('travel pack downloads', await status(page, 'travel', 'installed'), await travel.innerText());
  await page.locator('[data-pack="culture"]').getByRole('button', { name: 'Baixar' }).click();
  check('culture pack downloads', await status(page, 'culture', 'installed'));
  await page.getByRole('button', { name: 'Começar o ensaio' }).click();
  await page.locator('.rehearsal-result[data-ok]').waitFor({ timeout: 60000 });
  check('rehearsal without the network passes', (await page.locator('.rehearsal-result').getAttribute('data-ok')) === 'true', await page.locator('.rehearsal-result').innerText());
  await page.screenshot({ path: `${SHOTS}/downloads-390.png`, fullPage: true });

  const doubled = await page.evaluate(async () => (await (await caches.open('meihua-seen-v1')).keys()).length);
  check('downloaded files are not stored a second time', doubled < 5, doubled);

  // Now with no network at all: the server is gone too, so nothing can answer by accident.
  await ctx.setOffline(true);
  server.close();
  await page.reload();
  await page.getByRole('heading', { level: 1 }).waitFor();
  check('offline: reload works', (await page.locator('h1').innerText()).includes('offline'));
  await page.goto(`${server.url}/travel/scene-hotel`);
  await page.locator('.phrase-card, .travel-phrase, main button').first().waitFor();
  check('offline: an inner address opens directly', (await page.locator('main h1').count()) === 1, await page.locator('main').innerText().then((x) => x.slice(0, 200)));
  const clip = packFiles('travel').find((u) => u.endsWith('.mp3'));
  const sound = await tryAudio(page, clip);
  check('offline: a downloaded clip plays and seeks', !sound.error && sound.duration > 0.3 && sound.at >= sound.asked - 0.05, JSON.stringify(sound));
  const absent = await page.evaluate(async (u) => { const r = await fetch(u); return [r.status, r.headers.get('content-type')]; }, packFiles('audio').find((u) => !packFiles('travel').includes(u) && !packFiles('culture').includes(u)));
  check('offline: a clip that was not downloaded fails as a file, not as a page', absent[0] === 504 && !String(absent[1]).includes('html'), JSON.stringify(absent));

  await page.goto(`${server.url}/culture/history/north-south`);
  await page.waitForFunction(() => document.querySelector('figure.mh-photo img')?.naturalWidth > 0, null, { timeout: 8000 }).catch(() => {});
  const photo = await page.locator('figure.mh-photo img').first().evaluate((i) => [i.currentSrc, i.naturalWidth]);
  check('offline: the documentary photo shows', photo[1] > 0 && photo[0].includes('/culture/'), JSON.stringify(photo));

  await page.goto(`${server.url}/search?q=janela`);
  await page.locator('.results', { hasText: '窗' }).first().waitFor({ timeout: 8000 }).catch(() => {});
  check('offline: search finds a word', (await page.locator('main').innerText()).includes('窗'));
  await page.goto(`${server.url}/journey/W0001`);
  await page.getByRole('button', { name: /Carimbar visita/ }).first().click({ timeout: 8000 });
  await page.waitForTimeout(400);
  await page.reload();
  await page.locator('main h1').waitFor();
  check('offline: progress is kept over a reload', (await page.evaluate(() => JSON.parse(localStorage.getItem('meihua.progress')).stamps.length)) === 1);
  const durable = await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('meihua'); r.onsuccess = () => { const g = r.result.transaction('progress').objectStore('progress').get('travel'); g.onsuccess = () => { ok(g.result?.stamps?.length ?? 0); r.result.close(); }; }; r.onerror = () => ok(-1); }));
  check('offline: progress is in IndexedDB as well', durable === 1, durable);
  await page.waitForFunction(() => document.querySelector('.prefs-toggle').textContent.includes('Sem conexão'), null, { timeout: 8000 }).catch(() => {});
  check('offline: the menu says so', (await page.locator('.prefs-toggle').innerText()).includes('Sem conexão'), await page.evaluate(() => `onLine=${navigator.onLine} ${document.querySelector('.prefs-toggle').outerHTML.slice(-200)}`));

  // Favourites and practice, started and finished without a network.
  await page.goto(`${server.url}/e/W0320`);
  await page.locator('.entry-actions .save-btn').click();
  await page.waitForTimeout(300);
  await page.goto(`${server.url}/pocket`);
  await page.locator('.fav-row').first().waitFor();
  await page.reload();
  await page.locator('.fav-row').first().waitFor();
  check('offline: a favourite is saved and still there after a reload', (await page.locator('.fav-row').count()) === 1);
  // Travel and culture are on the device; everything else is not. Clips are named after their sound, not after
  // the entry: the index says which is whose.
  const heard = [...packFiles('travel'), ...packFiles('culture')].filter((u) => u.endsWith('.mp3'));
  const clips = JSON.parse(readFileSync(join(dist, 'content/audio-index.json'), 'utf8')).clips.filter(([, , voice]) => voice === 0);
  const onDevice = (id) => clips.some(([file, , , refs]) => refs.includes(id) && heard.some((u) => u.includes(file)));
  const sessionsOf = () => page.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); });
    const all = await new Promise((ok) => { const r = db.transaction('sessions').objectStore('sessions').getAll(); r.onsuccess = () => ok(r.result); });
    db.close();
    return all.sort((a, b) => b.createdAt - a.createdAt);
  });
  await page.goto(`${server.url}/dictionary/review?modo=scene&id=scene-hotel`);
  await page.locator('.px-main').getByRole('button', { name: '20', exact: true }).click();
  await page.locator('.px-main').getByRole('button', { name: 'Começar' }).click();
  await page.locator('.px-session').waitFor();
  const { queue } = (await sessionsOf())[0];
  const listening = queue.filter((k) => k.startsWith('listening|')).map((k) => k.split('|')[1]);
  check('offline: practice is planned from the content on the device', queue.filter((k) => !k.startsWith('intro|')).length === 20, queue.length);
  check('offline: only downloaded clips are asked about', listening.every(onDevice), listening.join(' '));

  // One session, answered to the end: a clip that is here, one that is not, and a reload in the middle.
  const here = clips.flatMap(([, , , refs]) => refs).find((id) => /^E/.test(id) && onDevice(id));
  const away = clips.flatMap(([, , , refs]) => refs).find((id) => /^W/.test(id) && !onDevice(id));
  await page.evaluate(async (list) => {
    const db = await new Promise((ok) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); });
    const now = Date.now();
    const tx = db.transaction('sessions', 'readwrite');
    tx.objectStore('sessions').put({ id: 'offline-1', createdAt: now, updatedAt: now, finishedAt: null, plan: { mode: 'today', size: 5, seed: 3 }, queue: list, position: 0, answers: [], activeMs: 0 });
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  }, [`listening|${away}`, `listening|${here}`, 'recognition|W0320', 'reading|W0305', 'tones|W0053', 'radical|C0043']);
  await page.goto(`${server.url}/dictionary/review?s=offline-1`);
  await page.locator('.px-listening').waitFor();
  check('offline: a question whose clip is not here is passed over', (await sessionsOf()).find((x) => x.id === 'offline-1').position === 1);
  await page.locator('.px-sound .audio-btn').click();
  check('offline: the clip of a listening question plays', await page.locator('.px-sound .audio-btn', { hasText: 'Pausar' }).waitFor({ timeout: 5000 }).then(() => true, () => false));
  for (let i = 0; i < 30 && !(await page.locator('.px-result').count()); i++) {
    await page.locator('.px-choice').first().click();
    await page.locator('.px-next .btn').click();
    await page.waitForTimeout(50);
    if (i === 1) { await page.reload(); await page.locator('.px').waitFor(); }
  }
  check('offline: the session runs to its summary, over a reload in the middle', (await page.locator('.px-result').count()) === 1);
  const learnt = () => page.evaluate(async () => {
    const db = await new Promise((ok) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); });
    const count = (s) => new Promise((ok) => { const r = db.transaction(s).objectStore(s).count(); r.onsuccess = () => ok(r.result); });
    const n = [await count('learningEvents'), await count('learningState')];
    db.close();
    return n;
  });
  const [events, states] = await learnt();
  await page.reload();
  await page.locator('.px-result').waitFor();
  check('offline: answers and review dates are kept', events >= 5 && states >= 5 && (await learnt()).join() === `${events},${states}`, `${events} ${states}`);
  await page.screenshot({ path: `${SHOTS}/offline-practice-390.png`, fullPage: true });

  await page.goto(`${server.url}/song`);
  await page.locator('main h1, .song').first().waitFor();
  check('offline: the music page opens', (await page.locator('main').innerText()).includes('一剪梅'));

  // Closed and opened again, still without a network.
  await page.close();
  const again = await ctx.newPage();
  await again.goto(`${server.url}/dictionary`);
  await again.locator('.results li').first().waitFor();
  check('offline: the app opens again after being closed', (await again.locator('.results li').count()) > 5);
  await again.screenshot({ path: `${SHOTS}/offline-dictionary-390.png` });
  const back = await startServer({ dir: dist, port: server.port });
  await ctx.setOffline(false);
  await again.evaluate(() => window.dispatchEvent(new Event('online')));
  await again.waitForFunction(() => !document.querySelector('.prefs-toggle').textContent.includes('Sem conexão'), null, { timeout: 8000 }).catch(() => {});
  check('back online: the menu follows', !(await again.locator('.prefs-toggle').innerText()).includes('Sem conexão'));
  const live = await again.evaluate(async (u) => (await fetch(u)).status, packFiles('audio').find((u) => !packFiles('travel').includes(u)));
  check('back online: everything else is reachable again', live === 200, live);
  check('no script error during the whole trip', errors.length === 0, errors.join(' | '));
  await ctx.close();
  back.close();
}

// ------------------------------------------------------------------ interrupted downloads
if (only.includes('resume')) {
  const server = await startServer({ dir: dist, port: 0 });
  const { ctx, page } = await open(server);
  await page.goto(`${server.url}/offline`);
  await ready(page);
  server.state.delay = 15;
  const pack = page.locator('[data-pack="journey"]');
  const have = () => page.evaluate(async () => (await (await caches.open('meihua-packs-v1')).keys()).length);
  await pack.getByRole('button', { name: 'Baixar' }).click();
  for (let i = 0; i < 100 && (await have()) < 15; i++) await page.waitForTimeout(40);
  await pack.getByRole('button', { name: 'Pausar' }).click();
  check('pause stops the download', await status(page, 'journey', 'paused', 5000), await pack.innerText());
  const n1 = await have();
  await page.waitForTimeout(400);
  check('nothing arrives while paused', (await have()) === n1 && n1 > 0 && n1 < packFiles('journey').length, n1);
  await page.reload();
  check('a paused download is remembered after a reload', await status(page, 'journey', 'paused', 8000));
  server.state.log = [];
  await pack.getByRole('button', { name: 'Continuar' }).click();
  for (let i = 0; i < 100 && (await have()) < n1 + 15; i++) await page.waitForTimeout(40);
  await ctx.setOffline(true);
  check('losing the network pauses by itself and explains', (await status(page, 'journey', 'paused', 15000)) && (await pack.innerText()).includes('A internet caiu'), await pack.innerText());
  await ctx.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  check('it goes on by itself when the network is back', await status(page, 'journey', 'installed'), await pack.innerText());
  const asked = server.state.log.filter((r) => /\.(mp3|webp)$/.test(r.path)).map((r) => r.path);
  check('files that had arrived are not fetched again', asked.length <= packFiles('journey').length - n1 + 8, `${asked.length} requests for ${packFiles('journey').length - n1} missing files`);

  // Damage one stored file and delete another: found, named and repaired.
  await page.evaluate(async () => {
    const c = await caches.open('meihua-packs-v1');
    const [a, b] = await c.keys();
    const old = await c.match(a);
    await c.put(a, new Response('broken', { headers: old.headers }));
    await c.delete(b);
  });
  await pack.getByRole('button', { name: 'Conferir' }).click();
  check('a check finds the damage', await status(page, 'journey', 'damaged', 20000), await pack.innerText());
  await pack.getByRole('button', { name: 'Reparar' }).click();
  check('repair makes it whole', await status(page, 'journey', 'installed', 20000));

  // Shared files survive the removal of one pack.
  await page.locator('[data-pack="city-W0001"]').getByRole('button', { name: /Baixar/ }).click();
  await status(page, 'city-W0001', 'installed', 20000);
  await pack.getByRole('button', { name: 'Remover' }).click();
  await pack.locator('.pack-ask').getByRole('button', { name: 'Remover' }).click();
  await status(page, 'journey', 'absent', 10000);
  const beijing = await page.locator('[data-pack="city-W0001"]').getAttribute('data-status');
  check('removing one pack leaves the other whole', beijing === 'installed' && (await have()) === packFiles('city-W0001').length, `${beijing} ${await have()} of ${packFiles('city-W0001').length}`);
  await ctx.close();
  server.close();
}

// ------------------------------------------------------------------ new version, good and broken
if (only.includes('update')) {
  // A second build: one text changed, everything else the same.
  const temp = mkdtempSync(join(tmpdir(), 'meihua-update-'));
  const next = join(temp, 'dist');
  cpSync(dist, next, { recursive: true, filter: (f) => !/[\\/]audio[\\/]zh-CN[\\/](words|characters)/.test(f) });
  const cultureFile = join(next, 'content/culture-extension.json');
  const culture = JSON.parse(readFileSync(cultureFile, 'utf8'));
  culture[0].title['pt-BR'] = 'Título da versão nova';
  writeFileSync(cultureFile, JSON.stringify(culture));
  execFileSync(process.execPath, [join(root, 'scripts/build-pwa.mjs'), `--dir=${next}`], { cwd: root, stdio: 'ignore' });

  const server = await startServer({ dir: dist, port: 0 });
  const { ctx, page, errors } = await open(server);
  const title = async () => {
    await page.goto(`${server.url}/culture/history/north-south`);
    await page.locator('main h1').waitFor();
    return page.locator('main h1').innerText();
  };
  await page.goto(`${server.url}/dictionary`);
  await ready(page);
  check('version one is in use', (await title()) === 'Duas capitais, uma direção');

  // A deployment that breaks half way: the old version must stay whole.
  server.state.dir = next;
  server.state.fail = /culture-extension\.json$/;
  await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); });
  await page.waitForTimeout(1500);
  check('a broken update offers nothing', (await page.locator('.update-bar').count()) === 0);
  await ctx.setOffline(true);
  check('a broken update leaves the old version working offline', (await title()) === 'Duas capitais, uma direção');
  await ctx.setOffline(false);

  // The same deployment, repaired.
  server.state.fail = null;
  server.state.log = [];
  await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); });
  await page.locator('.update-bar').waitFor({ timeout: 20000 }).catch(() => {});
  check('a good update is announced', (await page.locator('.update-bar').count()) === 1);
  const fetched = server.state.log.filter((r) => r.path !== '/sw.js').map((r) => r.path);
  check('the update fetches only what changed', fetched.length <= 4 && fetched.includes('/content/culture-extension.json'), fetched.join(', '));
  check('until accepted, the old version stays', (await title()) === 'Duas capitais, uma direção');
  await page.locator('.update-bar').waitFor();
  await Promise.all([page.waitForEvent('load'), page.locator('.update-bar').getByRole('button', { name: 'Atualizar' }).click()]);
  await page.locator('main h1').waitFor();
  check('accepting it shows the new version', (await title()) === 'Título da versão nova', await title());
  const caches1 = await page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('meihua-app-')).length);
  check('the old version is cleared away', caches1 === 1, caches1);
  await ctx.setOffline(true);
  check('the new version works offline', (await title()) === 'Título da versão nova');
  check('no script error during the updates', errors.length === 0, errors.join(' | '));
  await ctx.close();
  server.close();
  rmSync(temp, { recursive: true, force: true });
}

// ------------------------------------------------------------------ little room, no worker, iPhone hint
if (only.includes('limits')) {
  const server = await startServer({ dir: dist, port: 0 });
  {
    const { ctx, page } = await open(server);
    await page.addInitScript(() => {
      const real = navigator.storage.estimate.bind(navigator.storage);
      navigator.storage.estimate = async () => { const e = await real(); return { ...e, quota: (e.usage ?? 0) + 1_000_000 }; };
    });
    await page.goto(`${server.url}/offline`);
    await page.locator('[data-pack="audio"]').getByRole('button', { name: 'Baixar' }).click();
    const text = await page.locator('[data-pack="audio"] [role="alert"]').innerText({ timeout: 8000 }).catch(() => '');
    check('too little space: said before downloading', text.includes('Não há espaço'), text);
    check('too little space: the app keeps working', await page.goto(`${server.url}/dictionary`).then(() => page.locator('.results li').first().waitFor()).then(() => true));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(server);
    // The disk fills up in the middle of a download.
    await page.addInitScript(() => {
      const put = Cache.prototype.put;
      let n = 0;
      Cache.prototype.put = function (...a) { return ++n > 12 ? Promise.reject(new DOMException('full', 'QuotaExceededError')) : put.apply(this, a); };
    });
    await page.goto(`${server.url}/offline`);
    await page.locator('[data-pack="culture"]').getByRole('button', { name: 'Baixar' }).click();
    const text = await page.locator('[data-pack="culture"] [role="alert"]').innerText({ timeout: 15000 }).catch(() => '');
    check('disk full half way: explained, nothing lost', text.includes('O que já chegou continua valendo') && (await page.locator('[data-pack="culture"]').getAttribute('data-status')) === 'partial', text);
    await ctx.close();
  }
  {
    // No service worker (private window, http address): the app must still open, online, and say what it cannot do.
    const { ctx, page, errors } = await open(server, undefined, { serviceWorkers: 'block' });
    await page.goto(`${server.url}/offline`);
    await page.locator('main h1').waitFor();
    await page.goto(`${server.url}/dictionary`);
    await page.locator('.results li').first().waitFor();
    check('without a service worker the app works online', errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(server, { width: 393, height: 852 }, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1', hasTouch: true, isMobile: true });
    await page.goto(`${server.url}/offline`);
    check('on an iPhone the page says to install first', (await page.locator('.install-hint').innerText({ timeout: 8000 }).catch(() => '')).includes('Tela de Início'));
    await page.screenshot({ path: `${SHOTS}/downloads-iphone.png`, fullPage: true });
    await ctx.close();
  }
  // Every address of vercel.json: missing files are 404, never the page.
  for (const p of ['/audio/zh-CN/words/none.mp3', '/art/none.webp', '/culture/none.webp', '/media/song/none.mp3', '/content/none.json', '/assets/none.js', '/pwa/none.json', '/none.webmanifest']) {
    const r = await fetch(server.url + p);
    check(`missing file answers 404: ${p}`, r.status === 404, r.status);
  }
  for (const p of ['/dictionary', '/culture/history', '/g/%E7%88%B1', '/offline', '/travel/scene-hotel']) {
    const r = await fetch(server.url + p);
    check(`page address answers the app: ${p}`, r.status === 200 && (r.headers.get('content-type') ?? '').includes('html'), r.status);
  }
  server.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ suite: 'offline', parts: only, total: results.length, failed: failed.length, results }, null, 1));
process.exit(failed.length ? 1 : 0);
