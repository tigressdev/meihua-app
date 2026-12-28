import type { Content } from '../content/store';
import type { LocalMedia } from '../content/schemas';
import extra from '../data/media-extra.json';
import landscapes from '../data/media-scenic.json';
import type { Place } from './core/guide';
import { guide } from './data';
import table from './data/photos.json';
import scenes from './data/scenic.json';

/**
 * Which photograph belongs to which place, by the place's own id.
 * `subject`: it shows the place, and stands in the gate of the closed card.
 * `context`: it shows the surroundings. The closed card keeps its icon, and the open one says what the picture is.
 */
interface Link {
  media: string;
  use: 'subject' | 'context';
  /** object-position of the small picture. */
  focus?: string;
  /** What this picture shows for this place, when the caption of the picture itself says something else. In Portuguese. */
  caption?: string;
  /** What a picture of the surroundings does not show. In Portuguese. */
  note?: string;
}
interface Record_ {
  id: string;
  url: string;
  author: string;
  license: string;
  licenseUrl: string;
  /** Always in Portuguese; the older records also have the other languages. */
  caption: { 'pt-BR': string; en?: string; 'zh-CN'?: string };
}
const links = table as Record<string, Link>;
const records = new Map((extra as Record_[]).map((r) => [r.id, r]));

export interface PlacePhoto extends Omit<Link, 'media'> {
  id: string;
  file: LocalMedia;
  record: Record_;
}

/** The photograph of a place, when its file is in the app. */
export function photoOf(place: Place, c: Pick<Content, 'media' | 'localMedia'>): PlacePhoto | null {
  const link = links[place.id];
  if (!link) return null;
  const { media: id, ...rest } = link;
  const file = c.localMedia.get(id);
  const record = records.get(id) ?? c.media.get(id);
  return file && record ? { id, ...rest, file, record } : null;
}

/** A landscape of the region, for its light. `gate`: it stands in the gate of the closed card, before the documentary photograph. */
export interface PlaceScene {
  id: string;
  file: LocalMedia;
  record: { url: string; author: string; license: string; licenseUrl: string; caption: Record<'pt-BR' | 'en' | 'ru' | 'zh-CN', string> };
  gate: boolean;
  /** The photograph of the place itself then waits folded, instead of open, further down the card. */
  fold?: boolean;
  focus?: string;
  /** What it does not show. */
  note: Record<'pt-BR' | 'en' | 'ru', string> & { 'zh-CN'?: string };
}
type SceneLink = Omit<PlaceScene, 'id' | 'file' | 'record'> & { media: string };
const sceneRecords = new Map(landscapes.map((m) => [m.id, { ...m, url: m.sourcePage }]));

export function sceneOf(place: Place, c: Pick<Content, 'localMedia'>): PlaceScene | null {
  const link = (scenes as Record<string, SceneLink>)[place.id];
  if (!link) return null;
  const { media: id, ...rest } = link;
  const file = c.localMedia.get(id);
  const record = sceneRecords.get(id);
  return file && record ? { id, ...rest, file, record } : null;
}

type Gate = { file: LocalMedia; focus?: string };

/**
 * The small picture of the closed card: the landscape chosen for it, or a photograph that does show the place.
 * The second one stands in while the first is not on the device, as after an update without a connection.
 */
export function gatesOf(place: Place, c: Pick<Content, 'media' | 'localMedia'>): Gate[] {
  const scene = sceneOf(place, c);
  const photo = photoOf(place, c);
  return [scene?.gate ? scene : null, photo?.use === 'subject' ? photo : null].filter((x) => x !== null);
}

/** The place a photograph was taken of, for the one that borrows it as a view of the surroundings. */
export const placeShownBy = (media: string): Place | undefined => {
  const id = Object.keys(links).find((k) => links[k]!.media === media && links[k]!.use === 'subject');
  return id ? guide.place(id) : undefined;
};
