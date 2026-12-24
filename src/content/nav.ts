import type { Navigation } from './schemas';

export type Macro = Navigation['primary'][number];
export type NavChild = Macro['children'][number];

/**
 * navigation.json (locked, verified by checksum) reserves /dictionary/review for learner review and keeps it
 * hidden "until ready". It is ready: the app opens it here, under the name of what it does. Set to false to
 * take practice out of the menu again.
 */
export const PRACTICE_READY = true;
const PRACTICE_LABEL = { 'pt-BR': 'Praticar', en: 'Practise' };

/** A child is shown only when it carries no availability note (e.g. "phase6; hidden until ready"). */
export function visibleChildren(nav: Navigation, macro: Macro): NavChild[] {
  return macro.children
    .filter((ch) => (ch.route === '/dictionary/review' ? PRACTICE_READY || nav.flags.learnerReviewEnabled : !ch.availability))
    .map((ch) => (ch.route === '/dictionary/review' ? { ...ch, label: { ...ch.label, ...PRACTICE_LABEL } } : ch));
}

const toRegex = (pattern: string) => new RegExp(`^${pattern.replace(/:[^/]+/g, '[^/]+')}/?$`);

/** Which of the five macros a path belongs to: its own or a child's route, then navigation.match, else none. */
export function macroFor(nav: Navigation, pathname: string): string | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return 'home';
  for (const m of nav.primary) {
    if (m.route !== '/' && m.route === path) return m.id;
    if (m.children.some((ch) => ch.route === path)) return m.id;
  }
  for (const [pattern, id] of Object.entries(nav.match)) {
    if (toRegex(pattern).test(path)) return id === 'none' ? null : id;
  }
  return null;
}

/** The local tab that matches the path exactly, if any. */
export function activeChild(children: NavChild[], pathname: string): string | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  return children.find((ch) => ch.route === path)?.route ?? null;
}
