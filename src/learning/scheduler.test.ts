import { afterEach, describe, expect, it } from 'vitest';
import { evidence, isIndependent, newEventId } from './evidence';
import { entryMastery, masteryOf } from './mastery';
import { DAY, endOfDay, isDue, rebuild, schedule, SCHEDULE } from './scheduler';
import type { EvidenceEvent, SkillState } from './types';

const T = Date.UTC(2026, 5, 1, 12);
const HOUR = 3_600_000;
const answer = (at: number, over: Partial<EvidenceEvent> = {}) =>
  evidence({ entityId: 'W0001', skill: 'meaningRecognition', exerciseType: 'recognition', correct: true, attempt: 1, hintUsed: false, revealed: false, timestamp: at, ...over });
const run = (...events: EvidenceEvent[]) => events.reduce<SkillState | undefined>((s, e) => schedule(s, e), undefined)!;
const days = (s: SkillState, from: number) => (s.dueAt! - from) / DAY;

describe('spaced review', () => {
  it('follows 1, 3, 7, 14, 30 and then 60 days', () => {
    let at = T;
    let s: SkillState | undefined;
    const got: number[] = [];
    for (let i = 0; i < 8; i++) {
      s = schedule(s, answer(at));
      got.push(days(s, at));
      at = s.dueAt!;
    }
    expect(got).toEqual([1, 3, 7, 14, 30, 60, 60, 60]);
    expect(s).toMatchObject({ attempts: 8, correct: 8, wrong: 0, streak: 8 });
  });

  it('goes back to the start after a mistake', () => {
    const s = run(answer(T), answer(T + DAY), answer(T + 4 * DAY), answer(T + 11 * DAY, { correct: false }));
    expect(s).toMatchObject({ streak: 0, wrong: 1, lastWrongAt: T + 11 * DAY });
    expect(isDue(s, T + 11 * DAY)).toBe(true);
    expect(masteryOf(s, true, T + 11 * DAY)).toBe('LEARNING');
  });

  it('does not count the answer right after a mistake as remembering', () => {
    const wrong = answer(T, { correct: false });
    const s = run(wrong, answer(T + 2 * 60_000, { attempt: 2 }));
    expect(s).toMatchObject({ streak: 0, attempts: 2 });
    expect(days(s, T + 2 * 60_000)).toBe(1);
    // Nor when another session, minutes later, asks it "for the first time".
    expect(run(wrong, answer(T + 20 * 60_000))).toMatchObject({ streak: 0 });
    // The next day it does count.
    expect(schedule(s, answer(T + DAY + 5 * 60_000))).toMatchObject({ streak: 1 });
  });

  it('gives no credit for a shown answer or a hint, and asks again tomorrow', () => {
    for (const help of [{ revealed: true }, { hintUsed: true }, { attempt: 2 }]) {
      const e = answer(T, help);
      expect(isIndependent(e)).toBe(false);
      const s = run(e);
      expect(s.streak).toBe(0);
      expect(days(s, T)).toBe(1);
      expect(masteryOf(s, true, T)).toBe('LEARNING');
    }
    const known = run(answer(T), answer(T + DAY), answer(T + 4 * DAY));
    expect(days(schedule(known, answer(T + 5 * DAY, { hintUsed: true })), T + 5 * DAY)).toBe(1);
  });

  it('is not impressed by mechanical repetition', () => {
    let s = run(answer(T));
    const due = s.dueAt;
    for (let i = 1; i <= 30; i++) s = schedule(s, answer(T + i * 60_000));
    expect(s).toMatchObject({ streak: 1, attempts: 31, dueAt: due });
  });

  it('lets the reader practise ahead without moving the plan', () => {
    const s = run(answer(T), answer(T + DAY), answer(T + 4 * DAY));
    const ahead = schedule(s, answer(T + 6 * DAY));
    expect(ahead).toMatchObject({ streak: 3, dueAt: s.dueAt, attempts: 4 });
    expect(schedule(s, answer(T + 6 * DAY, { correct: false }))).toMatchObject({ streak: 0 });
  });

  it('ignores how long an answer took', () => {
    const quick = run(answer(T, { responseTimeMs: 400 }));
    const slow = run(answer(T, { responseTimeMs: 90_000 }));
    expect({ ...quick }).toEqual({ ...slow });
  });

  it('keeps skills apart', () => {
    const states = rebuild([answer(T), answer(T, { skill: 'listeningRecognition', correct: false })]);
    expect(states.get('W0001|meaningRecognition')!.streak).toBe(1);
    expect(states.get('W0001|listeningRecognition')!.streak).toBe(0);
    expect(entryMastery([...states.values()], true, T)).toBe('LEARNING');
  });

  it('gives the same plan whatever order the events arrive in', () => {
    const events = [answer(T), answer(T + DAY), answer(T + 2 * DAY, { correct: false }), answer(T + 3 * DAY)];
    expect(rebuild([...events].reverse())).toEqual(rebuild(events));
    const again = rebuild([{ kind: 'exposure', eventId: 'x', entityId: 'W0001', what: 'opened', timestamp: T }, ...events]);
    expect(again).toEqual(rebuild(events));
  });
});

describe('states', () => {
  it('never takes exposure for knowledge', () => {
    expect(masteryOf(undefined, false, T)).toBe('UNSEEN');
    expect(masteryOf(undefined, true, T)).toBe('EXPOSED');
    expect(rebuild([{ kind: 'exposure', eventId: 'x', entityId: 'W0001', what: 'heard', timestamp: T }]).size).toBe(0);
  });

  it('goes from reinforcing to review due to stable', () => {
    let s = run(answer(T));
    expect(masteryOf(s, true, T + HOUR)).toBe('REINFORCING');
    expect(masteryOf(s, true, T + DAY)).toBe('REVIEW_DUE');
    for (const d of [1, 4, 11]) s = schedule(s, answer(T + d * DAY));
    expect(s.streak).toBe(SCHEDULE.stableStreak);
    expect(masteryOf(s, true, T + 12 * DAY)).toBe('STABLE');
    expect(masteryOf(s, true, T + 25 * DAY)).toBe('REVIEW_DUE');
  });
});

describe('dates and time zones', () => {
  const home = process.env.TZ;
  afterEach(() => {
    if (home === undefined) delete process.env.TZ;
    else process.env.TZ = home;
  });

  it('has the reviews of the day ready from the morning', () => {
    process.env.TZ = 'Asia/Shanghai';
    const evening = Date.UTC(2026, 5, 1, 13); // 21:00 in Beijing
    const s = run(answer(evening));
    expect(isDue(s, evening + 11 * HOUR)).toBe(true); // 08:00 the next day
    expect(isDue(s, evening + 2 * HOUR)).toBe(false); // 23:00 the same evening
    expect(isDue(s, evening + 3.5 * HOUR)).toBe(false); // half past midnight: still the same sitting
  });

  it('keeps the plan when the phone flies from São Paulo to Beijing', () => {
    process.env.TZ = 'America/Sao_Paulo';
    const s = run(answer(T), answer(T + DAY));
    const saved = JSON.parse(JSON.stringify(s)) as SkillState;
    process.env.TZ = 'Asia/Shanghai';
    expect(saved.dueAt).toBe(T + 4 * DAY);
    expect(isDue(saved, T + 2 * DAY)).toBe(false);
    expect(isDue(saved, T + 4 * DAY)).toBe(true);
  });

  it('knows the end of the day where the reader is, also when clocks change', () => {
    process.env.TZ = 'Asia/Shanghai';
    expect(endOfDay(Date.UTC(2026, 5, 1, 17))).toBe(Date.UTC(2026, 5, 2, 16));
    process.env.TZ = 'America/New_York';
    const spring = Date.UTC(2026, 2, 8, 6); // 01:00, clocks go forward an hour later
    expect(endOfDay(spring) - spring).toBe(22 * HOUR);
  });

  it('makes ids that sort by time and never repeat', () => {
    const ids = Array.from({ length: 500 }, () => newEventId(T));
    expect(new Set(ids).size).toBe(500);
    expect(newEventId(T) < newEventId(T + 1000)).toBe(true);
  });
});
