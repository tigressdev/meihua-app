import type { Entry } from '../content/schemas';
import { isVisible } from '../knowledge/nodes';
import type { Knowledge } from '../knowledge/registry';
import { tooClose } from './meaning';
import type { Next } from './rng';

export const MAX_WRONG = 3;
/** With fewer wrong answers than this a question is not asked. */
export const MIN_WRONG = 2;

const size = (e: Entry) => [...e.text['zh-CN']].length;

/** Every entry of the same kind that may appear by itself. */
export const poolFor = (k: Knowledge, id: string): Entry[] => (id[0] === 'C' ? k.c.characters : id[0] === 'W' ? k.c.words : k.c.expressions).filter(isVisible);

/**
 * Wrong answers that are plausible and still plainly wrong. Plausible: a shared character (入口 / 人口), the
 * same subject, a similar length. Plainly wrong: a meaning no reader could confuse with the right one, or
 * with another alternative. `refuse` adds the rule of the exercise (e.g. not the same sound).
 */
export function wrongEntries(answer: Entry, pool: readonly Entry[], next: Next, refuse: (e: Entry) => boolean = () => false, max = MAX_WRONG, onTaken: (e: Entry) => void = () => {}): Entry[] {
  const mine = new Set(answer.text['zh-CN']);
  const n = size(answer);
  const ranked = pool
    .filter((e) => e.id !== answer.id && Math.abs(size(e) - n) <= (answer.id[0] === 'E' ? 4 : 1))
    .map((e) => ({ e, score: next() * 3 + (answer.id[0] !== 'E' && [...e.text['zh-CN']].some((g) => mine.has(g)) ? 2.2 : 0) + (e.topic === answer.topic ? 1.4 : 0) }))
    .sort((a, b) => b.score - a.score || a.e.id.localeCompare(b.e.id));
  const out: Entry[] = [];
  for (const { e } of ranked) {
    if (out.length === max) break;
    if (refuse(e) || tooClose(e, answer) || out.some((o) => tooClose(o, e))) continue;
    out.push(e);
    onTaken(e);
  }
  return out;
}
