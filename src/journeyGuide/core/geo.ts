/**
 * One position at a time, asked for by the reader. Nothing here follows anybody, sends anything or knows streets:
 * it reads the device once, checks that the answer is recent and precise enough, and measures a straight line.
 * Positions are WGS84, as every browser gives them. Chinese maps use another system (GCJ-02), and no conversion is
 * attempted: a point only comes from the device or from an entrance somebody verified.
 */
export interface Point {
  lat: number;
  lon: number;
  crs: 'WGS84';
}
/** A reading of the device. `accuracy` is its own estimate of the error, in metres. */
export interface Fix extends Point {
  accuracy: number;
  at: number;
}
export type Verification = 'verified-entrance' | 'user-pin';
/** Something that can be measured to: marked by hand at the door, or an entrance checked by a person. */
export interface Target extends Point {
  accuracy: number;
  verification: Verification;
}
export type GeoProblem = 'denied' | 'unavailable' | 'timeout' | 'stale' | 'weak';
export class GeoError extends Error {
  readonly problem: GeoProblem;
  constructor(problem: GeoProblem) {
    super(problem);
    this.name = 'GeoError';
    this.problem = problem;
  }
}

/** Limits of this pilot. They keep a doubtful reading off the screen; they are not a promise of safety. */
export const FIX_MAX_AGE = 60_000;
export const FIX_TIMEOUT = 16_000;
export const FIX_MAX_ERROR = 80;
const EARTH_DIAMETER = 12_742_000;

export const validPoint = (p: Partial<Point> | null | undefined): p is Point =>
  p?.crs === 'WGS84' && Number.isFinite(p.lat) && Math.abs(p.lat!) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon!) <= 180 && (p.lat !== 0 || p.lon !== 0);
export const goodError = (m: unknown): m is number => typeof m === 'number' && Number.isFinite(m) && m > 0 && m <= FIX_MAX_ERROR;
/** A clock a little ahead is tolerated; a reading from the future is not. */
export const isFresh = (at: number, now = Date.now()) => Number.isFinite(at) && now - at <= FIX_MAX_AGE && at <= now + 2000;

type Raw = { coords: { latitude: number; longitude: number; accuracy: number }; timestamp: number };

export function readFix(raw: Raw, now = Date.now()): Fix {
  const p: Fix = { lat: raw.coords.latitude, lon: raw.coords.longitude, accuracy: raw.coords.accuracy, at: raw.timestamp, crs: 'WGS84' };
  if (!validPoint(p) || !isFresh(p.at, now)) throw new GeoError('stale');
  if (!goodError(p.accuracy)) throw new GeoError('weak');
  return p;
}

export type Locator = Pick<Geolocation, 'getCurrentPosition'>;
const REFUSED: Record<number, GeoProblem> = { 1: 'denied', 2: 'unavailable', 3: 'timeout' };

/** Asks the device where it is, once. Only ever called from a tap. */
export function locate(geo: Locator | undefined = globalThis.navigator?.geolocation): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!geo) return reject(new GeoError('unavailable'));
    geo.getCurrentPosition(
      (raw) => {
        try {
          resolve(readFix(raw));
        } catch (e) {
          reject(e);
        }
      },
      (e) => reject(new GeoError(REFUSED[e.code] ?? 'unavailable')),
      { enableHighAccuracy: true, maximumAge: 0, timeout: FIX_TIMEOUT },
    );
  });
}

export interface Distance {
  /** In a straight line, over roofs and rivers. */
  meters: number;
  uncertainty: number;
  /** Nearer than the two errors added up: no number means anything. */
  indeterminate: boolean;
}

export function distance(from: Fix, to: Target, now = Date.now()): Distance | null {
  if (!validPoint(from) || !validPoint(to) || !['verified-entrance', 'user-pin'].includes(to.verification)) return null;
  if (!isFresh(from.at, now) || !goodError(from.accuracy) || !goodError(to.accuracy)) return null;
  const rad = Math.PI / 180;
  const h = Math.sin(((to.lat - from.lat) * rad) / 2) ** 2 + Math.cos(from.lat * rad) * Math.cos(to.lat * rad) * Math.sin(((to.lon - from.lon) * rad) / 2) ** 2;
  const meters = EARTH_DIAMETER * Math.asin(Math.sqrt(Math.min(1, h)));
  const uncertainty = Math.ceil(from.accuracy + to.accuracy);
  return { meters: Math.round(meters), uncertainty, indeterminate: meters <= uncertainty };
}

/** A waypoint file for a map app. Only points marked by hand or verified go in; an empty file is an error. */
export function gpx(points: (Target & { label: string })[]): string {
  const safe = (s: string) =>
    s
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f]/g, ' ')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  const good = points.filter((p) => validPoint(p) && ['verified-entrance', 'user-pin'].includes(p.verification) && goodError(p.accuracy));
  if (!good.length) throw new Error('empty');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Meihua" xmlns="http://www.topografix.com/GPX/1/1">\n' +
    good.map((p) => `  <wpt lat="${p.lat}" lon="${p.lon}"><name>${safe(p.label)}</name></wpt>\n`).join('') +
    '</gpx>\n'
  );
}
