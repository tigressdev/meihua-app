import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import type { Trilingual } from '../content/schemas';
import { APP_STRINGS } from './appStrings';
import { NEW_STRINGS, type NewString } from './newStrings';
import { useContent } from '../content/ContentProvider';
import { browserLocale, LOCALE_KEY, readingHelpOf, readPreferences, writePreferences, type LocaleMode, type Preferences, type ReadingHelp, type UiLocale } from './preferences';
import { hasRussian, loadRussian, russianPlurals, russianText, russianUi } from './russian';

export type { ReadingHelp, UiLocale };

interface LocaleState {
  /** The language of the interface. */
  locale: UiLocale;
  /** What was chosen: a language, or to follow the device. */
  mode: LocaleMode;
  setLocale: (l: LocaleMode) => void;
  /** Which respelling shows under Chinese. It follows the interface until the reader chooses another. */
  readingHelp: ReadingHelp;
  setReadingHelp: (h: ReadingHelp) => void;
  /** ui.json key, or an app-shell key. `values` fills {name} gaps. */
  t: (key: string, values?: Record<string, string | number>) => string;
  pick: (tri: Trilingual) => string;
}

/** Strings that travel with the pages that use them (journeyGuide/strings.ts), instead of with the start of the app. */
const later: Record<string, NewString> = {};
export const addStrings = (table: Record<string, NewString>) => void Object.assign(later, table);

const LocaleContext = createContext<LocaleState | null>(null);

/** Never an error for a language that has no text: English is what a reader of any of the four can most likely follow. */
export const textIn = (tri: Partial<Trilingual>, locale: UiLocale): string => (locale === 'ru' ? russianText(tri) : tri[locale]) || tri.en || tri['pt-BR'] || '';

/** Settled before the first drawing, so that nothing is seen in one language and then in another. */
export async function prepareLocale(): Promise<void> {
  if (browserLocale(readPreferences().mode) === 'ru') await loadRussian().catch(() => {});
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const content = useContent();
  const [prefs, setPrefs] = useState(readPreferences);
  const [wanted, setWanted] = useState(() => browserLocale(prefs.mode));
  const [, arrived] = useState(0);
  // Russian is drawn once its texts are here; until then the page stays as it was, in English.
  const locale: UiLocale = wanted === 'ru' && !hasRussian() ? 'en' : wanted;

  useEffect(() => {
    if (wanted !== 'ru' || hasRussian()) return;
    let alive = true;
    const go = () => void loadRussian().then(() => alive && arrived((n) => n + 1), () => {});
    go();
    window.addEventListener('online', go);
    return () => {
      alive = false;
      window.removeEventListener('online', go);
    };
  }, [wanted]);

  useEffect(() => {
    // Another tab chose a language.
    const other = (e: StorageEvent) => {
      if (e.key !== LOCALE_KEY && e.key !== null) return;
      const next = readPreferences();
      setPrefs(next);
      setWanted(browserLocale(next.mode));
    };
    window.addEventListener('storage', other);
    return () => window.removeEventListener('storage', other);
  }, []);
  useEffect(() => {
    if (prefs.mode !== 'auto') return;
    const follow = () => setWanted(browserLocale('auto'));
    window.addEventListener('languagechange', follow);
    return () => window.removeEventListener('languagechange', follow);
  }, [prefs.mode]);

  useLayoutEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const choose = useCallback((change: Partial<Preferences>) => {
    // From what is stored now, not from this page's memory of it. Without storage the choice lasts as long as the page.
    setPrefs((p) => {
      const next = { ...p, ...change };
      if ('help' in change && change.help === undefined) delete next.help;
      writePreferences(next);
      return next;
    });
    if (change.mode) setWanted(browserLocale(change.mode));
  }, []);

  const pick = useCallback((tri: Trilingual) => textIn(tri, locale), [locale]);
  const { ui, chinese } = content;
  const t = useCallback(
    (key: string, values?: Record<string, string | number>) => {
      const tri = (NEW_STRINGS as Record<string, NewString>)[key] ?? later[key] ?? ui[key] ?? (APP_STRINGS as Record<string, Trilingual>)[key];
      if (!tri) return key;
      // New strings may still wait for an approved Chinese version: they are in English until then.
      const text = (locale === 'ru' ? ((tri as NewString).ru ?? russianUi(key)) : tri[locale]) || (locale === 'zh-CN' && chinese[key]) || tri.en;
      return values ? (locale === 'ru' ? russianPlurals(text, values) : text).replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole)) : text;
    },
    [ui, chinese, locale],
  );

  const value = useMemo<LocaleState>(
    () => ({
      locale,
      mode: prefs.mode,
      setLocale: (mode) => choose({ mode }),
      readingHelp: readingHelpOf(locale, prefs),
      setReadingHelp: (h) => choose(locale === 'zh-CN' ? { zhHelp: h } : { help: h === readingHelpOf(locale, { ...prefs, help: undefined }) ? undefined : h }),
      t,
      pick,
    }),
    [locale, prefs, choose, t, pick],
  );
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const v = useContext(LocaleContext);
  if (!v) throw new Error('useLocale outside LocaleProvider');
  return v;
}

/** Language tag for a text of the content rendered in the current language. */
export const langTag = (l: UiLocale) => l;
