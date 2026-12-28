import { readLocal, saveSetting } from '../persistence/settings';

/**
 * Which language the interface is in. Kept apart from the content's own three languages (content/schemas.ts):
 * Russian exists only here, as a layer over them (i18n/ru), and the Chinese that is studied is never replaced.
 */
export const UI_LOCALES = ['pt-BR', 'en', 'ru', 'zh-CN'] as const;
export type UiLocale = (typeof UI_LOCALES)[number];
export type LocaleMode = 'auto' | UiLocale;
export type ReadingHelp = 'pt-BR' | 'en' | 'none';

export interface Preferences {
  mode: LocaleMode;
  /** Respelling under Chinese when the interface is in Chinese. */
  zhHelp: ReadingHelp;
  /** The same for the other languages; absent, it is the one of the interface (English for Russian). */
  help?: ReadingHelp;
}

export const LOCALE_KEY = 'meihua.locale.v2';
/** The first versions wrote this on every start, also when nobody had chosen. It is read, never written again. */
export const OLD_LOCALE_KEY = 'meihua.locale.v1';

const isLocale = (x: unknown): x is UiLocale => (UI_LOCALES as readonly unknown[]).includes(x);
const isHelp = (x: unknown): x is ReadingHelp => x === 'pt-BR' || x === 'en' || x === 'none';

/** The explicit choice, else the first language of the browser that the app speaks, else English. */
export function resolveLocale(mode: unknown, languages?: readonly string[] | null, single = ''): UiLocale {
  if (isLocale(mode)) return mode;
  for (const tag of [...(Array.isArray(languages) ? languages : []), single]) {
    if (typeof tag !== 'string') continue;
    const lang = tag.trim().replaceAll('_', '-').split('-')[0]!.toLowerCase();
    const match = UI_LOCALES.find((l) => l.split('-')[0] === lang);
    if (match) return match;
  }
  return 'en';
}

function parse(raw: string | null): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(raw ?? 'null');
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function readPreferences(read: (key: string) => string | null = readLocal): Preferences {
  const now = parse(read(LOCALE_KEY));
  if (now && (now.mode === 'auto' || isLocale(now.mode))) return { mode: now.mode, zhHelp: isHelp(now.zhHelp) ? now.zhHelp : 'none', ...(isHelp(now.help) ? { help: now.help } : {}) };
  const old = parse(read(OLD_LOCALE_KEY));
  return { mode: isLocale(old?.locale) ? old.locale : 'auto', zhHelp: isHelp(old?.zhHelp) ? old.zhHelp : 'none' };
}

/** Only what somebody chose is written: an inferred language stays inferred. */
export const writePreferences = (p: Preferences) => saveSetting(LOCALE_KEY, JSON.stringify(p));

export const browserLocale = (mode: LocaleMode): UiLocale => resolveLocale(mode, typeof navigator === 'undefined' ? [] : navigator.languages, typeof navigator === 'undefined' ? '' : navigator.language);

export function readingHelpOf(locale: UiLocale, p: Preferences): ReadingHelp {
  if (locale === 'zh-CN') return p.zhHelp;
  return p.help ?? (locale === 'pt-BR' ? 'pt-BR' : 'en');
}
