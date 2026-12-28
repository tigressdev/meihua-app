import type { Entry, Guide } from '../content/schemas';
import { hasRussian, russianText } from '../i18n/russian';

/**
 * Are two translations too close to stand side by side as answers? This only ever removes alternatives:
 * it is deliberately strict, and is never used to say that two Chinese words mean the same.
 */
const SMALL = {
  'pt-BR': new Set('o a os as um uma uns umas de do da dos das em no na nos nas para por com e ao aos à às se que me eu'.split(' ')),
  en: new Set('the a an to of in on at for and is are be i me my it this that'.split(' ')),
  ru: new Set('и в во на с со у к по из от до за о об не это для'.split(' ')),
} as const;
type Lang = Exclude<keyof typeof SMALL, 'ru'>;

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** "Fenghuang, fênix" → [[fenghuang], [fenix]]; remarks in brackets are left out. */
export function senses(text: string, lang: keyof typeof SMALL): string[][] {
  return text
    .replace(/\([^)]*\)/g, ' ')
    .split(lang === 'en' ? /[,;/]| or / : lang === 'ru' ? /[,;/]| или / : /[,;/]| ou /)
    .map((part) => {
      const words = plain(part).match(/[\p{L}\p{N}]+/gu) ?? [];
      const strong = words.filter((w) => !SMALL[lang].has(w));
      return strong.length ? strong : words;
    })
    .filter((w) => w.length > 0);
}

const cache = new WeakMap<Entry, Record<Lang, string[][]>>();
const sensesOf = (e: Entry) => {
  let s = cache.get(e);
  if (!s) cache.set(e, (s = { 'pt-BR': senses(e.text['pt-BR'], 'pt-BR'), en: senses(e.text.en, 'en') }));
  return s;
};

/** Only once the Russian texts are here. */
const russian = new WeakMap<Entry, string[][]>();
const russianOf = (e: Entry) => {
  let s = russian.get(e);
  if (!s) russian.set(e, (s = senses(russianText(e.text) ?? '', 'ru')));
  return s;
};

const near = (a: string[], b: string[]) => {
  const x = new Set(a);
  const y = new Set(b);
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared === Math.min(x.size, y.size) || shared / (x.size + y.size - shared) >= 0.75;
};

/** True when a reader could defend either answer, in Portuguese or in English. */
export function tooClose(a: Entry, b: Entry): boolean {
  if (a.id === b.id || a.text['zh-CN'] === b.text['zh-CN']) return true;
  const p = sensesOf(a);
  const q = sensesOf(b);
  return (['pt-BR', 'en'] as const).some((lang) => p[lang].some((x) => q[lang].some((y) => near(x, y)))) || (hasRussian() && russianOf(a).some((x) => russianOf(b).some((y) => near(x, y))));
}

/** The respelling without its vowel marks and spaces. Equal ones may sound alike: never two answers to one clip. */
export const soundKey = (g: Guide, lang: Lang = 'pt-BR') => plain(g[lang]).replace(/[^\p{L}\p{N}]/gu, '');
export const soundsAlike = (a: Entry, b: Entry) => soundKey(a.guide) === soundKey(b.guide) || soundKey(a.guide, 'en') === soundKey(b.guide, 'en');
