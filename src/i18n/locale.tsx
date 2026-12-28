import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LOCALES, type Locale, type Trilingual } from '../content/schemas';
import { APP_STRINGS } from './appStrings';
import { NEW_STRINGS, type NewString } from './newStrings';
import { useContent } from '../content/ContentProvider';

export type ReadingHelp = 'pt-BR' | 'en' | 'none';

interface LocaleState {
  locale: Locale;
  setLocale: (l: Locale) => void;
  /** Which respelling shows under Chinese. PT and EN fix their own; zh-CN lets the reader choose. */
  readingHelp: ReadingHelp;
  zhHelp: ReadingHelp;
  setZhHelp: (h: ReadingHelp) => void;
  /** ui.json key, or an app-shell key. `values` fills {name} gaps. */
  t: (key: string, values?: Record<string, string | number>) => string;
  pick: (tri: Trilingual) => string;
}

/** Strings that travel with the pages that use them (journeyGuide/strings.ts), instead of with the start of the app. */
const later: Record<string, NewString> = {};
export const addStrings = (table: Record<string, NewString>) => void Object.assign(later, table);

const LocaleContext = createContext<LocaleState | null>(null);
const KEY = 'meihua.locale.v1';

function initial(): { locale: Locale; zhHelp: ReadingHelp } {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { locale?: string; zhHelp?: string } | null;
    const locale = LOCALES.find((l) => l === saved?.locale) ?? 'pt-BR';
    const zhHelp = (['pt-BR', 'en', 'none'] as const).find((h) => h === saved?.zhHelp) ?? 'none';
    return { locale, zhHelp };
  } catch {
    return { locale: 'pt-BR', zhHelp: 'none' };
  }
}

export function LocaleProvider({ children }: { children: ReactNode }) {
  const content = useContent();
  const [{ locale, zhHelp }, setState] = useState(initial);

  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      localStorage.setItem(KEY, JSON.stringify({ locale, zhHelp }));
    } catch {
      /* storage unavailable: keep the in-memory choice */
    }
  }, [locale, zhHelp]);

  const pick = useCallback((tri: Trilingual) => tri[locale], [locale]);
  const { ui, chinese } = content;
  const t = useCallback(
    (key: string, values?: Record<string, string | number>) => {
      const tri = (NEW_STRINGS as Record<string, NewString>)[key] ?? later[key] ?? ui[key] ?? (APP_STRINGS as Record<string, Trilingual>)[key];
      if (!tri) return key;
      // New strings may still wait for an approved Chinese version: use the reader's help language.
      const text = tri[locale] || (locale === 'zh-CN' && chinese[key]) || tri[zhHelp === 'en' ? 'en' : 'pt-BR'];
      return values ? text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole)) : text;
    },
    [ui, chinese, locale, zhHelp],
  );

  const value = useMemo<LocaleState>(
    () => ({
      locale,
      setLocale: (l) => setState((s) => ({ ...s, locale: l })),
      readingHelp: locale === 'zh-CN' ? zhHelp : locale,
      zhHelp,
      setZhHelp: (h) => setState((s) => ({ ...s, zhHelp: h })),
      t,
      pick,
    }),
    [locale, zhHelp, t, pick],
  );
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const v = useContext(LocaleContext);
  if (!v) throw new Error('useLocale outside LocaleProvider');
  return v;
}

/** Language tag for a trilingual field rendered in the current locale. */
export const langTag = (l: Locale) => l;
