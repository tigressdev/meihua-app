import { useMemo } from 'react';
import { Icon } from '../../components/Icon';
import { Zh } from '../../components/Zh';
import { useContent } from '../../content/ContentProvider';
import type { Entry } from '../../content/schemas';
import { useSaved } from '../../pocket/SaveButton';
import type { Place } from '../core/guide';
import { useWords } from './parts';

/**
 * What to ask the player for: the word of the dictionary that is exactly this name, or the clip made for the place.
 * A recording of something close is not offered, and a name still waiting to be heard by a person says it has no audio.
 */
export function useNameClip({ id, name }: Place): string {
  const c = useContent();
  const zh = name['zh-CN'];
  return useMemo(() => [...c.entries.values()].find((e) => e.id[0] === 'W' && e.text['zh-CN'] === zh)?.id ?? `poi:${id}`, [c, id, zh]);
}

/** Saved with one touch, without opening the place. */
export function PlaceBookmark({ place }: { place: Place }) {
  const { t } = useWords();
  const { saved, toggle } = useSaved(`poi:${place.id}`);
  return (
    <button type="button" className="mh-bookmark" aria-pressed={saved} onClick={toggle}>
      <Icon of="saved" size={21} filled={saved} />
      <span className="sr-only">
        {t('jg_save')}: <span lang="zh-CN">{place.name['zh-CN']}</span>
      </span>
    </button>
  );
}

/** What is seen of a list of places: the pin, the city and an arrow. The list itself lies over it, invisible. */
export function PickFace({ city }: { city: Entry }) {
  const { pick, locale } = useWords();
  return (
    <span className="jg-pick-face" aria-hidden="true">
      <Icon of="pin" size={20} className="jg-pin-ic" />
      <span className="jg-pick-names">
        <Zh>{city.text['zh-CN']}</Zh>
        {locale !== 'zh-CN' && <span className="jg-pick-own">{pick(city.text)}</span>}
      </span>
      <Icon of="next" size={18} className="jg-down" />
    </span>
  );
}
