// Brings an editorial pack into the app: checks it, says what would change, and only then installs it.
//
//   node scripts/import-editorial.mjs <pack.json> --dry-run      only the report, nothing is written to editorial/
//   node scripts/import-editorial.mjs <pack.json>                 installs it when there is no error
//   node scripts/import-editorial.mjs --list                      what is installed
//   node scripts/import-editorial.mjs --remove=<packId>           takes a pack out (its file goes to editorial/archive)
//
// Options: --allow-removal   a "complete" pack may drop items of its previous version
//          --into=<folder>   another editorial folder (tests)      --report=<folder>  where the report goes
//
// kit/ and extension/ are never touched. Every version that was installed stays in editorial/archive. Run "npm run content" afterwards (dev and build do it by themselves). docs/EDITORIAL_IMPORT.md
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { appContent, appModules, root } from './lib/app-modules.mjs';
import { installedPacks, textHash } from './lib/editorial.mjs';

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const value = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const here = (p) => (isAbsolute(p) ? p : join(root, p));
const folder = here(value('into', 'editorial'));
const reports = here(value('report', 'reports/editorial'));
const file = args.find((a) => !a.startsWith('--'));
const indexFile = join(folder, 'index.json');
const readIndex = () => (existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')) : { format: 1, packs: [] });
const today = () => new Date().toISOString().slice(0, 10);

/** Written beside the target and moved into place, so that a crash never leaves half a file. */
function save(path, text) {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(`${path}.tmp`, text);
  renameSync(`${path}.tmp`, path);
}
/** Takes a pack's file out of packs/. What was installed is in the archive already; a hand edit is kept beside it. */
function retire(packId, version) {
  const from = join(folder, 'packs', `${packId}.json`);
  const kept = join(folder, 'archive', `${packId}@${version}.json`);
  if (!existsSync(from)) return kept;
  let to = kept;
  if (existsSync(kept) && textHash(readFileSync(kept, 'utf8')) !== textHash(readFileSync(from, 'utf8'))) to = join(folder, 'archive', `${packId}@${version}-edited-${Date.now()}.json`);
  mkdirSync(join(folder, 'archive'), { recursive: true });
  renameSync(from, to);
  return kept;
}

if (flag('list')) {
  const { packs } = readIndex();
  if (!packs.length) console.log('Nenhum pacote editorial instalado.');
  for (const p of packs) console.log(`${p.packId}  versão ${p.version}  instalado em ${p.installedAt}  ${p.title}`);
  process.exit(0);
}
const out = value('remove');
if (out) {
  const index = readIndex();
  const p = index.packs.find((x) => x.packId === out);
  if (!p) {
    console.error(`O pacote ${out} não está instalado.`);
    process.exit(1);
  }
  const kept = retire(out, p.version);
  save(indexFile, JSON.stringify({ ...index, packs: index.packs.filter((x) => x !== p) }, null, 2) + '\n');
  console.log(`${out} saiu do app. O arquivo continua em ${kept}. Rode "npm run content" para atualizar o conteúdo.`);
  process.exit(0);
}
if (!file) {
  console.error('Uso: node scripts/import-editorial.mjs <pacote.json> [--dry-run] [--allow-removal]   (ou --list, --remove=<packId>)');
  process.exit(2);
}

let raw;
try {
  raw = JSON.parse(readFileSync(resolve(file), 'utf8').replace(/^\uFEFF/, ''));
} catch (e) {
  console.error(`Não foi possível ler ${file}: ${e.message}`);
  process.exit(1);
}

const { load, close } = await appModules();
let report;
try {
  const { check, knownFrom } = await load('/src/editorial/check.ts');
  const { NEW_STRINGS } = await load('/src/i18n/newStrings.ts');
  const { JOURNEY_STRINGS } = await load('/src/journeyGuide/strings.ts');
  const content = await appContent(load);
  const installed = installedPacks(folder, { restore: true });
  const waiting = Object.entries({ ...NEW_STRINGS, ...JOURNEY_STRINGS }).filter(([, x]) => !x['zh-CN']).map(([k]) => k);
  report = check(raw, knownFrom(content, installed, waiting), installed.find((p) => p.packId === raw?.packId) ?? null, flag('allow-removal'));
} finally {
  await close();
}

const { pack, ...shown } = report;
const dry = flag('dry-run');
const changed = report.changes.some((c) => c.change !== 'unchanged');
const install = report.ok && !dry && changed;
const by = (level) => report.issues.filter((i) => i.level === level);
const how = { added: 'novos', changed: 'alterados', replaces: 'substituem um item do acervo', removed: 'saem', unchanged: 'iguais' };
const lines = [
  `# Importação: ${report.packId}, versão ${report.version}`,
  '',
  `Arquivo: ${basename(file)}. ${dry ? 'Simulação: nada foi gravado.' : install ? 'Instalado.' : report.ok ? 'Nada a instalar.' : 'Não instalado.'}`,
  `Versão anterior: ${report.previousVersion ?? 'nenhuma'}. Erros: ${by('error').length}. Avisos: ${by('warning').length}.`,
  '',
  ...Object.entries(how).flatMap(([k, label]) => {
    const list = report.changes.filter((c) => c.change === k).map((c) => c.item);
    return list.length ? [`- ${list.length} ${label}: ${list.slice(0, 30).join(', ')}${list.length > 30 ? '…' : ''}`] : [];
  }),
  ...[['error', 'Erros'], ['warning', 'Avisos'], ['info', 'Observações']].flatMap(([level, title]) => (by(level).length ? ['', `## ${title}`, ...by(level).map((i) => `- **${i.item}** ${i.path ? `\`${i.path}\` ` : ''}${i.detail}`)] : [])),
  '',
];
const name = `import-${String(report.packId).replace(/[^a-z0-9-]/gi, '_') || 'sem-nome'}-v${report.version}`;
save(join(reports, `${name}.md`), lines.join('\n'));
save(join(reports, `${name}.json`), JSON.stringify({ at: new Date().toISOString(), file: basename(file), dryRun: dry, installed: install, ...shown }, null, 2) + '\n');
console.log(lines.join('\n'));

if (install) {
  const index = readIndex();
  const before = index.packs.find((p) => p.packId === report.packId);
  if (before) retire(before.packId, before.version);
  const text = JSON.stringify(pack, null, 2) + '\n';
  save(join(folder, 'archive', `${report.packId}@${report.version}.json`), text);
  save(join(folder, 'packs', `${report.packId}.json`), text);
  const row = { packId: report.packId, version: report.version, title: pack.title, installedAt: today(), sha256: textHash(text) };
  save(indexFile, JSON.stringify({ ...index, packs: before ? index.packs.map((p) => (p === before ? row : p)) : [...index.packs, row] }, null, 2) + '\n');
  console.log(`Instalado em ${join(folder, 'packs', `${report.packId}.json`)}. Rode "npm run content" para atualizar o conteúdo do app.`);
}
process.exit(report.ok ? 0 : 1);
