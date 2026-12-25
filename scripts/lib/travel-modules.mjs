// Study situations of the travel mode: complements of an editorial pack, kept as supplied in
// editorial/complements/<packId>/ (viagem.json, ocorrencias.json, sinais.json, audio-plan.json, index.json with their SHA-256).
// Pure checks and one adapter; scripts/sync-content.mjs writes the result to public/content/situations.json.
// Prices, times and rules inside the phrases are examples for listening practice, never facts of the app.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const LOCALES = ['pt-BR', 'en', 'zh-CN'];
const isText = (t) => !!t && LOCALES.every((l) => typeof t[l] === 'string' && t[l].trim());
const repeated = (list) => list.filter((x, i) => list.indexOf(x) !== i);

/** Reads every complement; a file that differs from its recorded hash stops the build. */
export function readComplements(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
    .map((name) => {
      const file = (f) => readFileSync(join(dir, name, f));
      const index = JSON.parse(file('index.json'));
      if (index.packId !== name) throw new Error(`Complement ${name}: index.json names ${index.packId}`);
      const load = (f) => {
        const bytes = file(f);
        if (createHash('sha256').update(bytes).digest('hex') !== index.files?.[f]) throw new Error(`Complement ${name}: ${f} differs from its recorded SHA-256`);
        return JSON.parse(bytes);
      };
      return { packId: name, modules: load('viagem.json'), links: load('ocorrencias.json'), signs: load('sinais.json'), audioPlan: load('audio-plan.json') };
    });
}

/**
 * What is wrong with one complement, in words. `base` has the merged dictionary (Map id → entry), the scene and city
 * ids, the signs and phrases of each scene (Map id → { signs, phrases }), the phrases the scenes already show, and the pack the complement belongs to (its own new entries).
 */
export function problemsOf({ packId, modules, links, signs }, { entries, sceneIds, cityIds, shown, pack, scenes }) {
  const bad = [];
  const say = (where, what) => bad.push(`${packId} ${where}: ${what}`);
  const known = (where, ids, kind) => {
    for (const id of ids) if (!new RegExp(`^${kind}\\d{4}$`).test(id) || !entries.has(id)) say(where, `unknown entry ${id}`);
  };
  if (!pack) say('pack', 'is not installed');
  for (const id of repeated(modules.map((m) => m.id))) say(id, 'repeated module');
  const travellers = new Set();
  const replies = new Set();
  for (const m of modules) {
    if (!isText(m.title)) say(m.id, 'title is not complete in the three languages');
    if (!sceneIds.has(m.sceneId)) say(m.id, `unknown scene ${m.sceneId}`);
    if (!m.cityIds.length || repeated(m.cityIds).length) say(m.id, 'cities missing or repeated');
    for (const c of m.cityIds) if (!cityIds.has(c)) say(m.id, `unknown city ${c}`);
    if (m.entryIds.length !== 4 || repeated(m.entryIds).length) say(m.id, 'must have four different terms');
    known(m.id, m.entryIds, 'W');
    if (m.exchanges.length !== 2) say(m.id, 'must have two exchanges');
    known(m.id, m.exchanges.flatMap((x) => [x.traveller, x.reply]), 'E');
    const own = m.exchanges.map((x) => x.traveller);
    const listed = m.groups.flatMap((g) => g.expressionIds);
    if (listed.join() !== own.join()) say(m.id, 'its groups must list the traveller phrases and nothing else');
    for (const g of m.groups) if (!isText(g.title)) say(m.id, `group ${g.id} has no complete title`);
    for (const x of m.exchanges) {
      if (travellers.has(x.traveller)) say(m.id, `${x.traveller} is asked twice`);
      if (replies.has(x.reply)) say(m.id, `${x.reply} answers twice`);
      travellers.add(x.traveller);
      replies.add(x.reply);
    }
  }
  for (const id of replies) {
    if (travellers.has(id)) say(id, 'is both a reply and a traveller phrase');
    if (shown.has(id)) say(id, 'is a reply and already a phrase of a scene');
  }
  const byId = new Map(modules.map((m) => [m.id, m]));
  for (const id of repeated(links.map((l) => `${l.term}>${l.example}@${l.module}`))) say(id, 'repeated link');
  for (const l of links) {
    const m = byId.get(l.module);
    const where = `${l.term}>${l.example}`;
    if (!m) say(where, `unknown module ${l.module}`);
    else {
      if (!m.entryIds.includes(l.term)) say(where, `term is not in ${l.module}`);
      if (!m.exchanges.some((x) => x[l.role] === l.example)) say(where, `is not a ${l.role} phrase of ${l.module}`);
    }
    const [term, phrase] = [l.term, l.example].map((id) => entries.get(id)?.text['zh-CN']);
    if (!term || !phrase || !phrase.includes(term)) say(where, 'the phrase does not contain the term');
  }
  // Every sign of every scene once, each with phrases its scene really offers to the traveller.
  const place = (x) => `${x.sceneId} ${x.signId}`;
  for (const id of repeated(signs.map(place))) say(id, 'repeated sign');
  const listed = new Set(signs.map(place));
  for (const [sceneId, s] of scenes) for (const signId of s.signs) if (!listed.has(place({ sceneId, signId }))) say(place({ sceneId, signId }), 'sign without an entry in sinais.json');
  for (const x of signs) {
    const s = scenes.get(x.sceneId);
    if (!s?.signs.includes(x.signId)) { say(place(x), 'is not a sign of the scene'); continue; }
    if (x.fallback !== 'all') say(place(x), `unknown fallback ${x.fallback}`);
    if (repeated(x.priorityIds).length) say(place(x), 'repeated phrase');
    const own = new Set([...s.phrases, ...modules.filter((m) => m.sceneId === x.sceneId).flatMap((m) => m.exchanges.map((y) => y.traveller))]);
    for (const id of x.priorityIds) {
      const e = entries.get(id);
      if (!own.has(id) || !e) say(place(x), `${id} is not a phrase of the scene`);
      else if (replies.has(id) || e.speaker === 'staff' || e.neverAutoShow || e.personalExample) say(place(x), `${id} is not for the traveller to show`);
    }
    for (const id of x.literalIds) if (!x.priorityIds.includes(id) || !entries.get(id)?.text['zh-CN'].includes(entries.get(x.signId)?.text['zh-CN'])) say(place(x), `${id} is not a literal link`);
  }
  // Nothing of the pack may be left without a place.
  if (pack) {
    const used = new Set(modules.flatMap((m) => m.entryIds));
    for (const e of pack.words ?? []) if (!used.has(e.id)) say(e.id, 'new term without a situation');
    for (const e of pack.expressions ?? []) if (!travellers.has(e.id) && !replies.has(e.id)) say(e.id, 'new phrase without a situation');
  }
  return bad;
}

/** What each sign suggests, for the app. A sign with no phrases leaves all of them in view. */
export const signsOf = (complements) => complements.flatMap(({ signs }) => signs.map((x) => ({ sceneId: x.sceneId, signId: x.signId, phrases: x.priorityIds, literal: x.literalIds })));

/** The shape the app reads: each situation with its literal links (term → phrase) beside its context (entryIds). */
export const situationsOf = (complements) =>
  complements.flatMap(({ modules, links }) =>
    modules.map(({ id, sceneId, cityIds, title, entryIds, groups, exchanges }) => ({
      id,
      sceneId,
      cityIds,
      title,
      entryIds,
      groups,
      exchanges,
      links: links.filter((l) => l.module === id).map(({ term, example, role }) => ({ term, phrase: example, role })),
    })),
  );
