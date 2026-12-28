import type { Trilingual } from '../content/schemas';
import { UI_LOCALES, type UiLocale } from '../i18n/preferences';
import rows from './tour.json';

/** The first visit has four steps: the invitation, the flower, the two characters and Nanjing. */
export const STEPS = 4;
export type Step = 0 | 1 | 2 | 3;

interface Page {
  title: string;
  body: string;
  go: string;
  back: string;
}
export interface TourCopy {
  /** In step 0, `back` leaves the tour; in step 3, it goes to the dictionary. */
  steps: readonly [Page, Page, Page, Page];
  gloss: { mei: string; hua: string };
  exit: string;
  again: string;
}

/** Texts as Helen delivered them (tour.json, in rows), under names. The order of a row is known here and nowhere else. */
function named(r: string[][]): TourCopy {
  const page = ([title, body, go, back]: string[]): Page => ({ title: title!, body: body!, go: go!, back: back! });
  const [invite, flower, name, city] = r as [string[], string[], string[], string[]];
  return { steps: [page(invite), page(flower), page(name), page(city)], gloss: { mei: name[4]!, hua: name[5]! }, exit: city[4]!, again: city[5]! };
}
export const TOUR = Object.fromEntries(UI_LOCALES.map((l) => [l, named(rows[l])])) as Record<UiLocale, TourCopy>;

/** What the package asked for without writing it: names for screen readers, resuming, and the two hints on the hill's card. */
export const LABELS = {
  name: { 'pt-BR': 'Passeio com a Xiaomei', en: 'Tour with Xiaomei', ru: 'Экскурсия с Сяомэй', 'zh-CN': '小梅导览' },
  step: { 'pt-BR': 'Etapa {n} de {m}', en: 'Step {n} of {m}', ru: 'Шаг {n} из {m}', 'zh-CN': '第 {n} 步，共 {m} 步' },
  resume: { 'pt-BR': 'Continuar o passeio', en: 'Continue the tour', ru: 'Продолжить экскурсию', 'zh-CN': '继续导览' },
  altXiaomei: {
    'pt-BR': 'Xiaomei, de cabelo preso com flores, estende a mão para um ramo de ameixeira.',
    en: 'Xiaomei, flowers in her pinned-up hair, holds out a hand to a plum branch.',
    ru: 'Сяомэй с цветами в собранных волосах протягивает руку к ветке сливы.',
    'zh-CN': '小梅头上戴着花，向一枝梅花伸出手。',
  },
  altFlower: {
    'pt-BR': 'Pintura de um ramo de ameixeira com botões vermelhos e flores brancas; uma flor está circulada.',
    en: 'Painting of a plum branch with red buds and white flowers; one flower is circled.',
    ru: 'Рисунок ветки сливы с красными бутонами и белыми цветами; один цветок обведён.',
    'zh-CN': '画里有一枝梅花，花是白色的。',
  },
  cityArt: { 'pt-BR': 'Ilustração de Nanjing', en: 'Illustration of Nanjing', ru: 'Иллюстрация: Нанкин', 'zh-CN': '南京插画' },
  /** Helen's title for a trip that does not go through Nanjing. */
  offRoute: { 'pt-BR': 'Uma parada em Nanjing', en: 'A stop in Nanjing', ru: 'Остановка в Нанкине', 'zh-CN': '南京一站' },
  noHill: { 'pt-BR': 'A colina não está no guia agora. Esta é a página de Nanjing.', en: 'The hill is not in the guide right now. This is the page of Nanjing.', ru: 'Холма сейчас нет в путеводителе. Это страница Нанкина.', 'zh-CN': '指南里暂时没有梅花山。这是南京的页面。' },
  hints: { 'pt-BR': 'Dicas da Xiaomei', en: 'Tips from Xiaomei', ru: 'Подсказки Сяомэй', 'zh-CN': '小梅的提示' },
  hintSave: { 'pt-BR': 'guarda este lugar no filtro Salvos.', en: 'keeps this place under the Saved filter.', ru: 'место останется в фильтре «Сохранённые».', 'zh-CN': '把这里加入收藏，以后方便查找。' },
  hintMap: { 'pt-BR': 'mostra os aplicativos de mapa. Você escolhe se quer abrir um.', en: 'lists map apps. You choose whether to open one.', ru: 'покажет карты. Открывать их или нет, решаете вы.', 'zh-CN': '会列出地图应用，不会自动打开。' },
} satisfies Record<string, Trilingual & { ru: string }>;
export type Label = keyof typeof LABELS;

export const label = (key: Label, locale: UiLocale, values: Record<string, number> = {}): string => LABELS[key][locale].replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole));
