import type { Trilingual } from '../content/schemas';
import { textIn, useLocale, type UiLocale } from '../i18n/locale';

/**
 * Practice needs a language to ask in. With the interface in Chinese that is the reader's help language, so
 * that a question about 出口 is not answered by 出口 itself.
 */
export function useGloss() {
  const { locale, readingHelp } = useLocale();
  const lang: Exclude<UiLocale, 'zh-CN'> = locale === 'zh-CN' ? (readingHelp === 'pt-BR' ? 'pt-BR' : 'en') : locale;
  /** The respelling exists for readers of Portuguese and of English only. */
  const helpLang: 'pt-BR' | 'en' = lang === 'ru' ? (readingHelp === 'pt-BR' ? 'pt-BR' : 'en') : lang;
  return { lang, helpLang, gloss: (text: Trilingual) => textIn(text, lang) };
}
