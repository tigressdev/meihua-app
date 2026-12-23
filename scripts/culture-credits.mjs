// Writes public/culture/credits.json from the UX kit's media manifest (src/meihuaUX/media.json).
// The manifest stays untouched. `local` says whether tools/images.py --fetch has saved the WebP yet.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const media = JSON.parse(readFileSync(join(root, 'src/meihuaUX/media.json'), 'utf8'));
const credits = media.map((m) => {
  const local = !!m.localSrc && existsSync(join(root, 'public', m.localSrc.replace(/^\//, '')));
  return {
    id: m.id,
    caption: m.caption,
    author: m.author,
    license: m.license,
    licenseUrl: m.licenseUrl,
    page: m.url,
    origin: m.apiUrl || /metmuseum/.test(m.url) ? 'met' : 'commons',
    localSrc: m.localSrc,
    local,
    resized: local ? 'Resized to at most 1440 px and converted to WebP' : null,
  };
});
mkdirSync(join(root, 'public/culture'), { recursive: true });
writeFileSync(join(root, 'public/culture/credits.json'), JSON.stringify(credits, null, 2) + '\n');
const n = credits.filter((c) => c.local);
console.log(
  `Culture credits: ${credits.length} records, ${n.length} local (commons ${n.filter((c) => c.origin === 'commons').length}, met ${n.filter((c) => c.origin === 'met').length}).`,
);
