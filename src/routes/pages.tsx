import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

/**
 * Every page is its own download, except the dictionary (the app opens there). `preload` fetches the code
 * ahead of a tap: on pointer-over of a menu item, or while the app is idle.
 */
type Page = LazyExoticComponent<ComponentType> & { preload: () => Promise<unknown> };

function page<M>(load: () => Promise<M>, pick: (m: M) => ComponentType): Page {
  let once: Promise<M> | null = null;
  // A failed download (offline, or a new version replaced the file) must be asked for again next time.
  const get = () =>
    (once ??= load().catch((e: unknown) => {
      once = null;
      throw e;
    }));
  return Object.assign(lazy(() => get().then((m) => ({ default: pick(m) }))), { preload: get });
}

const entry = () => import('./EntryPage');
const glyph = () => import('./GlyphPage');
const song = () => import('./Song');
const routes = () => import('./RoutesPage');
const hanzi = () => import('./HanziLab');
const journey = () => import('./Journey');
// journeyGuide/flag.ts, spelled out here: only then does a build leave out the page it will never ask for.
const city = () => (import.meta.env.VITE_JOURNEY_GUIDE === 'off' ? import('./CityClassic') : import('./City'));
const trip = () => (import.meta.env.VITE_JOURNEY_GUIDE === 'off' ? Promise.reject(new Error('This build has no travel guide.')) : import('./Trip'));
const travel = () => import('./Travel');
const culture = () => import('./Culture');
const radicals = () => import('./Radicals');
const pronunciation = () => import('./Pronunciation');
const writing = () => import('./Writing');
const review = () => import('./Review');
const offline = () => import('./Offline');
const settings = () => import('./Settings');
const pocket = () => import('./Pocket');
const practice = () => import('./Practice');

export const EntryPage = page(entry, (m) => m.EntryPage);
export const GlyphPage = page(glyph, (m) => m.GlyphPage);
export const Song = page(song, (m) => m.Song);
export const RoutesPage = page(routes, (m) => m.RoutesPage);
export const HanziLab = page(hanzi, (m) => m.HanziLab);
export const Journey = page(journey, (m) => m.Journey);
export const City = page(city, (m) => m.City);
export const PlanPage = page(trip, (m) => m.PlanPage);
export const PreparePage = page(trip, (m) => m.PreparePage);
export const Passport = page(journey, (m) => m.Passport);
export const Travel = page(travel, (m) => m.Travel);
export const SceneView = page(travel, (m) => m.SceneView);
export const Culture = page(culture, (m) => m.Culture);
export const CultureTopic = page(culture, (m) => m.CultureTopic);
export const CultureArticle = page(culture, (m) => m.CultureArticle);
export const Radicals = page(radicals, (m) => m.Radicals);
export const RadicalPage = page(radicals, (m) => m.RadicalPage);
export const Pronunciation = page(pronunciation, (m) => m.Pronunciation);
export const WritingIndex = page(writing, (m) => m.WritingIndex);
export const WritingPage = page(writing, (m) => m.WritingPage);
export const Review = page(review, (m) => m.Review);
export const OfflinePage = page(offline, (m) => m.OfflinePage);
export const SettingsPage = page(settings, (m) => m.SettingsPage);
export const Pocket = page(pocket, (m) => m.Pocket);
export const Practice = page(practice, (m) => m.Practice);

const FIRST: Record<string, Page> = {
  e: EntryPage,
  g: GlyphPage,
  song: Song,
  routes: RoutesPage,
  hanzi: HanziLab,
  journey: Journey,
  passport: Passport,
  travel: Travel,
  culture: Culture,
  radicals: Radicals,
  radical: RadicalPage,
  pronunciation: Pronunciation,
  offline: OfflinePage,
  settings: SettingsPage,
  pocket: Pocket,
};

/** Starts downloading the code of a path. Silent: the page itself reports a failure if it is really opened. */
export function preloadPage(pathname: string) {
  const [, a = '', b] = pathname.split('/');
  const inside = a === 'journey' && b ? (b === 'plan' || b === 'prepare' ? PlanPage : City) : undefined;
  void (inside ?? FIRST[a])?.preload().catch(() => {});
}
