import type { PartKey } from './store';

/**
 * Content is loaded by domain, when a page asks for it. A file can serve two domains and is
 * still fetched once. A domain that fails leaves the others usable.
 */
export const DOMAINS = {
  /** Shell: navigation, interface strings, route order, pitch drawings, picture list. */
  CORE: ['core'],
  /** Characters, words, expressions and their reading guides; also the search index. */
  DICTIONARY: ['dictionary'],
  /** Which clips exist. Small, so a page never waits for it. */
  AUDIO: ['audioIndex'],
  /** Radicals, components, occurrences, routes, variants, editorial notes. */
  KNOWLEDGE: ['radicals', 'graph', 'notes', 'variants'],
  /** Scenes, phrase cards and sample dialogues. */
  TRAVEL: ['scenes', 'travelExt', 'dialogues'],
  /** Study situations and the phrases each sign suggests: asked for by a scene, a chosen city or a search among the scenes. Pages work without them. */
  SITUATIONS: ['situations', 'sceneSigns'],
  /** City pages: sights, credits, and the names of the scenes and topics they link to. */
  JOURNEY: ['journeyExt', 'scenes', 'culture', 'sources', 'media', 'localMedia'],
  /** Topics, articles, sources and pictures. */
  CULTURE: ['culture', 'cultureExt', 'periods', 'sources', 'media', 'localMedia'],
  /** Study lines and themes; the recording's own files are read by the song player. */
  MUSIC: ['music', 'songIndex'],
  PRONUNCIATION: ['tones', 'syllables', 'phonetics'],
  /** Stroke practice is switched off (navigation.json), so nothing asks for this at start. */
  WRITING: ['writing', 'strokes'],
} as const satisfies Record<string, readonly PartKey[]>;

export type Domain = keyof typeof DOMAINS;
export const ALL_DOMAINS = Object.keys(DOMAINS) as Domain[];

/** The domain that is asked for when a page reads a field nobody requested yet. */
export function domainOf(file: PartKey): Domain {
  return ALL_DOMAINS.find((d) => (DOMAINS[d] as readonly PartKey[]).includes(file))!;
}

/** What the "back to …" bar needs to name the place a reader came from (components/ReturnBar). */
export function domainsForReturn(token: string | null): Domain[] {
  switch (token?.split(':')[0]) {
    case 'song':
      return ['MUSIC'];
    case 'scene':
      return ['TRAVEL'];
    case 'culture':
      return ['CULTURE'];
    default:
      return [];
  }
}

/** Content for a path, requested before React starts so that page and data arrive together. */
export function domainsForPath(pathname: string, search = ''): Domain[] {
  const [, a = '', b] = pathname.split('/');
  const back = domainsForReturn(new URLSearchParams(search).get('ret'));
  switch (a) {
    case 'song':
      return ['DICTIONARY', 'MUSIC', 'KNOWLEDGE'];
    case 'e':
    case 'g':
    case 'radicals':
    case 'radical':
    case 'routes':
    case 'search':
      return ['DICTIONARY', 'KNOWLEDGE', ...back];
    case 'dictionary':
      return b === 'review' ? ['DICTIONARY', 'KNOWLEDGE', ...back] : ['DICTIONARY'];
    case 'pronunciation':
      return ['DICTIONARY', 'KNOWLEDGE', 'PRONUNCIATION'];
    case 'journey':
      // The calendar and the preparation only need the names of the cities.
      return b && b !== 'plan' && b !== 'prepare' ? ['DICTIONARY', 'JOURNEY'] : ['DICTIONARY'];
    case 'travel':
    case 'pocket':
      return ['DICTIONARY', 'TRAVEL'];
    case 'culture':
      return b ? ['CULTURE', 'DICTIONARY'] : ['CULTURE'];
    default:
      return ['DICTIONARY'];
  }
}
