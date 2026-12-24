import { useContent } from '../content/ContentProvider';
import type { Content } from '../content/store';
import { coverSrc } from '../components/DocPicture';
import { TopicCover, Visual } from './Context';
import coversJson from './covers.json';

const COVERS = coversJson as Record<string, string>;

/* ---------- Art and documentary images ---------- */

/** Public URL of an approved journey artwork, or '' while it is still a placeholder. */
export function artUrl(c: Content, artId: string | undefined): string {
  if (!artId || !c.artApproved.has(artId)) return '';
  const item = c.art.get(artId);
  return item ? `${import.meta.env.BASE_URL}${item.path.replace(/^public\//, '')}` : '';
}

/** The local artwork of a stop, used as the immediate fallback for that city's photographs. */
export function cityArt(c: Content, cityId: string | undefined): string {
  return cityId ? artUrl(c, c.journey.find((s) => s.city === cityId)?.art) : '';
}

export function topicArt(c: Content, topic: string): string {
  return artUrl(c, COVERS[topic]);
}

/** One documentary image, or a two-record gallery. Each falls back to local art marked as illustration. */
export function MediaVisuals({ ids, fallback }: { ids: string[]; fallback: string }) {
  const c = useContent();
  const list = ids.filter((id) => c.media.has(id));
  if (!list.length) return null;
  const pics = list.map((id) => <Visual key={id} id={id} fallback={fallback} />);
  return list.length > 1 ? <div className="mh-gallery">{pics}</div> : pics[0]!;
}

/** Culture card cover: the article's own photo or artwork when saved locally, else the topic's journey art. */
export function CultureCover({ topic, mediaIds }: { topic: string; mediaIds: string[] }) {
  const c = useContent();
  const own = mediaIds.map((id) => c.localMedia.get(id)).find((x) => !!x);
  const art = topicArt(c, topic);
  return <TopicCover topic={topic as Parameters<typeof TopicCover>[0]['topic']} src={own ? coverSrc(own) : art} fallback={art} />;
}
