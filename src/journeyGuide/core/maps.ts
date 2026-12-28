/**
 * Ways out to a map app. Only words travel in the address, never a position, and only when the reader taps the link:
 * the search is then shared with that provider and usually needs the network.
 * Amap:  https://lbs.amap.com/api/uri-api/guide/search/search (keyword, city, callnative; `src` is optional and left out)
 * Apple: https://developer.apple.com/library/archive/featuredarticles/iPhoneURLScheme_Reference/MapLinks/MapLinks.html
 */
export type MapApp = 'amap' | 'apple';
export type Device = 'ios' | 'android' | 'desktop';
export interface MapSearch {
  /** The name exactly as it is written in Chinese. */
  zh: string;
  /** The city or county to look in, in Chinese. */
  area: string;
  /** The same search in one line, for a map without a field for the city. */
  full: string;
}
export interface MapLink {
  app: MapApp;
  /** The product's own name, the same in every language. */
  name: string;
  href: string;
}

export function mapLinks({ zh, area, full }: MapSearch, device: Device = 'ios'): MapLink[] {
  const enc = encodeURIComponent;
  const amap: MapLink = { app: 'amap', name: 'Amap', href: `https://uri.amap.com/search?keyword=${enc(zh)}&city=${enc(area)}&callnative=1` };
  const apple: MapLink = { app: 'apple', name: 'Apple Maps', href: `https://maps.apple.com/?q=${enc(full)}` };
  // Apple Maps has no app on Android; there the page would open in the browser, so Amap stands alone.
  return device === 'android' ? [amap] : [amap, apple];
}

/** What the device calls itself. An iPad asks for desktop pages, so its touch points give it away. */
export function deviceOf(nav: { userAgent: string; platform?: string; maxTouchPoints?: number }): Device {
  if (/iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1)) return 'ios';
  return /Android/.test(nav.userAgent) ? 'android' : 'desktop';
}
