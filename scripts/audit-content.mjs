// Read-only audit of everything the app ships: counts per entity, duplicates, orphans, gaps and unreachable content.
// Usage: node scripts/audit-content.mjs [--out=reports/content-audit]   (run "npm run content" first)
// Writes inventory.csv (one row per entity type), entities.csv (one row per entity), issues.csv and audit.json.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=') ?? d;
const outDir = isAbsolute(arg('out', '')) ? arg('out', '') : join(root, arg('out', 'reports/content-audit'));
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const content = (n) => read(`public/content/${n}.json`);
const csv = (rows, cols) => '\uFEFF' + [cols.join(','), ...rows.map((r) => cols.map((c) => { const v = String(r[c] ?? ''); return /[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v; }).join(','))].join('\n') + '\n';
const walk = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])) : []);
const CJK = /[\u3400-\u9fff\uf900-\ufaff]/g;

const dict = content('dictionary');
const radicals = content('radicals');
const graph = content('graph');
const journey = content('journey');
const cities = content('journey-extension');
const scenes = content('scenes');
const sceneExt = content('travel-extension');
const topics = content('culture');
const articles = content('culture-extension');
const dialogues = content('dialogue-extension');
const music = content('music');
const tones = content('tones');
const syllables = content('syllables');
const variants = content('variants');
const notes = content('notes');
const sources = content('sources');
const media = content('media');
const art = content('art-manifest');
const artProduction = content('art-production');
const ui = content('ui');
const nav = content('navigation');
const writing = content('writing');
const relations = read('src/meihuaUX/relations.json');
const uxMedia = read('src/meihuaUX/media.json');
const gloss = read('src/meihuaUX/gloss.json');
const audioManifest = read('src/data/audio-manifest.json');
const audioShipped = content('audio');
const songMap = existsSync(join(root, 'public/media/song/mapping.json')) ? read('public/media/song/mapping.json') : null;
const tokenEntries = existsSync(join(root, 'public/media/song/pinyin.json')) ? read('public/media/song/pinyin.json').tokenEntries : {};

const issues = [];
const issue = (severity, kind, ref, detail) => issues.push({ severity, kind, ref, detail });

const entries = [...dict.characters, ...dict.words, ...dict.expressions];
const byId = new Map(entries.map((e) => [e.id, e]));
const byZh = new Map();
for (const e of entries) byZh.set(e.text['zh-CN'], [...(byZh.get(e.text['zh-CN']) ?? []), e.id]);
const radicalIds = new Map(radicals.map((r) => [r.id, r]));
const sceneIds = new Set(scenes.map((s) => s.id));
const topicKeys = new Set(topics.map((t) => t.key));
const cityIds = new Set(journey.map((s) => s.city));
const highlights = cities.flatMap((c) => c.highlights.map((h) => ({ ...h, cityId: c.cityId })));
const highlightIds = new Set(highlights.map((h) => h.id));
const articleIds = new Set(articles.map((a) => a.id));
const mediaIds = new Set(media.map((m) => m.id));
const sourceIds = new Set(sources.map((s) => s.id));
const hidden = (e) => !!(e.neverAutoShow || e.personalExample);

// ---------------------------------------------------------------- duplicates
const dup = (list, what) => {
  const seen = new Map();
  for (const x of list) seen.set(x, (seen.get(x) ?? 0) + 1);
  for (const [k, n] of seen) if (n > 1) issue('error', 'duplicate-id', k, `${what} appears ${n} times`);
};
dup(entries.map((e) => e.id), 'entry');
dup(radicals.map((r) => r.id), 'radical');
dup(highlights.map((h) => h.id), 'highlight');
dup(articles.map((a) => a.id), 'article');
dup(scenes.map((s) => s.id), 'scene');
dup(sources.map((s) => s.id), 'source');
dup(media.map((m) => m.id), 'media');
for (const kind of ['characters', 'words', 'expressions']) {
  const seen = new Map();
  for (const e of dict[kind]) seen.set(e.text['zh-CN'], [...(seen.get(e.text['zh-CN']) ?? []), e.id]);
  for (const [zh, ids] of seen) if (ids.length > 1) issue('warning', 'duplicate-surface', ids.join('+'), `${zh} is listed ${ids.length} times inside ${kind}`);
}
const surfaceAcross = [...byZh].filter(([, ids]) => new Set(ids.map((i) => i[0])).size > 1);
if (surfaceAcross.length) issue('info', 'same-surface-across-kinds', `${surfaceAcross.length} forms`, 'one-character words that also have a character lesson (expected): the graph must link them, exercises must not offer both');
// IDs that mean two different things in relations.json (plain strings without a type prefix).
for (const id of highlightIds) if (articleIds.has(id) || topicKeys.has(id)) issue('warning', 'ambiguous-id', id, 'used by a highlight and by an article or topic; relations need a typed node ID');
for (const id of articleIds) if (topicKeys.has(id)) issue('warning', 'ambiguous-id', id, 'used by an article and by a topic; relations need a typed node ID');

// ---------------------------------------------------------------- references
const ref = (from, ids, known, what) => { for (const id of ids ?? []) if (!known.has(id)) issue('error', 'orphan-reference', `${from} → ${id}`, `missing ${what}`); };
const ids = new Set(byId.keys());
graph.paths.forEach((p, i) => ref(`graph.paths[${i}]`, p, ids, 'entry'));
for (const [g, list] of Object.entries(graph.occurrences)) ref(`graph.occurrences.${g}`, list, ids, 'entry');
for (const s of journey) ref(`journey ${s.city}`, [s.city, ...s.links], ids, 'entry');
for (const s of scenes) ref(s.id, [...s.anchors, s.showCard], ids, 'entry');
for (const s of sceneExt) {
  ref(s.sceneId, [s.sceneId, ...s.relatedSceneIds], sceneIds, 'scene');
  ref(s.sceneId, [...s.entryIds, ...s.groups.flatMap((g) => g.expressionIds)], ids, 'entry');
  ref(s.sceneId, s.cityIds, cityIds, 'city');
}
for (const c of cities) {
  ref(c.cityId, [c.cityId], cityIds, 'city');
  ref(c.cityId, c.sceneIds, sceneIds, 'scene');
  ref(c.cityId, c.cultureKeys, topicKeys, 'topic');
}
for (const h of highlights) { ref(`highlight ${h.id}`, h.entryIds, ids, 'entry'); ref(`highlight ${h.id}`, h.sourceIds, sourceIds, 'source'); ref(`highlight ${h.id}`, h.mediaIds, mediaIds, 'media'); }
for (const t of topics) ref(`topic ${t.key}`, t.links, ids, 'entry');
for (const a of articles) {
  ref(`article ${a.id}`, [a.topicKey], topicKeys, 'topic');
  ref(`article ${a.id}`, a.entryIds, ids, 'entry');
  ref(`article ${a.id}`, a.cityIds, cityIds, 'city');
  ref(`article ${a.id}`, a.sourceIds, sourceIds, 'source');
  ref(`article ${a.id}`, a.mediaIds, mediaIds, 'media');
}
for (const d of dialogues) { ref(`dialogue ${d.id}`, [d.sceneId], sceneIds, 'scene'); ref(`dialogue ${d.id}`, d.turns.map((t) => t.ref), ids, 'entry'); }
for (const l of music.lines) ref(`song line ${l.id}`, l.vocab, ids, 'entry');
music.themes.forEach((t, i) => ref(`song theme ${i + 1}`, t, ids, 'entry'));
const entryOrRadical = new Set([...ids, ...radicalIds.keys()]);
for (const s of syllables) ref('syllables', s.examples, entryOrRadical, 'entry or radical');
for (const c of dict.characters) if (!radicalIds.has(c.radical)) issue('error', 'orphan-reference', `${c.id} → ${c.radical}`, 'missing radical');
for (const [token, e] of Object.entries(tokenEntries)) if (!ids.has(e)) issue('error', 'orphan-reference', `song token ${token} → ${e}`, 'missing entry');
const knownNode = new Set([...ids, ...highlightIds, ...articleIds, ...sceneIds, ...topicKeys, ...mediaIds, ...radicalIds.keys()]);
const relTypes = {};
for (const [from, rel, to] of relations) {
  relTypes[rel] = (relTypes[rel] ?? 0) + 1;
  if (!knownNode.has(from)) issue('error', 'orphan-relation', `${from} ${rel} ${to}`, 'unknown origin');
  if (!knownNode.has(to) && !(rel === 'character' && to.match(CJK)?.length === 1)) issue('error', 'orphan-relation', `${from} ${rel} ${to}`, 'unknown target');
}
dup(relations.map((r) => r.join('|')), 'relation');

// ---------------------------------------------------------------- languages and reading guides
const LOCALES = ['pt-BR', 'en', 'zh-CN'];
const tri = (where, t) => { for (const l of LOCALES) if (!t?.[l]?.trim()) issue('error', 'missing-translation', where, l); };
for (const e of entries) {
  tri(e.id, e.text);
  for (const l of ['pt-BR', 'en']) if (!e.guide?.[l]?.trim()) issue('error', 'missing-guide', e.id, l);
  if ((e.text['zh-CN'].match(CJK) ?? []).length !== e.tone.length) issue('error', 'tone-count', e.id, `${e.tone.length} tones for ${e.text['zh-CN']}`);
}
for (const r of radicals) { tri(r.id, r.text); for (const l of ['pt-BR', 'en']) if (!r.guide?.[l]?.trim()) issue('error', 'missing-guide', r.id, l); }
for (const a of articles) for (const f of ['title', 'body', 'observe']) tri(`article ${a.id}.${f}`, a[f]);
for (const h of highlights) for (const f of ['title', 'body', 'observe']) tri(`highlight ${h.id}.${f}`, h[f]);
for (const s of sceneExt) for (const f of ['intro', 'recognise', 'practicalNote']) tri(`${s.sceneId}.${f}`, s[f]);
for (const [k, v] of Object.entries(ui)) tri(`ui.${k}`, v);
const occ = songMap?.occurrences ?? [];
const songTokens = (songMap?.verses ?? []).flatMap((v) => v.tokens.map((tk) => ({ ...tk, verse: v.verseId, entry: tokenEntries[tk.tokenId] })));
for (const tk of songTokens) if (!tk.entry) issue('info', 'song-token-without-entry', tk.tokenId, `${tk.hanzi}: no dictionary entry linked`);

// ---------------------------------------------------------------- media
const mp3 = walk(join(root, 'public/audio')).filter((f) => f.endsWith('.mp3'));
const mp3Ids = new Map(mp3.map((f) => [f.split(/[\\/]/).pop().replace('.mp3', ''), f]));
const manifestItems = Object.values(audioManifest.items);
const withFile = manifestItems.filter((i) => i.file && existsSync(join(root, 'public', i.file)));
for (const i of manifestItems) if (i.status === 'generated' && !(i.file && existsSync(join(root, 'public', i.file)))) issue('error', 'audio-missing', i.id, i.file ?? 'no path');
for (const [id, f] of mp3Ids) if (!audioManifest.items[id]) issue('warning', 'audio-without-reference', id, f.slice(root.length + 1));
const playable = new Set();
for (const j of Object.values(audioShipped)) if (j.status === 'verified') for (const r of j.refs) playable.add(r);
const localPhotos = uxMedia.filter((m) => existsSync(join(root, 'public', m.localSrc.replace(/^\//, ''))));
for (const m of uxMedia) if (!localPhotos.includes(m)) issue('warning', 'image-missing', m.id, `no local file at public${m.localSrc}`);
const approvedArt = artProduction.filter((p) => /^(yes|sim|true|x|1|approved)$/i.test(p.approved ?? ''));
for (const a of approvedArt) if (!existsSync(join(root, a.path))) issue('error', 'image-missing', a.id, a.path);
for (const a of art) if (!approvedArt.some((p) => p.id === a.id)) issue('info', 'art-pending', a.id, 'illustration planned, not approved yet');

// ---------------------------------------------------------------- connection and reach
const uses = new Map();
const use = (id, where) => uses.set(id, [...(uses.get(id) ?? []), where]);
graph.paths.forEach((p, i) => p.forEach((id) => use(id, `path ${i + 1}`)));
for (const s of journey) [s.city, ...s.links].forEach((id) => use(id, `city ${s.city}`));
for (const s of scenes) [...s.anchors, s.showCard].forEach((id) => use(id, s.id));
for (const s of sceneExt) [...s.entryIds, ...s.groups.flatMap((g) => g.expressionIds)].forEach((id) => use(id, s.sceneId));
for (const h of highlights) h.entryIds.forEach((id) => use(id, `highlight ${h.id}`));
for (const t of topics) t.links.forEach((id) => use(id, `topic ${t.key}`));
for (const a of articles) a.entryIds.forEach((id) => use(id, `article ${a.id}`));
for (const d of dialogues) d.turns.forEach((t) => use(t.ref, `dialogue ${d.id}`));
for (const l of music.lines) l.vocab.forEach((id) => use(id, `song line ${l.id}`));
music.themes.flat().forEach((id) => use(id, 'song theme'));
for (const tk of songTokens) if (tk.entry) use(tk.entry, `song ${tk.verse}`);
const shared = (e) => (e.text['zh-CN'].match(CJK) ?? []).some((g) => (graph.occurrences[g] ?? []).some((id) => id !== e.id) || (byZh.get(g) ?? []).some((id) => id !== e.id));
const isolated = entries.filter((e) => !uses.has(e.id) && !shared(e));
for (const e of isolated) issue('info', 'disconnected-entry', e.id, `${e.text['zh-CN']} shares no character and appears in no scene, city, article or song`);
const staff = new Set(dialogues.flatMap((d) => d.turns.filter((t) => t.role === 'staff').map((t) => t.ref)).filter((id) => hidden(byId.get(id))));
const unreachable = entries.filter((e) => hidden(e) && !staff.has(e.id));
for (const e of unreachable) issue('info', 'hidden-from-lists', e.id, `${e.personalExample ? 'personal example' : 'never shown automatically'}; opens by direct link or exact search`);
for (const id of staff) issue('info', 'dialogue-only', id, 'staff answer: heard inside the opened dialogue only');
const visible = (list) => list.map((id) => byId.get(id)).filter((e) => e && !hidden(e));
for (const a of articles) if (!visible(a.entryIds).length) issue('warning', 'empty-glossary', `article ${a.id}`, 'no visible entry');
for (const h of highlights) if (!visible(h.entryIds).length) issue('warning', 'empty-glossary', `highlight ${h.id}`, 'no visible entry');
// Cycles are fine for related scenes (they are symmetric); inCity/illustratedBy must not loop back.
const back = relations.filter(([a, , b]) => relations.some(([x, , y]) => x === b && y === a));
for (const r of back) issue('info', 'two-way-relation', r.join(' '), 'both directions are stored; the graph must not count them twice');
const componentsWithoutRadical = Object.keys(graph.components).filter((k) => !radicals.some((r) => r.text['zh-CN'] === k || r.forms.includes(k)));
for (const k of componentsWithoutRadical) issue('info', 'component-not-radical', k, 'visible part that is not one of the 214 radicals; must not be presented as a radical');

// Shipped but not read by any screen.
const src = walk(join(root, 'src')).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
for (const f of readdirSync(join(root, 'public/content'))) if (!src.includes(f.replace('.json', '')) && f !== 'version.json') issue('info', 'unused-file', `content/${f}`, `${statSync(join(root, 'public/content', f)).size} bytes shipped without a reader in src/`);
if (!nav.flags.writingEnabled) issue('info', 'unused-file', 'content/strokes.json', 'writing practice is switched off, so stroke data should not load at start');
for (const f of ['prompt', 'generator', 'fallback']) if (art.some((a) => a[f])) issue('info', 'unused-field', `art-manifest.${f}`, 'production field shipped to the browser');

// ---------------------------------------------------------------- output
const inventory = [
  ['character', dict.characters.length, 'kit/data/dictionary.json', 'study cards with radical and stroke count'],
  ['word', dict.words.length, 'kit + extension dictionary', '13 from the extension'],
  ['expression', dict.expressions.length, 'kit + extension dictionary', '32 from the extension'],
  ['radical', radicals.length, 'kit/data/radicals.json', `${new Set(dict.characters.map((c) => c.radical)).size} used by a lesson character`],
  ['glyph-in-occurrence-index', Object.keys(graph.occurrences).length, 'kit/data/graph.json', `${Object.keys(graph.occurrences).filter((g) => g.match(CJK)).length} Chinese characters, the rest punctuation or digits`],
  ['graph-component', Object.keys(graph.components).length, 'kit/data/graph.json', Object.keys(graph.components).join(' ')],
  ['graph-path', graph.paths.length, 'kit/data/graph.json', graph.paths.map((p) => p.map((id) => byId.get(id)?.text['zh-CN']).join('→')).join(' | ')],
  ['variant-pair', variants.length, 'kit/data/variants.json', variants.map((v) => v.simple + v.traditional).join(' ')],
  ['syllable-group', syllables.length, 'kit/data/syllables.json', `${new Set(syllables.flatMap((s) => s.examples)).size} example entries`],
  ['tone', Object.keys(tones.pitchLevels).length, 'kit/data/tones.json', Object.keys(tones.pitchLevels).join(' ')],
  ['editorial-note', notes.length, 'kit/data/notes.json', ''],
  ['city', journey.length, 'kit/data/journey.json', journey.map((s) => s.stamp).join(' ')],
  ['landmark', highlights.length, 'extension/data/journey-extension.json', ''],
  ['scene', scenes.length, 'kit + extension travel', ''],
  ['scene-phrase-group', sceneExt.reduce((n, s) => n + s.groups.length, 0), 'extension/data/travel-extension.json', ''],
  ['scene-phrase', new Set(sceneExt.flatMap((s) => s.groups.flatMap((g) => g.expressionIds))).size, 'extension/data/travel-extension.json', `${[...new Set(sceneExt.flatMap((s) => s.groups.flatMap((g) => g.expressionIds)))].filter((id) => playable.has(id)).length} with playable audio`],
  ['dialogue', dialogues.length, 'extension/data/dialogue-extension.json', `${dialogues.reduce((n, d) => n + d.turns.length, 0)} turns, ${staff.size} staff-only answers`],
  ['culture-topic', topics.length, 'kit/data/culture.json', ''],
  ['culture-article', articles.length, 'extension/data/culture-extension.json', ''],
  ['source', sources.length, 'extension/data/sources.json', ''],
  ['song', 1, 'kit/data/music.json + public/media/song', music.title],
  ['song-study-line', music.lines.length, 'kit/data/music.json', ''],
  ['song-occurrence', occ.length, 'public/media/song/mapping.json', 'timed lines'],
  ['song-token', songTokens.length, 'public/media/song/mapping.json', `words in ${songMap?.verses.length ?? 0} verses, ${songTokens.filter((x) => x.entry).length} linked to the dictionary`],
  ['ux-relation', relations.length, 'src/meihuaUX/relations.json', Object.entries(relTypes).map(([k, n]) => `${k} ${n}`).join(', ')],
  ['context-gloss', Object.keys(gloss).length, 'src/meihuaUX/gloss.json', Object.keys(gloss).join(' ')],
  ['documentary-image', uxMedia.length, 'src/meihuaUX/media.json', `${localPhotos.length} saved locally`],
  ['approved-illustration', approvedArt.length, 'art/approved.csv', `${art.length} planned`],
  ['audio-item', manifestItems.length, 'src/data/audio-manifest.json', Object.entries(manifestItems.reduce((o, i) => ({ ...o, [i.status]: (o[i.status] ?? 0) + 1 }), {})).map(([k, n]) => `${k} ${n}`).join(', ')],
  ['audio-file', mp3.length, 'public/audio', `${withFile.length} listed in the manifest`],
  ['stroke-glyph', writing.glyphs.length, 'kit/data/writing.json', `writingEnabled=${nav.flags.writingEnabled}`],
  ['ui-string', Object.keys(ui).length, 'kit + extension ui', ''],
].map(([entity, count, source, notes]) => ({ entity, count, source, notes }));

const entityRows = entries.map((e) => ({
  id: e.id, type: { C: 'character', W: 'word', E: 'expression' }[e.id[0]], zh: e.text['zh-CN'], pt: e.text['pt-BR'], en: e.text.en, topic: e.topic,
  audio: playable.has(e.id) ? 'yes' : 'no', hidden: hidden(e) ? (e.personalExample ? 'personal' : staff.has(e.id) ? 'dialogue-only' : 'never-auto') : '', used_in: (uses.get(e.id) ?? []).slice(0, 12).join('; '), uses: (uses.get(e.id) ?? []).length,
}));
const by = (k) => issues.reduce((o, i) => ({ ...o, [i[k]]: (o[i[k]] ?? 0) + 1 }), {});
const audit = {
  generated: new Date().toISOString(),
  version: content('version'),
  counts: Object.fromEntries(inventory.map((r) => [r.entity, r.count])),
  audio: { items: manifestItems.length, generated: manifestItems.filter((i) => i.status === 'generated').length, held: manifestItems.filter((i) => i.status === 'review-hold').length, files: mp3.length, entriesWithAudio: entries.filter((e) => playable.has(e.id)).length, entriesWithoutAudio: entries.filter((e) => !playable.has(e.id)).map((e) => e.id) },
  images: { documentary: uxMedia.length, documentaryLocal: localPhotos.length, illustrationsApproved: approvedArt.length },
  connection: { entriesInAContext: entries.filter((e) => uses.has(e.id)).length, entriesOnlySharingCharacters: entries.filter((e) => !uses.has(e.id) && shared(e)).length, isolated: isolated.map((e) => e.id) },
  issuesBySeverity: by('severity'),
  issuesByKind: by('kind'),
};
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'inventory.csv'), csv(inventory, ['entity', 'count', 'source', 'notes']));
writeFileSync(join(outDir, 'entities.csv'), csv(entityRows, ['id', 'type', 'zh', 'pt', 'en', 'topic', 'audio', 'hidden', 'uses', 'used_in']));
writeFileSync(join(outDir, 'issues.csv'), csv(issues, ['severity', 'kind', 'ref', 'detail']));
writeFileSync(join(outDir, 'audit.json'), JSON.stringify(audit, null, 1));
for (const r of inventory) console.log(`${String(r.count).padStart(5)}  ${r.entity}${r.notes ? `  (${r.notes.slice(0, 150)})` : ''}`);
console.log('\nIssues by severity', by('severity'), '\nby kind', by('kind'));
process.exit(issues.some((i) => i.severity === 'error') ? 1 : 0);
