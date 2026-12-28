// Real pictures of the main screens of the production build, on a phone (390×844) and on a computer (1366×768).
// Usage: node scripts/screens.mjs [--dir=dist] [--out=e2e-shots/screens] [--only=390,1366]
//
// Nothing is staged: the favourites, stamps, answers and downloads in the pictures come from using the app here,
// with its own buttons, and the offline picture is taken with the server switched off.
// The names start with a number, so that the folder lists them in the order of docs/TESTING.md.
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './serve.mjs';
import { knowsXiaomei } from './lib/visitor.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback;
const abs = (p) => (isAbsolute(p) ? p : join(root, p));
const out = abs(arg('out', 'e2e-shots/screens'));
const only = arg('only', '390,1366').split(',');
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
mkdirSync(out, { recursive: true });

const SIZES = { 390: { width: 390, height: 844 }, 1366: { width: 1366, height: 768 } };
const list = [];
const browser = await chromium.launch({ executablePath: chrome, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });

async function series(tag) {
  const viewport = SIZES[tag];
  const phone = viewport.width < 600;
  const server = await startServer({ dir: abs(arg('dir', 'dist')), port: 0 });
  const ctx = await knowsXiaomei(await browser.newContext({ viewport, locale: 'pt-BR', reducedMotion: 'reduce', isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  const go = async (path, ready = 'main h1') => {
    await page.goto(server.url + path);
    await page.locator(ready).first().waitFor({ state: 'attached' });
  };
  const shot = async (name, what) => {
    // Fonts and every picture in view first.
    await page.evaluate(async () => {
      await document.fonts.ready;
      const seen = [...document.images].filter((i) => { const r = i.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight; });
      await Promise.all(seen.map((i) => i.decode().catch(() => {})));
    });
    await page.waitForTimeout(350);
    const file = `${name}-${tag}.png`;
    await page.screenshot({ path: join(out, file) });
    list.push({ file, size: `${viewport.width}×${viewport.height}`, screen: what, address: new URL(page.url()).pathname + new URL(page.url()).search });
  };

  await go('/dictionary', '.results li');
  await shot('01-dicionario', 'Dicionário');
  await go('/hanzi');
  await shot('02-laboratorio', 'Laboratório de caracteres');
  await go('/radical/R085');
  await shot('03-radical', 'Radical');
  await go('/e/W0001', '#entry-title');
  await shot('04-entrada', 'Entrada');

  await go('/song', '.karaoke, .lyric-lines');
  if (await page.locator('.karaoke audio').count()) {
    await page.locator('.karaoke audio').evaluate((a) => new Promise((r) => {
      const at = () => { a.addEventListener('seeked', () => r(), { once: true }); a.currentTime = 83; };
      a.readyState >= 1 ? at() : a.addEventListener('loadedmetadata', at, { once: true });
    }));
  }
  await shot('05-musica', 'Música');
  // 梅 → 梅花 → the verse in which it is sung.
  await go('/routes?de=C0041', '.cx-focus');
  await page.locator('.cx-rows .cx-chip', { has: page.locator('.cx-chip-zh', { hasText: /^梅花$/ }) }).first().click();
  await page.locator('.cx-verses').first().waitFor();
  await shot('06-conexoes-musicais', 'Conexões musicais');

  await go('/culture', '.topic-tile');
  await shot('07-cultura', 'Cultura');
  await go('/culture/history/north-south', 'article h1');
  await shot('08-artigo', 'Artigo');
  await page.locator('details.media-credits summary').first().click();
  await page.locator('details.media-credits').first().evaluate((d) => window.scrollTo(0, d.getBoundingClientRect().bottom + scrollY - innerHeight + (innerWidth < 600 ? 110 : 40)));
  await shot('09-imagem-documental', 'Imagem documental, com o crédito aberto');

  await go('/journey', 'main a[href^="/journey/"]');
  await shot('10-jornada', 'Jornada');
  for (const id of ['W0001', 'W0002']) {
    await go(`/journey/${id}`);
    await page.getByRole('button', { name: /Carimbar visita/ }).first().click();
  }
  await go('/journey/W0001');
  await shot('11-cidade', 'Página de cidade');
  await go('/passport');
  await shot('12-passaporte', 'Passaporte');

  await go('/travel?city=W0001', '.task-list a');
  await shot('13-viagem', 'Viagem, com "Estou em Beijing"');
  // Three phrases from three scenes go to the pocket, each with the button of its card.
  for (const [scene, last] of [['scene-metro', false], ['scene-food', false], ['scene-hotel', true]]) {
    await go(`/travel/${scene}`, '.phrase-row, .deck');
    await page.locator('.phrase-row, .deck').first().getByRole('button', { name: /Mostrar/ }).click();
    const card = page.locator('dialog.showcard');
    await card.waitFor();
    if (last) await shot('14-cartao', 'Cartão em tela cheia');
    await card.getByRole('button', { name: /bolso/i }).click();
    await page.keyboard.press('Escape');
    await card.waitFor({ state: 'detached' });
  }
  for (const id of ['W0053', 'C0044', 'W0106', 'E0014']) {
    await go(`/e/${id}`, '#entry-title');
    await page.locator('.entry-actions .save-btn').click();
  }
  await go('/pocket', '.pocket-card');
  await shot('15-favoritos', 'Favoritos: Meu bolso de viagem');

  // One pack complete, another paused half way.
  await go('/offline', '[data-pack="culture"]');
  await page.locator('.app-state[data-state="ready"]').waitFor({ timeout: 30000 });
  await page.locator('[data-pack="culture"]').getByRole('button', { name: 'Baixar' }).click();
  await page.locator('[data-pack="culture"][data-status="installed"]').waitFor({ timeout: 60000 });
  server.state.delay = 40;
  await page.locator('[data-pack="travel"]').getByRole('button', { name: 'Baixar' }).click();
  await page.waitForTimeout(1200);
  await page.locator('[data-pack="travel"]').getByRole('button', { name: 'Pausar' }).click();
  await page.locator('[data-pack="travel"]').getByRole('button', { name: 'Continuar' }).waitFor();
  server.state.delay = 0;
  await page.locator('[data-pack="travel"]').evaluate((p) => window.scrollTo(0, p.getBoundingClientRect().top + scrollY - (innerWidth < 600 ? 330 : 300)));
  await shot('16-downloads', 'Downloads: um pacote guardado, outro pausado');

  // A short practice about 北京. Meanings and written forms are answered; for the rest the reader asks to be shown.
  await go('/e/W0001', '#entry-title');
  await page.locator('.entry-actions .practice-link').click();
  await page.locator('.px').waitFor();
  const words = await page.evaluate(async () => Object.fromEntries(Object.values(await (await fetch('/content/dictionary.json')).json()).filter(Array.isArray).flat().map((e) => [e.id, e])));
  const question = () => page.evaluate(async () => {
    const db = await new Promise((ok, no) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const row = await new Promise((ok, no) => { const r = db.transaction('sessions').objectStore('sessions').get(new URL(location.href).searchParams.get('s')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    db.close();
    return row.queue[row.position].split('|');
  });
  let pictured = false;
  for (let i = 0; i < 40 && !(await page.locator('.px-result').count()); i++) {
    if (await page.locator('.px-intro').count()) {
      await page.getByRole('button', { name: 'Continuar' }).click();
      continue;
    }
    const [type, id] = await question();
    if (!pictured && type === 'recognition') {
      await shot('18-exercicio', 'Exercício');
      pictured = true;
    }
    const e = words[id];
    const want = { recognition: e?.text['pt-BR'], reverse: e?.text['zh-CN'], listening: e?.text['zh-CN'], signs: e?.text['zh-CN'], commonCharacter: e?.text['zh-CN'], reading: e?.guide['pt-BR'] }[type];
    const faces = want ? (await page.locator('.px-choice .px-face').allInnerTexts()).map((x) => x.trim()) : [];
    if (faces.includes(want)) await page.locator('.px-choice').nth(faces.indexOf(want)).click();
    else await page.getByRole('button', { name: 'Não sei, mostre' }).click();
    await page.locator('.px-feedback').waitFor();
    await page.locator('.px-next .btn').click();
    await page.waitForTimeout(80);
  }
  await page.locator('.px-result').waitFor();
  if (!pictured) throw new Error('no recognition question came up to be pictured');
  await page.evaluate(() => window.scrollTo(0, 0));
  await shot('19-resultado', 'Resultado de prática');

  // The network goes away for real; the page is loaded again and still says what it can do.
  await ctx.setOffline(true);
  server.close();
  await page.goto(`${server.url}/dictionary`);
  await page.locator('.results li').first().waitFor();
  if (phone) await page.locator('.prefs-toggle').click();
  await page.waitForTimeout(2500);
  await shot('17-offline', 'Estado offline, com o servidor desligado');
  await ctx.close();
}

const results = await Promise.allSettled(only.map(series));
await browser.close();
list.sort((a, b) => (a.file < b.file ? -1 : 1));
writeFileSync(join(out, 'screens.json'), JSON.stringify(list, null, 1) + '\n');
for (const r of results) if (r.status === 'rejected') console.error(r.reason);
console.log(`${list.length} pictures in ${out}`);
process.exit(results.some((r) => r.status === 'rejected') ? 1 : 0);
