// Last build step: turns dist/ into an app that opens without a network.
//   dist/pwa/packs.json  what can be downloaded, with real sizes and checksums (scripts/pwa-packs.mjs)
//   dist/sw.js           the service worker, with the exact list of files that make up this version
// Usage: node scripts/build-pwa.mjs [--dir=dist]
// Env: VERCEL=1 or MEIHUA_PUBLIC=1 marks a public build: Helen's recording is left out of it.
//      MEIHUA_INCLUDE_SONG=1 keeps it (only for a deployment nobody else can open). See docs/VERCEL.md.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, posix, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { APP_CONTENT, buildPacks, RECORDING, SONG_SYNC } from './pwa-packs.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = process.argv.find((a) => a.startsWith('--dir='))?.slice(6) ?? 'dist';
const dist = isAbsolute(arg) ? arg : join(root, arg);
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;
const hash = (buf) => createHash('sha256').update(buf).digest('hex').slice(0, 16);

const isPublic = process.env.VERCEL === '1' || process.env.MEIHUA_PUBLIC === '1';
const recording = join(dist, ...RECORDING.split('/').filter(Boolean));
if (isPublic && process.env.MEIHUA_INCLUDE_SONG !== '1' && existsSync(recording)) {
  // Only the copy inside dist/: the file in public/media/song is never touched.
  rmSync(recording);
  console.log('PWA: public build, personal recording left out (MEIHUA_INCLUDE_SONG=1 keeps it).');
}
const songManifest = join(dirname(recording), 'manifest.json');
if (!existsSync(recording) && existsSync(songManifest)) {
  // The app then looks for the reader's own copy on the device and does not ask the server for a file it lacks.
  writeFileSync(songManifest, JSON.stringify({ ...JSON.parse(readFileSync(songManifest, 'utf8')), recording: 'device' }, null, 2) + '\n');
}

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const address = (f) => `/${relative(dist, f).split(sep).join('/')}`;
const files = new Map();
for (const f of walk(dist)) {
  const url = address(f);
  if (url === '/sw.js' || url === '/pwa/packs.json') continue;
  files.set(url, { bytes: statSync(f).size, hash: hash(readFileSync(f)) });
}

// ---------------------------------------------------------------- the app itself
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const entry = /<script[^>]+src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
if (!entry) throw new Error('index.html has no entry script');
const styles = [...html.matchAll(/<link[^>]+href="(\/assets\/[^"]+\.css)"/g)].map((m) => m[1]);
// Fonts named by the app's own stylesheet, in the one format every current browser reads.
const fonts = styles.flatMap((css) => [...readFileSync(join(dist, css), 'utf8').matchAll(/url\(([^)]+\.woff2)\)/g)].map((m) => posix.resolve(posix.dirname(css), m[1].replace(/['"]/g, ''))));
const appFiles = [
  '/index.html',
  ...[...files.keys()].filter((u) => /^\/assets\/[^/]+\.js$/.test(u)),
  // The drawings of the readings of Culture (src/routes/album/ink), the only pictures that the code itself names.
  ...[...files.keys()].filter((u) => /^\/assets\/[^/]+\.webp$/.test(u)),
  ...styles,
  ...new Set(fonts),
  ...APP_CONTENT.map((f) => `/content/${f}`),
  ...SONG_SYNC.map((f) => `/media/song/${f}`),
  ...[...files.keys()].filter((u) => u.startsWith('/icons/')),
  // The three drawings of the first visit with Xiaomei, which may be the first thing opened without a network.
  ...['tour-xiaomei', 'hero', 'city-02'].map((f) => `/art/${f}.webp`),
  // The stamps of the passport: all of them are on one page, whichever cities were downloaded.
  ...[...files.keys()].filter((u) => u.startsWith('/meihua/')),
  '/favicon.svg',
  '/manifest.webmanifest',
];
const gone = appFiles.filter((u) => !files.has(u));
if (gone.length) throw new Error(`Missing from the build: ${gone.join(', ')}`);

// A page that brings its own stylesheet would not open without a network: only the sheets of complete typefaces may stay out.
const apart = [...files.keys()].filter((u) => /^\/assets\/[^/]+\.css$/.test(u) && !styles.includes(u) && readFileSync(join(dist, u), 'utf8').replace(/@font-face\s*\{[^}]*\}|\/\*[\s\S]*?\*\//g, '').trim());
if (apart.length) throw new Error(`Stylesheets outside the app shell, import them in src/main.tsx: ${apart.join(', ')}`);

// ---------------------------------------------------------------- packs
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const content = Object.fromEntries(APP_CONTENT.map((f) => [f.replace('.json', ''), json(join(dist, 'content', f))]));
content.song = json(join(dist, 'media/song/pinyin.json'));
content.relations = json(join(root, 'src/meihuaUX/relations.json'));
content.guide = json(join(root, 'src/journeyGuide/data/guide.json'));
content.placePhotos = json(join(root, 'src/journeyGuide/data/photos.json'));
content.placeScenes = json(join(root, 'src/journeyGuide/data/scenic.json'));
content.placeWords = json(join(root, 'src/meihuaJourney/places.json'));
content.bodies = Object.fromEntries(content['culture-extension'].flatMap((a) => (a.bodySrc ? [[a.bodySrc, json(join(dist, 'content', a.bodySrc))]] : [])));
/** The date of the source, so that building the same source twice gives the same files. */
const createdAt = (() => {
  try {
    return new Date(Number(execFileSync('git', ['log', '-1', '--format=%ct'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()) * 1000).toISOString();
  } catch {
    return new Date().toISOString();
  }
})();
const list = buildPacks({ files, content, appFiles, contentVersion: content.core.version.content, createdAt });
mkdirSync(join(dist, 'pwa'), { recursive: true });
const packsText = JSON.stringify(list);
writeFileSync(join(dist, 'pwa/packs.json'), packsText);

// ---------------------------------------------------------------- service worker
const shell = [...appFiles.map((u) => [u, files.get(u).hash]), ['/pwa/packs.json', hash(packsText)]].sort(([a], [b]) => (a < b ? -1 : 1));
const id = hash(JSON.stringify(shell)).slice(0, 12);
await build({
  configFile: false,
  root,
  logLevel: 'warn',
  publicDir: false,
  define: { __APP__: JSON.stringify({ build: id, entry, files: shell }) },
  build: { target: 'es2022', outDir: dist, emptyOutDir: false, copyPublicDir: false, rolldownOptions: { input: join(root, 'src/sw/sw.ts'), output: { format: 'iife', entryFileNames: 'sw.js' } } },
});

const total = appFiles.reduce((n, u) => n + files.get(u).bytes, 0);
console.log(`PWA: version ${id}, ${shell.length} app files (${mb(total)}), packs.json ${(packsText.length / 1024).toFixed(0)} kB`);
for (const p of list.packs) console.log(`  ${p.packageId.padEnd(12)} ${String(p.files.length).padStart(5)} files ${mb(p.totalBytes).padStart(8)}  audio ${p.counts.audio}, pictures ${p.counts.images}`);
