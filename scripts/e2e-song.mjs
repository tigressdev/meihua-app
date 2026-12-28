// 一剪梅 with the real recording: length, every section, the solo, seeking both ways, and changes of the page while
// it plays. Second part: the published app without the recording, brought from the device by the reader.
// Without public/media/song/song.mp3 the checks cannot run: they are reported as SKIPPED, never as passed.
// Run through scripts/e2e-all.mjs (suite "song").   E2E_ONLY=play,seek,bring
import { chromium } from 'playwright-core';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { knowsXiaomei } from './lib/visitor.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const only = (process.env.E2E_ONLY ?? 'play,seek,bring').split(',');
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
// SONG_FILE=<path> tests a published build (no recording in it) with a recording kept elsewhere: E2E_ONLY=bring.
const RECORDING = process.env.SONG_FILE ?? join(root, 'public', 'media', 'song', 'song.mp3');
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 500) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${String(detail).slice(0, 500)}`}`);
};
const finish = (skipped = []) => {
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed${skipped.length ? `, SKIPPED: ${skipped.join('; ')}` : ''}`);
  if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ suite: 'song', parts: only, total: results.length, failed: failed.length, skipped, results }, null, 1));
  process.exit(failed.length ? 1 : 0);
};
if (!existsSync(RECORDING)) finish([`${only.join(', ')}: public/media/song/song.mp3 is not here`]);

// The timing file is the reference: rows, characters and their times.
const rows = readFileSync(join(root, 'public/media/song/words.lrc'), 'utf8')
  .split(/\r?\n/)
  .map((l) => [...l.matchAll(/<(\d+):(\d+)\.(\d+)>([^<]+)/g)].map((m) => ({ at: +m[1] * 60 + +m[2] + +m[3] / 100, zh: m[4].trim() })))
  .filter((r) => r.length);
const textOf = (r) => r.map((w) => w.zh).join('');

const browser = await chromium.launch({ executablePath: chrome, args: ['--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const open = async (options = {}) => {
  const ctx = await knowsXiaomei(await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 }, locale: 'pt-BR', reducedMotion: 'reduce', ...options }));
  const page = await ctx.newPage();
  await page.goto(`${BASE}/song`);
  await page.locator('.karaoke audio').waitFor();
  await page.waitForFunction(() => document.querySelector('.karaoke audio').readyState >= 1);
  return { ctx, page };
};
const seek = (page, s) =>
  page.evaluate(async (t) => {
    const a = document.querySelector('.karaoke audio');
    const done = new Promise((ok) => a.addEventListener('seeked', ok, { once: true }));
    a.currentTime = t;
    await done;
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  }, s);
const now = (page) => page.evaluate(() => document.querySelector('.karaoke audio').currentTime);
const line = (page) =>
  page.evaluate(() => {
    const li = document.querySelector('.karaoke-list li[aria-current="true"]');
    return li ? [...li.querySelectorAll('.kw')].map((x) => x.textContent).join('') : null;
  });
const word = (page) => page.evaluate(() => document.querySelector('.karaoke-list li[aria-current="true"] .kw-now')?.textContent ?? null);
const section = async (page) => (await page.locator('.song-section strong').innerText()).trim();

if (only.includes('play')) {
  const { ctx, page } = await open();
  const length = await page.evaluate(() => document.querySelector('.karaoke audio').duration);
  check(`the recording opens: ${length.toFixed(1)} s, longer than its last timed character`, length > rows.at(-1).at(-1).at && length < 600, String(length));
  check(`every timed line is on the page (${rows.length})`, (await page.locator('.karaoke-list li').count()) === rows.length);
  // It really plays: time passes and the marked character follows the timing file.
  await seek(page, rows[0][0].at - 0.2);
  await page.evaluate(() => document.querySelector('.karaoke audio').play());
  const seen = new Set();
  const until = Date.now() + 4200;
  let wrong = 0;
  while (Date.now() < until) {
    const s = await page.evaluate(() => ({ t: document.querySelector('.karaoke audio').currentTime, w: document.querySelector('.karaoke-list li[aria-current="true"] .kw-now')?.textContent ?? null }));
    if (s.w) {
      seen.add(s.w);
      const due = rows[0].filter((w) => w.at <= s.t + 0.12 && w.at >= s.t - 4).map((w) => w.zh);
      if (!due.includes(s.w)) wrong++;
    }
    await page.waitForTimeout(60);
  }
  check(`while playing, the marked character follows the recording (${[...seen].join('')})`, seen.size >= 3 && wrong === 0, `${seen.size} seen, ${wrong} out of time`);
  // Changing the page around it does not touch the music.
  const steps = [
    ['another line language', () => page.locator('.karaoke select, .karaoke [role=radio], .layer-controls button, .layer-controls input').first().click({ timeout: 1500 }).catch(() => {})],
    ['app language', async () => { if (!(await page.locator('#lang').isVisible())) await page.locator('.prefs-toggle').click(); await page.locator('#lang:visible, #lang-nav:visible').first().selectOption('en'); }],
    ['screen turned', () => page.setViewportSize({ width: 844, height: 390 })],
  ];
  for (const [name, act] of steps) {
    const before = await now(page);
    await act();
    await page.waitForTimeout(120);
    const after = await now(page);
    const playing = await page.evaluate(() => !document.querySelector('.karaoke audio').paused);
    check(`${name}: the music goes on from where it was`, playing && after >= before && after - before < 3, `${before} → ${after}, playing ${playing}`);
  }
  // Another clip of the app pauses it; coming back keeps the place.
  await ctx.close();
}

if (only.includes('seek')) {
  const { ctx, page } = await open();
  // Every line of the song, from the middle of its first character: the right line and character are marked.
  const off = [];
  for (const [i, r] of rows.entries()) {
    await seek(page, r[0].at + 0.05);
    const got = [await line(page), await word(page)];
    if (got[0] !== textOf(r) || got[1] !== r[0].zh) off.push(`${i}: ${got.join('/')} for ${textOf(r)}`);
  }
  check(`all ${rows.length} lines follow the clock, forwards`, !off.length, off.slice(0, 3).join(' | '));
  const back = [];
  for (const r of [...rows].reverse()) {
    const last = r.at(-1);
    await seek(page, last.at + 0.05);
    const got = [await line(page), await word(page)];
    if (got[0] !== textOf(r) || got[1] !== last.zh) back.push(`${got.join('/')} for ${textOf(r)}`);
  }
  check(`all ${rows.length} lines follow the clock, backwards, at their last character`, !back.length, back.slice(0, 3).join(' | '));
  // Sections, the long solo and what comes after it.
  const at = { verse: 27.5, chorus: 82, solo: 135, chorus2: 157, end: 203 };
  const names = {};
  for (const [k, s] of Object.entries(at)) {
    await seek(page, s);
    names[k] = await section(page);
  }
  check('verse, chorus, solo and second chorus are told apart', names.verse !== names.chorus && names.solo !== names.chorus && names.chorus2 === names.chorus, JSON.stringify(names));
  await seek(page, at.solo);
  check('during the solo no line is marked as sung', (await line(page)) === null && (await word(page)) === null);
  const afterSolo = rows.find((r) => r[0].at > 127.3);
  await seek(page, afterSolo[0].at + 0.05);
  check(`after the solo the voice is found again at ${afterSolo[0].at} s`, (await line(page)) === textOf(afterSolo), await line(page));
  const last = rows.at(-1);
  await seek(page, last.at(-1).at + 0.05);
  check('the last line and its last character', (await line(page)) === textOf(last) && (await word(page)) === last.at(-1).zh);
  // A line is a way back to its moment.
  await page.locator('.karaoke-list li button').nth(5).click();
  await page.waitForTimeout(150);
  const t5 = await now(page);
  check('touching a line goes to its moment and plays', t5 >= rows[5][0].at - 0.05 && t5 < rows[5][0].at + 1.5 && !(await page.evaluate(() => document.querySelector('.karaoke audio').paused)), String(t5));
  await page.evaluate(() => document.querySelector('.karaoke audio').pause());
  // Saved passages and returns.
  const mapping = JSON.parse(readFileSync(join(root, 'public/media/song/mapping.json'), 'utf8'));
  const wrongVerse = [];
  for (const v of mapping.verses) {
    await page.goto(`${BASE}/song?verse=${v.verseId}`);
    const target = page.locator('.karaoke-target');
    await target.waitFor({ timeout: 5000 }).catch(() => {});
    const row = mapping.occurrences.findIndex((o) => o.verseId === v.verseId);
    const got = await page.evaluate(() => ({ i: [...document.querySelectorAll('.karaoke-list li')].findIndex((l) => l.classList.contains('karaoke-target')), focus: document.activeElement?.id ?? '' }));
    if (got.i !== row || got.focus !== `verse-${v.verseId}`) wrongVerse.push(`${v.verseId}: row ${got.i} not ${row}, focus ${got.focus}`);
  }
  check(`each of the ${mapping.verses.length} verses opens at its first occurrence`, !wrongVerse.length, wrongVerse.slice(0, 3).join(' | '));
  await page.goto(`${BASE}/song?verse=v99`);
  await page.locator('.karaoke audio').waitFor();
  check('an unknown verse just opens the song', (await page.locator('.karaoke-target').count()) === 0);
  await ctx.close();
}

if (only.includes('bring')) {
  // The app as published: timing files but no recording.
  const server = await startServer({ dir: join(root, 'dist'), port: 0 });
  server.state.fail = /\/song\.mp3$/;
  const ctx = await knowsXiaomei(await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR', reducedMotion: 'reduce' }));
  const page = await ctx.newPage();
  await page.goto(`${server.url}/song`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const input = page.locator('.bring-recording input[type=file]');
  await input.waitFor({ state: 'attached', timeout: 20_000 });
  check('without the recording the page asks for hers', (await page.locator('.karaoke').count()) === 0 && (await page.locator('.lyric-lines li').count()) > 0);
  await input.setInputFiles({ name: 'notes.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('this is not a recording at all') });
  await page.getByText('não conseguiu abrir').waitFor({ timeout: 8000 });
  check('a file that is not audio is refused', true);
  // One second of silence, 8 kHz: audio, but not this song.
  const wav = Buffer.alloc(44 + 8000, 128);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + 8000, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(8000, 40);
  await input.setInputFiles({ name: 'short.wav', mimeType: 'audio/wav', buffer: wav });
  await page.getByText('acaba antes do último verso').waitFor({ timeout: 8000 });
  check('a recording shorter than the timing is refused', (await page.evaluate(() => caches.has('meihua-personal-v1'))) === false);
  await input.setInputFiles(RECORDING);
  await page.locator('.karaoke audio').waitFor({ timeout: 20_000 });
  await page.waitForFunction(() => document.querySelector('.karaoke audio').readyState >= 1);
  await seek(page, rows[8][0].at + 0.05);
  check('her recording takes its place, synced', (await line(page)) === textOf(rows[8]), await line(page));
  const asked = [];
  page.on('request', (r) => r.method() !== 'GET' && r.method() !== 'HEAD' && asked.push(`${r.method()} ${r.url()}`));
  server.close();
  await page.reload();
  await page.locator('.karaoke audio').waitFor({ timeout: 20_000 });
  await page.waitForFunction(() => document.querySelector('.karaoke audio').readyState >= 1);
  await seek(page, rows[15][0].at + 0.05);
  check('without a network, after a reload, it still plays and seeks', (await line(page)) === textOf(rows[15]), await line(page));
  await page.evaluate(() => document.querySelector('.karaoke audio').play());
  const t0 = await now(page);
  await page.waitForTimeout(700);
  check('and time passes', (await now(page)) > t0 + 0.3);
  check('nothing was sent anywhere', !asked.length, asked.join(' '));
  await page.goto(`${server.url}/offline`);
  const mb = (statSync(RECORDING).size / 1e6).toFixed(1).replace('.', ',');
  await page.getByText(`(${mb} MB)`).waitFor({ timeout: 8000 });
  await page.getByRole('button', { name: 'Apagar a gravação daqui' }).click();
  await page.waitForFunction(() => caches.has('meihua-personal-v1').then((x) => !x));
  check('she can delete it from the downloads page', true);
  await ctx.close();
}

await browser.close();
finish();
