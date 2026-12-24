import type { Trilingual } from '../content/schemas';
import { useLocale } from '../i18n/locale';

/**
 * Practice needs a language to ask in. With the interface in Chinese that is the reader's help language, so
 * that a question about 出口 is not answered by 出口 itself.
 */
export function useGloss() {
  const { locale, zhHelp } = useLocale();
  const lang: 'pt-BR' | 'en' = locale === 'zh-CN' ? (zhHelp === 'en' ? 'en' : 'pt-BR') : locale;
  return { lang, gloss: (text: Trilingual) => text[lang] };
}
