import { glyphsOf, isAutoHidden } from '../../content/store';
import type { Entry } from '../../content/schemas';
import type { Knowledge } from '../../knowledge/registry';
import { MAX_WRONG, MIN_WRONG, poolFor, wrongEntries } from '../distractors';
import { soundsAlike, tooClose } from '../meaning';
import { rng, shuffle, type Next } from '../rng';
import type { ExerciseType, Skill } from '../types';
import { keyOf, parseKey, type Choice, type Made, type PracticeContext, type Question } from './question';

export * from './question';

export const SKILL_OF: Record<ExerciseType, Skill> = {
  recognition: 'visualRecognition',
  reverse: 'meaningRecognition',
  listening: 'listeningRecognition',
  tones: 'toneRecognition',
  reading: 'readingRecognition',
  commonCharacter: 'characterComposition',
  assembly: 'characterComposition',
  radical: 'characterComposition',
  signs: 'contextualUsage',
  song: 'contextualUsage',
};

interface Job {
  x: PracticeContext;
  k: Knowledge;
  e: Entry;
  next: Next;
  variant?: string;
}
type Body = Omit<Question, 'key' | 'type' | 'skill' | 'entityId'> & { variant?: string };
type Maker = (j: Job) => Body | Exclude<Made, Question>;

/** Right answer among the wrong ones, in an order drawn from the seed. */
function among(right: Choice, wrong: Choice[], next: Next): Pick<Question, 'choices' | 'answer'> {
  return { choices: shuffle([right, ...wrong], next), answer: [right.id] };
}
const zhChoice = (e: Entry): Choice => ({ id: e.id, entry: e.id, zh: e.text['zh-CN'] });
const textChoice = (e: Entry): Choice => ({ id: e.id, entry: e.id, text: e.text });
const inContext = (e: Entry) => 'contextCheck' in e && e.contextCheck === true;

/* ---- 13.1 / 13.2 / 13.3 / reading ---- */
const recognition: Maker = ({ k, e, next }) => {
  const wrong = wrongEntries(e, poolFor(k, e.id), next);
  if (wrong.length < MIN_WRONG) return 'few-alternatives';
  return { prompt: { show: 'hanzi' }, ...among(textChoice(e), wrong.map(textChoice), next), hint: 'reading' };
};
const reverse: Maker = ({ k, e, next }) => {
  const wrong = wrongEntries(e, poolFor(k, e.id), next);
  if (wrong.length < MIN_WRONG) return 'few-alternatives';
  return { prompt: { show: 'meaning' }, ...among(zhChoice(e), wrong.map(zhChoice), next), hint: 'reading' };
};
const listening: Maker = ({ x, k, e, next }) => {
  if (inContext(e)) return 'reading-in-context';
  if (!x.canHear(e.id)) return 'no-clip';
  const wrong = wrongEntries(e, poolFor(k, e.id), next, (o) => soundsAlike(o, e));
  if (wrong.length < MIN_WRONG) return 'few-alternatives';
  return { prompt: { show: 'sound' }, ...among(zhChoice(e), wrong.map(zhChoice), next), hint: 'meaning' };
};
/** Her own respelling, in Portuguese or English. The internal romanisation is never an answer nor a hint. */
const reading: Maker = ({ x, k, e, next }) => {
  if (e.id[0] === 'E') return 'other-kind';
  if (inContext(e)) return 'reading-in-context';
  const n = glyphsOf(e).length;
  const taken = [e];
  const wrong = wrongEntries(
    e,
    poolFor(k, e.id).filter((o) => glyphsOf(o).length === n && !inContext(o)),
    next,
    (o) => taken.some((t) => soundsAlike(t, o)),
    MAX_WRONG,
    (o) => taken.push(o),
  );
  if (wrong.length < MIN_WRONG) return 'few-alternatives';
  const c = (o: Entry): Choice => ({ id: o.id, entry: o.id, guide: o.guide });
  return { prompt: { show: 'hanzi' }, ...among(c(e), wrong.map(c), next), hint: x.canHear(e.id) ? 'sound' : 'meaning' };
};

/* ---- 13.4 / 13.5 / 13.6: how things are written ---- */
const commonCharacter: Maker = ({ k, e, next }) => {
  if (e.id[0] !== 'C') return 'other-kind';
  const glyph = e.text['zh-CN'];
  const usable = k.getRelatedWords(e.id).filter((w) => w.id[0] === 'W' && glyphsOf(w).length >= 2 && glyphsOf(w).length <= 4);
  // Three words with nothing in common but this character: one answer, checked rather than assumed.
  const order = shuffle(usable.slice(0, 9), next);
  for (let a = 0; a < order.length; a++)
    for (let b = a + 1; b < order.length; b++)
      for (let d = b + 1; d < order.length; d++) {
        const three = [order[a]!, order[b]!, order[d]!];
        const sets = three.map((w) => new Set(glyphsOf(w)));
        const common = [...sets[0]!].filter((g) => sets[1]!.has(g) && sets[2]!.has(g));
        if (common.length !== 1 || common[0] !== glyph) continue;
        const others = shuffle([...new Set(three.flatMap(glyphsOf))].filter((g) => g !== glyph), next).slice(0, MAX_WRONG);
        if (others.length < MIN_WRONG) continue;
        const c = (g: string): Choice => ({ id: g, zh: g });
        return { prompt: { show: 'words', entries: three.map((w) => w.id) }, ...among(c(glyph), others.map(c), next), hint: 'meanings' };
      }
  return 'few-words';
};

export const MAX_TILES = 8;
const INNER = /[，、；：](?!$)|[。？！](?!$)/u;
const assembly: Maker = ({ k, e, next }) => {
  const zh = e.text['zh-CN'];
  const glyphs = [...zh].filter((g) => /[\u3400-\u9fff]/u.test(g));
  if (e.id[0] === 'C' || new Set(glyphs).size < 2) return 'one-tile';
  if (glyphs.length > MAX_TILES) return 'too-long';
  if (INNER.test(zh)) return 'inner-marks';
  const sorted = [...glyphs].sort().join('');
  const twin = [...k.c.words, ...k.c.expressions].some((o) => o.id !== e.id && o.text['zh-CN'].length === zh.length && glyphsKey(o) === sorted && tooClose(o, e));
  if (twin) return 'same-characters';
  const right = glyphs.join('');
  let tiles = shuffle(glyphs, next);
  for (let i = 0; i < 8 && tiles.join('') === right; i++) tiles = shuffle(glyphs, next);
  if (tiles.join('') === right) tiles = [...glyphs].reverse();
  return { prompt: { show: 'meaning' }, choices: tiles.map((g, i) => ({ id: String(i), zh: g })), answer: glyphs, hint: 'first' };
};
const glyphsKey = (e: Entry) => [...e.text['zh-CN']].filter((g) => /[\u3400-\u9fff]/u.test(g)).sort().join('');

const radical: Maker = ({ k, e, next }) => {
  if (e.id[0] !== 'C' || !('radical' in e)) return 'other-kind';
  if (!k.has('KNOWLEDGE')) return 'not-loaded';
  const right = k.c.radicals.get(e.radical);
  if (!right) return 'few-alternatives';
  const zh = e.text['zh-CN'];
  if (right.text['zh-CN'] === zh || right.forms.includes(zh)) return 'is-radical';
  // Not a part that the content says is visible in the character, even when it is not the one indexed.
  const visible = new Set(k.getRelations(e.id, 'containsComponent').flatMap((x) => k.getRelations(x.target, 'formOf')).map((x) => x.target));
  const used = [...k.c.lessonsByRadical.keys()].filter((id) => id !== right.id && !visible.has(id)).sort();
  const wrong = shuffle(used, next).slice(0, MAX_WRONG).map((id) => k.c.radicals.get(id)!);
  if (wrong.length < MIN_WRONG) return 'few-alternatives';
  const c = (r: typeof right): Choice => ({ id: r.id, zh: [r.text['zh-CN'], ...r.forms.slice(0, 2)].join(' '), text: r.text });
  return { prompt: { show: 'hanzi' }, ...among(c(right), wrong.map(c), next), hint: 'meanings' };
};

/* ---- 13.7: signs and situations ---- */
const signs: Maker = ({ k, e, next, variant }) => {
  if (e.id[0] === 'E') {
    if (!k.has('TRAVEL')) return 'not-loaded';
    const places = [...k.c.sceneExt.values()].flatMap((s) => s.groups.filter((g) => g.expressionIds.includes(e.id)).map((g) => ({ s, g })));
    if (!places.length) return 'no-situation';
    const { s, g } = places.find((p) => p.g.id === variant) ?? places[Math.floor(next() * places.length)]!;
    const scene = k.c.scenes.find((x) => x.id === s.sceneId)!;
    // Only phrases that belong to one scene, and to neither this one nor a neighbour, are certainly out of place.
    const uses = new Map<string, Set<string>>();
    for (const o of k.c.sceneExt.values()) for (const id of [...o.entryIds, ...o.groups.flatMap((x) => x.expressionIds)]) (uses.get(id) ?? uses.set(id, new Set()).get(id)!).add(o.sceneId);
    const close = new Set([s.sceneId, ...s.relatedSceneIds, ...[...k.c.sceneExt.values()].filter((o) => o.relatedSceneIds.includes(s.sceneId)).map((o) => o.sceneId)]);
    const pool = poolFor(k, e.id).filter((o) => {
      const where = uses.get(o.id);
      return where?.size === 1 && ![...where].some((w) => close.has(w)) && o.topic !== 'help' && o.topic !== 'social' && glyphsOf(o).length > 3;
    });
    const wrong = wrongEntries(e, pool, next);
    if (wrong.length < MIN_WRONG) return 'few-alternatives';
    return { variant: g.id, prompt: { show: 'situation', scene: scene.title, group: g.title, path: `/travel/${s.sceneId}` }, ...among(zhChoice(e), wrong.map(zhChoice), next), hint: 'meaning' };
  }
  // A documentary picture that the approved relations tie to exactly this name.
  if (!k.has('JOURNEY')) return 'not-loaded';
  const sight = k.getRelations(e.id, 'describedBy').map((x) => x.target).find((id) => k.getRelations(id, 'illustratedBy').some((m) => k.c.localMedia.has(m.target.slice(6))));
  if (!sight) return 'no-situation';
  const media = k.getRelations(sight, 'illustratedBy').map((m) => m.target.slice(6)).find((id) => k.c.localMedia.has(id))!;
  const named = [...new Set([...k.c.cityExt.values()].flatMap((x) => x.highlights.map((h) => `landmark:${h.id}`)))].filter((id) => id !== sight);
  const pool = named.flatMap((id) => k.getIncomingRelations(id, 'describedBy').map((x) => k.c.entries.get(x.source)!)).filter((o) => o && !isAutoHidden(o));
  const mine = new Set(k.getRelations(sight, 'locatedIn').map((x) => x.target));
  const wrong = shuffle(pool, next).filter((o, i, all) => o.id !== e.id && !mine.has(o.id) && !tooClose(o, e) && all.findIndex((p) => tooClose(p, o)) === i).slice(0, MAX_WRONG);
  if (wrong.length < MIN_WRONG) return 'few-alternatives';
  return { variant: 'picture', prompt: { show: 'picture', media, path: k.getNode(sight)!.path! }, ...among(zhChoice(e), wrong.map(zhChoice), next), hint: 'meaning' };
};

/* ---- 13.8: the song, from its own word map ---- */
const song: Maker = ({ k, e, next, variant }) => {
  if (!k.has('MUSIC')) return 'not-loaded';
  const all = k.c.songVerses.flatMap((v) => v.tokens.map((t) => ({ v, t })));
  const mine = all.filter((x) => x.t.entry === e.id);
  if (!mine.length) return 'not-sung';
  const paired = (old: string) => {
    const now = [...e.text['zh-CN']];
    return [...old].length === now.length && [...old].every((g, i) => g === now[i] || k.c.variants.some((v) => v.traditional === g && v.simple === now[i]));
  };
  const [tokenId, how] = (variant ?? '').split('.');
  const pick = mine.find((x) => x.t.id === tokenId) ?? mine[Math.floor(next() * mine.length)]!;
  const gap = how ? how === 'gap' : next() < 0.5;
  const place = { variant: `${pick.t.id}.${gap ? 'gap' : 'word'}`, prompt: { show: 'verse', verse: pick.v.id, token: pick.t.id, gap } as const };
  if (gap) {
    // Complete the line: other sung words of the same length, none of which is in this verse.
    const here = new Set(pick.v.tokens.map((t) => t.zh));
    const len = [...pick.t.zh].length;
    const word = (t: { entry: string | null }) => k.c.entries.get(t.entry!)!;
    const wrong = shuffle([...new Map(all.filter((x) => x.t.entry && !here.has(x.t.zh) && [...x.t.zh].length === len).map((x) => [x.t.zh, x.t])).values()], next)
      .filter((t, i, list) => !tooClose(word(t), e) && !list.slice(0, i).some((o) => tooClose(word(o), word(t))))
      .slice(0, MAX_WRONG);
    if (wrong.length < MIN_WRONG) return 'few-alternatives';
    const c = (t: { id: string; zh: string; entry: string | null }): Choice => ({ id: t.zh, zh: t.zh, ...(t.entry ? { entry: t.entry } : {}) });
    return { ...place, ...among(c(pick.t), wrong.map(c), next), hint: 'meaning' };
  }
  if (!paired(pick.t.zh)) return 'old-form';
  const pool = [...new Set(all.map((x) => x.t.entry))].filter((id): id is string => !!id).map((id) => k.c.entries.get(id)!).filter((o) => !isAutoHidden(o));
  const wrong = wrongEntries(e, pool, next);
  if (wrong.length < MIN_WRONG) return 'few-alternatives';
  return { ...place, ...among(textChoice(e), wrong.map(textChoice), next), hint: 'reading' };
};

/* ---- 13.9: tones ---- */
const manyTones = new WeakMap<object, ReadonlySet<string>>();
/** Characters listed with more than one full tone anywhere in the dictionary. */
export function unsteady(k: Knowledge): ReadonlySet<string> {
  let set = manyTones.get(k.c.entries);
  if (!set) {
    const seen = new Map<string, number>();
    const out = new Set<string>(['一', '不']);
    for (const e of k.c.entries.values()) {
      const glyphs = [...e.text['zh-CN']].filter((g) => /[\u3400-\u9fff]/u.test(g));
      if (glyphs.length !== e.tone.length) continue;
      glyphs.forEach((g, i) => {
        const t = e.tone[i]!;
        if (t === 0) return;
        if (seen.has(g) && seen.get(g) !== t) out.add(g);
        seen.set(g, t);
      });
    }
    manyTones.set(k.c.entries, (set = out));
  }
  return set;
}
const tones: Maker = ({ x, k, e, next }) => {
  if (e.id[0] === 'E') return 'other-kind';
  const t = e.tone;
  if (t.length > 2) return 'tone-length';
  if (inContext(e)) return 'reading-in-context';
  const glyphs = glyphsOf(e);
  if (glyphs.length !== new Set([...e.text['zh-CN']]).size && glyphs.length !== t.length) return 'tone-in-context';
  if (glyphs.some((g) => unsteady(k).has(g)) || t.some((n, i) => n === 3 && t[i + 1] === 3)) return 'tone-in-context';
  // 3 + 3 is heard as 2 + 3, so it is never offered against a recording.
  const options: number[][] = t.length === 1 ? [[1], [2], [3], [4]] : [1, 2, 3, 4].flatMap((a) => [1, 2, 3, 4, ...(t[1] === 0 ? [0] : [])].map((b) => [a, b])).filter((o) => !(o[0] === 3 && o[1] === 3));
  if (!options.some((o) => o.join() === t.join())) return 'tone-in-context';
  // Closest first: patterns that differ in one syllable only.
  const wrong = shuffle(options.filter((o) => o.join() !== t.join()), next)
    .sort((a, b) => a.filter((n, i) => n !== t[i]).length - b.filter((n, i) => n !== t[i]).length)
    .slice(0, MAX_WRONG);
  const c = (o: number[]): Choice => ({ id: o.join('-'), tones: o });
  return { prompt: { show: 'hanzi' }, ...among(c(t), wrong.map(c), next), hint: x.canHear(e.id) ? 'sound' : null };
};

const MAKERS: Record<ExerciseType, Maker> = { recognition, reverse, listening, commonCharacter, assembly, radical, signs, song, tones, reading };

/**
 * Builds one question from real content, or says why it cannot. The same key and seed always give the same
 * question, with the same answers in the same order.
 */
export function make(x: PracticeContext, key: string, seed: string | number): Made {
  const { type, entityId, variant } = parseKey(key);
  const maker = MAKERS[type as ExerciseType];
  const e = x.k.c.entries.get(entityId);
  if (!maker || !e) return 'other-kind';
  if (isAutoHidden(e) || x.k.getNode(entityId) === null) return 'hidden';
  const made = maker({ x, k: x.k, e, next: rng(`${seed}|${key}`), ...(variant ? { variant } : {}) });
  if (typeof made === 'string') return made;
  const { variant: used, ...body } = made;
  return { key: keyOf(type as ExerciseType, entityId, used), type: type as ExerciseType, skill: SKILL_OF[type as ExerciseType], entityId, ...body };
}

/** `response`: the chosen id; for assembly, the tiles in the order they were placed. Equal characters are interchangeable. */
export function isRight(q: Question, response: readonly string[]): boolean {
  if (q.type !== 'assembly') return response.length === 1 && response[0] === q.answer[0];
  return response.length === q.answer.length && response.map((id) => q.choices.find((c) => c.id === id)?.zh).join('') === q.answer.join('');
}
