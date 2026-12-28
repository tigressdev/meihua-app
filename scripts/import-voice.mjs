// Brings validated clips of an editorial kit into public/audio and src/data/audio-manifest.json. Run it only after
// the voice was approved by ear. Old files are never replaced or removed; a clip that disagrees is reported and left out.
//   node scripts/import-voice.mjs <folder "saida" of the kit> [--dry-run] [--out=<folder for the report>]
// Afterwards: npm run content (and npm run build for the offline packs).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { placeEntries, planVoice, withVoice } from './lib/voice.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [folder] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const dry = process.argv.includes('--dry-run');
const out = process.argv.find((a) => a.startsWith('--out='))?.slice(6);
if (!folder || !existsSync(join(folder, 'resultado.json'))) {
  console.error('Usage: node scripts/import-voice.mjs <folder with resultado.json> [--dry-run] [--out=<folder>]');
  process.exit(2);
}
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const bytes = (p) => (existsSync(p) ? readFileSync(p) : null);
const result = json(join(folder, 'resultado.json'));
const target = join(root, 'src', 'data', 'audio-manifest.json');
const manifest = json(target);
const entries = new Map([...Object.values(json(join(root, 'public', 'content', 'dictionary.json'))).flat().map((e) => [e.id, e]), ...placeEntries(json(join(root, 'src', 'journeyGuide', 'data', 'guide.json')))]);
const plan = planVoice(result.items ?? {}, { entries, manifest: manifest.items, source: (f) => bytes(join(folder, 'public', f)), target: (f) => bytes(join(root, 'public', f)) });
const pending = result.pending ?? [];
if (!dry) {
  for (const x of plan.add) {
    const to = join(root, 'public', x.file);
    mkdirSync(dirname(to), { recursive: true });
    if (!existsSync(to)) writeFileSync(to, readFileSync(join(folder, 'public', x.file)), { flag: 'wx' });
  }
  if (plan.add.length) writeFileSync(target, JSON.stringify(withVoice(manifest, plan.add)));
}
const text = [
  `# Áudios de ${resolve(folder)}`,
  '',
  dry ? 'Simulação: nada foi gravado.' : 'Importação feita.',
  `Válidos: ${plan.add.length} novos, ${plan.equal.length} já instalados. Recusados: ${plan.bad.length}. Pendentes no gerador: ${pending.length}.`,
  '',
  ...plan.add.map((x) => `- novo ${x.refs.join(' ')} ${x.text} · ${x.file} · ${x.bytes} bytes · ${x.sha256}`),
  ...plan.bad.map((x) => `- recusado ${x.refs.join(' ')} ${x.id}: ${x.why}`),
  ...(pending.length ? ['', `Pendentes: ${pending.join(' ')}`] : []),
  '',
].join('\n');
console.log(text);
if (out) {
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'inventario-de-audio.md'), text);
}
process.exit(plan.bad.length ? 1 : 0);
