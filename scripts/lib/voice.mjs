// Clips made outside the Azure batch (voz.py of an editorial kit): checks and the way into src/data/audio-manifest.json.
// Pure functions, used by scripts/import-voice.mjs, scripts/sync-content.mjs and the tests. Nothing here makes a voice.
import { createHash } from 'node:crypto';

export const PROVIDERS = ['edge-tts'];
export const VOICE_FILE = /^audio\/zh-CN\/[a-z-]+\/([0-9a-f]{16})\.mp3$/;
export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const isMp3 = (b) => b.length > 1000 && ((b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0));
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

/**
 * Sorts a result file into what may be imported and what may not.
 * @param {Record<string, any>} items `items` of resultado.json
 * @param {{ entries: Map<string, any>, manifest: Record<string, any>, source: (file: string) => Buffer | null, target: (file: string) => Buffer | null }} x
 */
export function planVoice(items, { entries, manifest, source, target }) {
  const add = [];
  const equal = [];
  const bad = [];
  for (const [id, x] of Object.entries(items)) {
    const no = (why) => bad.push({ id, refs: x.refs ?? [], why });
    if (x.id !== id || VOICE_FILE.exec(x.file ?? '')?.[1] !== id) { no('id and file name do not agree'); continue; }
    if (!PROVIDERS.includes(x.provider)) { no(`provider ${x.provider}`); continue; }
    if (x.status !== 'generated') { no(`status ${x.status}`); continue; }
    const lost = !x.refs?.length || x.refs.find((r) => entries.get(r)?.text['zh-CN'] !== x.text);
    if (lost) { no(`the text is not that of ${lost === true ? 'any entry' : lost}`); continue; }
    const taken = Object.values(manifest).find((m) => m.id !== id && m.file && m.voice === x.voice && m.refs.some((r) => x.refs.includes(r)));
    if (taken) { no(`${x.refs.join(' ')} already has the clip ${taken.id}`); continue; }
    const bytes = source(x.file);
    if (!bytes) { no('the MP3 is missing'); continue; }
    if (!isMp3(bytes)) { no('not an MP3'); continue; }
    if (sha256(bytes) !== x.sha256) { no('the MP3 differs from its SHA-256'); continue; }
    const there = target(x.file);
    if (there && sha256(there) !== x.sha256) { no('a different file is already in its place'); continue; }
    const old = manifest[id];
    if (old && (old.sha256 !== x.sha256 || !same(old.refs, x.refs))) { no('the manifest already has another clip under this id'); continue; }
    if (there && old) equal.push(id);
    else add.push({ id, text: x.text, voice: x.voice, rate: x.rate, refs: x.refs, sections: x.sections, batch: x.batch, status: x.status, file: x.file, provider: x.provider, sha256: x.sha256, bytes: bytes.length });
  }
  return { add, equal, bad };
}

/** Counts come from the items. `engine` and `generated` keep describing the Azure batch; the others are listed beside it. */
export function withVoice(manifest, add) {
  const items = { ...manifest.items, ...Object.fromEntries(add.map((x) => [x.id, x])) };
  const list = Object.values(items);
  const others = Object.fromEntries(PROVIDERS.map((p) => [p, list.filter((x) => x.provider === p).length]).filter(([, n]) => n));
  return { meta: { ...manifest.meta, count: list.length, withAudio: list.filter((x) => x.file).length, ...(Object.keys(others).length ? { others } : {}) }, items };
}

/**
 * The names of the places of the guide, as clips of their own. A name the dictionary already says, letter by letter,
 * keeps the recording of that word; the reference of the others is "poi:<id>", never the id of a word that looks like it.
 * tools/places_voice.py speaks them.
 */
export function placesPlan(guide, words, voice = 'zh-CN-XiaoxiaoNeural', rate = '+0%') {
  const said = new Set(words.map((w) => w.text['zh-CN']));
  const plan = {};
  for (const p of guide.cities.flatMap((c) => c.places)) {
    const source = p.name['zh-CN'];
    if (said.has(source)) continue;
    const id = sha256(`${voice}|${rate}|${source}`).slice(0, 16);
    plan[id] ??= { source, voice, rate, refs: [], path: `public/audio/zh-CN/places/${id}.mp3`, check: 'listening', status: 'planned' };
    plan[id].refs.push(`poi:${p.id}`);
  }
  return plan;
}
/** The same names as entries, for the checks that ask what a reference says. */
export const placeEntries = (guide) => guide.cities.flatMap((c) => c.places).map((p) => [`poi:${p.id}`, { text: p.name }]);

/** What is wrong with the clips an editorial kit plans, beside the jobs already planned. A plan is not a recording. */
export function planProblems(plan, { audio, entries }) {
  const bad = [];
  const taken = new Map(Object.entries(audio).flatMap(([k, j]) => j.refs.map((r) => [`${j.voice} ${r}`, k])));
  for (const [id, j] of Object.entries(plan)) {
    const say = (what) => bad.push(`audio-plan ${id}: ${what}`);
    if (audio[id]) say('already planned by another source');
    if (id !== sha256(`${j.voice}|${j.rate}|${j.source}`).slice(0, 16)) say('id does not come from voice, rate and text');
    if (!j.path?.startsWith('public/') || VOICE_FILE.exec(j.path.slice(7))?.[1] !== id) say(`unsafe path ${j.path}`);
    if (j.status !== 'planned') say(`status ${j.status}`);
    if (!j.refs?.length) say('no reference');
    for (const r of j.refs ?? []) {
      if (entries.get(r)?.text['zh-CN'] !== j.source) say(`the text is not that of ${r}`);
      if (taken.has(`${j.voice} ${r}`)) say(`${r} already has the clip ${taken.get(`${j.voice} ${r}`)}`);
      taken.set(`${j.voice} ${r}`, id);
    }
  }
  return bad;
}

/** Why a clip of the manifest may not be offered for its planned job, or null. `bytes` is the file, null when absent. */
export function clipProblem(item, job, bytes) {
  if (!PROVIDERS.includes(item.provider)) return `provider ${item.provider}`;
  if (item.status !== 'generated') return `status ${item.status}`;
  if (`public/${item.file}` !== job.path || item.text !== job.source || item.voice !== job.voice || item.rate !== job.rate || !same(item.refs, job.refs)) return 'differs from its plan';
  if (!bytes) return 'the MP3 is missing';
  return isMp3(bytes) && sha256(bytes) === item.sha256 ? null : 'the MP3 differs from its SHA-256';
}
