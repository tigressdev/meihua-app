import { inkOf } from './passport';

const ROOT = `${import.meta.env.BASE_URL}meihua/`;

interface Props {
  /** null is the award. */
  city: string | null;
  earned: boolean;
  /** Pressed this very moment: the stamp comes down on the paper. */
  fresh?: boolean;
  onError?: () => void;
}

/** The stamp of a city, as it was drawn. Decorative: the name, the day and the state are written next to it. */
export function InkStamp({ city, earned, fresh = false, onError }: Props) {
  const ink = inkOf(city);
  if (!ink) return null;
  return <img className="mh-ink-stamp" src={ROOT + ink.file} alt="" width="152" height="152" loading="lazy" decoding="async" data-earned={earned} data-fresh={earned && fresh} onError={onError} />;
}
