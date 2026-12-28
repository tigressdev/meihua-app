// Builds public/content from two immutable, checksum-locked sources:
//   kit/        Meihua kit 1.0 (base contracts)
//   extension/  meihua-complemento-fase4 (additive overlay, version 4.0-complement-1)
// plus the editorial packs that scripts/import-editorial.mjs checked and installed in editorial/packs.
// No source is modified. Merges follow extension/docs/CONTRATO.md and docs/EDITORIAL_IMPORT.md.
// Internal pinyin and syllable keys are removed from every public file.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { missingGlyphs } from './font-coverage.mjs';
import { installedPacks, overlay } from './lib/editorial.mjs';
import { clipProblem, placeEntries, placesPlan, planProblems, VOICE_FILE } from './lib/voice.mjs';
import { problemsOf, readComplements, signsOf, situationsOf } from './lib/travel-modules.mjs';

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

const packs = installedPacks(join(root, 'editorial'));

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

// Only what changed is written, and the folder itself stays: on Windows, a dev server that is watching it never
// stops spinning once the folder has been taken away. Whatever this run did not produce is removed at the end.
mkdirSync(out, { recursive: true });
const made = new Set();
const put = (file, text) => {
  const path = join(out, file);
  made.add(path);
  if (existsSync(path) && readFileSync(path, 'utf8') === text) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
const digest = createHash('sha256');
const write = (name, obj) => {
  const text = JSON.stringify(obj);
  digest.update(name).update(text);
  put(name, text);
};

// --- What the editorial packs add to topics, articles, sources, pictures and words.
const editorial = overlay(packs, { topics: kd('culture'), articles: hasExt ? xd('culture-extension') : [], sources: hasExt ? xd('sources') : [], media: hasExt ? xd('media') : [] });

// --- Dictionary: base + extension + packs, no ID or surface collisions.
const dictionary = kd('dictionary');
for (const add of [...(hasExt ? [xd('dictionary-extension')] : []), editorial.dictionary]) {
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

// --- Study situations of the travel mode, supplied beside an editorial pack. Checked against everything above.
const complements = readComplements(join(root, 'editorial', 'complements'));
const known = {
  entries: new Map(Object.values(dictionary).flat().map((e) => [e.id, e])),
  sceneIds: new Set(kd('scenes').map((s) => s.id)),
  cityIds: new Set(kd('journey').map((s) => s.city)),
  scenes: new Map((hasExt ? xd('travel-extension') : []).map((s) => [s.sceneId, { signs: s.entryIds, phrases: s.groups.flatMap((g) => g.expressionIds) }])),
  shown: new Set([...kd('scenes').map((s) => s.showCard), ...(hasExt ? xd('travel-extension').flatMap((s) => s.groups.flatMap((g) => g.expressionIds)) : [])]),
};
const wrong = complements.flatMap((x) => problemsOf(x, { ...known, pack: packs.find((p) => p.packId === x.packId) }));
if (wrong.length) throw new Error(`Travel situations: ${wrong.length} problem(s)\n${wrong.join('\n')}`);
const situations = situationsOf(complements);
write('situations.json', situations);
write('scene-signs.json', signsOf(complements));
// What somebody else answers is never offered as the traveller's own phrase, on any page.
const heard = new Set(situations.flatMap((s) => s.exchanges.map((x) => x.reply)));
dictionary.expressions = dictionary.expressions.map((e) => (heard.has(e.id) ? { ...e, heard: true } : e));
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
// Clips planned by the editorial complements join the plan here, before approvals and the manifest are read.
for (const { packId, audioPlan } of complements) {
  const bad = planProblems(audioPlan, { audio, entries: known.entries });
  if (bad.length) throw new Error(`${packId}: ${bad.length} problem(s) in its audio plan\n${bad.join('\n')}`);
  Object.assign(audio, structuredClone(audioPlan));
}
// The names of the places of the journey guide.
{
  const guide = read(join(root, 'src', 'journeyGuide', 'data', 'guide.json'));
  const plan = placesPlan(guide, dictionary.words);
  const bad = planProblems(plan, { audio, entries: new Map([...known.entries, ...placeEntries(guide)]) });
  if (bad.length) throw new Error(`Names of places: ${bad.length} problem(s) in the audio plan\n${bad.join('\n')}`);
  Object.assign(audio, plan);
}
// The recordings of the word cards belong to an editorial pack: without the pack there is nothing to record.
if (packs.some((p) => p.packId === 'meihua-fichas')) {
  const plan = read(join(root, 'scripts', 'fichas-audio.json'));
  const bad = planProblems(plan, { audio, entries: known.entries });
  if (bad.length) throw new Error(`Word cards: ${bad.length} problem(s) in the audio plan\n${bad.join('\n')}`);
  Object.assign(audio, plan);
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
    if (!VOICE_FILE.test(item.file) || !existsSync(join(root, path))) continue;
    // Clips made outside the Azure batch carry their origin and hash: only the exact recording of the plan is offered.
    const why = item.provider && clipProblem(item, job, readFileSync(join(root, path)));
    if (why) {
      console.warn(`audio-manifest.json: ${id} left out, ${why}`);
      continue;
    }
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
for (const n of ['dialogues', 'journey', 'notes', 'scenes', 'variants', 'writing', 'radicals', 'music', 'tones'])
  write(`${n}.json`, strip(kd(n)));
write('culture.json', strip(editorial.topics));
write('periods.json', editorial.periods);
// The kit's character index was made before the extension existed: its words and phrases are added by the
// same rule (the written form contains the character), after the kit's own.
const graph = strip(kd('graph'));
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/g;
for (const e of [...dictionary.words, ...dictionary.expressions])
  for (const g of new Set(e.text['zh-CN'].match(CJK) ?? [])) {
    const list = (graph.occurrences[g] ??= []);
    if (!list.includes(e.id)) list.push(e.id);
  }
write('graph.json', graph);
write('syllables.json', Object.values(kd('syllables')));
write('phonetics.json', { reference: kd('phonetics').reference });

// --- Extension files copied as supplied (they carry no pinyin).
const EXT_FILES = ['journey-extension', 'travel-extension', 'culture-extension', 'dialogue-extension', 'sources', 'media', 'navigation', 'art-candidates'];
const MERGED = { 'culture-extension': editorial.articles, sources: editorial.sources, media: editorial.media };
if (hasExt) for (const n of EXT_FILES) write(`${n}.json`, MERGED[n] ?? xd(n));
for (const [file, text] of editorial.bodies) {
  digest.update(file).update(text);
  put(file, text);
}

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

// --- Derived files: the same facts in the shape the app loads first. The originals above stay for
// tests, the review page and any outside reader; the browser normally asks only for these.
const FLAG = /^(yes|sim|true|x|1|approved)$/i;
const hidden = new Set(Object.values(dictionary).flat().filter((e) => e.neverAutoShow || e.personalExample).map((e) => e.id));
const staffOnly = hasExt ? [...new Set(xd('dialogue-extension').flatMap((d) => d.turns.filter((t) => t.role === 'staff').map((t) => t.ref)))].filter((id) => hidden.has(id)) : [];
const tones = strip(kd('tones'));
const approvedArt = new Set(production.filter((p) => FLAG.test(p.approved ?? '')).map((p) => p.id));
const core = {
  ui,
  nav: hasExt ? xd('navigation') : undefined,
  journey: strip(kd('journey')),
  staffOnly,
  pitchLevels: tones.pitchLevels,
  thirdToneNote: tones.connected[0],
  art: read(join(kit, 'art', 'manifest.json')).map(({ id, path, ratio, alt }) => ({ id, path, ratio, alt, approved: approvedArt.has(id) })),
  ...(Object.keys(editorial.chinese).length ? { chinese: editorial.chinese } : {}),
};

// One row per playable clip: [id, folder, voice, refs]. The path is folder + id + ".mp3".
const voices = [...new Set(Object.values(verified).map((j) => j.voice))].sort();
const folderOf = (p) => p.slice(0, p.lastIndexOf('/') + 1);
const folders = [...new Set(Object.values(verified).map((j) => folderOf(j.path)))].sort();
const clips = Object.values(verified).map((j) => {
  const id = j.path.slice(folderOf(j.path).length).replace(/\.mp3$/, '');
  return [id, folders.indexOf(folderOf(j.path)), voices.indexOf(j.voice), j.refs];
});
write('audio-index.json', { voices, folders, clips });

// Which dictionary entry each word of the song is (mapping.json + the token table of pinyin.json), without
// readings. Lets the rest of the app point at a verse; the song page keeps reading its own files.
const songFile = (n) => join(root, 'public', 'media', 'song', n);
const hasSong = ['mapping.json', 'pinyin.json'].every((n) => existsSync(songFile(n)));
const mapping = hasSong ? read(songFile('mapping.json')) : { verses: [], occurrences: [] };
const tokenEntries = hasSong ? read(songFile('pinyin.json')).tokenEntries ?? {} : {};
write(
  'song-index.json',
  mapping.verses.map((v) => ({
    id: v.verseId,
    zh: v.hanziTraditional,
    tokens: v.tokens.map((t) => ({ id: t.tokenId, zh: t.hanzi, entry: tokenEntries[t.tokenId] ?? null })),
    occurrences: mapping.occurrences.filter((o) => o.verseId === v.verseId).map((o) => o.occurrenceId),
  })),
);

// Documentary pictures that really are in public/culture (tools/media writes the manifest).
const mediaManifest = join(root, 'src', 'data', 'media-manifest.json');
const mediaScenic = join(root, 'src', 'data', 'media-scenic.json');
const pictures = [mediaManifest, mediaScenic].flatMap((f) => (existsSync(f) ? read(f) : []));
write(
  'media-local.json',
  pictures
    .filter((m) => m.status === 'local' && [m.thumbnailSrc, m.cardSrc, m.readingSrc].every((p) => existsSync(join(root, 'public', p.slice(1)))))
    .map((m) => ({
      id: m.id,
      kind: m.kind,
      origin: m.origin,
      width: m.width,
      height: m.height,
      thumbnailSrc: m.thumbnailSrc,
      cardSrc: m.cardSrc,
      readingSrc: m.readingSrc,
      widths: [m.renditions.thumb.width, m.renditions.card.width, m.renditions.reading.width],
      tint: m.tint,
      attribution: m.attribution,
      transformation: m.transformation,
    })),
);

// Licences of the bundled typefaces travel with the app (SIL OFL 1.1 asks for it).
for (const [from, to] of [
  ['@fontsource/noto-sans-sc/LICENSE', 'NotoSansSC-OFL.txt'],
  ['lxgw-wenkai-webfont/OFL.txt', 'LXGWWenKai-OFL.txt'],
  ['@fontsource/belleza/LICENSE', 'Belleza-OFL.txt'],
  ['@fontsource/marcellus/LICENSE', 'Marcellus-OFL.txt'],
  ['@fontsource/jost/LICENSE', 'Jost-OFL.txt'],
  ['@fontsource/parisienne/LICENSE', 'Parisienne-OFL.txt'],
]) {
  const src = join(root, 'node_modules', from);
  if (existsSync(src)) copyFileSync(src, join(root, 'public', 'licenses', to));
}

// Leak guard: no tone-numbered syllable may reach a public file.
const LEAK = /"(?:[bpmfdtnlgkhjqxzcsrwy]|zh|ch|sh)?[aeiouv]{1,3}(?:ng|n|r)?[1-5]"/;
for (const [file, text] of editorial.bodies) if (LEAK.test(text)) throw new Error(`Pinyin leaked into ${file}`);
for (const n of ['dictionary', 'radicals', 'music', 'tones', 'syllables', 'phonetics', 'culture', 'periods', 'scenes', 'journey', 'notes', 'graph', 'ui', 'audio-index', 'song-index', 'media-local', 'situations', ...(hasExt ? EXT_FILES : []), null]) {
  const m = (n ? readFileSync(join(out, `${n}.json`), 'utf8') : JSON.stringify(core)).match(LEAK);
  if (m) throw new Error(`Pinyin leaked into ${n ?? 'core'}.json: ${m[0]}`);
}

core.fontGap = missingGlyphs().join('');
if (core.fontGap) console.warn(`Fonts: ${[...core.fontGap].length} character(s) outside the bundled subsets (${core.fontGap.slice(0, 40)}). They still show, from the complete fonts; rebuild with tools/fonts/subset_fonts.py.`);
digest.update('core.json').update(JSON.stringify(core));
const content = digest.digest('hex').slice(0, 16);
const version = { kit: kitManifest.version, extension: extManifest?.version ?? null, status: extManifest?.status ?? kitManifest.status, content, audio: audioCounts, ...(packs.length ? { packs: packs.map((p) => `${p.packId}@${p.version}`) } : {}) };
put('version.json', JSON.stringify(version));
put('core.json', JSON.stringify({ version, ...core }));
for (const e of readdirSync(out, { recursive: true, withFileTypes: true })) {
  const path = join(e.parentPath, e.name);
  if (e.isFile() && !made.has(path)) rmSync(path);
}
console.log(`Kit ${kitManifest.version}${extManifest ? ` + extension ${extManifest.version}` : ''} verified${packs.length ? `, ${packs.length} editorial pack(s)` : ''}. Content ${content}.`);
