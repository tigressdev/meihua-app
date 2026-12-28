// Every text of the app that a reader in Russian or English meets, once, with where it comes from.
// Used by tools/i18n/report.mjs and by the parity test.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const json = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const isText = (o) => o && typeof o === 'object' && typeof o.en === 'string' && typeof o['pt-BR'] === 'string' && 'zh-CN' in o && o.en.trim();

/** [{ en, pt, zh, at }] : content only; interface strings are kept by key instead. */
export function contentTexts() {
  const out = new Map();
  const add = (o, at) => {
    const k = `${o.en}\u0000${o['zh-CN'] ?? ''}`;
    if (!out.has(k)) out.set(k, { en: o.en, pt: o['pt-BR'], zh: o['zh-CN'] ?? '', at });
  };
  const walk = (o, at) => {
    if (isText(o)) return add(o, at);
    if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, Array.isArray(o) ? `${at}[${v?.id ?? k}]` : `${at}.${k}`);
  };
  const dir = 'public/content';
  for (const f of readdirSync(join(root, dir), { recursive: true }).map(String).sort()) if (f.endsWith('.json') && !/^(ui|audio|audio-index|graph|strokes|art-candidates|art-production)\.json$/.test(f)) walk(json(`${dir}/${f}`), f.replaceAll('\\', '/').replace('.json', ''));
  return [...out.values()];
}
