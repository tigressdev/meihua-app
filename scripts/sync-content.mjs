// Builds public/content from two immutable, checksum-locked sources:
//   kit/        Meihua kit 1.0 (base contracts)
//   extension/  meihua-complemento-fase4 (additive overlay, version 4.0-complement-1)
// Neither source is modified. Merges follow extension/docs/CONTRATO.md.
// Internal pinyin and syllable keys are removed from every public file.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const kit = join(root, 'kit');
const ext = join(root, 'extension');
const out = join(root, 'public', 'content');
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));

function verify(dir, label) {
  const manifest = read(join(dir, 'manifest.json'));
  const bad = Object.entries(manifest.sha256).filter(([f, h]) => sha(join(dir, f)) !== h).map(([f]) => f);
  if (bad.length) {
    console.error(`${label} integrity check failed for: ${bad.join(', ')}`);
    console.error('Sources must stay identical to the delivered version. Record editorial patches as a new versioned overlay.');
    process.exit(1);
  }
  return manifest;
}
const kitManifest = verify(kit, 'Kit');
const hasExt = existsSync(join(ext, 'manifest.json'));
const extManifest = hasExt ? verify(ext, 'Extension') : null;
if (extManifest && extManifest.baseVersion !== kitManifest.version) {
  console.error(`Extension ${extManifest.version} expects kit ${extManifest.baseVersion}, found ${kitManifest.version}.`);
  process.exit(1);
}

const kd = (n) => read(join(kit, 'data', `${n}.json`));
const xd = (n) => read(join(ext, 'data', `${n}.json`));

/** Remove internal.pinyin and sandhi rule names (never displayed). Tone lists and guides stay. */
const strip = (v) => {
  if (Array.isArray(v)) return v.map(strip);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (k !== 'internal' && k !== 'sandhiHints') o[k] = strip(x);
    return o;
  }
  return v;
};

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const digest = createHash('sha256');
const write = (name, obj) => {
  const text = JSON.stringify(obj);
  digest.update(name).update(text);
  writeFileSync(join(out, name), text);
};

// --- Dictionary: base + extension, no ID or surface collisions.
const dictionary = kd('dictionary');
if (hasExt) {
  const add = xd('dictionary-extension');
  const ids = new Set(Object.values(dictionary).flat().map((e) => e.id));
  for (const [k, list] of Object.entries(add)) {
    const surfaces = new Set(dictionary[k].map((e) => e.text['zh-CN']));
    for (const e of list) {
      if (ids.has(e.id) || surfaces.has(e.text['zh-CN'])) throw new Error(`Extension collision: ${e.id} ${e.text['zh-CN']}`);
      ids.add(e.id);
      surfaces.add(e.text['zh-CN']);
    }
    dictionary[k] = [...dictionary[k], ...list];
  }
}
write('dictionary.json', strip(dictionary));

// --- Audio plan: same hash and metadata required to merge refs.
const audio = kd('audio');
if (hasExt) {
  for (const [key, job] of Object.entries(xd('audio-extension'))) {
    const base = audio[key];
    if (base) {
      for (const f of ['source', 'voice', 'rate', 'path']) if (base[f] !== job[f]) throw new Error(`Audio merge conflict ${key}.${f}`);
      base.refs = [...new Set([...base.refs, ...job.refs])];
    } else audio[key] = job;
  }
}
// Approval lives in app-root audio/approved.csv (file,approved,notes), like art: a clip is
// "verified" only after a human listened to it and the MP3 is in public/audio. Planned != ready.
try {
  const rows = readFileSync(join(root, 'audio', 'approved.csv'), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1);
  const byFile = new Map(Object.values(audio).map((j) => [j.path.split('/').pop(), j]));
  for (const line of rows) {
    if (!line.trim()) continue;
    const [file, flag] = line.split(',').map((v) => v.trim());
    const job = byFile.get(file.endsWith('.mp3') ? file : `${file}.mp3`);
    if (!job) {
      console.warn(`audio/approved.csv: unknown clip ${file}`);
      continue;
    }
    if (!/^(yes|sim|true|x|1|approved)$/i.test(flag)) continue;
    if (!existsSync(join(root, job.path))) {
      console.warn(`audio/approved.csv: ${file} approved but ${job.path} is missing`);
      continue;
    }
    job.status = 'verified';
  }
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
// Azure batch (Helen approved the voice and the whole eligible run on 2026-12-20): every clip
// that tools/tts_batch.py generated and listed in src/data/audio-manifest.json is offered, at its
// public/audio/zh-CN/<category>/<id>.mp3 path. A row in audio/approved.csv with no/não/reject
// withdraws a single clip after listening. Held items are never generated, so they never ship.
try {
  const manifest = JSON.parse(readFileSync(join(root, 'src', 'data', 'audio-manifest.json'), 'utf8'));
  const rejected = new Set();
  try {
    for (const line of readFileSync(join(root, 'audio', 'approved.csv'), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1)) {
      const [file, flag] = line.split(',').map((v) => (v ?? '').trim());
      if (file && /^(no|não|nao|reject|rejected|0|false)$/i.test(flag)) rejected.add(file.replace(/\.mp3$/, ''));
    }
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  for (const [id, item] of Object.entries(manifest.items ?? {})) {
    const job = audio[id];
    if (!job || !item.file || rejected.has(id)) continue;
    const path = `public/${item.file}`;
    if (!/^public\/audio\/zh-CN\/[a-z-]+\/[0-9a-f]{16}\.mp3$/.test(path) || !existsSync(join(root, path))) continue;
    job.path = path;
    job.status = 'verified';
  }
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
// Only approved clips ship to the browser; the full plan stays in the kit and extension.
const verified = Object.fromEntries(Object.entries(audio).filter(([, j]) => j.status === 'verified'));
const audioCounts = { total: Object.keys(audio).length, verified: Object.keys(verified).length };
write('audio.json', verified);

// --- UI strings: extension adds keys only.
const ui = kd('ui');
if (hasExt) {
  const add = xd('ui-extension');
  const clash = Object.keys(add).filter((k) => k in ui);
  if (clash.length) throw new Error(`UI key collision: ${clash.join(', ')}`);
  Object.assign(ui, add);
}
write('ui.json', ui);

// --- Base files, pinyin removed. Syllable and phonetic keys are pinyin, so only values ship.
for (const n of ['culture', 'dialogues', 'graph', 'journey', 'notes', 'scenes', 'variants', 'writing', 'radicals', 'music', 'tones'])
  write(`${n}.json`, strip(kd(n)));
write('syllables.json', Object.values(kd('syllables')));
write('phonetics.json', { reference: kd('phonetics').reference });

// --- Extension files copied as supplied (they carry no pinyin).
const EXT_FILES = ['journey-extension', 'travel-extension', 'culture-extension', 'dialogue-extension', 'sources', 'media', 'navigation', 'art-candidates'];
if (hasExt) for (const n of EXT_FILES) write(`${n}.json`, xd(n));

// --- Art: manifest from the kit, approvals from art/approved.csv (outside the locked kit).
write('art-manifest.json', read(join(kit, 'art', 'manifest.json')));
const csv = readFileSync(join(kit, 'art', 'production.csv'), 'utf8').replace(/^\uFEFF/, '');
const [head, ...rows] = csv.trim().split(/\r?\n/);
const cols = head.split(',');
const production = rows.map((r) => Object.fromEntries(r.split(',').map((v, i) => [cols[i], v.trim()])));
try {
  const approved = readFileSync(join(root, 'art', 'approved.csv'), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1);
  for (const line of approved) {
    if (!line.trim()) continue;
    const [id, flag] = line.split(',').map((v) => v.trim());
    const row = production.find((p) => p.id === id);
    if (!row) {
      console.warn(`art/approved.csv: unknown art id ${id}`);
      continue;
    }
    row.approved = flag;
    if (!existsSync(join(root, row.path))) console.warn(`art/approved.csv: ${id} approved but ${row.path} is missing`);
  }
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
write('art-production.json', production);

// --- Stroke data (writing is switched off by the extension's flags, but the data stays available).
const writing = kd('writing');
const strokeDir = join(root, 'node_modules', 'hanzi-writer-data');
const strokes = {};
const hasStrokePackage = existsSync(strokeDir);
if (!hasStrokePackage) console.warn('hanzi-writer-data is not installed. Run "npm install".');
for (const g of hasStrokePackage ? writing.glyphs : []) {
  try {
    const d = read(join(strokeDir, `${g}.json`));
    strokes[g] = { strokes: d.strokes, medians: d.medians };
  } catch {
    console.warn(`No stroke data for ${g}.`);
  }
}
write('strokes.json', strokes);
mkdirSync(join(root, 'public', 'licenses'), { recursive: true });
if (hasStrokePackage) copyFileSync(join(strokeDir, 'ARPHICPL.TXT'), join(root, 'public', 'licenses', 'ARPHICPL.txt'));

// Leak guard: no tone-numbered syllable may reach a public file.
const LEAK = /"(?:[bpmfdtnlgkhjqxzcsrwy]|zh|ch|sh)?[aeiouv]{1,3}(?:ng|n|r)?[1-5]"/;
for (const n of ['dictionary', 'radicals', 'music', 'tones', 'syllables', 'phonetics', 'culture', 'scenes', 'journey', 'notes', 'graph', 'ui', ...(hasExt ? EXT_FILES : [])]) {
  const m = readFileSync(join(out, `${n}.json`), 'utf8').match(LEAK);
  if (m) throw new Error(`Pinyin leaked into ${n}.json: ${m[0]}`);
}

const content = digest.digest('hex').slice(0, 16);
writeFileSync(
  join(out, 'version.json'),
  JSON.stringify({ kit: kitManifest.version, extension: extManifest?.version ?? null, status: extManifest?.status ?? kitManifest.status, content, audio: audioCounts }),
);
console.log(`Kit ${kitManifest.version}${extManifest ? ` + extension ${extManifest.version}` : ''} verified. Content ${content}.`);
