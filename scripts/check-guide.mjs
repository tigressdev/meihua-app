// Checks the journey guide against the content the app ships: the eleven cities, their artwork and sights, the moods'
// drawings, how places depend on each other, and that the file is still the delivered one, byte by byte.
// Usage: node scripts/check-guide.mjs     (run "npm run content" first; it runs by itself before every build)
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appModules, root } from './lib/app-modules.mjs';

const FILE = 'src/journeyGuide/data/guide.json';
/** Revision 4.0 as delivered. A new edition of the guide comes with a new number and a new hash here. */
const DELIVERED = { revision: '4.0', sha256: '0d0307ea27fa149b45641010f3fd81d55978ca432ed8b0a79f8d63f685dbff29', cities: 11, places: 61 };

const bytes = readFileSync(join(root, FILE));
const guide = JSON.parse(bytes.toString('utf8'));
const content = (name) => JSON.parse(readFileSync(join(root, 'public/content', `${name}.json`), 'utf8'));
const cities = new Map(content('core').journey.map((s) => [s.city, { art: s.art, highlights: (content('journey-extension').find((x) => x.cityId === s.city)?.highlights ?? []).map((h) => h.id) }]));

const { load, close } = await appModules();
let problems;
try {
  const { guideProblems } = await load('/src/journeyGuide/core/guide.ts');
  const { GUIDE_DRAWINGS } = await load('/src/journeyGuide/ui/moodIcon.ts');
  problems = guideProblems(guide, { cities, icons: GUIDE_DRAWINGS });
} finally {
  await close();
}
const places = guide.cities.flatMap((c) => c.places);
if (guide.revision !== DELIVERED.revision || createHash('sha256').update(bytes).digest('hex') !== DELIVERED.sha256) problems.push(`${FILE}: not the delivered revision ${DELIVERED.revision}. If it is a new edition, update DELIVERED in scripts/check-guide.mjs`);
if (guide.cities.length !== DELIVERED.cities || places.length !== DELIVERED.places) problems.push(`${FILE}: ${guide.cities.length} cities and ${places.length} places, expected ${DELIVERED.cities} and ${DELIVERED.places}`);

// The photographs of the places: each one registered, on disk, and saying what it shows.
const photos = JSON.parse(readFileSync(join(root, 'src/journeyGuide/data/photos.json'), 'utf8'));
const registered = new Map(JSON.parse(readFileSync(join(root, 'src/data/media-manifest.json'), 'utf8')).map((m) => [m.id, m]));
const extra = JSON.parse(readFileSync(join(root, 'src/data/media-extra.json'), 'utf8'));
const placeIds = new Set(places.map((p) => p.id));
for (const [id, link] of Object.entries(photos)) {
  const m = registered.get(link.media);
  if (!placeIds.has(id)) problems.push(`photos.json: ${id} is not a place of the guide`);
  if (m?.status !== 'local' || m.kind !== 'photograph') problems.push(`photos.json: ${id} asks for ${link.media}, which is not a photograph in the app`);
  if (!['subject', 'context'].includes(link.use)) problems.push(`photos.json: ${id} has an unknown use "${link.use}"`);
  if (link.use === 'context' && !link.note) problems.push(`photos.json: ${id} shows the surroundings and has to say so in "note"`);
}
for (const m of extra) if (!Object.values(photos).some((l) => l.media === m.id)) problems.push(`media-extra.json: no place uses ${m.id}`);
// The landscapes are a layer of their own: they never stand in for a photograph of the place, and say what they do not show.
const scenes = JSON.parse(readFileSync(join(root, 'src/journeyGuide/data/scenic.json'), 'utf8'));
const landscapes = JSON.parse(readFileSync(join(root, 'src/data/media-scenic.json'), 'utf8'));
for (const [id, link] of Object.entries(scenes)) {
  const m = landscapes.find((x) => x.id === link.media);
  if (!placeIds.has(id) || m?.entityIds[0] !== `poi:${id}`) problems.push(`scenic.json: ${link.media} was not chosen for ${id}`);
  if (m?.role !== 'scenic' || m.status !== 'local' || registered.has(link.media)) problems.push(`scenic.json: ${link.media} is not a landscape in the app`);
  if (link.fold && !(link.gate && photos[id])) problems.push(`scenic.json: ${id} folds a photograph that it does not have`);
  if (!['pt-BR', 'en', 'ru'].every((l) => link.note?.[l])) problems.push(`scenic.json: ${id} has to say in three languages what the landscape does not show`);
}
for (const m of landscapes) if (!Object.values(scenes).some((l) => l.media === m.id)) problems.push(`media-scenic.json: no place uses ${m.id}`);
for (const c of guide.cities) {
  const gate = c.places.map((p) => (scenes[p.id]?.gate ? scenes[p.id].media : photos[p.id]?.use === 'subject' ? photos[p.id].media : null));
  gate.forEach((m, i) => m && m === gate[i - 1] && problems.push(`photos.json: ${m} would show twice in a row in ${c.cityId}`));
}

if (problems.length) {
  console.error(`Journey guide: ${problems.length} problem(s)\n${problems.map((p) => `  ${p}`).join('\n')}`);
  process.exit(1);
}
console.log(`Journey guide ${guide.revision}: ${guide.cities.length} cities, ${places.length} places, ${guide.moods.length} moods, ${Object.keys(photos).length} with a photograph, ${Object.keys(scenes).length} with a landscape; every reference is in the content.`);
