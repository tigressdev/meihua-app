import { useEffect, useState } from 'react';
import type { Entry, Situation } from '../content/schemas';
import { keepPlace, placeIn } from './memory';

/**
 * Which phrases of a scene are in view: all, those a sign suggests, or those of a situation. The phrase that was
 * open before narrowing comes back, by its id, when the narrowing ends. Both layouts share it, and it outlives a
 * visit to another page.
 */
export function useNarrow({ sceneId, signs, deck, situations, suggest, asked, askedPhrase }: { sceneId: string; signs: Entry[]; deck: Entry[]; situations: Situation[]; suggest: (signId: string) => Entry[]; asked: string | null; askedPhrase: string | null }) {
  const [before] = useState(() => placeIn(sceneId));
  const linked = !before.link && !!asked;
  const [phrase, setPhrase] = useState(linked ? (askedPhrase ?? undefined) : before.phrase);
  const [home, setHome] = useState(linked ? undefined : before.home);
  const [sign, setSign] = useState(before.sign ?? null);
  const [only, setOnly] = useState((linked ? asked : before.only) ?? null);

  const listOf = (id: string | null): Entry[] => {
    const s = situations.find((x) => x.id === id);
    if (s) return deck.filter((e) => s.exchanges.some((x) => x.traveller === e.id));
    return id && signs.some((e) => e.id === id) ? suggest(id) : [];
  };
  const list = listOf(only);
  const cards = list.length ? list : deck;
  // The card really in view, also when the remembered one is not in this list.
  const current = (cards.find((e) => e.id === phrase) ?? cards[0])?.id;
  const situation = situations.find((s) => s.id === only);
  const signed = list.length ? signs.find((e) => e.id === only) : undefined;

  const narrow = (id: string | null) => {
    const next = listOf(id);
    if (next.length) {
      if (!list.length) setHome(current);
      setOnly(id);
      setPhrase(next[0]!.id);
    } else if (only) {
      setOnly(null);
      setPhrase(home ?? current);
      setHome(undefined);
    }
  };
  const openSign = (id: string | null) => {
    setSign(id);
    // Closing a sign, or opening one without phrases, takes back only what a sign had chosen.
    if (id && listOf(id).length) narrow(id);
    else if (!situation) narrow(null);
  };
  useEffect(() => keepPlace(sceneId, { sign: sign ?? undefined, only: only ?? undefined, home }), [sceneId, sign, only, home]);
  return { before, cards, current, narrowed: list.length > 0, situation, signed, only, narrow, openSign, move: setPhrase };
}
