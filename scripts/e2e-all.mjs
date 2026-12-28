// Runs the independent parts of the browser suites side by side and writes one combined JSON report.
// Usage: node scripts/e2e-all.mjs [--suites=regression,offline,mobile,song,flows,scenes,lexeme,journey,cards,tour,learn,culture] [--parts=card,install] [--jobs=5] [--out=reports/e2e.json]
// Env: BASE_URL (an already running server; otherwise this script serves dist/ itself), CHROME_PATH, SHOTS.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback;

/** suite → { script, parts }. Each part is one process with its own browser. */
const SUITES = {
  regression: { script: 'scripts/e2e.mjs', parts: ['390', '1366', 'sweep-360,sweep-375', 'sweep-390,sweep-768', 'sweep-1024,sweep-1366', 'sweep-683,blocked,failures'] },
  mobile: { script: 'scripts/e2e-mobile.mjs', parts: ['320x568,360x800', '375x812,390x844', '393x852,430x932', '768x1024,1024x768', '1366x768,1440x900', '844x390,667x375', '683x384,keyboard', 'card-phone', 'card-wide'] },
  song: { script: 'scripts/e2e-song.mjs', parts: ['play', 'seek', 'bring'] },
  offline: { script: 'scripts/e2e-offline.mjs', parts: ['install', 'resume', 'update', 'limits'] },
  flows: { script: 'scripts/e2e-flows.mjs', parts: ['connections', 'practice-390', 'practice-1366', 'practice-keys', 'journeys-390', 'journeys-1366', 'editorial-390', 'editorial-1366'] },
  scenes: { script: 'scripts/e2e-scenes.mjs', parts: ['sizes', 'use', 'situations', 'signs', 'languages', 'return', 'every-320', 'every-390', 'reading', 'offline'] },
  lexeme: { script: 'scripts/e2e-lexeme.mjs', parts: ['places', 'rules', 'cells', 'speeds', 'keeps,links', '320,375', '390,430', '440', 'large', 'offline'] },
  journey: { script: 'scripts/e2e-journey.mjs', parts: ['places-1', 'places-2', 'places-3', 'routes', 'files', 'calendar', 'days', 'hotels', 'return', 'gestures', 'sizes-phone', 'sizes-small', 'sizes-wide', 'letters,upgrade', 'languages', 'axe', 'privacy', 'offline', 'rollback', 'photos-1', 'photos-2', 'photos-gate', 'viewer', 'photos-offline'] },
  cards: { script: 'scripts/e2e-cards.mjs', parts: ['folders', 'turning', 'blocks-pt-BR', 'blocks-en', 'blocks-ru', 'blocks-zh-CN', 'heard', 'city', 'row-pt-BR', 'row-en', 'row-ru', 'row-zh-CN', 'sizes-pt-BR', 'sizes-en', 'sizes-ru', 'sizes-zh-CN', 'axe-phone', 'axe-other', 'offline'] },
  learn: { script: 'scripts/e2e-learn.mjs', parts: ['round', 'day,direct', 'narrow,keys', 'bar', 'places-1', 'places-2', 'sound,icons', 'stamps', 'kept', 'sizes-pt-BR', 'sizes-en', 'sizes-ru', 'sizes-zh-CN', 'axe', 'offline'] },
  culture: { script: 'scripts/e2e-culture.mjs', parts: ['open-pt-BR', 'open-en', 'open-ru', 'open-zh-CN', 'use', 'album,keys', 'axe', 'offline'] },
  tour: { script: 'scripts/e2e-tour.mjs', parts: ['invite', 'chosen', 'quiet', 'steps-pt-BR', 'steps-en', 'steps-ru', 'steps-zh-CN', 'sizes-phone', 'sizes-wide', 'letters', 'leave', 'resume', 'arrive,storage', 'trip', 'sound', 'offline'] },
};

const wanted = arg('suites', Object.keys(SUITES).join(',')).split(',').filter(Boolean);
const onlyParts = arg('parts', '').split(',').filter(Boolean);
const jobs = Number(arg('jobs', '5'));
const out = arg('out', '');
const shots = process.env.SHOTS ?? join(root, 'e2e-shots');
const chrome =
  process.env.CHROME_PATH ??
  ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome', '/opt/pw-browsers/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => existsSync(p));

let server;
let base = process.env.BASE_URL;
if (!base) {
  const { startServer } = await import('./serve.mjs');
  server = await startServer({ dir: join(root, 'dist'), port: 0 });
  base = server.url;
}

const queue = wanted.flatMap((suite) => {
  const s = SUITES[suite];
  if (!s) throw new Error(`Unknown suite ${suite}`);
  return s.parts.filter((part) => !onlyParts.length || onlyParts.some((p) => part.split(',').includes(p))).map((part) => ({ suite, part, script: s.script }));
});
if (!queue.length) throw new Error('No part matches');
const t0 = Date.now();
const runs = [];
async function worker() {
  for (let task = queue.shift(); task; task = queue.shift()) {
    const file = join(tmpdir(), `meihua-e2e-${process.pid}-${task.suite}-${task.part.replace(/\W+/g, '_')}.json`);
    const start = Date.now();
    const { code, text } = await new Promise((done) => {
      const p = spawn(process.execPath, [join(root, task.script)], {
        cwd: root,
        env: { ...process.env, BASE_URL: base, CHROME_PATH: chrome, SHOTS: shots, E2E_ONLY: task.part, E2E_JSON: file },
      });
      let text = '';
      p.stdout.on('data', (d) => (text += d));
      p.stderr.on('data', (d) => (text += d));
      p.on('close', (code) => done({ code, text }));
    });
    const data = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    rmSync(file, { force: true });
    const failed = data ? data.results.filter((r) => !r.ok) : [];
    runs.push({ suite: task.suite, part: task.part, exitCode: code, seconds: +((Date.now() - start) / 1000).toFixed(1), total: data?.total ?? 0, skipped: data?.skipped ?? [], failed: failed.length, crashed: !data, results: data?.results ?? [], tail: data ? undefined : text.slice(-3000) });
    console.log(`${code === 0 ? 'ok  ' : 'FAIL'} ${task.suite} [${task.part}] ${data ? `${data.total - failed.length}/${data.total}` : 'crashed'} in ${((Date.now() - start) / 1000).toFixed(1)}s`);
    for (const f of failed) console.log(`     - ${f.name}${f.detail ? ` — ${f.detail}` : ''}`);
    if (!data) console.log(text.slice(-3000));
  }
}
mkdirSync(shots, { recursive: true });
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, worker));
server?.close();
const total = runs.reduce((n, r) => n + r.total, 0);
const failed = runs.reduce((n, r) => n + r.failed, 0);
const crashed = runs.filter((r) => r.crashed).length;
const summary = { generated: new Date().toISOString(), seconds: +((Date.now() - t0) / 1000).toFixed(1), total, passed: total - failed, failed, crashed, runs };
if (out) {
  mkdirSync(dirname(join(root, out)), { recursive: true });
  writeFileSync(join(root, out), JSON.stringify(summary, null, 1));
}
const skipped = runs.flatMap((r) => r.skipped);
if (skipped.length) console.log(`SKIPPED (not passed): ${skipped.join(' | ')}`);
console.log(`\n${total - failed}/${total} checks passed${crashed ? `, ${crashed} part(s) crashed` : ''} in ${summary.seconds}s`);
process.exit(failed || crashed ? 1 : 0);
