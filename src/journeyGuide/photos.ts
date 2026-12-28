import type { Content } from '../content/store';
import type { LocalMedia } from '../content/schemas';
import extra from '../data/media-extra.json';
import type { Place } from './core/guide';
import { guide } from './data';
import table from './data/photos.json';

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

/** The place a photograph was taken of, for the one that borrows it as a view of the surroundings. */
export const placeShownBy = (media: string): Place | undefined => {
  const id = Object.keys(links).find((k) => links[k]!.media === media && links[k]!.use === 'subject');
  return id ? guide.place(id) : undefined;
};
