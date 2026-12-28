// Writes public/culture/credits.json from src/data/media-manifest.json, the single record of every
// documentary image (built by tools/media), and src/data/media-scenic.json, the landscapes. Runs with `npm run content`, so `local` always tells the
// truth about the files on this machine. Records of the UX kit and of editorial packs that are not in the
// manifest yet stay listed as missing.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { installedPacks } from './lib/editorial.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p, fallback) => (existsSync(join(root, p)) ? JSON.parse(readFileSync(join(root, p), 'utf8')) : fallback);
const manifest = [...read('src/data/media-manifest.json', []), ...read('src/data/media-scenic.json', [])];
const known = new Set(manifest.map((m) => m.id));
const pending = [...read('src/meihuaUX/media.json', []), ...read('src/data/media-extra.json', []), ...installedPacks(join(root, 'editorial')).flatMap((p) => p.media ?? [])]
  .filter((m) => !known.has(m.id))
  .map((m) => ({ ...m, sourcePage: m.url, origin: m.apiUrl || /metmuseum/.test(m.url) ? 'met' : 'commons', status: 'missing', kind: m.kind ?? (m.apiUrl ? 'artwork' : 'photograph') }));
const onDisk = (src) => !!src && existsSync(join(root, 'public', src.replace(/^\//, '')));

const credits = [...manifest, ...pending].map((m) => {
  const local = m.status === 'local' && [m.thumbnailSrc, m.cardSrc, m.readingSrc].every(onDisk);
  if (m.status === 'local' && !local) console.warn(`Image ${m.id} is in the manifest but its files are missing: run tools/media/optimize_media.py.`);
  return {
    id: m.id,
    kind: m.kind,
    caption: m.caption,
    author: m.author,
    license: m.license,
    licenseUrl: m.licenseUrl,
    page: m.sourcePage,
    origin: m.origin,
    localSrc: m.localSrc ?? `/culture/${m.id}.webp`,
    local,
    resized: local ? m.transformation : null,
  };
});
mkdirSync(join(root, 'public/culture'), { recursive: true });
writeFileSync(join(root, 'public/culture/credits.json'), JSON.stringify(credits, null, 2) + '\n');
const n = credits.filter((c) => c.local);
console.log(
  `Culture credits: ${credits.length} records, ${n.length} local (commons ${n.filter((c) => c.origin === 'commons').length}, met ${n.filter((c) => c.origin === 'met').length}).`,
);
