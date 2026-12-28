// What each offline pack holds, worked out from the content itself (no hand-kept lists of files).
// Pure functions: scripts/build-pwa.mjs feeds them the build, src/offline/offline.test.ts checks them.
import { createHash } from 'node:crypto';

/** Content files the app reads. Stroke data is left out while writing practice is switched off. */
export const APP_CONTENT = [
  'core.json', 'dictionary.json', 'audio-index.json', 'radicals.json', 'graph.json', 'notes.json', 'variants.json',
  'scenes.json', 'travel-extension.json', 'dialogue-extension.json', 'situations.json', 'scene-signs.json', 'journey-extension.json', 'culture.json', 'culture-extension.json', 'periods.json',
  'sources.json', 'media.json', 'media-local.json', 'music.json', 'song-index.json', 'tones.json', 'syllables.json', 'phonetics.json',
];
/** The song's timing and text layers: small, and needed when the reader opens her own recording offline. */
export const SONG_SYNC = ['manifest.json', 'words.lrc', 'kit.lrc', 'pinyin.json', 'mapping.json'];
export const RECORDING = '/media/song/song.mp3';

export const PACK_IDS = ['essential', 'dictionary', 'audio', 'travel', 'journey', 'culture', 'music', 'all'];

const ENTRY = /^[CWE]\d{4}$/;
/** Every entry id mentioned anywhere inside a piece of content. */
export function refsIn(value, out = new Set()) {
  if (typeof value === 'string') {
    if (ENTRY.test(value)) out.add(value);
  } else if (Array.isArray(value)) for (const v of value) refsIn(v, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) refsIn(v, out);
  return out;
}
const idsIn = (value, wanted, out = new Set()) => {
  if (typeof value === 'string') {
    if (wanted.has(value)) out.add(value);
  } else if (Array.isArray(value)) for (const v of value) idsIn(v, wanted, out);
  else if (value && typeof value === 'object') for (const v of Object.values(value)) idsIn(v, wanted, out);
  return out;
};

const digest = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
const kindOf = (url) => (url.endsWith('.mp3') ? 'audio' : /\.(webp|png|avif|jpg)$/.test(url) ? 'images' : 'other');

/**
 * @param {Map<string, {bytes: number, hash: string}>} files every file of the build, by address
 * @param {Record<string, any>} content parsed content files, by name without .json, plus `song` (pinyin.json),
 *   `relations`, `guide` (the journey guide), `placePhotos` and `placeScenes` (its photographs and landscapes, by place), `placeWords` (the words suggested for each place) and `bodies` (long articles by address: "articles/<id>.<hash>.json")
 * @param {string[]} appFiles addresses of the app itself
 */
export function buildPacks({ files, content, appFiles, contentVersion, createdAt }) {
  const { 'audio-index': clips, core } = content;
  const clipUrls = new Map();
  for (const [id, folder, , refs] of clips.clips) {
    const url = `/${clips.folders[folder].replace(/^public\//, '')}${id}.mp3`;
    for (const r of refs) clipUrls.set(r, [...(clipUrls.get(r) ?? []), url]);
  }
  const audioOf = (...values) => [...refsIn(values)].flatMap((r) => clipUrls.get(r) ?? []);
  const allClips = clips.clips.map(([id, folder]) => `/${clips.folders[folder].replace(/^public\//, '')}${id}.mp3`);
  // Dialogue turns with a voice of their own are listed by turn, not by phrase.
  const turnClips = [...clipUrls].filter(([ref]) => !ENTRY.test(ref) && !/^(?:[RS]|poi:)/.test(ref)).flatMap(([, urls]) => urls);

  const media = new Map(content['media-local'].map((m) => [m.id, [m.thumbnailSrc, m.cardSrc, m.readingSrc]]));
  const photosOf = (...values) => [...idsIn(values, new Set(media.keys()))].flatMap((id) => media.get(id));
  const art = new Map(core.art.filter((a) => a.approved).map((a) => [a.id, `/${a.path.replace(/^public\//, '')}`]));
  const artOf = (...values) => [...idsIn(values, new Set(art.keys()))].map((id) => art.get(id));

  const situations = content.situations ?? [];
  const travel = [content.scenes, content['travel-extension'], content['dialogue-extension'], situations];
  const journey = [core.journey, content['journey-extension']];
  const bodies = content.bodies ?? {};
  /** An article with the rest of its text, when it has one. */
  const whole = (a) => [a, a.bodySrc ? bodies[a.bodySrc] : null];
  const bodyFiles = (list) => list.flatMap((a) => (a.bodySrc ? [`/content/${a.bodySrc}`] : []));
  const culture = [content.culture, content['culture-extension'].map(whole)];
  const song = [content.music, content.song?.tokenEntries ?? {}];
  const relations = content.relations ?? [];
  /** Pictures a landmark is linked to in the approved relations. */
  const pictured = (id) => relations.filter(([a, r]) => a === id && r === 'illustratedBy').map(([, , b]) => b);

  /** The recording of the name of each place: the dictionary word that is exactly it, or a clip of its own. */
  const wordIds = new Map(content.dictionary.words.map((e) => [e.text['zh-CN'], e.id]));
  const placeClips = (list = []) => list.flatMap((g) => g.places).flatMap((p) => clipUrls.get(wordIds.get(p.name['zh-CN']) ?? `poi:${p.id}`) ?? []);
  const guide = content.guide?.cities;
  /** The words suggested for each place. The page they open on plays every one of them. */
  const placeWords = Object.values(content.placeWords ?? {});
  /** Photographs of the places of these cities. */
  const placePhotos = (list = []) => list.flatMap((g) => g.places).flatMap((p) => [content.placePhotos?.[p.id]?.media ?? [], content.placeScenes?.[p.id]?.media ?? []].flat());

  const lists = {
    dictionary: [...art.values()],
    audio: allClips,
    travel: [...audioOf(travel, core.journey.map((j) => j.city)), ...turnClips, ...artOf(travel)],
    journey: [...audioOf(journey, placeWords), ...placeClips(guide), ...photosOf(journey, placePhotos(guide), journey.flat().flatMap((c) => (c.highlights ?? []).map((h) => pictured(h.id)))), ...artOf(journey)],
    culture: [...audioOf(culture), ...photosOf(culture), ...artOf(culture), ...bodyFiles(content['culture-extension'])],
    music: [...audioOf(song), ...SONG_SYNC.map((f) => `/media/song/${f}`), RECORDING],
  };
  lists.all = [...Object.values(lists).flat(), ...[...media.values()].flat(), ...[...files.keys()].filter((u) => u.startsWith('/licenses/'))];

  const cities = core.journey.map((stop) => {
    const ext = content['journey-extension'].find((c) => c.cityId === stop.city);
    const articles = content['culture-extension'].filter((a) => (a.cityIds ?? []).includes(stop.city));
    const scenes = content['travel-extension'].filter((s) => (ext?.sceneIds ?? []).includes(s.sceneId));
    const texts = articles.map(whole);
    const shown = [ext, ext?.highlights?.map((h) => pictured(h.id)), texts];
    return [`city-${stop.city}`, [...audioOf(stop, ext, scenes, situations.filter((s) => s.cityIds.includes(stop.city) || (ext?.sceneIds ?? []).includes(s.sceneId)), texts, placeWords.filter((p) => p.cityId === stop.city)), ...placeClips(guide?.filter((g) => g.cityId === stop.city)), ...photosOf(shown, placePhotos(guide?.filter((g) => g.cityId === stop.city))), ...artOf(stop, ext), ...bodyFiles(articles)]];
  });

  const table = [...files].map(([url, f]) => [url, f.bytes, f.hash]);
  const index = new Map(table.map(([url], i) => [url, i]));
  const inApp = new Set(appFiles);
  const pack = (packageId, kind, urls) => {
    // Files of the app are always there; a file this build does not ship (the recording, in public builds) is left out.
    const list = [...new Set(urls)].filter((u) => index.has(u) && (packageId === 'essential' || !inApp.has(u))).sort();
    const checksum = digest(list.map((u) => `${u} ${files.get(u).hash}`).join('\n'));
    const counts = { audio: 0, images: 0, other: 0 };
    for (const u of list) counts[kindOf(u)]++;
    return {
      packageId,
      kind,
      version: checksum.slice(0, 12),
      contentVersion,
      createdAt,
      files: list.map((u) => index.get(u)),
      totalBytes: list.reduce((n, u) => n + files.get(u).bytes, 0),
      dependencies: packageId === 'essential' ? [] : ['essential'],
      checksum,
      counts,
    };
  };
  const packs = [pack('essential', 'app', appFiles), ...Object.entries(lists).map(([id, urls]) => pack(id, id === 'all' ? 'all' : 'section', urls)), ...cities.map(([id, urls]) => pack(id, 'city', urls))];
  // Only files some pack needs go into the table.
  const used = [...new Set(packs.flatMap((p) => p.files))].sort((a, b) => a - b);
  const renumber = new Map(used.map((old, i) => [old, i]));
  return { format: 1, contentVersion, createdAt, files: used.map((i) => table[i]), packs: packs.map((p) => ({ ...p, files: p.files.map((i) => renumber.get(i)) })) };
}
