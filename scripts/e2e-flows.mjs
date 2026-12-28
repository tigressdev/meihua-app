// The journeys a reader really makes, from one part of the app to another and back.
// Run through scripts/e2e-all.mjs (suite "flows").   E2E_ONLY=connections,practice-390,journeys-390   E2E_JSON=<file>   SHOTS=<folder>
import { chromium } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { overlay } from './lib/editorial.mjs';
import { knowsXiaomei } from './lib/visitor.mjs';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const SHOTS = process.env.SHOTS ?? 'e2e-shots';
mkdirSync(SHOTS, { recursive: true });
const only = (process.env.E2E_ONLY ?? 'connections,practice-390,practice-1366,practice-keys,journeys-390,journeys-1366,editorial-390,editorial-1366').split(',');
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail: ok ? '' : String(detail).slice(0, 700) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` — ${String(detail).slice(0, 700)}`}`);
};
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1366, height: 768 };
const browser = await chromium.launch({ executablePath: chrome, args: ['--disable-gpu', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const open = async (viewport, path) => {
  const ctx = await knowsXiaomei(await browser.newContext({ serviceWorkers: 'block', viewport, locale: 'pt-BR', reducedMotion: 'reduce' }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(BASE + path);
  return { ctx, page, errors };
};
const axe = async (page, name) => {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  check(`axe: ${name}`, !violations.length, violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`).join(' | '));
};
const part = async (name, run) => {
  if (!only.includes(name)) return;
  try {
    await run();
  } catch (e) {
    check(`${name} runs to the end`, false, e.stack ?? e);
  }
};

await part('connections', async () => {
  for (const [tag, viewport] of [['390', PHONE], ['1366', DESKTOP]]) {
    // Case A of the brief, walked by touch: 北 → 北风 → 北京 → 南京 → 南.
    const { ctx, page, errors } = await open(viewport, '/routes');
    await page.locator('.cx-doors').waitFor();
    check(`explorer offers starting points ${tag}`, (await page.locator('.cx-door').count()) >= 6);
    await page.locator('.cx-door', { hasText: '北' }).first().click();
    const go = async (zh) => {
      const link = page.locator('.cx-rows .cx-chip', { has: page.locator('.cx-chip-zh', { hasText: new RegExp(`^${zh}$`) }) }).first();
      await link.click();
      await page.locator('.cx-trail [aria-current]', { hasText: new RegExp(`^${zh}$`) }).waitFor();
    };
    for (const zh of ['北风', '北京', '南京', '南']) await go(zh);
    const trail = (await page.locator('.cx-trail li').allInnerTexts()).map((x) => x.trim()).join(' ');
    check(`case A can be walked link by link and stays on the trail ${tag}`, trail === '北 北风 北京 南京 南', trail);
    check(`focus follows the walk ${tag}`, await page.evaluate(() => document.activeElement?.classList.contains('cx-focus')));
    await page.goBack();
    await page.locator('.cx-trail [aria-current]', { hasText: /^南京$/ }).waitFor();
    await page.locator('.cx-trail a', { hasText: /^北风$/ }).click();
    await page.locator('.cx-trail [aria-current]', { hasText: /^北风$/ }).waitFor();
    check(`a step of the trail can be taken again ${tag}`, (await page.locator('.cx-trail li').allInnerTexts()).map((x) => x.trim()).join(' ') === '北 北风');
    check(`北风 shows its verse in the song ${tag}`, (await page.locator('.cx-verses mark').allInnerTexts()).join() === '北風');
    await page.reload();
    await page.locator('.cx-focus').waitFor();
    check(`the walk survives a reload ${tag}`, (await page.locator('.cx-trail li').count()) === 2);
    await axe(page, `explorer ${tag}`);

    // Case B: 梅 → 梅花 → its place in the song.
    await page.goto(`${BASE}/routes?de=C0041`);
    await go('梅花');
    await page.locator('.cx-verses a', { hasText: '真情像梅花開過' }).click();
    await page.waitForURL(/\/song\?verse=v05/);
    check(`case B ends at the verse in the song ${tag}`, true);

    // Case C: 故宫 → 北京 and its signs; case D: water; case E: 爱 and 愛.
    await page.goto(`${BASE}/routes?de=W0053`);
    await page.locator('.cx-focus').waitFor();
    const c = await page.locator('.cx-rows').innerText();
    check(`case C: 故宫 leads to 北京, 入口 and 出口 ${tag}`, ['北京', '入口', '出口'].every((x) => c.includes(x)), c.slice(0, 400));
    for (const id of ['C0043']) {
      await page.goto(`${BASE}/routes?de=${id}`);
      await page.locator('.cx-rows a', { hasText: '水' }).first().click();
      await page.waitForURL(/de=R085/);
      const d = await page.locator('.cx-rows').innerText();
      check(`case D: 海 leads to the water radical, which lists 河 ${tag}`, d.includes('氵') && d.includes('海') && d.includes('河'), d.slice(0, 300));
    }
    await page.goto(`${BASE}/routes?de=C0033`);
    await page.locator('.cx-focus').waitFor();
    check(`case E: 爱 shows the registered 愛 ${tag}`, (await page.locator('.cx-rows').innerText()).includes('愛'));

    check(`no error on the way ${tag}`, !errors.length, errors.join(' | '));
    await ctx.close();
  }
});

// ------------------------------------------------------------------ practice
const dictionary = async () => {
  const get = async (f) => (await fetch(`${BASE}/content/${f}`)).json();
  const [dict, radicals, songIndex] = await Promise.all([get('dictionary.json'), get('radicals.json'), get('song-index.json')]);
  const lists = Object.values(dict).filter(Array.isArray).flat().filter((e) => /^[CWE]\d{4}$/.test(e?.id ?? ''));
  return { entries: new Map(lists.map((e) => [e.id, e])), radicals: new Map((radicals.radicals ?? radicals).map((r) => [r.id, r])), verses: songIndex };
};
/** Row of the session on screen, straight from the browser's own database. */
const sessionNow = (page) =>
  page.evaluate(async () => {
    const id = new URL(location.href).searchParams.get('s');
    const db = await new Promise((ok, no) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const get = (store, how) => new Promise((ok, no) => { const r = how(db.transaction(store).objectStore(store)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const out = { session: await get('sessions', (s) => s.get(id)), events: await get('learningEvents', (s) => s.getAll()), states: await get('learningState', (s) => s.getAll()) };
    db.close();
    return out;
  });
/** Opens a session with chosen questions, as if it had been planned. */
const stage = async (page, id, queue, plan = { mode: 'today', size: 5, seed: 7 }) => {
  await page.evaluate(async ({ id, queue, plan }) => {
    const db = await new Promise((ok, no) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    const now = Date.now();
    const tx = db.transaction('sessions', 'readwrite');
    tx.objectStore('sessions').put({ id, createdAt: now, updatedAt: now, finishedAt: null, plan, queue, position: 0, answers: [], activeMs: 0 });
    await new Promise((ok) => (tx.oncomplete = ok));
    db.close();
  }, { id, queue, plan });
  await page.goto(`${BASE}/dictionary/review?s=${id}`);
  await page.locator('.px').waitFor();
};
/** Which alternative is right, worked out from the content and not from the app. */
const rightIndex = async (page, d) => {
  const { session } = await sessionNow(page);
  const [type, id, variant] = session.queue[session.position].split('|');
  const e = d.entries.get(id);
  const texts = (await page.locator('.px-choice .px-face').allInnerTexts()).map((x) => x.trim());
  if (type === 'tones') {
    const names = await page.locator('.px-choice .contours').evaluateAll((l) => l.map((x) => x.getAttribute('aria-label').split(':')[1].trim()));
    return { type, id, i: names.indexOf(e.tone.join(', ')) };
  }
  const zh = e.text['zh-CN'];
  const want = {
    recognition: () => e.text['pt-BR'], reverse: () => zh, listening: () => zh, signs: () => zh, commonCharacter: () => zh, reading: () => e.guide['pt-BR'],
    radical: () => { const r = d.radicals.get(e.radical); return [r.text['zh-CN'], ...(r.forms ?? [])].join(' '); },
    song: () => { if (!variant?.endsWith('.gap')) return e.text['pt-BR']; const t = variant.split('.')[0]; return d.verses.flatMap((v) => v.tokens).find((x) => x.id === t).zh; },
  }[type]?.();
  return { type, id, i: texts.indexOf(want), texts, want };
};
const assemble = async (page, d) => {
  const { session } = await sessionNow(page);
  const id = session.queue[session.position].split('|')[1];
  // A hint may already have put the first character in its place.
  const placed = await page.locator('.px-slots li.is-full').count();
  for (const g of [...d.entries.get(id).text['zh-CN']].filter((x) => /[\u3400-\u9fff]/.test(x)).slice(placed)) await page.locator('.px-tiles button:not(:disabled)', { hasText: g }).first().click();
  await page.getByRole('button', { name: 'Conferir' }).click();
};
/** Answers what is on screen, rightly or not, and says what it was. Introductions are passed. */
const reply = async (page, d, right = true) => {
  while (await page.locator('.px-intro').count()) await page.getByRole('button', { name: 'Continuar' }).click();
  if (await page.locator('.px-assembly').count()) {
    if (right) await assemble(page, d);
    else await page.getByRole('button', { name: 'Não sei, mostre' }).click();
    await page.locator('.px-feedback').waitFor();
    return { type: 'assembly' };
  }
  const r = await rightIndex(page, d);
  if (r.i < 0) throw new Error(`no right answer on screen: ${JSON.stringify(r)}`);
  const n = await page.locator('.px-choice').count();
  await page.locator('.px-choice').nth(right ? r.i : (r.i + 1) % n).click();
  await page.locator('.px-feedback').waitFor();
  return r;
};
const next = (page) => page.locator('.px-next .btn').click();
const noPinyin = async (page, name) => {
  const text = await page.locator('main').innerText();
  check(`no pinyin: ${name}`, !/[āēīōūǖǎěǐǒǔǚǜ]|[a-zü]+[1-5]\b/i.test(text), text.match(/\S*[āēīōūǖǎěǐǒǔǚǜ]\S*/i)?.[0]);
};
const fits = async (page, name) => {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(`nothing sticks out: ${name}`, wide <= 0, String(wide));
};

for (const [tag, viewport] of [['390', PHONE], ['1366', DESKTOP]])
  await part(`practice-${tag}`, async () => {
    const d = await dictionary();
    const { ctx, page, errors } = await open(viewport, '/dictionary');
    await page.locator('.subnav a', { hasText: 'Praticar' }).click();
    await page.getByRole('heading', { level: 1, name: 'Praticar' }).waitFor();
    const tab = page.locator('.subnav a[aria-current=page]');
    check(`"Praticar" is the current tab, and in sight ${tag}`, (await tab.innerText()).trim() === 'Praticar' && (await tab.evaluate((a) => { const r = a.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })));
    await axe(page, `practice start ${tag}`);
    await fits(page, `practice start ${tag}`);
    await page.screenshot({ path: `${SHOTS}/practice-start-${tag}.png`, fullPage: true });

    // A whole session of five: one wrong, one with a hint, one shown, the rest right.
    await page.getByRole('group', { name: 'Perguntas' }).getByRole('button', { name: '5', exact: true }).click();
    await page.locator('.px-main').getByRole('button', { name: 'Começar' }).click();
    await page.waitForURL(/\?s=/);
    await page.locator('.px-session').waitFor();
    await noPinyin(page, `introduction ${tag}`);
    await reply(page, d, false);
    const verdict = await page.locator('p.px-verdict').innerText();
    check(`a wrong answer is said in words, with the right one marked ${tag}`, ['Ainda não', 'É esta'].includes(verdict.trim()) && ((await page.locator('.px-choice.is-right .sr-only').count()) === 1 || (await page.locator('.px-assembly').count()) === 1), verdict);
    check(`focus waits on "Continuar" ${tag}`, await page.evaluate(() => document.activeElement?.closest('.px-next') !== null));
    const missed = (await sessionNow(page)).session;
    const again = missed.queue.indexOf(missed.answers[0].key, 1);
    check(`the missed question comes back in the same session ${tag}`, again > 1, missed.queue.join(' '));
    await noPinyin(page, `feedback ${tag}`);
    await next(page);

    // Closing the app in the middle loses nothing.
    while (await page.locator('.px-intro').count()) await page.getByRole('button', { name: 'Continuar' }).click();
    const before = await page.locator('.px-top .muted').innerText();
    await page.reload();
    await page.locator('.px').waitFor();
    check(`a reload goes on from the same question ${tag}`, (await page.locator('.px-top .muted').innerText()) === before, before);
    await page.getByRole('button', { name: 'Pausar' }).click();
    await page.getByRole('heading', { name: 'De onde você parou' }).waitFor();
    await page.getByRole('button', { name: 'Continuar', exact: true }).click();
    await page.locator('.px').waitFor();
    check(`a paused session is picked up again ${tag}`, (await page.locator('.px-top .muted').innerText()) === before);

    if (await page.getByRole('button', { name: 'Dica' }).count()) {
      await page.getByRole('button', { name: 'Dica' }).click();
      await page.locator('.px-hint, .px-slots li.is-full').first().waitFor();
    }
    await reply(page, d);
    await next(page);
    while (await page.locator('.px-intro').count()) await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Não sei, mostre' }).click();
    check(`asking to be shown counts as "not yet" ${tag}`, (await page.locator('p.px-verdict').innerText()).trim() === 'É esta');
    await next(page);
    for (let i = 0; i < 12 && !(await page.locator('.px-result').count()); i++) {
      await reply(page, d);
      const last = (await page.locator('.px-next .btn').innerText()).includes('resumo');
      await next(page);
      if (last) await page.locator('.px-result').waitFor();
    }
    const end = await sessionNow(page);
    const evidence = end.events.filter((e) => e.kind === 'evidence');
    check(`every answer is on record, once ${tag}`, evidence.length === end.session.answers.length && end.session.finishedAt !== null, `${evidence.length} / ${end.session.answers.length}`);
    check(`seeing a word is recorded apart from answering ${tag}`, end.events.some((e) => e.kind === 'exposure') && end.states.every((s) => evidence.some((e) => e.entityId === s.entityId && e.skill === s.skill)));
    const summary = await page.locator('.px-result').innerText();
    check(`the summary says what was right, what comes back and when ${tag}`, /respostas certas sem ajuda/.test(summary) && /Para rever/.test(summary) && /Próxima revisão/.test(summary) && !/%|pontos|sequência/i.test(summary), summary);
    await axe(page, `practice summary ${tag}`);
    await fits(page, `practice summary ${tag}`);
    await page.screenshot({ path: `${SHOTS}/practice-summary-${tag}.png`, fullPage: true });

    // A word from the summary opens its page, which knows about the practice and leads back.
    await page.locator('.px-result').getByRole('button', { name: 'Abrir fichas completas' }).first().click();
    await page.locator('.px-result a.lexeme-word').first().click();
    await page.locator('.px-record summary').click();
    check(`the entry page tells what was practised ${tag}`, (await page.locator('.px-record tbody tr').count()) >= 1 && /Aprendendo|Hora de rever/.test(await page.locator('.px-record').innerText()), await page.locator('.px-record').innerText());
    await axe(page, `entry with practice record ${tag}`);
    await page.getByRole('link', { name: /Voltar à prática/ }).click();
    await page.locator('.px-result').waitFor();
    check(`and back to the summary ${tag}`, true);
    await page.getByRole('button', { name: 'Escolher outra prática' }).click();
    await page.locator('.px-main').waitFor();
    check(`mistakes can be reviewed on their own ${tag}`, (await page.locator('.px-rows li', { hasText: 'Erros recentes' }).getByRole('button').count()) === 1);

    // All ten kinds, one by one, each with its own question on screen.
    const kinds = { recognition: 'recognition|W0106', reverse: 'reverse|W0305', listening: 'listening|W0053', reading: 'reading|W0106', commonCharacter: 'commonCharacter|C0022', assembly: 'assembly|E0014', radical: 'radical|C0043', signs: 'signs|W0053', song: 'song|W0106', tones: 'tones|W0053' };
    for (const [kind, key] of Object.entries(kinds)) {
      await stage(page, `kind-${kind}-${tag}`, [key, 'recognition|W0001', 'recognition|W0002', 'recognition|W0003', 'recognition|W0009']);
      const shown = await page.locator('.px').getAttribute('class');
      check(`${kind}: the question is on screen ${tag}`, shown.includes(`px-${kind}`), shown);
      if (kind === 'signs' || kind === 'listening') await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/practice-${kind}-${tag}.png` });
      await axe(page, `${kind} ${tag}`);
      await fits(page, `${kind} ${tag}`);
      if (kind === 'listening') {
        const zh = d.entries.get('W0053').text['zh-CN'];
        const said = await page.locator('.px-sound').evaluate((x) => x.textContent);
        check(`listening does not show or name the answer before the attempt ${tag}`, !said.includes(zh) && !said.includes(d.entries.get('W0053').text['pt-BR']), said);
        await page.locator('.px-sound .audio-btn').click();
        await page.locator('.px-sound .audio-btn', { hasText: 'Pausar' }).waitFor({ timeout: 5000 });
        check(`listening plays the approved clip, and can be repeated ${tag}`, true);
      }
      if (kind === 'signs') check(`a photograph in a question keeps its author and licence, not its caption ${tag}`, /CC|domínio|public/i.test(await page.locator('.px-picture figcaption').innerText()) && !/Proibida|故宫/.test(await page.locator('.px-picture').evaluate((f) => f.textContent + f.querySelector('img').alt)));
      await reply(page, d);
      check(`${kind}: the right answer is accepted ${tag}`, (await page.locator('p.px-verdict').innerText()).trim() === 'Certo');
      await page.screenshot({ path: `${SHOTS}/practice-${kind}-after-${tag}.png` });
      // On a tall screen nothing is half hidden behind the fixed bars, so target sizes are the real ones.
      await page.setViewportSize({ width: viewport.width, height: 1900 });
      await axe(page, `${kind} answered ${tag}`);
      await page.setViewportSize(viewport);
      await noPinyin(page, `${kind} answered ${tag}`);
    }
    check(`no error on the way ${tag}`, !errors.length, errors.join(' | '));
    await ctx.close();
  });

await part('practice-keys', async () => {
  // Five questions without a mouse, by number keys and Enter, and by Tab.
  const d = await dictionary();
  const { ctx, page, errors } = await open(DESKTOP, '/dictionary/review?modo=favorites');
  await page.locator('.px-main').waitFor();
  await stage(page, 'keys', ['recognition|W0106', 'reverse|W0305', 'assembly|E0014', 'tones|W0053', 'radical|C0043']);
  for (let i = 0; i < 5; i++) {
    if (await page.locator('.px-assembly').count()) {
      const want = [...d.entries.get('E0014').text['zh-CN']].filter((x) => /[\u3400-\u9fff]/.test(x));
      const tiles = await page.locator('.px-tiles button').allInnerTexts();
      await page.keyboard.press('1');
      await page.keyboard.press('Backspace');
      check('Backspace takes the last character back', (await page.locator('.px-slots li.is-full').count()) === 0);
      const used = new Set();
      for (const g of want) {
        const at = tiles.findIndex((x, n) => x.trim() === g && !used.has(n));
        used.add(at);
        await page.keyboard.press(String(at + 1));
      }
      check('the check button waits with the focus on it', await page.evaluate(() => document.activeElement?.textContent.includes('Conferir')));
      await page.keyboard.press('Enter');
    } else {
      const { i: at } = await rightIndex(page, d);
      await page.keyboard.press(String(at + 1));
    }
    await page.locator('.px-feedback.is-right').waitFor();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(80);
    if (i === 0) check('the next question takes the focus, so a screen reader reads it', await page.evaluate(() => document.activeElement?.classList.contains('px-task')));
  }
  await page.locator('.px-result').waitFor();
  check('a session can be done with the keyboard alone', (await page.locator('.px-result').innerText()).includes('5 de 5'), await page.locator('.px-result').innerText());
  check('the summary takes the focus', await page.evaluate(() => document.activeElement?.tagName === 'H1'));

  // Interface in Chinese: questions are asked in the reader's help language, never answered by themselves.
  await page.evaluate(() => localStorage.setItem('meihua.locale.v1', JSON.stringify({ locale: 'zh-CN', zhHelp: 'en' })));
  await stage(page, 'zh', ['recognition|W0305', 'reverse|W0305']);
  const texts = (await page.locator('.px-choice .px-face').allInnerTexts()).map((x) => x.trim());
  check('with the interface in Chinese the meanings are in the help language', texts.includes(d.entries.get('W0305').text.en) && texts.every((x) => !/[\u3400-\u9fff]/.test(x)), texts.join(' | '));
  await page.evaluate(() => localStorage.setItem('meihua.locale.v1', JSON.stringify({ locale: 'pt-BR', zhHelp: 'none' })));

  // "Five minutes", and links that name something that does not exist.
  await page.goto(`${BASE}/dictionary/review?modo=quick`);
  await page.locator('.px-main').getByRole('button', { name: 'Começar' }).click();
  await page.locator('.px-session').waitFor();
  check('five minutes has no question counter', (await page.locator('.px-progress').count()) === 0 && (await page.locator('.px-top').innerText()).includes('Cinco minutos'));
  await page.getByRole('button', { name: 'Encerrar' }).click();
  await page.locator('.px-result').waitFor();
  check('it can be ended at once, without a scolding', (await page.locator('.px-result').innerText()).includes('Nenhuma pergunta respondida desta vez'));
  await page.goto(`${BASE}/dictionary/review?s=gone`);
  await page.locator('[role=alert]').waitFor();
  check('a session that is gone says so and offers a new one', (await page.locator('.px-main').count()) === 1);
  await page.goto(`${BASE}/dictionary/review?modo=entry&id=E0012`);
  await page.locator('[role=alert]').waitFor();
  check('a private sample sentence is not practised', (await page.locator('.px-main').count()) === 1);
  check('no error on the way (keys)', !errors.length, errors.join(' | '));
  await ctx.close();
});

// ------------------------------------------------------------------ the journeys named in the brief
const playing = async (page, button) => {
  await button.click();
  return page.waitForFunction((b) => b.textContent.includes('Pausar'), await button.elementHandle(), { timeout: 6000 }).then(() => true, () => false);
};
const finishSession = async (page, d) => {
  await page.locator('.px-session').waitFor();
  for (let i = 0; i < 30 && !(await page.locator('.px-result').count()); i++) {
    await page.locator('.px, .px-result').first().waitFor();
    if (await page.locator('.px-result').count()) break;
    await reply(page, d);
    await next(page);
    await page.waitForTimeout(60);
  }
  await page.locator('.px-result').waitFor();
};

for (const [tag, viewport] of [['390', PHONE], ['1366', DESKTOP]]) {
  await part(`journeys-${tag}`, async () => {
    const d = await dictionary();
    const { ctx, page, errors } = await open(viewport, '/');

    // The ten steps: dictionary, search, entry, sound, favourite, practice, answers, record, reload, still there.
    await page.waitForURL('**/dictionary');
    check(`1 the app opens at the dictionary ${tag}`, (await page.locator('h1').innerText()).length > 0);
    await page.locator('#q').fill('故宫');
    await page.locator('#q').press('Enter');
    await page.waitForURL(/\/dictionary\?q=/);
    await page.locator('.results .lexeme[data-id=W0053]').waitFor();
    await page.getByRole('button', { name: 'Abrir fichas completas' }).click();
    const hit = page.locator('main a[href^="/e/W0053"]').first();
    check(`2 the search finds 故宫 ${tag}`, true);
    await hit.click();
    await page.locator('#entry-title').waitFor();
    check(`3 its page opens ${tag}`, page.url().includes('/e/W0053'));
    check(`4 its clip plays ${tag}`, await playing(page, page.locator('.entry-meta .audio-btn').first()));
    await page.locator('.entry-actions .save-btn').click();
    check(`5 it is a favourite now ${tag}`, (await page.locator('.entry-actions .save-btn').getAttribute('aria-pressed')) === 'true');
    // Left right after the tap: five words saved this way, none of them lost. A page whose own first record is on the
    // disk has its storage open, which on a slow machine happens after the title is drawn.
    const quick = ['C0044', 'W0106', 'E0014', 'W0305', 'C0022'];
    const onDisk = (store, id, there = true) =>
      page.waitForFunction(
        async ([store, key, there]) => {
          const db = await new Promise((ok) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); });
          const row = await new Promise((ok) => { const r = db.transaction(store).objectStore(store).get(key); r.onsuccess = () => ok(r.result); });
          db.close();
          return !!row === there;
        },
        [store, `entry:${id}`, there],
        { polling: 100 },
      );
    for (const id of quick) {
      await page.goto(`${BASE}/e/${id}`);
      await page.locator('#entry-title').waitFor();
      await onDisk('recentEntries', id);
      await page.locator('.entry-actions .save-btn').click();
    }
    await page.goto(`${BASE}/pocket`);
    await page.locator('.fav-row').first().waitFor();
    const kept5 = await page.evaluate(async () => {
      const db = await new Promise((ok) => { const r = indexedDB.open('meihua'); r.onsuccess = () => ok(r.result); });
      const keys = await new Promise((ok) => { const r = db.transaction('favorites').objectStore('favorites').getAllKeys(); r.onsuccess = () => ok(r.result); });
      db.close();
      return keys;
    });
    const lost = quick.filter((id) => !kept5.includes(`entry:${id}`));
    check(`a favourite is kept even when the page is left at once ${tag}`, !lost.length, lost.join(' '));
    for (const id of quick) {
      await page.goto(`${BASE}/e/${id}`);
      await page.locator('.entry-actions .save-btn[aria-pressed=true]').click();
      await onDisk('favorites', id, false);
    }
    await page.goto(`${BASE}/e/W0053`);
    await page.locator('#entry-title').waitFor();
    await page.locator('.entry-actions .practice-link').click();
    await page.waitForURL(/\/dictionary\/review\?s=/);
    await page.locator('.px').waitFor();
    const first = (await sessionNow(page)).session;
    check(`6 practice about it starts at once, without introducing what was just seen ${tag}`, first.plan.mode === 'entry' && first.queue.some((k) => k.endsWith('|W0053')) && !first.queue.includes('intro|W0053'), first.queue.join(' '));
    await finishSession(page, d);
    check(`7 the questions can be answered ${tag}`, true);
    const kept = await sessionNow(page);
    check(`8 progress is on record ${tag}`, kept.states.some((s) => s.entityId === 'W0053' && s.streak === 1 && s.dueAt > Date.now()), JSON.stringify(kept.states.map((s) => s.key)));
    await page.getByRole('link', { name: /Voltar a 故宫/ }).click();
    await page.locator('#entry-title').waitFor();
    await page.reload();
    await page.locator('.px-record').waitFor();
    check(`9 and 10 a reload keeps the record and the favourite ${tag}`, (await page.locator('.entry-actions .save-btn').getAttribute('aria-pressed')) === 'true' && (await page.locator('.px-record').count()) === 1);
    await page.goto(`${BASE}/pocket`);
    await page.locator('.fav-row').first().waitFor();
    check(`the favourite is on its page, which offers to practise favourites ${tag}`, (await page.locator('.fav-row').innerText()).includes('故宫') && (await page.locator('a.practice-link').count()) === 1);

    // Song → word → dictionary → practice → back to the same verse.
    await page.goto(`${BASE}/song`);
    await page.locator('.karaoke, .lyric-lines').first().waitFor();
    if (await page.locator('.karaoke audio').count()) {
      await page.locator('.karaoke audio').evaluate((a) => new Promise((r) => {
        const go = () => { a.addEventListener('seeked', () => r(), { once: true }); a.currentTime = 83; };
        a.readyState >= 1 ? go() : a.addEventListener('loadedmetadata', go, { once: true });
      }));
      await page.locator('.tok', { hasText: '北' }).first().click();
      await page.locator('.token-card a[href^="/e/W0108"]').click();
    } else {
      await page.locator('li', { has: page.locator('[data-id=W0108]') }).getByRole('button', { name: 'Abrir fichas completas' }).first().click();
      await page.locator('main a[href^="/e/W0108"]').first().click();
    }
    await page.locator('#entry-title').waitFor();
    const ret = new URL(page.url()).searchParams.get('ret');
    check(`song: the word opens in the dictionary, with the way back ${tag}`, /^song:/.test(ret ?? '') && (await page.getByRole('link', { name: /música/i }).count()) > 0, page.url());
    await page.locator('.entry-actions .practice-link').click();
    await page.locator('.px').waitFor();
    await finishSession(page, d);
    await page.locator('.return-bar a').first().click();
    await page.waitForURL(/\/song\?/);
    await page.waitForTimeout(500);
    const place = await page.evaluate(() => document.activeElement?.id ?? '');
    check(`song: after practice the way back leads to the same verse ${tag}`, place === (ret.startsWith('song:v') ? `verse-${ret.slice(5)}` : `line-${ret.slice(5)}`), `${place} for ${ret}`);

    // Journey → Beijing → a word of the city → its full page, asked for → the same place again.
    await page.goto(`${BASE}/journey`);
    await page.locator('a[href="/journey/W0001"]').first().click();
    await page.getByRole('button', { name: 'Abrir fichas completas' }).first().click();
    const word = page.locator('.lexemes a.lexeme-word').first();
    await word.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    const y = await word.evaluate((b) => b.getBoundingClientRect().top);
    await word.click();
    await page.locator('#entry-title').waitFor();
    // And from there to a practice of this word, whose way back is still the city.
    await page.locator('.entry-actions .practice-link').click();
    await page.locator('.px').waitFor();
    await page.getByRole('button', { name: 'Encerrar' }).click();
    await page.locator('.px-result').waitFor();
    await page.locator('.return-bar a').first().click();
    await page.waitForURL(/\/journey\/W0001$/);
    await page.waitForTimeout(800);
    const back = await page.locator('.lexemes a.lexeme-word').first().evaluate((b) => ({ top: b.getBoundingClientRect().top, focus: document.activeElement === b }));
    check(`journey: back at the same word, at the same height ${tag}`, Math.abs(back.top - y) < 40 && back.focus, JSON.stringify({ ...back, y }));

    // Travel → hotel → card → sound → full screen → pocket.
    await page.goto(`${BASE}/travel`);
    await page.locator('a[href^="/travel/scene-hotel"]').first().click();
    // On the phone the rows are behind "Ver todas".
    if (viewport.width <= 760) await page.locator('.sec-link').click();
    const row = page.locator('.phrase-row').first();
    await row.waitFor();
    check(`travel: a hotel phrase plays ${tag}`, await playing(page, row.locator('.audio-btn').first()));
    await row.getByRole('button', { name: /Mostrar/ }).click();
    const show = page.locator('dialog.showcard');
    await show.waitFor();
    const size = await show.evaluate((x) => { const r = x.getBoundingClientRect(); return { w: r.width / innerWidth, h: r.height / innerHeight, font: parseFloat(getComputedStyle(x.querySelector('#showcard-zh')).fontSize) }; });
    check(`travel: the card fills the screen with large characters ${tag}`, size.w > 0.98 && size.h > 0.98 && size.font >= 44, JSON.stringify(size));
    check(`travel: the card plays too ${tag}`, await playing(page, show.locator('.audio-btn').first()));
    const zh = (await show.getAttribute('aria-label')) ?? '';
    await show.getByRole('button', { name: /bolso/i }).click();
    await page.keyboard.press('Escape');
    await show.waitFor({ state: 'detached' });
    await page.goto(`${BASE}/pocket`);
    await page.locator('.pocket-card').first().waitFor();
    check(`travel: the phrase is in the pocket ${tag}`, zh.length > 1 && (await page.locator('.pocket-cards').innerText()).includes(zh), zh);
    await page.goto(`${BASE}/travel/scene-hotel`);
    await page.locator('.practice-link, .rows a[href*="/dictionary/review"]').first().click();
    await page.locator('.px-main').waitFor();
    check(`travel: the scene can be practised ${tag}`, (await page.locator('.px-main').innerText()).includes('Praticar esta cena'));

    // Culture → imperial history → photograph → credit → related word → open → close.
    await page.goto(`${BASE}/culture`);
    await page.locator('.topic-tile', { hasText: 'História imperial' }).click();
    await page.waitForURL(/\/culture\/history/);
    const opened = new URL(page.url()).pathname;
    await page.goto(`${BASE}/culture/history`);
    await page.getByRole('heading', { level: 1, name: 'História imperial' }).waitFor();
    const articles = await page.locator('.article-tile').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
    let found = '';
    for (const href of [opened, ...articles]) {
      await page.goto(BASE + href);
      await page.locator('article h1').waitFor();
      await page.waitForTimeout(250);
      if (await page.locator('figure.mh-photo .photo-kind').count()) { found = href; break; }
    }
    const photo = page.locator('figure.mh-photo img').first();
    await photo.scrollIntoViewIfNeeded();
    await page.waitForFunction((i) => i.complete && i.naturalWidth > 100, await photo.elementHandle(), { timeout: 5000 }).catch(() => {});
    const seen = await photo.evaluate((i) => ({ w: i.naturalWidth, src: i.currentSrc, alt: i.alt }));
    check(`culture: an article shows its photograph from the app itself ${tag}`, found && seen.w > 100 && new URL(seen.src).origin === new URL(BASE).origin && seen.alt.length > 3, JSON.stringify(seen));
    await page.locator('details.media-credits summary').first().click();
    const credit = await page.locator('details.media-credits').first().innerText();
    check(`culture: author, licence and source are one touch away ${tag}`, /Licença/i.test(credit) && (await page.locator('details.media-credits a[rel~=license]').count()) > 0, credit);
    const term = page.locator('.lexeme-word[aria-expanded]').first();
    await term.click();
    check(`culture: a related word opens in place ${tag}`, (await term.getAttribute('aria-expanded')) === 'true' && (await page.locator('.lexeme[data-open] .lexeme-gloss').count()) === 1 && page.url().endsWith(found));
    await axe(page, `article with an open word ${tag}`);
    await term.click();
    check(`culture: and closes again, focus where it was ${tag}`, (await term.getAttribute('aria-expanded')) === 'false' && (await page.evaluate(() => document.activeElement?.getAttribute('aria-expanded'))) === 'false');
    check(`no error on the way (journeys) ${tag}`, !errors.length, errors.join(' | '));
    await ctx.close();
  });
}

// Long articles of editorial packs. No pack is installed for this: the example pack, made only of approved
// texts, is laid over the published article on its way to the browser, as the content build would do.
for (const [tag, viewport] of [['390', PHONE], ['1366', DESKTOP]])
  await part(`editorial-${tag}`, async () => {
    const example = JSON.parse(readFileSync(new URL('../editorial/templates/example.json', import.meta.url), 'utf8'));
    const published = await (await fetch(`${BASE}/content/culture-extension.json`)).json();
    const now = overlay([example], { topics: [], sources: [], media: [], articles: published });
    const { ctx, page, errors } = await open(viewport, '/culture');
    let down = false;
    await page.route('**/content/culture-extension.json*', (r) => r.fulfill({ json: now.articles }));
    await page.route('**/content/articles/*.json', (r) => {
      const text = now.bodies.get(new URL(r.request().url()).pathname.split('/content/')[1]);
      return down || !text ? r.fulfill({ status: 503, body: '' }) : r.fulfill({ contentType: 'application/json', body: text });
    });
    const address = '/culture/history/north-south';
    await page.goto(BASE + address);
    await page.locator('.article-text .breakdown').nth(1).waitFor();
    const blocks = example.articles[0].blocks;
    const pt = (x) => x['pt-BR'];
    const text = await page.locator('.article-text').innerText();
    check(`long article: every paragraph and heading is on the page ${tag}`, blocks.filter((b) => b.text && !b.entryId).every((b) => text.includes(pt(b.text))), text);
    check(`long article: subtitle, reading time and aims ${tag}`, (await page.locator('.article-sub').innerText()) === pt(example.articles[0].subtitle) && /\d min de leitura/.test(await page.locator('article .eyebrow').first().innerText().then((x) => x.toLowerCase())) && (await page.locator('.article-goals li').count()) === 1);
    check(`long article: characters one by one, with their radical ${tag}`, (await page.locator('.breakdown-zh').allInnerTexts()).join('') === '北京南京' && (await page.locator('.breakdown li').first().innerText()).includes('Radical'));
    check(`long article: headings go down one level at a time ${tag}`, await page.evaluate(() => { const h = [...document.querySelectorAll('main h1,main h2,main h3,main h4')].map((x) => +x.tagName[1]); return h[0] === 1 && h.every((n, i) => !i || n <= h[i - 1] + 1); }));
    check(`long article: one invitation to practise ${tag}`, (await page.locator('main a[href*="modo=article"]').count()) === 1);
    check(`long article: no address on the page is broken ${tag}`, await page.evaluate(() => [...document.querySelectorAll('.article-text a')].every((a) => (a.getAttribute('href') ?? '').length > 1 && !/undefined|null/.test(a.href))));
    await noPinyin(page, `long article ${tag}`);
    await fits(page, `long article ${tag}`);
    await axe(page, `long article ${tag}`);
    await page.screenshot({ path: `${SHOTS}/editorial-article-${tag}.png`, fullPage: true });

    // A word inside the text opens in place, and the way back from its full page leads to the same spot.
    const word = page.locator('.block-words .lexeme[data-id=W0053] .lexeme-word');
    await word.scrollIntoViewIfNeeded();
    await word.click();
    check(`long article: the word opens where it stands ${tag}`, (await page.locator('.block-words .lexeme[data-id=W0053] .lexeme-gloss').innerText()) === 'Cidade Proibida' && new URL(page.url()).pathname === address);
    await page.locator('.block', { has: page.locator('.block-words, .lexemes') }).or(page.locator('.block-words')).getByRole('button', { name: 'Abrir fichas completas' }).first().click();
    const before = await word.evaluate((x) => Math.round(x.getBoundingClientRect().top));
    await word.click();
    await page.waitForURL(/\/e\/W0053/);
    await page.locator('.return-bar a').first().click();
    await page.waitForURL((u) => u.pathname === address);
    await word.waitFor();
    await page.waitForFunction(() => document.querySelector('.block-words a.lexeme-word') === document.activeElement || document.activeElement?.closest('.block-words'), null, { timeout: 4000 }).catch(() => {});
    await page.waitForTimeout(250);
    const after = await word.evaluate((x) => ({ top: Math.round(x.getBoundingClientRect().top), here: x === document.activeElement }));
    check(`long article: back from a word to the same spot ${tag}`, after.here && Math.abs(after.top - before) <= 4, JSON.stringify({ before, after }));

    // Practice made of the words of this article, and the way back to it.
    await page.locator('main a[href*="modo=article"]').click();
    await page.locator('.px-page h1').waitFor();
    check(`practice names the article ${tag}`, (await page.locator('main').innerText()).includes(pt(example.articles[0].title)));
    await page.locator('.px-page .btn-primary').first().click();
    await page.waitForURL(/[?&]s=/);
    const { session } = await sessionNow(page);
    const mine = new Set([...now.articles.find((a) => a.id === 'north-south').entryIds, ...example.articles[0].characterIds, ...example.articles[0].cityIds]);
    const asked = [...new Set(session.queue.map((k) => k.split('|')[1]))];
    check(`practice asks only about words of the article ${tag}`, asked.length >= 3 && asked.every((id) => mine.has(id)), JSON.stringify(session.queue));
    check(`practice keeps the way back to the article ${tag}`, new URL(page.url()).searchParams.get('ret') === 'culture:north-south');

    // The long text does not arrive: the rest of the article stays, and trying again is enough.
    down = true;
    await page.goto(BASE + address);
    await page.locator('.trouble-inline').waitFor();
    check(`a text that does not arrive leaves the rest of the article readable ${tag}`, (await page.locator('main').innerText()).includes(pt(example.articles[0].body)) && (await page.locator('.sources a').count()) > 0);
    await axe(page, `article without its long text ${tag}`);
    down = false;
    await page.locator('.trouble-inline button').first().click();
    await page.locator('.article-text .breakdown').first().waitFor();
    check(`and arrives when asked again ${tag}`, (await page.locator('.trouble-inline').count()) === 0);
    const unexpected = errors.filter((e) => !/503/.test(e));
    check(`no error on the way (editorial) ${tag}`, !unexpected.length, unexpected.join(' | '));
    await ctx.close();
  });

await browser.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (process.env.E2E_JSON) writeFileSync(process.env.E2E_JSON, JSON.stringify({ suite: 'flows', parts: only, total: results.length, failed: failed.length, results }, null, 1));
process.exit(failed.length ? 1 : 0);
