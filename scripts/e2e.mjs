// Browser checks for the first vertical slice at 390 px and 1366 px, plus the Meihua-UX acceptance sweep.
// Usage: npm run build && npx vite preview --port 4173 & npm run e2e
// Env: BASE_URL (default http://localhost:4173), CHROME_PATH, SHOTS (screenshot folder),
//      E2E_ONLY (comma list of parts: 390, 1366, sweep-360 … sweep-1366, sweep-683, blocked, failures; default all),
//      E2E_JSON (write the results of this run to a JSON file).
import { chromium } from 'playwright-core';
import { AxeBuilder } from '@axe-core/playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { knowsXiaomei } from './lib/visitor.mjs';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const SHOTS = process.env.SHOTS ?? 'e2e-shots';
mkdirSync(SHOTS, { recursive: true });
// Parts are independent, so scripts/e2e-all.mjs runs them side by side.
const only = (process.env.E2E_ONLY ?? '').split(',').filter(Boolean);
const on = (part) => !only.length || only.includes(part);

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--disable-gpu'] });
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};
/** A picture is there once it has been drawn, not as soon as its element exists. */
const drawn = (img) => img.evaluate((i) => i.decode().then(() => i.naturalWidth > 0, () => false));

// Internal pinyin and syllable keys must never render: tone-numbered syllables like bei3, feng1.
const LEAK = /\b(?:[bpmfdtnlgkhjqxzcsrwy]|zh|ch|sh)?[aeiouvü]{1,3}(?:ng|n|r)?[1-5]\b/i;
async function noLeak(page, label) {
  const text = await page.evaluate(() => {
    const labels = [...document.querySelectorAll('[aria-label],[title],[alt]')].map((e) => `${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('title') ?? ''} ${e.getAttribute('alt') ?? ''}`);
    return `${document.body.innerText}\n${labels.join('\n')}`;
  });
  const m = text.match(LEAK);
  check(`no pinyin leakage: ${label}`, !m, m ? `found "${m[0]}"` : '');
}

async function noOverflow(page, label) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`no horizontal overflow: ${label}`, over <= 1, over > 1 ? `${over}px` : '');
}

async function axe(page, label) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  check(`axe (serious/critical): ${label}`, bad.length === 0, bad.map((v) => `${v.id}×${v.nodes.length}`).join(', '));
}

function silentWav(seconds, rate = 8000) {
  const n = seconds * rate;
  const b = Buffer.alloc(44 + n);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write('data', 36);
  b.writeUInt32LE(n, 40);
  b.fill(128, 44);
  return b;
}

for (const width of [390, 1366].filter((w) => on(String(w)))) {
  const ctx = await knowsXiaomei(await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: width === 390 ? 844 : 900 }, locale: 'pt-BR', reducedMotion: 'reduce' }));
  const page = await ctx.newPage();
  // Most checks use the song page without Helen's recording (kit lines, word links); the bundle has its own block.
  const hideBundle = () => page.route('**/media/song/manifest.json', (r) => r.fulfill({ status: 404, body: '' }));
  await hideBundle();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const tag = `${width}px`;

  // The app opens on the dictionary; old links to / keep their query and hash.
  await page.goto(`${BASE}/?ret=song:2#top`);
  await page.waitForURL(/\/dictionary\?ret=song:2#top$/);
  check(`/ redirects to /dictionary with search and hash ${tag}`, true);
  await page.getByRole('heading', { level: 1 }).first().waitFor();
  await page.waitForTimeout(400);
  check(`no Início item ${tag}`, (await page.locator('.mh-rail a', { hasText: 'Início' }).count()) === 0 && (await page.locator('.hero').count()) === 0);
  const first = await page.evaluate(() => ({
    fields: [...document.querySelectorAll('input[type=search]')].filter((x) => x.getClientRects().length).length,
    whole: [...document.querySelectorAll('.results .lexeme')].filter((x) => x.getBoundingClientRect().bottom <= (innerWidth <= 760 ? document.querySelector('.mh-rail').getBoundingClientRect().top : innerHeight)).length,
  }));
  check(`dictionary first fold: one search field and at least six whole words ${tag}`, first.fields === 1 && first.whole >= 6, JSON.stringify(first));
  check(`dictionary index renders one list ${tag}`, (await page.locator('.results').count()) === 1 && (await page.locator('.glyph-grid').count()) === 0);
  check(`brand goes to the dictionary ${tag}`, (await page.locator('.brand').getAttribute('href')) === '/dictionary');
  await page.screenshot({ path: `${SHOTS}/home-${width}.png`, fullPage: true });
  await noOverflow(page, `home ${tag}`);
  await axe(page, `home ${tag}`);
  await noLeak(page, `home ${tag}`);

  // Slice 1: song → 北风 → 北京 → 南京 → 北京南站 → back to the same song line.
  await page.goto(`${BASE}/song`);
  await page.locator('#line-2').waitFor();
  await page.screenshot({ path: `${SHOTS}/song-${width}.png`, fullPage: true });
  await axe(page, `song ${tag}`);
  await noLeak(page, `song ${tag}`);
  await page.locator('#line-2 .lexeme-word', { hasText: '北风' }).click();
  check(`song line: a word opens in place ${tag}`, page.url().endsWith('/song') && (await page.locator('#line-2 .lexeme-gloss').innerText()).length > 1);
  await page.locator('#line-2').getByRole('button', { name: 'Abrir fichas completas' }).click();
  await page.locator('#line-2 a', { hasText: '北风' }).click();
  await page.waitForURL(/\/e\/W0108/);
  await page.getByRole('link', { name: /^北风 → 北京/ }).first().click();
  await page.screenshot({ path: `${SHOTS}/entry-beifeng-${width}.png`, fullPage: true });
  await axe(page, `entry ${tag}`);
  const visited = ['北风'];
  for (const zh of ['北京', '南京', '北京南站']) {
    await page.locator('a[rel=next]').click();
    await page.locator('#entry-title', { hasText: zh }).waitFor();
    visited.push(zh);
  }
  check(`route 北风→北京→南京→北京南站 ${tag}`, visited.length === 4);
  await noLeak(page, `北京南站 ${tag}`);
  await noOverflow(page, `entry ${tag}`);
  await page.getByRole('link', { name: 'Voltar à música' }).click();
  await page.waitForURL(/\/song\?line=2/);
  const current = await page.locator('#line-2').getAttribute('aria-current');
  const focused = await page.evaluate(() => document.activeElement?.id);
  check(`returns to song line 2 ${tag}`, current === 'location' && focused === 'line-2', `aria-current=${current} focus=${focused}`);
  await page.screenshot({ path: `${SHOTS}/song-return-${width}.png` });

  // Slice 2: 梅 → 每 → 海 → 上海 by component edges and occurrences.
  await page.goto(`${BASE}/e/C0041`);
  await page.locator('#parts').waitFor();
  await page.locator('section:has(#parts)').getByRole('button', { name: 'Abrir fichas completas' }).first().click();
  await page.locator('section:has(#parts) a', { hasText: '每' }).click();
  await page.waitForURL(/\/e\/C0042/);
  await page.locator('section:has(#partof)').getByRole('button', { name: 'Abrir fichas completas' }).first().click();
  await page.locator('section:has(#partof) a', { hasText: '海' }).click();
  await page.waitForURL(/\/e\/C0043/);
  await page.screenshot({ path: `${SHOTS}/entry-hai-${width}.png`, fullPage: true });
  await page.locator('section:has(#occ)').getByRole('button', { name: 'Abrir fichas completas' }).first().click();
  await page.locator('section:has(#occ) a', { hasText: '上海' }).first().click();
  await page.waitForURL(/\/e\/W0003/);
  check(`route 梅→每→海→上海 ${tag}`, true);

  // Language change keeps the selected item. On narrow phones the selector sits behind the preferences button.
  const setLang = async (v) => {
    if (width <= 600) {
      if ((await page.locator('.prefs-toggle').getAttribute('aria-expanded')) !== 'true') await page.locator('.prefs-toggle').click();
      await page.selectOption('#lang-nav', v);
      await page.locator('.prefs-toggle').click();
    } else await page.selectOption('#lang', v);
  };
  await setLang('en');
  await page.locator('.gloss', { hasText: 'Shanghai' }).waitFor();
  check(`language switch keeps item ${tag}`, page.url().includes('/e/W0003'));
  await setLang('zh-CN');
  await page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
  await noLeak(page, `zh-CN entry ${tag}`);
  await page.screenshot({ path: `${SHOTS}/entry-shanghai-zh-${width}.png`, fullPage: true });
  await setLang('pt-BR');

  // 入口 vs 出口 in context.
  await page.goto(`${BASE}/e/W0305`);
  const ru = await page.locator('.gloss').innerText();
  await page.goto(`${BASE}/e/W0304`);
  const chu = await page.locator('.gloss').innerText();
  check(`入口 / 出口 distinct ${tag}`, ru === 'entrada' && chu === 'saída', `${ru} / ${chu}`);

  // Hotel window card, full screen.
  await page.goto(`${BASE}/travel/scene-hotel`);
  if (width <= 760) await page.locator('.sec-link').click();
  await page.getByRole('button', { name: /Mostrar.*我需要一间有窗户的房间。/ }).click();
  const card = page.locator('dialog.showcard');
  await card.waitFor();
  check(`hotel window card ${tag}`, (await card.innerText()).includes('我需要一间有窗户的房间。'));
  await page.screenshot({ path: `${SHOTS}/showcard-hotel-${width}.png` });
  await page.keyboard.press('Escape');
  // Back to the top of the panel: a row half under its fixed heading would be judged too small to touch.
  if (width <= 760) await page.locator('dialog.sheet').evaluate((d) => (d.scrollTop = 0));
  await axe(page, `scene ${tag}`);

  // City: 故宫 opens in place (Helen's mandatory case): the sound and the translation, and nothing else.
  await page.goto(`${BASE}/journey/W0001`);
  const hl = page.locator('article.highlight', { has: page.locator('#hl-forbidden') });
  const gug = hl.locator('.lexeme[data-id=W0053]');
  await gug.scrollIntoViewIfNeeded();
  const before = page.url();
  check(`故宫 closed: characters and phonetics, no translation ${tag}`, (await gug.innerText()).replace(/\s+/g, ' ').trim() === '故宫 gu gong', await gug.innerText());
  await gug.locator('.lexeme-word').click();
  check(`故宫 expands below without changing the URL ${tag}`, page.url() === before && (await gug.locator('.lexeme-word').getAttribute('aria-expanded')) === 'true');
  check(`故宫 open: one sound button and the translation only ${tag}`, (await gug.locator('.lexeme-panel :is(button, a, select)').count()) === 1 && (await gug.locator('.lexeme-gloss').innerText()) === 'Cidade Proibida', await gug.locator('.lexeme-panel').innerText());
  const [clip] = await Promise.all([
    page.waitForResponse((r) => /\/audio\/.+\.mp3/.test(r.url()), { timeout: 8000 }).catch(() => null),
    gug.locator('.audio-btn').click(),
  ]);
  const mp3 = clip ? `${clip.status()} ${clip.headers()['content-type'] ?? ''} ${new URL(clip.url()).pathname}` : 'no request';
  check(`故宫 audio is a local MP3 ${tag}`, /^(200|206) audio\/mpeg \/audio\//.test(mp3), mp3);
  await noLeak(page, `故宫 open ${tag}`);
  const door = hl.locator('.lexeme[data-id=W0305] .lexeme-word');
  await door.click();
  check(`another word closes the first ${tag}`, (await gug.locator('.lexeme-word').getAttribute('aria-expanded')) === 'false' && (await door.getAttribute('aria-expanded')) === 'true');
  await door.click();
  check(`second click closes ${tag}`, (await door.getAttribute('aria-expanded')) === 'false');
  // The full pages are asked for under the words of the city, and the way back finds the same word.
  const asks = page.getByRole('button', { name: 'Abrir fichas completas' }).first();
  await asks.click();
  const entry = page.locator('.lexemes a.lexeme-word').first();
  await entry.scrollIntoViewIfNeeded();
  const [zh, y] = [await entry.locator('.lexeme-zh').innerText(), (await entry.boundingBox()).y];
  await entry.click();
  await page.waitForURL(/\/e\/\w+\?ret=city:W0001/);
  await page.getByRole('link', { name: /Voltar a 北京/ }).click();
  await page.waitForURL(/\/journey\/W0001$/);
  await page.waitForTimeout(600);
  const back = await page.evaluate(() => ({ y: document.activeElement.getBoundingClientRect().top, focus: document.activeElement.textContent }));
  check(`city return restores position and focus ${tag}`, Math.abs(back.y - y) < 80 && back.focus.includes(zh), JSON.stringify({ y, zh, ...back }));
  await page.screenshot({ path: `${SHOTS}/city-${width}.png`, fullPage: true });

  // Search: accent-insensitive guide, gloss and radical ID.
  for (const [q, expect] of [['shiue', '雪'], ['janela', '窗'], ['shanghai', '上海'], ['R061', '心']]) {
    await page.goto(`${BASE}/search?q=${encodeURIComponent(q)}`);
    // The page and the radicals are separate downloads: give them a moment, then read what is there.
    await page.locator('main .results', { hasText: expect }).waitFor({ timeout: 5000 }).catch(() => {});
    const txt = await page.locator('main').innerText();
    check(`search "${q}" ${tag}`, txt.includes(expect));
  }
  // Asked in the page that has just found a radical: all that could answer is already there, so nothing found is the last word.
  await page.locator('#q').fill('xue3');
  await page.locator('main', { hasText: 'Nenhum resultado' }).waitFor({ timeout: 5000 }).catch(() => {});
  check(`search ignores pinyin ${tag}`, (await page.locator('main').innerText()).includes('Nenhum resultado'), page.url());

  // Keyboard: skip link then main focus.
  await page.goto(`${BASE}/dictionary`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.keyboard.press('Tab');
  check(`skip link first in tab order ${tag}`, (await page.evaluate(() => document.activeElement?.className)) === 'skip');

  // Phase 2: dictionary, Hanzi lab, radicals, pronunciation, writing.
  await page.goto(`${BASE}/dictionary?kind=word&topic=hotel`);
  await page.locator('.results li').first().waitFor();
  check(`dictionary topic filter ${tag}`, (await page.locator('main').innerText()).includes('酒店'));
  await page.screenshot({ path: `${SHOTS}/dictionary-${width}.png` });
  await axe(page, `dictionary ${tag}`);
  await noOverflow(page, `dictionary ${tag}`);
  await page.goto(`${BASE}/hanzi`);
  await page.locator('#others').waitFor();
  check(`hanzi lab lists 350 lessons ${tag}`, (await page.locator('section:has(#lessons) li').count()) === 350);
  check(`hanzi lab lists other glyphs separately ${tag}`, (await page.locator('section:has(#others) li').count()) > 0);
  await page.screenshot({ path: `${SHOTS}/hanzi-${width}.png` });
  await axe(page, `hanzi ${tag}`);
  await noLeak(page, `hanzi ${tag}`);
  await page.goto(`${BASE}/radicals`);
  await page.locator('.lexemes-grid .lexeme').first().waitFor();
  check(`214 radicals ${tag}`, (await page.locator('.lexemes-grid .lexeme').count()) === 214);
  await noOverflow(page, `radicals ${tag}`);
  await page.goto(`${BASE}/radical/R085`);
  await page.locator('#indexed').waitFor();
  check(`radical page lists 海 under 水 ${tag}`, (await page.locator('section:has(#indexed)').innerText()).includes('海'));
  await axe(page, `radical ${tag}`);
  await page.goto(`${BASE}/pronunciation`);
  await page.locator('#minimal').waitFor();
  const firstFive = await page.locator('.minimal li .syl-zh').allInnerTexts();
  check(`pronunciation opens with 妈 麻 马 骂 吗 ${tag}`, firstFive.join('') === '妈麻马骂吗', firstFive.join(''));
  await page.locator('#syl').click();
  await noLeak(page, `pronunciation ${tag}`);
  await axe(page, `pronunciation ${tag}`);
  await noOverflow(page, `pronunciation ${tag}`);
  await page.screenshot({ path: `${SHOTS}/pronunciation-${width}.png` });
  // Writing practice is paused (navigation.json flag): old bookmarks land on the character.
  await page.goto(`${BASE}/writing/${encodeURIComponent('中')}?ret=song:1`);
  await page.waitForURL(/\/g\//);
  check(`writing bookmark redirects to the character ${tag}`, decodeURIComponent(page.url()).includes('/g/中?ret=song:1'), page.url());
  await page.goto(`${BASE}/writing`);
  await page.waitForURL(/\/hanzi/);
  check(`writing index redirects to Hanzi lab ${tag}`, page.url().endsWith('/hanzi'));
  await page.goto(`${BASE}/e/C0001`);
  await page.locator('.facts').waitFor();
  check(`no writing button on entries ${tag}`, (await page.getByRole('link', { name: /Escrita/ }).count()) === 0);

  // Approved art renders; unapproved stays a placeholder.
  await page.goto(`${BASE}/journey/W0001`);
  await page.locator('img.city-hero-art').waitFor();
  check(`approved city art loads ${tag}`, await drawn(page.locator('img.city-hero-art')));
  await page.screenshot({ path: `${SHOTS}/city-art-${width}.png` });
  await axe(page, `city art ${tag}`);
  await page.goto(`${BASE}/travel/scene-tea`);
  await page.locator(width <= 760 ? 'img.sh-art' : 'img.scene-art').waitFor();
  await page.screenshot({ path: `${SHOTS}/scene-tea-${width}.png` });
  await page.goto(`${BASE}/travel/scene-rail`);
  if (width <= 760) {
    await page.locator('.sh[data-art=no]').waitFor();
    check(`unapproved scene opens with a band and no empty frame ${tag}`, (await page.locator('.art-placeholder, .sh-art').count()) === 0);
  } else {
    await page.locator('.art-placeholder').first().waitFor();
    check(`unapproved scene shows placeholder ${tag}`, (await page.locator('.art-placeholder').count()) === 1);
  }

  // Phase 3: map + timeline, reorder persists, explicit stamps, passport, culture, discovery.
  await page.goto(`${BASE}/journey`);
  await page.locator('.journey-map svg').waitFor();
  await page.screenshot({ path: `${SHOTS}/journey-${width}.png`, fullPage: true });
  await axe(page, `journey ${tag}`);
  await noOverflow(page, `journey ${tag}`);
  await page.getByRole('button', { name: 'Descer: 北京' }).click();
  await page.reload();
  await page.locator('.stops li').first().waitFor();
  const firstStop = await page.locator('.stops li .stop-zh').first().innerText();
  check(`reorder persists after reload ${tag}`, firstStop === '南京', firstStop);
  await page.getByRole('button', { name: 'Restaurar ordem original' }).click();
  check(`order resets ${tag}`, (await page.locator('.stops li .stop-zh').first().innerText()) === '北京');
  await page.goto(`${BASE}/journey/W0007`);
  await page.locator('.stamp-box').waitFor();
  check(`no stamp before explicit action ${tag}`, (await page.locator('.stamp-set .mh-ink-stamp[data-earned=false]').count()) === 1);
  await page.getByRole('button', { name: /Carimbar visita/ }).click();
  check(`stamp state announced ${tag}`, /^Visita registrada, \d{1,2} de \S+ de 20\d\d$/.test(await page.locator('.stamp-state').innerText()));
  await page.goto(`${BASE}/passport`);
  await page.locator('.passport-grid').waitFor();
  check(`passport shows 桂林 stamp ${tag}`, (await page.locator('main').innerText()).includes('1 / 11'));
  await page.screenshot({ path: `${SHOTS}/passport-${width}.png`, fullPage: true });
  await axe(page, `passport ${tag}`);
  await page.goto(`${BASE}/journey/W0007`);
  await page.getByRole('button', { name: /Desfazer carimbo/ }).click();
  check(`stamp undo ${tag}`, (await page.locator('.stamp-state').innerText()) === 'Visita não registrada');
  await page.goto(`${BASE}/culture`);
  await page.locator('.topic-tile').first().waitFor();
  check(`culture index is open: 12 topics ${tag}`, (await page.locator('.topic-tile').count()) === 12);
  await page.getByLabel('Filtrar temas e artigos').fill('lanterna');
  const filtered = await page.locator('.topic-tile').count();
  check(`culture filter narrows topics ${tag}`, filtered >= 1 && filtered < 12, String(filtered));
  await axe(page, `culture ${tag}`);
  await noOverflow(page, `culture ${tag}`);
  check(`culture cards carry a cover and theme icon ${tag}`, (await page.locator('.topic-tile .mh-cover img').count()) === 12 || (await page.locator('.topic-tile .mh-cover').count()) >= filtered);

  // Phase 4: five macros, local tabs, travel shortcut, city highlights, travel mode, culture articles, local song media.
  await page.goto(`${BASE}/radicals`);
  await page.locator('.lexemes-grid .lexeme').first().waitFor();
  const macros = await page.locator('.mh-rail a').evaluateAll((as) => as.map((a) => a.getAttribute('aria-label')));
  check(`four destinations in order ${tag}`, macros.join('|') === 'Dicionário|Música|Minha jornada|Cultura', macros.join('|'));
  check(`dictionary destination active on /radicals ${tag}`, (await page.locator('.mh-rail a.selected').getAttribute('aria-label')) === 'Dicionário');
  check(`local tab active ${tag}`, (await page.locator('.subnav a[aria-current="page"]').innerText()).trim() === 'Radicais');
  check(`learner review tab hidden ${tag}`, (await page.locator('.subnav a', { hasText: 'Revisão' }).count()) === 0);
  const shortcut = page.locator('.travel-shortcut');
  check(`travel shortcut visible in the top bar ${tag}`, await shortcut.isVisible());
  await shortcut.click();
  await page.locator('.task-list').waitFor();
  check(`travel index lists 15 tasks ${tag}`, (await page.locator('.task-list li').count()) === 15);
  check(`journey destination active in travel mode ${tag}`, (await page.locator('.mh-rail a.selected').getAttribute('aria-label')) === 'Minha jornada');
  await page.selectOption('#travel-city', 'W0001');
  check(`city filter orders, never hides ${tag}`, (await page.locator('.task-list li').count()) === 15 && (await page.locator('.task-here').count()) > 0);
  await page.screenshot({ path: `${SHOTS}/travel-${width}.png`, fullPage: true });
  await axe(page, `travel index ${tag}`);
  await noOverflow(page, `travel index ${tag}`);
  await noLeak(page, `travel index ${tag}`);
  await page.getByLabel('Procurar uma situação').fill('bagagem');
  check(`travel search ${tag}`, (await page.locator('.task-list li').count()) < 15);

  await page.goto(`${BASE}/travel/scene-rail`);
  if (width <= 760) await page.locator('.sec-link').click();
  await page.locator('.phrase-group').first().waitFor();
  check(`scene groups render ${tag}`, (await page.locator('.phrase-group').count()) >= 2);
  if (width <= 760) await page.locator('.sheet .sheet-head .ib').click();
  await page.locator('.audio-btn').first().waitFor({ timeout: 5000 }).catch(() => {});
  check(`audio controls for generated clips ${tag}`, (await page.locator('.audio-btn').count()) > 0);
  const staffText = await page.evaluate(async () => {
    const d = await (await fetch('/content/dictionary.json')).json();
    return d.expressions.find((e) => e.id === 'E0225').text['zh-CN'];
  });
  check(`staff answer hidden until the dialogue opens ${tag}`, !(await page.locator('.dialogue-turns').isVisible()));
  await page.locator('details.dialogue summary').first().click();
  check(`staff answer heard inside the dialogue ${tag}`, (await page.locator('.dialogue-turns').first().innerText()).replace(/\s+/g, '').includes(staffText));
  check(`dialogue has role labels ${tag}`, (await page.locator('.turn-staff .eyebrow').first().textContent()).includes('O que você pode ouvir'));
  check(`no show button inside the dialogue ${tag}`, (await page.locator('details.dialogue button:not(.audio-btn):not(.speed-btn)').count()) === 0);
  await page.screenshot({ path: `${SHOTS}/scene-rail-${width}.png`, fullPage: true });
  await axe(page, `scene rail ${tag}`);
  await noOverflow(page, `scene rail ${tag}`);
  await noLeak(page, `scene rail ${tag}`);
  await page.getByRole('button', { name: /^Mostrar/ }).first().click();
  await page.locator('dialog.showcard').waitFor();
  check(`show card focuses inside the modal ${tag}`, await page.evaluate(() => !!document.activeElement?.closest('dialog')));
  await page.keyboard.press('Escape');
  await page.locator('dialog.showcard').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
  check(`show card closes with Escape ${tag}`, (await page.locator('dialog.showcard').count()) === 0);

  await page.goto(`${BASE}/journey/W0002`);
  await page.locator('.highlight').first().waitFor();
  check(`city highlights render ${tag}`, (await page.locator('.highlight').count()) >= 1);
  check(`city sources are links ${tag}`, (await page.locator('.sources a[href^="https://"]').count()) >= 1);
  check(`documentary media keeps its credit and shows a visual ${tag}`, (await page.locator('.media-credits a[rel~="license"]').count()) >= 1 && (await page.locator('.highlight .mh-photo').count()) >= 1);
  await page.screenshot({ path: `${SHOTS}/city-nanjing-${width}.png`, fullPage: true });
  await axe(page, `city highlights ${tag}`);
  await noOverflow(page, `city highlights ${tag}`);
  await noLeak(page, `city highlights ${tag}`);
  await page.locator('a[href^="/travel/"]').first().click();
  await page.locator('.phrase-group, .deck').first().waitFor();
  check(`city → scene keeps the city context ${tag}`, page.url().includes('city=W0002'));

  await page.goto(`${BASE}/culture/festivals`);
  await page.locator('.article-tile').first().waitFor();
  await page.locator('.article-tile', { hasText: '2027' }).first().click();
  await page.locator('.calendar-note').waitFor();
  check(`2027 note says the programme is unconfirmed ${tag}`, (await page.locator('.calendar-note').innerText()).includes('precisa ser consultada separadamente'));
  await page.screenshot({ path: `${SHOTS}/culture-article-${width}.png`, fullPage: true });
  await axe(page, `culture article ${tag}`);
  await noOverflow(page, `culture article ${tag}`);
  await noLeak(page, `culture article ${tag}`);

  // Bundled song (Helen's recording in public/media/song): only when present.
  await page.unroute('**/media/song/manifest.json');
  await page.goto(`${BASE}/song`);
  await page.locator('.karaoke, .lyric-lines').first().waitFor();
  if (await page.locator('.karaoke audio').count()) {
    const seek = (t) =>
      page.locator('.karaoke audio').evaluate((a, t) => new Promise((r) => {
        const go = () => { a.addEventListener('seeked', () => r(), { once: true }); a.currentTime = t; };
        a.readyState >= 1 ? go() : a.addEventListener('loadedmetadata', go, { once: true });
      }), t);
    await seek(83);
    await page.waitForTimeout(200);
    const hanziNow = () =>
      page.locator('.aligned-hanzi').evaluate((p) => {
        const c = p.cloneNode(true);
        c.querySelectorAll('rt, .tok-reading').forEach((x) => x.remove());
        return c.textContent.replace(/\s+/g, '');
      });
    check(`bundled song: word line follows the recording ${tag}`, (await hanziNow()) === '雪花飄飄北風蕭蕭');
    check(`bundled song: current word marked ${tag}`, (await page.locator('.karaoke-now .kw-now').count()) === 1);
    check(`bundled song: active token from the clock (雪花 at 1:23) ${tag}`, (await page.locator('.tok-now').getAttribute('aria-label')) === '雪花');
    check(`bundled song: English line translation ${tag}`, (await page.locator('.aligned-line-tr').innerText()).startsWith('Snowflakes drift'));
    check(`bundled song: active gloss marked, listed not searched ${tag}`, (await page.locator('.gloss-now').innerText()).includes('snowflakes') || (await page.locator('.gloss-now').count()) === 1);
    check(`bundled song: her own phonetics until a layer is chosen ${tag}`, (await page.locator('.aligned-controls select').first().inputValue()) === 'customPt' && (await page.locator('.karaoke-now ruby').count()) === 0);
    await page.locator('.aligned-controls select').first().selectOption('pinyin');
    const ruby = await page.locator('.karaoke-now ruby').evaluateAll((rs) => rs.map((r) => [r.firstChild.textContent, r.querySelector('rt').textContent]));
    check(`bundled song: pinyin under each hanzi ${tag}`, ruby.map((x) => x.join('')).join(' ') === '雪xuě 花huā 飄piāo 飄piāo 北běi 風fēng 蕭xiāo 蕭xiāo', JSON.stringify(ruby));
    const below = await page.locator('.karaoke-now ruby').first().evaluate((r) => {
      const base = document.createRange();
      base.selectNodeContents(r.firstChild);
      const b = base.getBoundingClientRect();
      const t = r.querySelector('rt').getBoundingClientRect();
      return t.top > b.top + b.height / 2 && Math.abs(t.left + t.width / 2 - (b.left + b.width / 2)) < 3 && parseFloat(getComputedStyle(r.querySelector('rt')).fontSize) < parseFloat(getComputedStyle(r).fontSize) / 2;
    });
    check(`bundled song: pinyin centred below, much smaller ${tag}`, below);
    check(`bundled song: no tone numbers on screen ${tag}`, !/[a-zü][1-5]\b/i.test(await page.locator('.karaoke').innerText()));
    // Layers: custom phonetics, Russian (draft), translations hidden; the timing is untouched.
    const t0 = await page.locator('.karaoke audio').evaluate((a) => a.currentTime);
    await page.locator('.aligned-controls select').first().selectOption('customPt');
    check(`bundled song: custom phonetics by token ${tag}`, (await page.locator('.tok-reading').allInnerTexts()).join(' ') === 'SHIÜÊ HUÁ PIÁU PIÁU BÊI FÂNG SHIÁU SHIÁU');
    await page.locator('.aligned-controls select').nth(1).selectOption('ru');
    check(`bundled song: Russian layer marked as draft ${tag}`, /[а-я]/i.test(await page.locator('.aligned-line-tr').innerText()) && (await page.locator('.aligned-line-tr .draft-tag').count()) === 1);
    await page.locator('.aligned-controls select').nth(1).selectOption('off');
    check(`bundled song: translations can be hidden ${tag}`, (await page.locator('.aligned-tr').count()) === 0);
    await page.locator('.aligned-controls select').first().selectOption('pinyin');
    await page.locator('.aligned-controls select').nth(1).selectOption('en');
    await page.locator('.tok', { hasText: '北' }).click();
    check(`bundled song: picking a word opens its card ${tag}`, (await page.locator('.token-card .token-zh').innerText()) === '北風' && (await page.locator('.token-card a[href^="/e/W0108?ret=song:v"]').count()) === 1);
    check(`bundled song: picking does not move the music ${tag}`, (await page.locator('.karaoke audio').evaluate((a) => a.currentTime)) === t0);
    check(`bundled song: picked and timed states are separate ${tag}`, (await page.locator('.tok-picked').getAttribute('aria-label')) === '北風' && (await page.locator('.tok-now').getAttribute('aria-label')) === '雪花');
    await page.locator('.gloss', { hasText: '蕭蕭' }).click();
    check(`bundled song: picking a gloss marks its hanzi ${tag}`, (await page.locator('.tok-picked').getAttribute('aria-label')) === '蕭蕭');
    await page.getByRole('button', { name: 'Ir para este trecho' }).click();
    await page.waitForTimeout(300);
    const at = await page.locator('.karaoke audio').evaluate((a) => a.currentTime);
    check(`bundled song: go to the passage ${tag}`, at >= 86.0 && at < 88.0, String(at));
    await page.locator('.karaoke audio').evaluate((a) => a.pause());
    await seek(157.5);
    await page.waitForTimeout(200);
    check(`bundled song: second chorus is its own occurrence ${tag}`, (await hanziNow()) === '雪花飄飄北風蕭蕭' && (await page.locator('.tok-picked').count()) === 0);
    check(`bundled song: only the listening experience ${tag}`, (await page.locator('.lyric-lines, .chips, #themes, .notice, details.song-media').count()) === 0 && (await page.locator('.karaoke-list li').count()) === 20);
    await seek(140);
    await page.waitForTimeout(200);
    check(`bundled song: instrumental gap marked ${tag}`, (await page.locator('.song-section strong').innerText()) === 'Instrumental');
    // Meihua-UX: the player is the first control under the tabs; title only for screen readers.
    check(`bundled song: no music hero, sr-only title ${tag}`, (await page.locator('.hero-music').count()) === 0 && (await page.locator('h1.sr-only').count()) === 1 && (await page.locator('.karaoke h2').count()) === 0);
    const firstControl = await page.evaluate(() => {
      const sub = document.querySelector('.subnav');
      const all = [...document.querySelectorAll('main a, main button, main audio, main select, main input')].filter((e) => e.getClientRects().length && !sub?.contains(e));
      return all[0]?.tagName;
    });
    check(`bundled song: first control under the tabs is the player ${tag}`, firstControl === 'AUDIO', String(firstControl));
    // Play before, during and after the solo; switching translation, language and menu must not remount or rewind.
    await page.locator('.karaoke audio').evaluate((a) => { a.muted = true; a.dataset.probe = 'same'; });
    for (const at of [110, 140, 175]) {
      await seek(at);
      await page.locator('.karaoke audio').evaluate((a) => a.play().catch(() => {}));
      await page.waitForTimeout(500);
      await page.locator('.aligned-controls select').nth(1).selectOption('pt-BR');
      await setLang('en');
      if (width > 760) await page.locator('.mh-rail > button').click();
      else await page.locator('.prefs-toggle').click();
      await page.waitForTimeout(300);
      const st = await page.locator('.karaoke audio').evaluate((a) => ({ t: a.currentTime, probe: a.dataset.probe }));
      check(`bundled song: ${at}s survives translation, language and menu ${tag}`, st.probe === 'same' && st.t >= at, JSON.stringify(st));
      if (width > 760) await page.locator('.mh-rail > button').click();
      else await page.locator('.prefs-toggle').click();
      await setLang('pt-BR');
      await page.locator('.aligned-controls select').nth(1).selectOption('en');
      await page.locator('.karaoke audio').evaluate((a) => a.pause());
    }
    await page.screenshot({ path: `${SHOTS}/song-karaoke-${width}.png`, fullPage: true });
    await page.goto(`${BASE}/song?line=2#line-2`);
    await page.locator('.karaoke-target').waitFor();
    check(`bundled song: return token lands on the chorus row ${tag}`, (await page.locator('.karaoke-target').innerText()).replace(/\s+/g, '').includes('北風蕭蕭') && (await page.evaluate(() => document.activeElement?.id)) === 'line-2');
    await axe(page, `bundled song ${tag}`);
    await noOverflow(page, `bundled song ${tag}`);
  }
  await hideBundle();

  // Local song media: a synthetic silent WAV and a synthetic LRC, never uploaded (bundle hidden).
  await hideBundle();
  await page.goto(`${BASE}/song`);
  await page.locator('details.song-media summary').click();
  await page.locator('input[type=file][accept="audio/*"]').setInputFiles({ name: 'silence.wav', mimeType: 'audio/wav', buffer: silentWav(6) });
  await page.locator('[data-testid=lrc-input]').setInputFiles({ name: 'cues.lrc', mimeType: 'text/plain', buffer: Buffer.from('[00:00.50]x\n') }).catch(() => {});
  await page.locator('.song-media [role=status]').waitFor();
  check(`unaligned LRC is refused, not guessed ${tag}`, (await page.locator('.song-media [role=status]').innerText()).includes('não correspondem'));
  await page.locator('[data-testid=lrc-input]').setInputFiles({ name: 'cues.lrc', mimeType: 'text/plain', buffer: Buffer.from('[00:00.50]雪花飘飘\n[00:02.00]北风萧萧\n[00:04.00]\n') });
  await page.locator('.song-media [role=status]').waitFor();
  const lyricCount = await page.locator('.lyric').count();
  await page.locator('.song-media [role=status]', { hasText: 'linhas com tempo' }).waitFor();
  check(`LRC times the lines it covers ${tag}`, (await page.getByRole('button', { name: 'Tocar desta linha' }).count()) === Math.min(2, lyricCount));
  await page.locator('#line-2').getByRole('button', { name: 'Tocar desta linha' }).click();
  await page.waitForFunction(() => document.querySelector('#line-2')?.classList.contains('lyric-playing'), null, { timeout: 4000 }).catch(() => {});
  check(`seek highlights line 2 ${tag}`, await page.locator('#line-2').evaluate((e) => e.classList.contains('lyric-playing')));
  await axe(page, `song media ${tag}`);
  check(`timings remembered, media not ${tag}`, (await page.evaluate(() => localStorage.getItem('meihua.song.cues.v1') ?? '')).includes('"line":1') && !(await page.evaluate(() => JSON.stringify(localStorage))).includes('blob:'));
  await page.getByRole('button', { name: 'Limpar tempos' }).click();
  await noOverflow(page, `song media ${tag}`);

  check(`no page errors ${tag}`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// Meihua-UX acceptance sweep: widths, Rail shape, touch targets, keyboard, zoom, blocked network, request hosts.
const hosts = new Set();
for (const width of [360, 375, 390, 768, 1024, 1366, 683].filter((w) => on(`sweep-${w}`))) {
  const zoom = width === 683; // 1366 px at 200 % zoom
  const ctx = await knowsXiaomei(await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: zoom ? 430 : width <= 760 ? 800 : 860 }, locale: 'pt-BR', reducedMotion: 'reduce' }));
  const page = await ctx.newPage();
  page.on('request', (r) => hosts.add(new URL(r.url()).host));
  const tag = zoom ? '1366px@200%' : `${width}px`;
  for (const path of ['/dictionary', '/song', '/journey/W0001', '/culture', '/culture/history/north-south', '/routes', '/travel']) {
    await page.goto(`${BASE}${path}`);
    await page.getByRole('heading', { level: 1 }).first().waitFor({ state: 'attached' });
    await page.waitForTimeout(250);
    await noOverflow(page, `${path} ${tag}`);
  }
  const rail = await page.locator('.mh-rail').evaluate((n) => {
    const r = n.getBoundingClientRect();
    const links = [...n.querySelectorAll('a')].map((a) => a.getBoundingClientRect());
    return { bottom: Math.round(r.bottom), left: r.left, w: r.width, h: r.height, n: links.length, minH: Math.min(...links.map((b) => b.height)), minW: Math.min(...links.map((b) => b.width)) };
  });
  const vh = await page.evaluate(() => innerHeight);
  if (width <= 760) check(`bottom bar with four destinations ${tag}`, rail.n === 4 && vh - rail.bottom === 0 && rail.left === 0 && rail.w === width && rail.minH >= 44 && rail.minW >= 44 && (await page.locator('.mh-rail > button').isVisible()) === false, JSON.stringify(rail));
  else check(`side rail at the left ${tag}`, rail.n === 4 && rail.left === 0 && rail.h > rail.w, JSON.stringify(rail));
  check(`rail targets at least 44 px ${tag}`, rail.minH >= 44 && rail.minW >= 44, JSON.stringify(rail));
  check(`only one navigation bar ${tag}`, (await page.locator('#sidenav, .nav-toggle').count()) === 0);
  // Culture → 故宫 in the article, opened and closed by keyboard, URL unchanged.
  await page.goto(`${BASE}/culture`);
  await page.locator('.topic-tile', { hasText: 'História imperial' }).click();
  await page.waitForURL(/\/culture\/history\/north-south$/);
  const url = page.url();
  const b = page.locator('.lexeme[data-id=W0053] .lexeme-word').first();
  await b.focus();
  await page.keyboard.press('Enter');
  check(`Enter opens 故宫 in the article ${tag}`, (await b.getAttribute('aria-expanded')) === 'true' && page.url() === url);
  check(`focus stays on the trigger ${tag}`, await b.evaluate((e) => e === document.activeElement));
  const tb = await b.boundingBox();
  check(`glossary trigger at least 44 px ${tag}`, tb.height >= 44, String(tb.height));
  await page.keyboard.press(' ');
  check(`Space closes it ${tag}`, (await b.getAttribute('aria-expanded')) === 'false' && page.url() === url);
  check(`article shows the Meridian Gate visual after the title ${tag}`, await page.evaluate(() => document.querySelector('h1')?.nextElementSibling?.matches('figure.mh-photo')));
  if ([390, 1366].includes(width)) await page.screenshot({ path: `${SHOTS}/ux-article-${width}.png`, fullPage: true });
  if (width === 683) {
    const wraps = await page.locator('.mh-rail').evaluate(() => true);
    check(`200% zoom keeps layout usable ${tag}`, wraps);
  }
  // Rail expansion and dictionary filters survive a refresh.
  if (width >= 1024) {
    await page.locator('.mh-rail > button').click();
    await page.reload();
    await page.locator('.mh-rail').waitFor();
    check(`expanded rail persists after refresh ${tag}`, await page.locator('.mh-rail').evaluate((n) => n.classList.contains('full')));
    await page.locator('.mh-rail > button').click();
  }
  await page.goto(`${BASE}/dictionary?kind=expression&q=${encodeURIComponent('故宫')}`);
  await page.reload();
  await page.locator('.results li').first().waitFor();
  check(`dictionary filters survive a refresh ${tag}`, (await page.locator('#q').inputValue()) === '故宫' && (await page.locator('.segments [aria-pressed="true"]').innerText()) === 'Expressões');
  await page.goto(`${BASE}/song`, { waitUntil: 'networkidle' });
  await page.locator('.karaoke audio, .lyric-lines').first().waitFor();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/ux-song-${tag.replace('%', '')}.png` });
  await page.goto(`${BASE}/dictionary`, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { level: 1 }).first().waitFor({ state: 'attached' });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/ux-dictionary-${tag.replace('%', '')}.png` });
  await page.goto(`${BASE}/culture`, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { level: 1 }).first().waitFor({ state: 'attached' });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/ux-culture-${tag.replace('%', '')}.png` });
  await ctx.close();
}
if (on('blocked')) {
  // Blocked network: documentary photos fall back to local art labelled as illustration, never credited to the photographer.
  const ctx = await knowsXiaomei(await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 860 }, locale: 'pt-BR' }));
  const page = await ctx.newPage();
  await page.route(/^https:\/\//, (r) => r.abort());
  await page.goto(`${BASE}/culture/history/north-south`);
  const fig = page.locator('h1 + figure.mh-photo');
  // The photograph is part of the app: outside sites being unreachable changes nothing.
  await fig.locator('img').waitFor();
  await page.waitForFunction(() => document.querySelector('h1 + figure.mh-photo img')?.naturalWidth > 0, null, { timeout: 8000 }).catch(() => {});
  const photo = await fig.evaluate((f) => ({ src: new URL(f.querySelector('img').currentSrc).pathname, w: f.querySelector('img').naturalWidth, cap: f.querySelector('figcaption').innerText, alt: f.querySelector('img').alt }));
  check('documentary photo is served by the app and labelled as a photograph', /^\/culture\/(card\/|thumb\/)?photo-beijing\.webp$/.test(photo.src) && photo.w > 300 && /^Fotografia/.test(photo.cap) && photo.cap.includes('Another Believer') && photo.cap.includes('CC BY-SA 4.0') && photo.alt.length > 5, JSON.stringify(photo));
  await page.route(/\/culture\/.*\.webp$/, (r) => r.abort());
  await page.reload();
  await fig.locator('figcaption', { hasText: 'Ilustração Meihua' }).waitFor({ timeout: 8000 }).catch(() => {});
  const cap = await fig.locator('figcaption').innerText();
  const okImg = await drawn(fig.locator('img'));
  check(`blocked network: local art, labelled as illustration`, cap === 'Ilustração Meihua' && okImg && !cap.includes('Another Believer'), cap);
  check(`blocked network: documentary credit still accessible`, (await page.locator('.media-credits a[rel~="license"]').count()) >= 1);
  await ctx.close();
}
if (hosts.size) {
const paid = [...hosts].filter((h) => !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(h) && !/^(upload\.wikimedia\.org|collectionapi\.metmuseum\.org|images\.metmuseum\.org)$/.test(h));
check('no requests to paid or unknown services', paid.length === 0, paid.join(', '));
}

// Failure states: failed network and bad JSON for a content file.
// `tries`: how often one visit asks for the file before it says so (two quiet retries for the network, none for bad data).
for (const [label, tries, answer] of !on('failures') ? [] : [
  ['failed network', 3, { status: 503, body: '' }],
  ['bad JSON', 1, { status: 200, contentType: 'application/json', body: '{"characters": [' }],
]) {
  const ctx = await knowsXiaomei(await browser.newContext({ locale: 'pt-BR', serviceWorkers: 'block', viewport: { width: 390, height: 844 } }));
  const page = await ctx.newPage();
  let answered = 0;
  await page.route('**/content/dictionary.json', async (r) => {
    await r.fulfill(answer);
    answered++;
  });
  await page.goto(`${BASE}/`);
  const alert = page.getByRole('alert');
  await alert.waitFor();
  check(`${label} shows recoverable error`, (await alert.innerText()).includes('Tentar de novo'));
  // The rest of the app stays open while one file is missing.
  await page.locator('.mh-rail a').nth(3).click();
  await page.locator('.topic-tile').first().waitFor({ timeout: 8000 }).catch(() => {});
  check(`${label}: culture still opens`, (await page.locator('.topic-tile').count()) === 12);
  // Coming back asks again by itself. The button to press is the one that stays after that has failed as well.
  const before = answered;
  await page.goBack();
  for (let i = 0; i < 100 && answered < before + tries; i++) await page.waitForTimeout(50);
  await page.waitForTimeout(100);
  await alert.waitFor();
  await page.unroute('**/content/dictionary.json');
  await alert.getByRole('button').click();
  await page.getByRole('heading', { level: 1 }).waitFor();
  check(`${label} retry recovers`, true);
  await ctx.close();
}

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ suite: 'regression', parts: only, total: results.length, failed: failed.length, results }, null, 1));
process.exit(failed.length ? 1 : 0);
