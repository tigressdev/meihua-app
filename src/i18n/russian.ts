import type { Trilingual } from '../content/schemas';

/** The Russian layer: interface strings by key, texts of the content by their English and Chinese. */
export interface Russian {
  ui: Record<string, string>;
  /** English → Russian, and "English|Chinese" → Russian where one English text stands for two Chinese ones. */
  content: Record<string, string>;
}

let layer: Russian | null = null;
let asked: Promise<void> | null = null;

/** Its own file: other readers never load it, and it is part of the app that is stored for use without a network. */
export function loadRussian(): Promise<void> {
  asked ??= Promise.all([import('./ru'), import('./fichas-ru.json')]).then(
    ([m, extra]) => {
      layer = { ...m.russian, content: { ...extra.default, ...m.russian.content } };
    },
    (e: unknown) => {
      asked = null;
      throw e;
    },
  );
  return asked;
}
export const hasRussian = () => layer !== null;

/** Texts shown in English to a reader of Russian, for the report of what is missing. Never on screen. */
export const provisional = new Set<string>();

export function russianText(tri: Partial<Trilingual>): string | undefined {
  const en = tri.en ?? '';
  const ru = layer?.content[`${en}|${tri['zh-CN'] ?? ''}`] ?? layer?.content[en];
  if (!ru && en) provisional.add(en);
  return ru;
}
export function russianUi(key: string): string | undefined {
  const ru = layer?.ui[key];
  if (!ru) provisional.add(`#${key}`);
  return ru;
}

const rules = typeof Intl === 'undefined' ? null : new Intl.PluralRules('ru');
/** "{n|место|места|мест}": the form that goes with n (1, 21 | 2, 23 | 5, 11). */
export function russianPlurals(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\|([^|}]*)\|([^|}]*)\|([^|}]*)\}/g, (_, name: string, one: string, few: string, many: string) => {
    const form = rules?.select(Number(values[name]));
    return form === 'one' ? one : form === 'few' ? few : many;
  });
}

/** Every wording of a text, to search in: whatever language is typed. Russian only once it is here. */
export const allTexts = (tri: Trilingual): string[] => [tri['pt-BR'], tri.en, tri['zh-CN'], layer?.content[`${tri.en}|${tri['zh-CN']}`] ?? layer?.content[tri.en] ?? ''];
