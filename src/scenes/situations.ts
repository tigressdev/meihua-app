import type { Entry, SceneSign, Situation } from '../content/schemas';
import type { Content } from '../content/store';
import { canShow } from '../pocket/items';
import type { PhraseGroup } from './parts';

/** The answers that may follow each phrase of the traveller. */
export type Replies = ReadonlyMap<string, Entry>;

export function repliesOf(c: Pick<Content, 'entries'>, list: readonly Situation[]): Replies {
  const out = new Map<string, Entry>();
  for (const x of list.flatMap((s) => s.exchanges)) {
    const e = c.entries.get(x.reply);
    if (e) out.set(x.traveller, e);
  }
  return out;
}

/** Situations as further headings after the scene's own, which stay first and in their order. */
export const groupsOf = (list: readonly Situation[]): PhraseGroup[] => list.flatMap((s) => s.groups.map((g) => ({ ...g, terms: s.entryIds, situation: s.id })));

/**
 * The phrases a sign suggests, as supplied and in that order, kept to those the scene offers to the traveller. Empty
 * when there is none, so that a sign never pretends to have phrases of its own.
 */
export function suggestedBy(sign: SceneSign | undefined, deck: readonly Entry[]): Entry[] {
  return (sign?.phrases ?? []).flatMap((id) => deck.find((e) => e.id === id && canShow(e)) ?? []);
}
