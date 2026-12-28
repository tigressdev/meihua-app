// Read-only audit of the pronunciation audio: manifest × files × kit plan × every reference in the content.
// Usage: node scripts/audit-audio.mjs [--out=reports/audio-audit] [--decode]
//   --decode opens every MP3 in Chrome (CHROME_PATH) and really decodes it: duration, peak level, silence.
// Without --decode the MP3 frames are walked in Node, which is enough for CI. Nothing is generated or changed.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { placeEntries, placesPlan } from './lib/voice.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=') ?? d;
const outDir = isAbsolute(arg('out', '')) ? arg('out', '') : join(root, arg('out', 'reports/audio-audit'));
const decode = process.argv.includes('--decode');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const walk = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])) : []);
const posix = (p) => p.replaceAll('\\', '/');

// ------------------------------------------------------------------ MP3 frame walker (duration without a decoder)
const BITRATE = { 1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] };
const RATE = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
export function mp3Info(buf) {
  let i = 0;
  if (buf.length > 10 && buf.toString('latin1', 0, 3) === 'ID3') i = 10 + ((buf[6] & 0x7f) << 21) + ((buf[7] & 0x7f) << 14) + ((buf[8] & 0x7f) << 7) + (buf[9] & 0x7f);
  let frames = 0;
  let seconds = 0;
  let info = null;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) { i++; continue; }
    const version = (buf[i + 1] >> 3) & 3;
    const layer = (buf[i + 1] >> 1) & 3;
    const kbps = BITRATE[version === 3 ? 1 : 2][buf[i + 2] >> 4];
    const rate = RATE[version]?.[(buf[i + 2] >> 2) & 3];
    if (layer !== 1 || !kbps || !rate) { i++; continue; }
    const samples = version === 3 ? 1152 : 576;
    const size = Math.floor(((samples / 8) * kbps * 1000) / rate) + ((buf[i + 2] >> 1) & 1);
    if (size < 24) { i++; continue; }
    frames++;
    seconds += samples / rate;
    info ??= { sampleRate: rate, kbps, channels: (buf[i + 3] >> 6) === 3 ? 1 : 2 };
    i += size;
  }
  return frames ? { ...info, frames, seconds: +seconds.toFixed(3) } : null;
}

// ------------------------------------------------------------------ inputs
const manifest = read('src/data/audio-manifest.json').items;
const plan = { ...read('kit/data/audio.json') };
for (const [k, j] of Object.entries(read('extension/data/audio-extension.json'))) plan[k] = plan[k] ? { ...plan[k], refs: [...new Set([...plan[k].refs, ...j.refs])] } : j;
const guide = read('src/journeyGuide/data/guide.json');
Object.assign(plan, placesPlan(guide, read('public/content/dictionary.json').words));
const shipped = read('public/content/audio.json');
const dict = read('public/content/dictionary.json');
const entries = new Map([...dict.characters, ...dict.words, ...dict.expressions].map((e) => [e.id, e]));
const radicals = new Map(read('public/content/radicals.json').map((r) => [r.id, r]));
const dialogues = read('public/content/dialogue-extension.json');
const sceneExt = read('public/content/travel-extension.json');
const journey = read('public/content/journey.json');
const approvals = existsSync(join(root, 'audio/approved.csv'))
  ? new Map(readFileSync(join(root, 'audio/approved.csv'), 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).slice(1).filter(Boolean).map((l) => { const [f, flag, ...n] = l.split(','); return [f.trim().replace(/\.mp3$/, ''), { flag: (flag ?? '').trim(), notes: n.join(',').trim() }]; }))
  : new Map();
const heldWhy = new Map();
const review = join(root, 'tts-work/review.csv');
if (existsSync(review)) {
  const parse = (line) => [...line.matchAll(/("([^"]|"")*"|[^,]*)(,|$)/g)].map((m) => m[1].replace(/^"|"$/g, '').replaceAll('""', '"'));
  const [head, ...rows] = readFileSync(review, 'utf8').replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(parse);
  const at = head.indexOf('retenção');
  if (at >= 0) for (const r of rows) heldWhy.set(r[0], r[at]);
}
const files = new Map(walk(join(root, 'public/audio')).filter((f) => f.endsWith('.mp3')).map((f) => [posix(relative(join(root, 'public'), f)), f]));

// Every place that can ask for a clip: (ref, voice) → where.
const DEFAULT = 'zh-CN-XiaoxiaoNeural';
const wanted = new Map();
const want = (ref, voice, where) => { const k = `${ref}|${voice}`; wanted.set(k, [...(wanted.get(k) ?? []), where]); };
for (const id of entries.keys()) want(id, DEFAULT, 'dictionary');
for (const id of radicals.keys()) want(id, DEFAULT, 'radicals');
for (const s of sceneExt) for (const g of s.groups) for (const e of g.expressionIds) want(e, DEFAULT, `travel:${s.sceneId}`);
for (const d of dialogues) for (const t of d.turns) want(t.ref, t.voice, `dialogue:${d.id}`);
for (const s of journey) want(s.city, DEFAULT, 'journey');
for (const [ref] of placeEntries(guide)) if (Object.values(plan).some((j) => j.refs.includes(ref))) want(ref, DEFAULT, 'guide');

// ------------------------------------------------------------------ technical check of the files
const tech = new Map();
const hashes = new Map();
for (const [rel, full] of files) {
  const buf = readFileSync(full);
  const hash = createHash('sha256').update(buf).digest('hex');
  hashes.set(hash, [...(hashes.get(hash) ?? []), rel]);
  tech.set(rel, { bytes: buf.length, sha256: hash, ...(mp3Info(buf) ?? { invalid: 'no MPEG audio frames' }) });
}
let method = 'MP3 frame walk in Node';
if (decode) {
  const { chromium } = await import('playwright-core');
  const { startServer } = await import('./serve.mjs');
  const chrome = process.env.CHROME_PATH ?? ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find((p) => existsSync(p));
  const server = await startServer({ dir: join(root, 'public'), port: 0, config: null });
  const browser = await chromium.launch({ executablePath: chrome });
  const list = [...files.keys()];
  const lanes = 6;
  await Promise.all(
    Array.from({ length: lanes }, async (_, lane) => {
      const page = await browser.newPage();
      await page.goto(`${server.url}/favicon.svg`);
      const mine = list.filter((_, i) => i % lanes === lane);
      const out = await page.evaluate(async (paths) => {
        const ctx = new OfflineAudioContext(1, 48000, 48000);
        const res = [];
        for (const p of paths) {
          try {
            const r = await fetch(`/${p}`);
            const type = r.headers.get('content-type');
            const a = await ctx.decodeAudioData(await r.arrayBuffer());
            const d = a.getChannelData(0);
            let peak = 0;
            let first = -1;
            let last = -1;
            for (let i = 0; i < d.length; i += 4) {
              const v = Math.abs(d[i]);
              if (v > peak) peak = v;
              if (v > 0.01) { if (first < 0) first = i; last = i; }
            }
            res.push([p, { type, decoded: +a.duration.toFixed(3), peak: +peak.toFixed(3), speechStart: first < 0 ? null : +(first / a.sampleRate).toFixed(3), speechEnd: last < 0 ? null : +(last / a.sampleRate).toFixed(3) }]);
          } catch (e) {
            res.push([p, { error: String(e).slice(0, 120) }]);
          }
        }
        return res;
      }, mine);
      for (const [p, r] of out) {
        const t = tech.get(p);
        Object.assign(t, r);
        if (r.error) t.invalid = `decode failed: ${r.error}`;
        else if (r.type !== 'audio/mpeg') t.invalid = `served as ${r.type}`;
        else if (!(r.decoded > 0.15)) t.invalid = `too short: ${r.decoded}s`;
        else if (r.peak < 0.02) t.invalid = `silent (peak ${r.peak})`;
      }
      await page.close();
    }),
  );
  await browser.close();
  server.close();
  method = 'decoded in Chrome (decodeAudioData), plus MP3 frame walk';
}

// ------------------------------------------------------------------ classification
const sha16 = (voice, text) => createHash('sha256').update(`${voice}|${text}`).digest('hex').slice(0, 16);
const rows = [];
const seen = new Set();
const textOf = (ref) => entries.get(ref)?.text['zh-CN'] ?? radicals.get(ref)?.text['zh-CN'];
for (const [id, item] of Object.entries(manifest)) {
  const rel = item.file;
  const t = rel ? tech.get(rel) : undefined;
  if (rel) seen.add(rel);
  const approval = approvals.get(id);
  const rejected = approval && /^(no|não|nao|reject|rejected|0|false)$/i.test(approval.flag);
  const notes = [];
  if (!item.refs?.length) notes.push('no reference');
  if (rel && !rel.endsWith(`/${id}.mp3`)) notes.push('file name differs from the ID');
  if (!item.provider && id !== sha16(item.voice, item.text) && item.rate === '+0%') notes.push('ID differs from sha256(voice|text)');
  for (const r of item.refs ?? []) { const x = textOf(r); if (x && x !== item.text && !item.text.includes(x) && !x.includes(item.text)) notes.push(`text differs from ${r} (${x})`); }
  let status;
  if (rejected) status = 'REJECTED';
  else if (item.status === 'review-hold') status = 'REVIEW_HOLD';
  else if (item.status === 'proposed') status = 'PROPOSED';
  else if (!t) status = 'GENERATED_BUT_MISSING';
  else if (t.invalid) status = 'INVALID_AUDIO';
  else if ((hashes.get(t.sha256) ?? []).length > 1) status = 'DUPLICATE';
  else if (shipped[id]?.status === 'verified') status = 'READY_FOR_PLAYBACK';
  else status = 'GENERATED_AND_PRESENT';
  rows.push({
    id, status, text: item.text, voice: item.voice, refs: (item.refs ?? []).join(' '), sections: (item.sections ?? []).join(' '), file: rel ?? '', bytes: t?.bytes ?? '', seconds: t?.decoded ?? t?.seconds ?? '', peak: t?.peak ?? '', sampleRate: t?.sampleRate ?? '', kbps: t?.kbps ?? '',
    technical: t ? (t.invalid ? `invalid: ${t.invalid}` : 'ok') : 'no file', editorial: rejected ? `rejected: ${approval.notes}` : approval ? `reviewed: ${approval.flag}` : item.status === 'review-hold' ? `held: ${heldWhy.get(id) ?? 'reason in tts-work/review.csv'}` : item.provider ? `${item.provider}: not reviewed by ear yet` : item.status === 'generated' ? 'batch approved by the owner (2026-12-20); clip not reviewed one by one' : 'waiting', notes: notes.join('; '),
  });
}
for (const [rel, t] of tech) if (!seen.has(rel)) rows.push({ id: rel.split('/').pop().replace('.mp3', ''), status: 'ORPHAN', text: '', voice: '', refs: '', sections: '', file: rel, bytes: t.bytes, seconds: t.seconds ?? '', technical: t.invalid ?? 'ok', editorial: '', notes: 'file without a manifest item' });

const ready = new Map();
for (const j of Object.values(shipped)) if (j.status === 'verified') for (const r of j.refs) ready.set(`${r}|${j.voice}`, j);
const readyRow = new Set(rows.filter((r) => r.status === 'READY_FOR_PLAYBACK').map((r) => r.id));
const cover = (filter) => {
  const keys = [...wanted].filter(([k, where]) => filter(k, where)).map(([k]) => k);
  return { wanted: keys.length, playable: keys.filter((k) => ready.has(k)).length, missing: keys.filter((k) => !ready.has(k)) };
};
const count = rows.reduce((o, r) => ({ ...o, [r.status]: (o[r.status] ?? 0) + 1 }), {});
const PRIORITY = ['E0148', 'E0064', 'E0170', 'E0217'];
const priority = PRIORITY.map((id) => {
  const items = Object.values(manifest).filter((i) => i.refs?.includes(id));
  return { id, text: textOf(id), playable: ready.has(`${id}|${DEFAULT}`), manifest: items.map((i) => ({ audio: i.id, status: i.status, file: i.file ?? null, held: heldWhy.get(i.id) ?? null })), planned: Object.entries(plan).filter(([, j]) => j.refs.includes(id)).map(([k]) => k), usedIn: wanted.get(`${id}|${DEFAULT}`) ?? [] };
});
const secs = rows.filter((r) => r.seconds).map((r) => Number(r.seconds)).sort((a, b) => a - b);
const coverage = {
  generated: new Date().toISOString(),
  method,
  manifest: { items: Object.keys(manifest).length, planned: Object.keys(plan).length },
  files: files.size,
  byStatus: count,
  technical: { valid: [...tech.values()].filter((t) => !t.invalid).length, invalid: [...tech].filter(([, t]) => t.invalid).map(([f, t]) => ({ file: f, why: t.invalid })), secondsMin: secs[0], secondsMedian: secs[Math.floor(secs.length / 2)], secondsMax: secs.at(-1), totalSeconds: Math.round(secs.reduce((a, b) => a + b, 0)), totalBytes: [...tech.values()].reduce((n, t) => n + t.bytes, 0) },
  readyRowsAreShipped: [...readyRow].every((id) => shipped[id]),
  coverage: {
    characters: cover((k) => /^C\d+\|/.test(k)),
    words: cover((k) => /^W\d+\|/.test(k)),
    expressions: cover((k) => /^E\d+\|/.test(k)),
    radicals: cover((k) => /^R\d+\|/.test(k)),
    travelPhrases: cover((_, w) => w.some((x) => x.startsWith('travel:'))),
    dialogueTurns: cover((_, w) => w.some((x) => x.startsWith('dialogue:'))),
    cities: cover((_, w) => w.includes('journey')),
  },
  priority,
};
const COLS = ['id', 'status', 'text', 'voice', 'refs', 'sections', 'file', 'bytes', 'seconds', 'peak', 'sampleRate', 'kbps', 'technical', 'editorial', 'notes'];
const csv = (list, cols) => '\uFEFF' + [cols.join(','), ...list.map((r) => cols.map((c) => { const v = String(r[c] ?? ''); return /[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v; }).join(','))].join('\n') + '\n';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'audio-audit.csv'), csv(rows.sort((a, b) => a.status.localeCompare(b.status) || a.id.localeCompare(b.id)), COLS));
writeFileSync(join(outDir, 'audio-coverage.json'), JSON.stringify(coverage, null, 1));
const pending = rows.filter((r) => ['REVIEW_HOLD', 'PROPOSED', 'GENERATED_BUT_MISSING', 'INVALID_AUDIO', 'REJECTED'].includes(r.status)).map((r) => {
  const refs = r.refs.split(' ').filter(Boolean);
  const travel = refs.some((x) => (wanted.get(`${x}|${r.voice}`) ?? []).some((w) => w.startsWith('travel:') || w.startsWith('dialogue:')));
  const entry = refs.some((x) => entries.has(x));
  return { ...r, priority: travel ? 'P1 travel phrase' : entry ? 'P2 dictionary entry' : refs.some((x) => /^R\d/.test(x)) ? 'P4 radical index reading' : 'P3 title or label', reason: r.editorial.replace(/^held: /, ''), next: 'listen or confirm the reading, then release in audio/tts-decisions.csv' };
});
writeFileSync(join(outDir, 'audio-pending.csv'), csv(pending.sort((a, b) => a.priority.localeCompare(b.priority)), ['priority', 'id', 'text', 'voice', 'refs', 'sections', 'status', 'reason', 'next']));
console.log(`${files.size} files, ${coverage.technical.valid} valid (${method})`);
console.log(count);
for (const [k, v] of Object.entries(coverage.coverage)) console.log(`${k.padEnd(14)} ${v.playable}/${v.wanted}${v.missing.length && v.missing.length < 12 ? `  missing ${v.missing.map((x) => x.split('|')[0]).join(' ')}` : ''}`);
for (const p of priority) console.log(`${p.id} ${p.text}  playable=${p.playable}  ${p.manifest.map((m) => `${m.status}${m.held ? ` (${m.held})` : ''}`).join(', ') || 'not in the manifest'}`);
process.exit(count.GENERATED_BUT_MISSING || count.INVALID_AUDIO ? 1 : 0);
