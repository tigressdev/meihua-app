// Loads the production build in Chrome and measures what each entry route costs. Medians of N cold loads.
// Usage: node scripts/measure-performance.mjs --dir=dist --out=reports/perf.json [--runs=5] [--label=after]
// Two profiles: "desktop" (no throttling) and "phone" (4× slower CPU, 1.6 Mbit/s down, 150 ms round trip).
// Each profile has its own browser and they run side by side (--profiles=phone for one only); loads inside a
// profile go one after another. "Usable" is taken inside the page: the first frame with the page's own content.
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { startServer } from './serve.mjs';
import { knowsXiaomei } from './lib/visitor.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=') ?? d;
const abs = (p) => (isAbsolute(p) ? p : join(root, p));
const dir = abs(arg('dir', 'dist'));
const runs = Number(arg('runs', '5'));
const label = arg('label', 'measure');
const config = abs(arg('config', 'vercel.json'));
const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));

/** route → the element that means "the page can be used". */
const ROUTES = {
  '/dictionary': '.results li',
  '/song': '.lyric-lines .lyric, .aligned-lines li, .song [lang="zh-CN"]',
  '/travel': '.task-list a',
  '/journey': 'main a[href^="/journey/"]',
  '/journey/W0003': 'main :is(.jg-place, article.highlight)',
  '/culture': 'main a[href^="/culture/"]',
  '/e/W0001': 'main h1',
};
/** The slow profile takes seconds per load, so it covers the opening page and the pages used on the road. */
const PHONE_ROUTES = ['/dictionary', '/travel', '/journey/W0003', '/song'];
const PROFILES = {
  desktop: null,
  phone: { cpu: 4, net: { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 } },
};
const wantedProfiles = arg('profiles', 'desktop,phone').split(',');
const median = (xs) => xs.toSorted((a, b) => a - b)[Math.floor(xs.length / 2)];

// ------------------------------------------------------------------ static sizes
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const files = walk(dir).map((f) => ({ rel: f.slice(dir.length + 1).replaceAll('\\', '/'), bytes: statSync(f).size, full: f }));
const group = (test) => {
  const list = files.filter((f) => test(f.rel));
  const text = list.filter((f) => /\.(js|css|json|html|svg|webmanifest)$/.test(f.rel));
  return {
    files: list.length,
    bytes: list.reduce((n, f) => n + f.bytes, 0),
    ...(text.length === list.length && list.length < 200
      ? { gzip: list.reduce((n, f) => n + gzipSync(readFileSync(f.full)).length, 0), brotli: list.reduce((n, f) => n + brotliCompressSync(readFileSync(f.full)).length, 0) }
      : {}),
  };
};
const sizes = {
  javascript: group((r) => /^assets\/.*\.js$/.test(r)),
  css: group((r) => /^assets\/.*\.css$/.test(r)),
  fonts: group((r) => /\.woff2?$/.test(r)),
  contentJson: group((r) => /^content\/.*\.json$/.test(r)),
  audio: group((r) => /^audio\/.*\.mp3$/.test(r)),
  art: group((r) => r.startsWith('art/')),
  culture: group((r) => r.startsWith('culture/')),
  song: group((r) => r.startsWith('media/')),
  total: { files: files.length, bytes: files.reduce((n, f) => n + f.bytes, 0) },
};
const entry = readFileSync(join(dir, 'index.html'), 'utf8');
const entryFiles = [...entry.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)].map((m) => m[1]);
sizes.entry = entryFiles.map((r) => ({ file: r, bytes: statSync(join(dir, r)).size, gzip: gzipSync(readFileSync(join(dir, r))).length }));

// ------------------------------------------------------------------ in the browser
const server = await startServer({ dir, port: 0, config });

async function load(browser, route, profile, scripted) {
  const ctx = await knowsXiaomei(await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'pt-BR', reducedMotion: 'reduce', serviceWorkers: 'block' }));
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Performance.enable');
  if (profile) {
    await cdp.send('Network.emulateNetworkConditions', profile.net);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: profile.cpu });
  }
  const reqs = new Map();
  cdp.on('Network.requestWillBeSent', (e) => reqs.set(e.requestId, { url: new URL(e.request.url), method: e.request.method, bytes: 0 }));
  cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r) r.bytes = e.encodedDataLength; });
  await page.addInitScript((sel) => {
    window.__cls = 0;
    new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__cls += e.hadRecentInput ? 0 : e.value))).observe({ type: 'layout-shift', buffered: true });
    const look = () => {
      const el = document.querySelector(sel);
      if (el && el.getClientRects().length) window.__usable = performance.now();
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, ROUTES[route]);
  await page.goto(server.url + route, { waitUntil: 'commit' });
  const usable = Math.round(await (await page.waitForFunction(() => window.__usable, null, { timeout: 20000 })).jsonValue());
  const atUsable = [...reqs.values()].filter((r) => r.bytes);
  await page.waitForLoadState('networkidle');
  const paint = await page.evaluate(() => Object.fromEntries(performance.getEntriesByType('paint').map((p) => [p.name, Math.round(p.startTime)])));
  const cls = await page.evaluate(() => window.__cls);
  const metrics = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const all = [...reqs.values()];
  const kind = (r) => (r.url.host !== new URL(server.url).host ? 'external' : /^\/content\//.test(r.url.pathname) ? 'json' : { '.js': 'js', '.css': 'css', '.woff2': 'font', '.webp': 'image', '.avif': 'image', '.jpg': 'image', '.mp3': 'audio', '.json': 'json', '.lrc': 'text' }[extname(r.url.pathname)] ?? 'document');
  const by = {};
  for (const r of all) {
    const k = kind(r);
    by[k] ??= { requests: 0, bytes: 0 };
    by[k].requests++;
    by[k].bytes += r.bytes;
  }
  const result = {
    usableMs: usable,
    firstContentfulPaintMs: paint['first-contentful-paint'] ?? null,
    requests: all.length,
    headRequests: all.filter((r) => r.method === 'HEAD').length,
    transferredBytes: all.reduce((n, r) => n + r.bytes, 0),
    bytesBeforeUsable: atUsable.reduce((n, r) => n + r.bytes, 0),
    jsHeapBytes: metrics.JSHeapUsedSize,
    scriptSeconds: +metrics.ScriptDuration.toFixed(3),
    domNodes: metrics.Nodes,
    layoutShift: +cls.toFixed(3),
    byType: by,
    ...(scripted ? { contentFiles: [...new Set(all.filter((r) => r.url.pathname.startsWith('/content/')).map((r) => r.url.pathname.slice(9)))].sort() } : {}),
  };
  await ctx.close();
  return result;
}

const out = { label, generated: new Date().toISOString(), dir: arg('dir', 'dist'), runs, note: 'Cold loads, service worker blocked, brotli on text like Vercel. Medians.', sizes, routes: {} };
await Promise.all(Object.entries(PROFILES).filter(([n]) => wantedProfiles.includes(n)).map(async ([name, profile]) => {
  const browser = await chromium.launch({ executablePath: chrome });
  out.routes[name] = {};
  for (const route of name === 'phone' ? PHONE_ROUTES : Object.keys(ROUTES)) {
    const rs = [];
    for (let i = 0; i < (name === 'phone' ? Math.min(3, runs) : runs); i++) rs.push(await load(browser, route, profile, true));
    const pick = (k) => median(rs.map((r) => r[k] ?? 0));
    out.routes[name][route] = {
      ...Object.fromEntries(['usableMs', 'firstContentfulPaintMs', 'requests', 'headRequests', 'transferredBytes', 'bytesBeforeUsable', 'jsHeapBytes', 'scriptSeconds', 'domNodes', 'layoutShift'].map((k) => [k, pick(k)])),
      usableMsAll: rs.map((r) => r.usableMs),
      byType: rs[0].byType,
      contentFiles: rs[0].contentFiles,
    };
    const r = out.routes[name][route];
    console.log(`${name.padEnd(8)} ${route.padEnd(12)} usable ${String(r.usableMs).padStart(5)} ms  ${String(r.requests).padStart(3)} requests (${r.headRequests} HEAD)  ${(r.transferredBytes / 1024).toFixed(0).padStart(5)} kB  heap ${(r.jsHeapBytes / 1048576).toFixed(1)} MB  shift ${r.layoutShift}`);
  }
  await browser.close();
}));
server.close();
const file = arg('out', '');
if (file) {
  mkdirSync(dirname(abs(file)), { recursive: true });
  writeFileSync(abs(file), JSON.stringify(out, null, 1));
  console.log(`→ ${file}`);
}
