/**
 * Where the reader was in a scene when a link took them elsewhere: the phrase in view, the open sign, the chosen
 * phrases, the open panel and the link itself. Coming back from that page puts them all in place. Kept only while the app is open, and
 * dropped when the scene is chosen again from the list.
 */
export interface Place {
  phrase?: string;
  /** The sign whose answer is open. */
  sign?: string;
  /** What the useful phrases are narrowed to: a sign ("W0268") or a situation ("v6-01"). */
  only?: string;
  /** The phrase that was in view before narrowing. */
  home?: string;
  panel?: string;
  /** href of the link that was followed; used once. */
  link?: string;
}
const places = new Map<string, Place>();
export const placeIn = (sceneId: string): Place => places.get(sceneId) ?? {};
export const keepPlace = (sceneId: string, p: Place) => void places.set(sceneId, { ...places.get(sceneId), ...p });
export const forgetPlaces = () => places.clear();
