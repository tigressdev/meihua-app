import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { clipFor } from '../../audio/clips';
import type { Content } from '../../content/store';
import { knowledgeOf } from '../../knowledge/registry';
import { closeDb, getDb } from '../../persistence/db';
import { learningState, sessions } from '../../persistence/collection';
import { realStore } from '../../test/content';
import { isQuestion, make, type PracticeContext, type Question } from '../generators';
import { parseKey } from '../generators/question';
import { isIntro, MODES, planQueue, studyOrder, type Memory, type PlanRequest } from '../planner';
import { exposures, firstAnswerAt, forgetHistory, KEEP_FINISHED, loadHistory, recordEvidence, recordExposure, saveSession } from '../persistence/record';
import { DAY, rebuild, schedule, stateKey } from '../scheduler';
import { dueNow, recentMistakes } from '../due';
import { entryMastery } from '../mastery';
import type { SavedSession, SkillState } from '../types';
import { currentKey, finish, giveAnswer, goOn, newSession, progressOf, seedOf, summarise } from './session';

let c: Content;
let x: PracticeContext;
const NOW = Date.UTC(2027, 0, 10, 9);
const none: Memory = { states: new Map(), seen: new Map(), favorites: [] };
const plan = (r: Partial<PlanRequest>, m: Memory = none, now = NOW) => planQueue(x, { mode: 'today', size: 10, seed: 5, ...r }, m, now);
const questions = (q: string[]) => q.filter((key) => !isIntro(key));
const entity = (key: string) => parseKey(key).entityId;
const state = (entityId: string, over: Partial<SkillState> = {}): [string, SkillState] => {
  const skill = over.skill ?? 'visualRecognition';
  const key = stateKey(entityId, skill);
  return [key, { key, entityId, skill, attempts: 1, correct: 1, wrong: 0, streak: 1, hints: 0, lastSeenAt: NOW - 3 * DAY, lastCorrectAt: NOW - 3 * DAY, lastWrongAt: null, dueAt: NOW - DAY, updatedAt: NOW - 3 * DAY, ...over }];
};
const memory = (...rows: [string, SkillState][]): Memory => ({ ...none, states: new Map(rows) });

beforeAll(async () => {
  c = await realStore().loadAll();
  x = { k: knowledgeOf(c), canHear: (id) => !!clipFor(c.audio, id) };
});

describe('planning', () => {
  it('makes a session of the size asked for in every mode, only from real questions', () => {
    const m: Memory = { ...memory(state('W0305', { streak: 0, lastWrongAt: NOW - DAY, dueAt: NOW - DAY }), state('W0001')), favorites: ['W0053', 'W0106', 'E0087', 'C0041', 'W0305', 'W0304'] };
    const about: Partial<Record<(typeof MODES)[number], string>> = { entry: 'W0106', radical: 'R085', city: 'W0001', scene: 'scene-hotel', article: 'court-ritual' };
    for (const mode of MODES)
      for (const size of [5, 10, 20]) {
        const q = questions(plan({ mode, size, ...(about[mode] ? { id: about[mode] } : {}) }, m));
        expect(q.length, `${mode} ${size}`).toBeGreaterThan(0);
        expect(q.length, `${mode} ${size}`).toBeLessThanOrEqual(size);
        if (mode === 'today' || mode === 'song' || mode === 'scene') expect(q.length, `${mode} ${size}`).toBe(size);
        expect(new Set(q).size, mode).toBe(q.length);
        for (const key of q) expect(isQuestion(make(x, key, 5)), key).toBe(true);
      }
  });
  it('is the same plan again for the same reader and moment, and another one with another seed', () => {
    expect(plan({})).toEqual(plan({}));
    expect(plan({ seed: 6 })).not.toEqual(plan({ seed: 5 }));
  });
  it('puts mistakes and overdue reviews first, and still leaves room for something new', () => {
    const due = ['W0304', 'W0305', 'W0002', 'W0003', 'W0009', 'W0053', 'W0106', 'W0107', 'W0108', 'W0320', 'W0264', 'W0424'].map((id, i) => state(id, { dueAt: NOW - (i + 1) * DAY }));
    const wrong = state('W0036', { streak: 0, lastWrongAt: NOW - DAY, lastCorrectAt: null, dueAt: NOW - DAY });
    const q = questions(plan({}, memory(...due, wrong)));
    const old = new Set([...due, wrong].map(([, s]) => s.entityId));
    expect(q.map(entity)).toContain('W0036');
    expect(q.filter((key) => old.has(entity(key))).length).toBeGreaterThanOrEqual(8);
    expect(q.some((key) => !old.has(entity(key)))).toBe(true);
    expect(dueNow(new Map([...due, wrong]).values(), NOW)[0]!.entityId).toBe('W0036');
  });
  it('asks a due skill through an exercise of that skill', () => {
    const q = questions(plan({ mode: 'city', id: 'W0001', size: 5 }, memory(state('W0001', { skill: 'listeningRecognition' }))));
    expect(q.find((key) => entity(key) === 'W0001')).toBe('listening|W0001');
  });
  it('meets new words before asking, with one question in between, and says nothing twice', () => {
    const q = plan({ size: 10 });
    for (const [i, key] of q.entries()) {
      if (!isIntro(key)) continue;
      const asked = q.findIndex((o) => !isIntro(o) && entity(o) === entity(key));
      expect(asked, key).toBeGreaterThan(i);
    }
    const intros = q.filter(isIntro);
    expect(new Set(intros).size).toBe(intros.length);
    // A word she has just opened needs no introduction.
    const seen = plan({ mode: 'favorites', size: 5 }, { ...none, favorites: ['W0106', 'W0107', 'W0108'], seen: new Map([['W0106', NOW], ['W0107', NOW], ['W0108', NOW]]) });
    expect(seen.some(isIntro)).toBe(false);
  });
  it('varies: no entry twice within three questions, no kind three times in a row, not when it can be helped', () => {
    for (let seed = 0; seed < 25; seed++) {
      const q = questions(plan({ seed, size: 20 }));
      q.forEach((key, i) => expect(q.slice(Math.max(0, i - 3), i).map(entity), `${seed} ${key}`).not.toContain(entity(key)));
      const kinds = q.map((key) => parseKey(key).type);
      expect(new Set(kinds).size, String(seed)).toBeGreaterThan(2);
    }
  });
  it('stays inside its subject', () => {
    const scene = new Set([...c.scenes.find((s) => s.id === 'scene-hotel')!.anchors, c.scenes.find((s) => s.id === 'scene-hotel')!.showCard, ...c.sceneExt.get('scene-hotel')!.entryIds, ...c.sceneExt.get('scene-hotel')!.groups.flatMap((g) => g.expressionIds)]);
    for (const key of questions(plan({ mode: 'scene', id: 'scene-hotel', size: 20 }))) expect(scene.has(entity(key)), key).toBe(true);
    const mostly = questions(plan({ mode: 'entry', id: 'W0106', size: 10 })).filter((key) => entity(key) === 'W0106');
    expect(mostly.length).toBeGreaterThan(3);
    expect(plan({ mode: 'favorites' })).toEqual([]);
    expect(plan({ mode: 'errors' })).toEqual([]);
    expect(plan({ mode: 'entry', id: 'E0012' })).toEqual([]);
    expect(plan({ mode: 'scene', id: 'nowhere' })).toEqual([]);
  });
  it('never plans a hidden entry', () => {
    const m: Memory = { ...memory(state('E0012'), state('E0150'), state('E0225')), favorites: ['E0012', 'E0197', 'E0150'], seen: new Map([['E0012', NOW]]) };
    for (const mode of MODES) for (const key of plan({ mode, size: 20, id: 'W0001' }, m)) expect(['E0012', 'E0150', 'E0197', 'E0225']).not.toContain(entity(key));
  });
  it('forgets a mistake after two weeks or once it was put right', () => {
    const rows = [state('W0001', { lastWrongAt: NOW - 3 * DAY, streak: 0 }), state('W0002', { lastWrongAt: NOW - 20 * DAY, streak: 0 }), state('W0003', { lastWrongAt: NOW - 5 * DAY, streak: 2 })].map(([, s]) => s);
    expect(recentMistakes(rows, NOW).map((s) => s.entityId)).toEqual(['W0001']);
  });
  it('needs no recording and no extra content', () => {
    const small: PracticeContext = { k: knowledgeOf(c, (d) => d === 'CORE' || d === 'DICTIONARY' || d === 'KNOWLEDGE'), canHear: () => false };
    const q = questions(planQueue(small, { mode: 'today', size: 10, seed: 1 }, none, NOW));
    expect(q).toHaveLength(10);
    expect(q.map((key) => parseKey(key).type)).not.toContain('listening');
    expect(studyOrder(small).length).toBeGreaterThan(20);
  });
});

describe('a session', () => {
  const start = (keys: string[]) => newSession({ mode: 'today', size: 5, seed: 3 }, keys, NOW);
  const q = (s: SavedSession): Question => make(x, currentKey(s)!, seedOf(s, currentKey(s)!)) as Question;
  const five = ['recognition|W0001', 'recognition|W0002', 'recognition|W0003', 'recognition|W0009', 'recognition|W0011'];
  const right = { right: true, hintUsed: false, revealed: false, responseTimeMs: 2000 };

  it('brings a mistake back after three others, as a second attempt that proves nothing yet', () => {
    let s = start(five);
    const first = q(s);
    const wrong = giveAnswer(s, first, { ...right, right: false }, NOW);
    expect(wrong.event).toMatchObject({ correct: false, attempt: 1, entityId: 'W0001', skill: 'visualRecognition', exerciseType: 'recognition', sourceContext: { type: 'review', id: 'today' } });
    s = goOn(wrong.session, NOW);
    expect(s.queue.indexOf('recognition|W0001', 1)).toBe(4);
    for (let i = 0; i < 3; i++) s = goOn(giveAnswer(s, q(s), right, NOW + i).session, NOW + i);
    expect(currentKey(s)).toBe('recognition|W0001');
    const again = q(s);
    expect(again.answer).toEqual(first.answer);
    const second = giveAnswer(s, again, right, NOW + 9);
    expect(second.event).toMatchObject({ correct: true, attempt: 2 });
    expect(second.session.answers.at(-1)!.independent).toBe(false);
  });
  it('does not repeat a question with nothing in between', () => {
    let s = start(['recognition|W0001']);
    s = goOn(giveAnswer(s, q(s), { ...right, right: false }, NOW).session, NOW);
    expect(s.finishedAt).toBe(NOW);
  });
  it('counts questions, not introductions', () => {
    let s = start(['intro|W0001', 'intro|W0002', 'recognition|W0001', 'recognition|W0002']);
    expect(progressOf(s)).toEqual({ done: 0, total: 2 });
    s = goOn(goOn(s, NOW), NOW);
    expect(progressOf(s)).toEqual({ done: 0, total: 2 });
    s = goOn(giveAnswer(s, q(s), right, NOW).session, NOW);
    expect(progressOf(s)).toEqual({ done: 1, total: 2 });
  });
  it('a shown answer or a hint is never independent', () => {
    const s = start(five);
    expect(giveAnswer(s, q(s), { ...right, revealed: true }, NOW).event.correct).toBe(false);
    const helped = giveAnswer(s, q(s), { ...right, hintUsed: true }, NOW);
    expect(helped.event.correct).toBe(true);
    expect(helped.session.answers[0]!.independent).toBe(false);
  });
  it('five minutes end by time spent on questions, not by the clock on the wall', () => {
    let s = newSession({ mode: 'quick', size: 30, seed: 3 }, [...five, ...five.map((key) => key.replace('recognition', 'reverse'))], NOW);
    s = goOn(giveAnswer(s, q(s), { ...right, responseTimeMs: 90 * 60_000 }, NOW).session, NOW + 90 * 60_000);
    expect(s.finishedAt).toBeNull();
    for (let i = 0; i < 2; i++) s = goOn(giveAnswer(s, q(s), { ...right, responseTimeMs: 110_000 }, NOW).session, NOW);
    expect(s.finishedAt).not.toBeNull();
    expect(s.answers).toHaveLength(3);
  });
  it('sums up simply', () => {
    let s = start(five);
    const states = new Map<string, SkillState>();
    for (const [i, how] of [right, { ...right, right: false }, { ...right, hintUsed: true }].entries()) {
      const made = giveAnswer(s, q(s), how, NOW + i);
      states.set(stateKey(made.event.entityId, made.event.skill), schedule(states.get(stateKey(made.event.entityId, made.event.skill)), made.event));
      s = goOn(made.session, NOW + i);
    }
    const sum = summarise(finish(s, NOW + 10), states, (id) => (id === 'W0002' ? NOW - 9 * DAY : NOW));
    expect(sum).toMatchObject({ practised: ['W0001', 'W0002', 'W0003'], answers: 3, independent: 1, toReview: ['W0002', 'W0003'], discovered: ['W0001', 'W0003'] });
    expect(sum.nextReviewAt).toBe(NOW + 1);
  });
});

describe('what is written down', () => {
  beforeEach(async () => {
    await closeDb();
    globalThis.indexedDB = new IDBFactory();
    learningState.forget();
    sessions.forget();
    forgetHistory();
  });
  const answer = (over = {}) => ({ kind: 'evidence' as const, eventId: `e${Math.round(NOW + Math.random() * 1e9)}`, entityId: 'W0001', skill: 'visualRecognition' as const, exerciseType: 'recognition' as const, timestamp: NOW, correct: true, attempt: 1, hintUsed: false, revealed: false, ...over });

  it('keeps every answer, and the state can be rebuilt from them', async () => {
    await recordEvidence(answer());
    await recordEvidence(answer({ timestamp: NOW + DAY }));
    await recordEvidence(answer({ timestamp: NOW + 2 * DAY, correct: false }));
    const events = await (await getDb())!.getAll('learningEvents');
    expect(events).toHaveLength(3);
    expect(rebuild(events).get('W0001|visualRecognition')).toEqual(learningState.get('W0001|visualRecognition'));
    learningState.forget();
    await learningState.load();
    expect(learningState.get('W0001|visualRecognition')).toMatchObject({ attempts: 3, streak: 0, wrong: 1 });
  });
  it('opening and hearing are exposure: once a day, and never a skill', async () => {
    for (let i = 0; i < 5; i++) await recordExposure('W0106', 'opened', { type: 'song', id: '1' }, NOW + i);
    await recordExposure('W0106', 'heard', undefined, NOW);
    await recordExposure('W0106', 'opened', undefined, NOW + DAY);
    await recordExposure('landmark:forbidden', 'opened', undefined, NOW);
    const events = await (await getDb())!.getAll('learningEvents');
    expect(events.map((e) => e.kind)).toEqual(['exposure', 'exposure', 'exposure']);
    await learningState.load();
    expect(learningState.snapshot.size).toBe(0);
    expect(exposures().get('W0106')).toBe(NOW + DAY);
    expect(entryMastery([], exposures().has('W0106'), NOW)).toBe('EXPOSED');
    expect(entryMastery([], exposures().has('W0107'), NOW)).toBe('UNSEEN');
  });
  it('reads the history back on the next visit', async () => {
    await recordExposure('W0106', 'opened', undefined, NOW);
    await recordEvidence(answer({ timestamp: NOW + 5 }));
    await recordEvidence(answer({ timestamp: NOW + 9 }));
    forgetHistory();
    expect(firstAnswerAt('W0001')).toBeNull();
    await loadHistory();
    expect(firstAnswerAt('W0001')).toBe(NOW + 5);
    expect(exposures().get('W0106')).toBe(NOW);
  });
  it('an interrupted session is still there, and old finished ones make room', async () => {
    const open = newSession({ mode: 'today', size: 5, seed: 1 }, ['recognition|W0001', 'recognition|W0002'], NOW);
    await saveSession(goOn(open, NOW + 1));
    for (let i = 0; i < KEEP_FINISHED + 5; i++) await saveSession({ ...open, id: `done${i}`, finishedAt: NOW + i, updatedAt: NOW + i });
    sessions.forget();
    await sessions.load();
    expect(currentKey(sessions.get(open.id)!)).toBe('recognition|W0002');
    expect([...sessions.snapshot.values()].filter((s) => s.finishedAt !== null)).toHaveLength(KEEP_FINISHED);
    expect(sessions.get('done0')).toBeUndefined();
  });
});
