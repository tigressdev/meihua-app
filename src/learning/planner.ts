import type { Content } from '../content/store';
import type { Entry } from '../content/schemas';
import { isVisible } from '../knowledge/nodes';
import { byUse } from '../knowledge/selectors';
import { dueNow, recentMistakes } from './due';
import { INTRODUCTION, TYPES_FOR } from './eligibility';
import { isQuestion, make, SKILL_OF, type PracticeContext } from './generators';
import { keyOf } from './generators/question';
import { rng } from './rng';
import { SCHEDULE, type Schedule } from './scheduler';
import type { ExerciseType, SkillState } from './types';

export const MODES = ['today', 'quick', 'entry', 'radical', 'city', 'scene', 'article', 'favorites', 'song', 'errors'] as const;
export type Mode = (typeof MODES)[number];
export const SIZES = [5, 10, 20] as const;
/** "Cinco minutos" has no number of questions, only a time: enough of them for a quick reader. */
export const QUICK = { minutes: 5, size: 30 } as const;

export interface PlanRequest {
  mode: Mode;
  /** The word, radical, city, scene or article to practise. */
  id?: string;
  size: number;
  seed: number;
}
/** What the reader has done so far. */
export interface Memory {
  states: ReadonlyMap<string, SkillState>;
  /** Entry → when it was last opened or heard. Exposure only: it decides what is new, never what is known. */
  seen: ReadonlyMap<string, number>;
  /** Saved entry ids, newest first. */
  favorites: readonly string[];
}

export const isIntro = (key: string) => key.startsWith('intro|');
export const introKey = (id: string) => `intro|${id}`;

/** Words worth meeting first: the trip's cities, the approved study routes, signs of each scene, sights, the song. */
export function studyOrder(x: PracticeContext): string[] {
  const { c } = x.k;
  const lists: string[][] = [c.journey.map((s) => s.city), x.k.has('KNOWLEDGE') ? c.graph.paths.flat() : []];
  if (x.k.has('TRAVEL')) lists.push(c.scenes.flatMap((s) => [...s.anchors, s.showCard]), c.scenes.flatMap((s) => c.sceneExt.get(s.id)?.entryIds ?? []));
  if (x.k.has('JOURNEY')) lists.push([...c.cityExt.values()].flatMap((e) => e.highlights.flatMap((h) => h.entryIds)));
  if (x.k.has('MUSIC')) lists.push(c.songVerses.flatMap((v) => v.tokens.flatMap((t) => (t.entry ? [t.entry] : []))));
  // One from each list in turn, so that a session is not all signs or all cities.
  const out = new Set<string>();
  for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) for (const l of lists) if (l[i]) out.add(l[i]!);
  return [...out];
}

/** The entries a mode is about, the most useful first. Empty for "today", which looks at everything. */
export function subjects(x: PracticeContext, r: Pick<PlanRequest, 'mode' | 'id'>, m: Memory): string[] {
  const { k } = x;
  const { c } = k;
  const ids = (list: Iterable<string>) => [...new Set(list)].filter((id) => /^[CWE]\d{4}$/.test(id) && isVisible(c.entries.get(id)));
  switch (r.mode) {
    case 'entry': {
      const id = r.id ?? '';
      if (!isVisible(c.entries.get(id))) return [];
      return ids([id, ...k.getLearningConnections(id, 6).map((l) => l.entry.id)]);
    }
    case 'radical': {
      const lessons = k.getWordsByRadical(r.id ?? '');
      return ids([...lessons.map((l) => l.character.id), ...lessons.flatMap((l) => l.words.slice(0, 2).map((w) => w.id))]);
    }
    case 'city': {
      const stop = c.journey.find((s) => s.city === r.id);
      const sights = k.has('JOURNEY') ? (c.cityExt.get(r.id ?? '')?.highlights ?? []).flatMap((h) => h.entryIds) : [];
      return ids([...(stop ? [stop.city, ...stop.links] : []), ...sights]);
    }
    case 'scene': {
      if (!k.has('TRAVEL')) return [];
      const s = c.scenes.find((v) => v.id === r.id);
      const more = c.sceneExt.get(r.id ?? '');
      const inside = k.has('SITUATIONS') ? c.situations.filter((v) => v.sceneId === r.id) : [];
      return ids([...(s ? [...s.anchors, s.showCard] : []), ...(more?.entryIds ?? []), ...(more?.groups.flatMap((g) => g.expressionIds) ?? []), ...inside.flatMap((v) => [...v.entryIds, ...v.exchanges.map((e) => e.traveller)])]);
    }
    case 'article': {
      const a = k.has('CULTURE') ? c.articles.find((v) => v.id === r.id) : undefined;
      return ids(a ? [...a.entryIds, ...(a.characterIds ?? []), ...a.cityIds] : []);
    }
    case 'favorites':
      return ids(m.favorites);
    case 'song':
      return k.has('MUSIC') ? ids([...c.songVerses.flatMap((v) => v.tokens.flatMap((t) => (t.entry ? [t.entry] : []))), ...c.music.themes.flat()]) : [];
    default:
      return [];
  }
}

interface Chosen {
  key: string;
  type: ExerciseType;
  entityId: string;
  /** Never opened, heard or answered: shown once before it is asked. */
  unseen: boolean;
}

/**
 * Chooses the questions of a session: what is due and what went wrong first, then new entries (half of the
 * session at most while reviews wait), then further skills of entries already met, then early practice.
 * Deterministic: same content, memory, request and time, same plan.
 */
export function planQueue(x: PracticeContext, r: PlanRequest, m: Memory, now: number, cfg: Schedule = SCHEDULE): string[] {
  const next = rng(r.seed);
  const states = [...m.states.values()];
  const byEntity = new Map<string, SkillState[]>();
  for (const s of states) (byEntity.get(s.entityId) ?? byEntity.set(s.entityId, []).get(s.entityId)!).push(s);
  const open = r.mode === 'today' || r.mode === 'quick';
  const about = r.mode === 'errors' ? [] : open ? newcomers(x, m, byEntity) : subjects(x, r, m);
  const inScope = open || r.mode === 'errors' ? null : new Set(about);
  const own = r.mode === 'entry' ? r.id! : null;

  const picks: Chosen[] = [];
  const taken = new Set<string>();
  const perEntity = new Map<string, number>();
  const limit = (id: string) => (id === own ? r.size : 2);
  const add = (id: string, types: readonly ExerciseType[]): boolean => {
    if (picks.length >= r.size || (perEntity.get(id) ?? 0) >= limit(id)) return false;
    for (const type of types) {
      const made = make(x, keyOf(type, id), r.seed);
      if (!isQuestion(made) || taken.has(made.key) || picks.some((p) => p.entityId === id && SKILL_OF[p.type] === made.skill)) continue;
      taken.add(made.key);
      perEntity.set(id, (perEntity.get(id) ?? 0) + 1);
      picks.push({ key: made.key, type, entityId: id, unseen: !byEntity.has(id) && !m.seen.has(id) && id !== own });
      return true;
    }
    return false;
  };

  // 1. Reviews. In an open session they leave room for something new.
  const waiting = (r.mode === 'errors' ? recentMistakes(states, now) : dueNow(states, now, cfg)).filter((s) => !inScope || inScope.has(s.entityId));
  const fresh = about.filter((id) => !byEntity.has(id));
  const reviews = open && fresh.length ? Math.ceil(r.size * 0.8) : r.size;
  for (const s of waiting) if (picks.length < reviews) add(s.entityId, TYPES_FOR(s.skill));
  // 2. The word that was asked for, from every side.
  if (own) for (const t of INTRODUCTION) add(own, [t]);
  // 3. New entries: first recognise them, a few also the other way round.
  const maxNew = Math.max(1, picks.length ? Math.ceil((r.size - picks.length) * 0.7) : Math.ceil(r.size * 0.6));
  const met: string[] = [];
  for (const id of fresh) {
    if (met.length >= maxNew) break;
    if (id !== own && add(id, INTRODUCTION)) met.push(id);
  }
  // 4. One more skill of entries already met, in the order of introduction; for the new ones, another kind
  //    of question each time, so that a first session is not two kinds only.
  for (const id of about.filter((v) => byEntity.has(v))) {
    const done = new Set(byEntity.get(id)!.map((s) => s.skill));
    add(id, INTRODUCTION.filter((t) => !done.has(SKILL_OF[t])));
  }
  const second = INTRODUCTION.slice(1);
  const from = Math.floor(next() * second.length);
  met.forEach((id, i) => add(id, [...second.slice((from + i) % second.length), ...second.slice(0, (from + i) % second.length)]));
  for (const id of fresh) if (id !== own) add(id, INTRODUCTION);
  // 5. Nothing else left: practise ahead of time, the longest unseen first. The plan of reviews does not move.
  if (r.mode !== 'errors')
    for (const s of states.filter((v) => !inScope || inScope.has(v.entityId)).sort((a, b) => a.lastSeenAt - b.lastSeenAt || a.key.localeCompare(b.key))) add(s.entityId, TYPES_FOR(s.skill));
  return withIntroductions(spread(picks, next));
}

/** For open sessions: what was opened lately but never practised, then favourites, then the study order. */
function newcomers(x: PracticeContext, m: Memory, met: ReadonlyMap<string, unknown>): string[] {
  const opened = [...m.seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([id]) => id);
  const c: Content = x.k.c;
  const order = [...new Set([...opened.slice(0, 40), ...m.favorites, ...studyOrder(x)])].filter((id) => isVisible(c.entries.get(id)));
  const rest = met.size + 60 < order.length ? [] : ([...c.words] as Entry[]).sort(byUse(c)).map((e) => e.id);
  // Entries already practised stay in the list: step 4 looks at their other skills.
  return [...new Set([...order, ...rest])];
}

/** Never the same entry twice within three questions, nor the same kind of question three times in a row, when it can be helped. */
function spread(picks: Chosen[], next: () => number): Chosen[] {
  const left = [...picks];
  const out: Chosen[] = [];
  while (left.length) {
    const near = (p: Chosen) => out.slice(-3).some((o) => o.entityId === p.entityId);
    const dull = (p: Chosen) => out.length >= 2 && out.at(-1)!.type === p.type && out.at(-2)!.type === p.type;
    const same = (p: Chosen) => out.at(-1)?.type === p.type;
    // A little chance among the first few keeps two sessions from feeling identical, without burying urgent ones.
    const from = Math.floor(next() * Math.min(3, left.length));
    const turned = [...left.slice(from), ...left.slice(0, from)];
    const chosen = turned.find((p) => !near(p) && !same(p)) ?? turned.find((p) => !near(p) && !dull(p)) ?? turned.find((p) => !near(p)) ?? turned[0]!;
    out.push(chosen);
    left.splice(left.indexOf(chosen), 1);
  }
  return out;
}

/** A new entry is shown once, with one other question between meeting it and being asked. */
function withIntroductions(picks: Chosen[]): string[] {
  const shown = new Set<string>();
  const out: string[] = [];
  const show = (p?: Chosen) => {
    if (!p?.unseen || shown.has(p.entityId)) return;
    shown.add(p.entityId);
    out.push(introKey(p.entityId));
  };
  show(picks[0]);
  picks.forEach((p, i) => {
    show(picks[i + 1]);
    out.push(p.key);
  });
  return out;
}
