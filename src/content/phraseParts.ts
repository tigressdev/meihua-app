import type { UiLocale } from '../i18n/preferences';

export interface PhrasePart {
  zh: string;
  gloss: Record<UiLocale, string>;
}
const part = (zh: string, pt: string, en: string, ru: string, own: string): PhrasePart => ({ zh, gloss: { 'pt-BR': pt, en, ru, 'zh-CN': own } });

/**
 * Six phrases taken apart, as the kit of the word cards delivered them. The parts follow the order of the Chinese;
 * punctuation is left out. Nothing here is derived: a phrase that is not listed is shown whole.
 */
const PARTS: Record<string, PhrasePart[]> = {
  E7001: [part('您', 'você (formal)', 'you (polite)', 'вы', '敬称'), part('是', 'ser', 'be', 'быть', '是'), part('哪国人', 'de que país', 'from which country', 'из какой страны', '哪个国家的人')],
  E7002: [part('我', 'eu', 'I', 'я', '我'), part('是', 'sou', 'am', 'быть', '是'), part('巴西', 'Brasil', 'Brazil', 'Бразилия', '巴西'), part('人', 'pessoa', 'person', 'человек', '人')],
  E0013: [part('我', 'eu', 'I', 'я', '我'), part('来自', 'venho de', 'come from', 'родом из', '从…来'), part('巴西', 'Brasil', 'Brazil', 'Бразилия', '巴西')],
  E7004: [part('请', 'por favor', 'please', 'пожалуйста', '礼貌用语'), part('给我', 'me dê', 'give me', 'дайте мне', '给我'), part('一份', 'uma porção', 'one serving', 'одну порцию', '一份'), part('生煎包', 'pãezinhos', 'pan-fried buns', 'жареные булочки', '生煎包')],
  E7009: [part('这个', 'isto', 'this', 'это', '这个'), part('怎么', 'como', 'how', 'как', '如何'), part('吃', 'comer', 'eat', 'есть', '吃')],
  E7011: [part('可以', 'podemos', 'can we', 'можно', '可以'), part('分开', 'separado', 'separately', 'отдельно', '分别'), part('结账', 'pagar a conta', 'pay the bill', 'заплатить', '付款'), part('吗', 'pergunta', 'question', 'вопрос', '疑问')],
};
export const phraseParts = (id: string): PhrasePart[] | undefined => PARTS[id];
export const PHRASES_WITH_PARTS = Object.keys(PARTS);
