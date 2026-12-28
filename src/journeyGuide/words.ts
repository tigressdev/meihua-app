import type { UiLocale } from '../i18n/preferences';
import type { GuideCity, Place } from './core/guide';
import table from './data/places.i18n.json';

/**
 * The guide in the language of the page. guide.json is Portuguese, signed and never edited; English and Russian stand
 * beside it, by the place's own id. There is no Chinese version of the long texts: those readers get the English one,
 * and the tag says so.
 */
type Lang = 'en' | 'ru';
export interface PlaceWords {
  lang: 'pt-BR' | Lang;
  name: string;
  duration: string;
  visit: string;
  tip: string;
  context: string;
}
type Text = Record<Lang, string>;
const { places, themes, captions, photoNotes } = table as {
  places: Record<string, Record<Lang, Omit<PlaceWords, 'lang'>>>;
  themes: Record<string, Text>;
  captions: Record<string, Text>;
  photoNotes: Record<string, Text>;
};
const other = (locale: UiLocale): Lang => (locale === 'ru' ? 'ru' : 'en');

export function wordsOf(p: Place, locale: UiLocale): PlaceWords {
  const lang = other(locale);
  const w = locale === 'pt-BR' ? undefined : places[p.id]?.[lang];
  if (w) return { lang, ...w };
  return { lang: 'pt-BR', name: p.name['pt-BR'], duration: p.durationLabelPt, visit: p.visitNotePt, tip: p.planningTipPt, context: p.contextPt };
}

/** The one name to use in a running text, Chinese on a Chinese page. */
export const nameIn = (p: Place, locale: UiLocale): string => (locale === 'zh-CN' ? p.name['zh-CN'] : wordsOf(p, locale).name);

export const themeOf = (city: GuideCity, locale: UiLocale): { lang: PlaceWords['lang']; text: string } => {
  const text = locale === 'pt-BR' ? undefined : themes[city.cityId]?.[other(locale)];
  return text ? { lang: other(locale), text } : { lang: 'pt-BR', text: city.theme };
};

/** What a photograph shows, by the id of the photograph or, when it says something else there, of the place. */
export const captionOf = (id: string, locale: UiLocale): string | undefined => captions[id]?.[other(locale)];
export const photoNoteOf = (placeId: string, locale: UiLocale): string | undefined => photoNotes[placeId]?.[other(locale)];
