import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { PATHS } from '../../components/Icon';
import { realContent } from '../../test/content';
import { guide } from '../data';
import { addDays, chinaDate, dayLabel, daysBetween, isDay, untilTomorrow } from './chinaTime';
import { distance, FIX_MAX_AGE, GeoError, gpx, locate, readFix, type Fix, type Locator, type Target } from './geo';
import { byMood, guideProblems, isSameSpot, type Guide } from './guide';
import { deviceOf, mapLinks } from './maps';
import { readPrivate, writePrivate, type Pin } from './privateFile';
import * as T from './trip';

const file = (p: string) => readFileSync(join(process.cwd(), 'src/journeyGuide', p), 'utf8');
/** Invented hotels, in a month that is nobody's trip. */
const example = file('test/trip.json');
const raw = JSON.parse(example) as Record<string, unknown> & { days: Record<string, unknown>[]; stays: Record<string, unknown>[] };
const trip = (): T.Trip => {
  const r = T.checkTrip(structuredClone(raw), guide);
  if (!r.ok) throw new Error(r.problem);
  return r.trip;
};
const plan = () => T.planOf(trip(), 1000);
const idsOn = (p: T.Trip, date: string) => p.days.find((d) => d.date === date)!.ids;
const every = (p: T.Trip) => p.days.flatMap((d) => d.ids);

describe('the guide', () => {
  it('has 61 places in the eleven cities, all pointing at things the app has', async () => {
    const c = await realContent();
    const cities = new Map(c.journey.map((s) => [s.city, { art: s.art, highlights: (c.cityExt.get(s.city)?.highlights ?? []).map((h) => h.id) }]));
    expect(guideProblems(JSON.parse(file('data/guide.json')), { cities, icons: Object.keys(PATHS) })).toEqual([]);
    expect(guide.guide.cities.flatMap((x) => x.places)).toHaveLength(61);
    // Shown in the order of the itinerary, where Shanghai is last whatever its number.
    expect(guide.guide.cities.map((x) => x.cityId)).toEqual(c.journey.map((s) => s.city));
  });

  it('finds what is wrong with a file', () => {
    const broken = JSON.parse(file('data/guide.json')) as Guide;
    const [a, b] = broken.cities[0]!.places as [Guide['cities'][0]['places'][0], Guide['cities'][0]['places'][0]];
    (a as { coordinates: unknown }).coordinates = { lat: 39.9, lon: 116.4 };
    a.sourceUrls = ['javascript:alert(1)'];
    b.partOf = 'W0003-poi-13';
    b.id = a.id;
    const said = guideProblems(broken).join('\n');
    expect(said).toMatch(/an id appears twice/);
    expect(said).toMatch(/position that was not verified/);
    expect(said).toMatch(/no https source/);
    expect(said).toMatch(/not in this city/);
    expect(guideProblems({ schema: 'other' })).toHaveLength(1);
  });

  it('knows steps, choices and extras', () => {
    expect(guide.steps('W0004-poi-02')).toEqual(['W0004-poi-04', 'W0004-poi-05', 'W0004-poi-06']);
    expect(guide.head('W0003-poi-14')).toBe('W0003-poi-13');
    expect(guide.options('W0003-poi-06').sort()).toEqual(['W0003-poi-06', 'W0003-poi-12']);
    expect(guide.options('W0003-poi-01')).toEqual([]);
    // Written down as "alternative", but it is one side of a choice: choosing it does not make the day free.
    expect(guide.isOptional('W0003-poi-06')).toBe(false);
    expect(guide.isOptional('W0003-poi-10')).toBe(true);
  });

  it('filters by mood without changing the order', () => {
    const all = guide.city('W0003')!.places;
    const tech = byMood(all, 'tech');
    expect(tech.length).toBeGreaterThan(0);
    expect(tech.length).toBeLessThan(all.length);
    expect(all.filter((p) => tech.includes(p))).toEqual(tech);
    expect(byMood(all, null)).toBe(all);
  });

  it('calls a sight the same place only when its name says so', async () => {
    const c = await realContent();
    const same = guide.guide.cities.flatMap((x) =>
      x.places.flatMap((p) => {
        const h = c.cityExt.get(x.cityId)?.highlights.find((y) => y.id === p.relatedHighlightId);
        return h && isSameSpot(p, h.title) ? [p.id] : [];
      }),
    );
    expect(same.sort()).toEqual(['W0001-poi-01', 'W0001-poi-02', 'W0001-poi-04', 'W0002-poi-03', 'W0003-poi-01', 'W0003-poi-09', 'W0004-poi-02', 'W0010-poi-01']);
  });
});

describe('days in China', () => {
  it('turns the day at midnight in Shanghai, not at midnight here', () => {
    expect(chinaDate(new Date('2031-05-07T15:59:59Z'))).toBe('2031-05-07');
    expect(chinaDate(new Date('2031-05-07T16:00:00Z'))).toBe('2031-05-08');
    // In São Paulo it is still the evening before.
    expect(chinaDate(new Date('2031-05-07T21:00:00-03:00'))).toBe('2031-05-08');
    expect(untilTomorrow(Date.parse('2031-05-07T15:59:00Z'))).toBe(60_000);
  });
  it('counts and names days without moving them', () => {
    expect([isDay('2031-02-28'), isDay('2031-02-29'), isDay('2031-2-1'), isDay(20310201), isDay('2031-02-28T00:00')]).toEqual([true, false, false, false, false]);
    expect(addDays('2031-02-28', 1)).toBe('2031-03-01');
    expect(daysBetween('2031-05-02', '2031-05-11')).toBe(9);
    expect(dayLabel('2031-05-07', 'en', { weekday: 'long', day: 'numeric' })).toContain('Wednesday');
  });
});

describe('position', () => {
  const now = 1_900_000_000_000;
  const reading = (over: Partial<Fix> = {}): Fix => ({ lat: 10, lon: 20, crs: 'WGS84', accuracy: 12, at: now, ...over });
  const mark = (over: Partial<Target> = {}): Target => ({ lat: 10, lon: 20.01, crs: 'WGS84', accuracy: 10, verification: 'user-pin', ...over });
  const from = (coords: object, timestamp = Date.now()) => ({ getCurrentPosition: (ok: PositionCallback) => ok({ coords, timestamp } as GeolocationPosition) }) as Locator;
  const refusing = (code: number) => ({ getCurrentPosition: (_: unknown, no: PositionErrorCallback) => no({ code } as GeolocationPositionError) }) as Locator;
  const problem = (p: Promise<unknown>) => p.then(() => 'none', (e: GeoError) => e.problem);

  it('asks once, for a new and precise reading', async () => {
    const spy = vi.fn((ok: PositionCallback) => ok({ coords: { latitude: 10, longitude: 20, accuracy: 9 }, timestamp: Date.now() } as GeolocationPosition));
    await expect(locate({ getCurrentPosition: spy } as unknown as Locator)).resolves.toMatchObject({ lat: 10, lon: 20, accuracy: 9, crs: 'WGS84' });
    expect(spy.mock.calls[0]![2 as never]).toEqual({ enableHighAccuracy: true, maximumAge: 0, timeout: 16_000 });
  });
  it('names every refusal', async () => {
    expect(await Promise.all([1, 2, 3, 9].map((n) => problem(locate(refusing(n)))))).toEqual(['denied', 'unavailable', 'timeout', 'unavailable']);
    expect(await problem(locate(undefined))).toBe('unavailable');
    expect(await problem(locate(from({ latitude: 10, longitude: 20, accuracy: 81 })))).toBe('weak');
    expect(await problem(locate(from({ latitude: 10, longitude: 20, accuracy: 0 })))).toBe('weak');
    expect(await problem(locate(from({ latitude: 10, longitude: 20, accuracy: 5 }, Date.now() - 61_000)))).toBe('stale');
    expect(await problem(locate(from({ latitude: 0, longitude: 0, accuracy: 5 })))).toBe('stale');
    expect(() => readFix({ coords: { latitude: 10, longitude: 20, accuracy: 5 }, timestamp: now + 5000 }, now)).toThrow('stale');
  });
  it('measures a straight line and says when it means nothing', () => {
    const d = distance(reading(), mark(), now)!;
    expect(d.meters).toBeGreaterThan(1080);
    expect(d.meters).toBeLessThan(1110);
    expect(d).toMatchObject({ uncertainty: 22, indeterminate: false });
    expect(distance(reading(), mark({ lon: 20.0001 }), now)).toMatchObject({ indeterminate: true });
  });
  it('gives no distance to a place nobody verified, to another coordinate system, nor from an old reading', () => {
    expect(distance(reading(), mark({ verification: 'search-only' as never }), now)).toBeNull();
    expect(distance(reading(), mark({ crs: 'GCJ02' as never }), now)).toBeNull();
    expect(distance(reading({ at: now - FIX_MAX_AGE - 1 }), mark(), now)).toBeNull();
    expect(distance(reading(), mark({ accuracy: 200 }), now)).toBeNull();
    expect(distance(reading({ lat: Number.NaN }), mark(), now)).toBeNull();
  });
  it('writes a waypoint only for a marked point, with its name escaped', () => {
    const text = gpx([{ ...mark(), label: 'Porta <A> & B\u0007' }]);
    expect(text).toContain('<wpt lat="10" lon="20.01"><name>Porta &lt;A&gt; &amp; B </name></wpt>');
    expect(new DOMParser().parseFromString(text, 'application/xml').querySelectorAll('wpt')).toHaveLength(1);
    expect(() => gpx([])).toThrow('empty');
    expect(() => gpx([{ ...mark({ verification: 'search-only' as never }), label: 'x' }])).toThrow('empty');
  });
});

describe('ways out to a map', () => {
  it('sends the Chinese name and nothing about where she is', () => {
    const p = guide.place('W0003-poi-13')!;
    const links = mapLinks({ zh: p.name['zh-CN'], area: guide.city('W0003')!.searchArea, full: p.queryZh });
    expect(links.map((l) => l.app)).toEqual(['amap', 'apple']);
    const amap = new URL(links[0]!.href);
    expect(amap.origin + amap.pathname).toBe('https://uri.amap.com/search');
    expect(Object.fromEntries(amap.searchParams)).toEqual({ keyword: p.name['zh-CN'], city: '上海', callnative: '1' });
    const apple = new URL(links[1]!.href);
    expect([apple.host, apple.searchParams.get('q')]).toEqual(['maps.apple.com', p.queryZh]);
    for (const l of links) expect(decodeURIComponent(l.href)).not.toMatch(/\d+\.\d{3,}/);
  });
  it('offers Amap alone on Android, and recognises an iPad that asks for desktop pages', () => {
    expect(mapLinks({ zh: '外滩', area: '上海', full: '上海 外滩' }, 'android').map((l) => l.app)).toEqual(['amap']);
    expect(deviceOf({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)' })).toBe('ios');
    expect(deviceOf({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe('ios');
    expect(deviceOf({ userAgent: 'Mozilla/5.0 (Macintosh)', platform: 'MacIntel', maxTouchPoints: 0 })).toBe('desktop');
    expect(deviceOf({ userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel)' })).toBe('android');
  });
});

describe('reading a trip', () => {
  const refused = (change: (t: typeof raw) => void) => {
    const t = structuredClone(raw);
    change(t);
    const r = T.checkTrip(t, guide);
    return r.ok ? 'accepted' : `${r.problem}${r.at ? ` @${r.at}` : ''}`;
  };
  it('takes the fields it knows and no others', () => {
    const t = structuredClone(raw);
    Object.assign(t, { secret: 'x' });
    Object.assign(t.days[0]!, { html: '<b>x</b>', note: '  com\u0007 sinal\n ' });
    Object.assign(t.stays[0]!, { pin: '1234', booking: 'ABC' });
    const r = T.checkTrip(t, guide);
    expect(r.ok).toBe(true);
    const text = JSON.stringify(r);
    expect(text).not.toMatch(/secret|html|1234|ABC/);
    expect(r.ok && r.trip.days[0]!.note).toBe('com sinal');
    expect(r.ok && r.trip.stays.map((s) => s.id)).toEqual(['W0004.2031-05-02', 'W0008.2031-05-05', 'W0003.2031-05-07']);
  });
  it('refuses the whole file for one wrong value, and says where', () => {
    expect(refused((t) => (t.schema = 'meihua.trip/9'))).toBe('format');
    expect(refused((t) => (t.timeZone = 'America/Sao_Paulo'))).toBe('zone');
    expect(refused((t) => (t.days = []))).toBe('days');
    expect(refused((t) => (t.days[2]!.date = '2031-05-32'))).toBe('day @3');
    expect(refused((t) => (t.days[2]!.date = '2031-05-03'))).toBe('day @2031-05-03');
    expect(refused((t) => (t.days[1]!.ids = ['W0004-poi-99']))).toBe('place @2031-05-03');
    expect(refused((t) => (t.days[1]!.ids = ['W0004-poi-02', 'W0004-poi-02']))).toBe('repeated @2031-05-03');
    expect(refused((t) => (t.days[1]!.ids = [{ toString: () => 'W0004-poi-02' }]))).toBe('place @2031-05-03');
    expect(refused((t) => (t.days[0]!.note = 'x'.repeat(501)))).toBe('note @2031-05-02');
    expect(refused((t) => (t.stays[1]!.cityId = 'W9999'))).toBe('stay @2');
    expect(refused((t) => (t.stays[1]!.end = t.stays[1]!.start))).toBe('stay @2');
    expect(refused((t) => (t.stays[1]!.status = 'sure'))).toBe('stay @2');
    expect(refused((t) => (t.stays = Array.from({ length: 151 }, () => raw.stays[0]!)))).toBe('stays');
    expect([null, [], 'x', 7].map((x) => T.checkTrip(x, guide).ok)).toEqual([false, false, false, false]);
  });
  it('lists the doubts before anything is stored', () => {
    const found = T.reviewTrip(trip(), guide);
    expect(found).toContainEqual({ kind: 'choice', date: '2031-05-05', ids: ['W0008-poi-03', 'W0008-poi-04'] });
    expect(found).toContainEqual({ kind: 'stay-confirm', stayId: 'W0004.2031-05-02' });
    expect(found).toContainEqual({ kind: 'stay-address', stayId: 'W0003.2031-05-07' });
    expect(found.some((f) => f.kind === 'no-stay')).toBe(false);
    const messy = trip();
    messy.days[2]!.ids = ['W0003-poi-01', 'W0004-poi-05'];
    messy.stays[1]!.start = '2031-05-04';
    messy.stays[2]!.start = '2031-05-08';
    const kinds = T.reviewTrip(messy, guide).map((f) => f.kind);
    expect(kinds).toEqual(expect.arrayContaining(['two-cities', 'step-alone', 'place-twice', 'stay-overlap', 'no-stay']));
  });
});

describe('where she sleeps', () => {
  it('has two hotels on the day of changing', () => {
    const { from, to } = T.staysAround(trip().stays, '2031-05-05');
    expect([from?.cityId, to?.cityId]).toEqual(['W0004', 'W0008']);
  });
  it('never carries a hotel over to a night it does not cover', () => {
    const stays = trip().stays;
    expect(T.staysAround(stays, '2031-05-01')).toEqual({ from: null, to: null });
    expect(T.staysAround(stays, '2031-05-11').to).toBeNull();
    expect(T.staysAround(stays, '2031-05-11').from?.cityId).toBe('W0003');
  });
  it('is a base only when confirmed and with an address', () => {
    const [review, confirmed, tentative] = trip().stays as [T.Stay, T.Stay, T.Stay];
    expect([review, confirmed, tentative].map(T.isBase)).toEqual([false, true, false]);
    expect([review, confirmed, tentative].map(T.missingIn)).toEqual(['confirm', null, 'address']);
    expect(T.isBase({ ...confirmed, address: null })).toBe(false);
    expect(T.stayProblem({ ...tentative, status: 'confirmed' }, guide)).toBe('address');
    expect(T.stayProblem({ ...tentative, zh: '', status: 'confirmed', address: '示例路' }, guide)).toBe('zh');
    expect(T.stayProblem({ ...tentative, end: tentative.start }, guide)).toBe('dates');
    expect(T.stayProblem({ ...tentative, title: ' ', zh: '' }, guide)).toBe('name');
    expect(T.stayProblem(tentative, guide)).toBeNull();
  });
  it('keeps its id when edited, and gets a new one when added twice', () => {
    const p = plan();
    const again = T.putStay(p, { ...p.stays[0]!, id: undefined, title: 'Outro' } as T.StayDraft);
    expect(again.stays.map((s) => s.id)).toEqual(['W0004.2031-05-02', 'W0004.2031-05-02.2', 'W0008.2031-05-05', 'W0003.2031-05-07']);
    const edited = T.putStay(p, { ...p.stays[0]!, start: '2031-05-01' });
    expect(edited.stays[0]).toMatchObject({ id: 'W0004.2031-05-02', start: '2031-05-01' });
    expect(T.dropStay(p, 'W0008.2031-05-05').stays).toHaveLength(2);
  });
});

describe('a day', () => {
  const never = () => false;
  it('groups steps under their place and options under one choice', () => {
    const [park] = T.blocksOf(guide, idsOn(trip(), '2031-05-03'));
    expect(park).toMatchObject({ kind: 'place', id: 'W0004-poi-02', steps: ['W0004-poi-04', 'W0004-poi-05', 'W0004-poi-06'], skipped: [], optional: false });
    const blocks = T.blocksOf(guide, idsOn(trip(), '2031-05-05'));
    expect(blocks.map((b) => [b.kind, b.ids.length])).toEqual([['choice', 2], ['place', 1]]);
  });
  it('is free when only extras are written on it, and never turns them into plans', () => {
    const v = T.dayView(trip(), guide, '2031-05-09');
    expect(v.commitments).toEqual([]);
    expect(v.optional.map((b) => b.id)).toEqual(['W0003-poi-10', 'W0003-poi-15']);
    expect(T.nextStep({ ...v, to: null }, never, '2031-05-09')).toEqual({ kind: 'free' });
  });
  it('has two cities on a day of travel, the one with visits first', () => {
    expect(T.dayView(trip(), guide, '2031-05-07').cities).toEqual(['W0003', 'W0008']);
    expect(T.dayView(trip(), guide, '2031-05-04').cities).toEqual(['W0004']);
    expect(T.dayView({ days: [{ date: '2031-05-04', ids: [] }], stays: [] }, guide, '2031-05-04').cities).toEqual([]);
  });
  it('knows whether the trip is ahead, under way or over', () => {
    expect(['2031-05-01', '2031-05-02', '2031-05-11', '2031-05-12'].map((d) => T.phaseOf(trip(), d))).toEqual(['before', 'during', 'during', 'after']);
    expect(T.phaseOf({ days: [], stays: [] }, '2031-05-01')).toBeNull();
  });
  it('puts one decision in front', () => {
    const t = trip();
    const step = (date: string, today: string, seen: string[] = []) => T.nextStep(T.dayView(t, guide, date), (id) => seen.includes(id), today);
    // Planning ahead: where to sleep comes first.
    expect(step('2031-05-07', '2031-04-01')).toMatchObject({ kind: 'stay', missing: 'address' });
    expect(step('2031-05-05', '2031-04-01')).toMatchObject({ kind: 'choose' });
    // On the day: the next door, and the hotel only when the visits are over.
    expect(step('2031-05-07', '2031-05-07')).toMatchObject({ kind: 'go', id: 'W0003-poi-01', left: 3 });
    expect(step('2031-05-07', '2031-05-07', ['W0003-poi-01'])).toMatchObject({ kind: 'go', id: 'W0003-poi-02', left: 2 });
    expect(step('2031-05-07', '2031-05-07', ['W0003-poi-01', 'W0003-poi-02', 'W0003-poi-03'])).toMatchObject({ kind: 'stay' });
    expect(step('2031-05-05', '2031-05-05', ['W0008-poi-04', 'W0008-poi-01'])).toEqual({ kind: 'done', seen: 2 });
    expect(step('2031-05-07', '2031-05-09', ['W0003-poi-02'])).toEqual({ kind: 'past', seen: 1, of: 3 });
    t.days[5]!.review = true;
    expect(step('2031-05-07', '2031-05-07')).toEqual({ kind: 'transfer' });
  });
});

describe('changing the calendar', () => {
  it('moves a place with its steps, once', () => {
    const p = T.movePlace(plan(), guide, 'W0004-poi-05', '2031-05-04');
    expect(idsOn(p, '2031-05-03')).toEqual([]);
    expect(idsOn(p, '2031-05-04')).toEqual(['W0004-poi-02', 'W0004-poi-04', 'W0004-poi-05', 'W0004-poi-06']);
    expect(new Set(every(p)).size).toBe(every(p).length);
    expect(every(p).sort()).toEqual(every(plan()).sort());
  });
  it('asks to look at the way there on a day of changing hotels or in another city', () => {
    const p = plan();
    expect(T.moveCheck(p, guide, 'W0004-poi-03', '2031-05-04')).toMatchObject({ transfer: null });
    expect(T.moveCheck(p, guide, 'W0004-poi-03', '2031-05-05')).toMatchObject({ transfer: 'hotel-change' });
    expect(T.moveCheck(p, guide, 'W0004-poi-03', '2031-05-08')).toMatchObject({ transfer: 'other-city' });
    const moved = T.movePlace(p, guide, 'W0004-poi-03', '2031-05-05');
    expect(moved.days.find((d) => d.date === '2031-05-05')!.review).toBe(true);
    expect(T.settleDay(moved, '2031-05-05').days.find((d) => d.date === '2031-05-05')).not.toHaveProperty('review');
  });
  it('looks at the days around when a day and its night say nothing', () => {
    const bare = { ...plan(), stays: [] };
    expect(T.moveCheck(bare, guide, 'W0004-poi-03', '2031-05-04').transfer).toBe('hotel-change');
    expect(T.moveCheck(bare, guide, 'W0001-poi-01', '2031-05-04').transfer).toBe('other-city');
    expect(T.moveCheck(bare, guide, 'W0003-poi-04', '2031-05-11').transfer).toBeNull();
  });
  it('names the extras that could give way when a group lands on their day', () => {
    const check = T.moveCheck(plan(), guide, 'W0003-poi-13', '2031-05-10');
    expect(check).toEqual({ group: ['W0003-poi-13', 'W0003-poi-14'], transfer: null, optional: ['W0003-poi-07'] });
    expect(T.moveCheck(plan(), guide, 'W0003-poi-07', '2031-05-09').optional).toEqual([]);
  });
  it('skips one step and takes it back to its place', () => {
    const without = T.takeOut(plan(), guide, 'W0004-poi-04');
    expect(idsOn(without, '2031-05-03')).toEqual(['W0004-poi-02', 'W0004-poi-05', 'W0004-poi-06']);
    expect(T.blocksOf(guide, idsOn(without, '2031-05-03'))[0]!.skipped).toEqual(['W0004-poi-04']);
    expect(idsOn(T.addPlace(without, guide, 'W0004-poi-04', '2031-05-10'), '2031-05-03')).toEqual(idsOn(plan(), '2031-05-03'));
    expect(idsOn(T.takeOut(plan(), guide, 'W0004-poi-02'), '2031-05-03')).toEqual([]);
  });
  it('settles a choice without spending two blocks', () => {
    const p = T.choose(plan(), guide, 'W0003-poi-06');
    expect(idsOn(p, '2031-05-08')).toEqual(['W0003-poi-06', 'W0003-poi-13', 'W0003-poi-14']);
    // The other way round afterwards, still one block.
    const back = T.choose(p, guide, 'W0003-poi-12');
    expect(idsOn(back, '2031-05-08')).toEqual(['W0003-poi-12', 'W0003-poi-13', 'W0003-poi-14']);
    // Added on another day, it leaves the first one.
    const added = T.addPlace(p, guide, 'W0003-poi-12', '2031-05-10');
    expect(every(added).filter((id) => guide.options('W0003-poi-12').includes(id))).toEqual(['W0003-poi-12']);
  });
  it('moves an open choice whole', () => {
    const p = T.movePlace(plan(), guide, 'W0008-poi-04', '2031-05-06');
    expect(idsOn(p, '2031-05-06')).toEqual(['W0008-poi-03', 'W0008-poi-04']);
  });
  it('adds a place without its extras, and a step together with its place', () => {
    const empty = { ...plan(), days: T.blankDays('2031-05-07', '2031-05-09')!, stays: [] };
    expect(idsOn(T.addPlace(empty, guide, 'W0003-poi-13', '2031-05-08'), '2031-05-08')).toEqual(['W0003-poi-13']);
    expect(idsOn(T.addPlace(empty, guide, 'W0004-poi-02', '2031-05-08'), '2031-05-08')).toEqual(['W0004-poi-02', 'W0004-poi-04', 'W0004-poi-05']);
    expect(idsOn(T.addPlace(empty, guide, 'W0003-poi-14', '2031-05-08'), '2031-05-08')).toEqual(['W0003-poi-13', 'W0003-poi-14']);
    expect(T.addPlace(empty, guide, 'W0003-poi-13', '2031-06-08')).toBe(empty);
  });
  it('reorders whole blocks among their own kind', () => {
    const p = T.shift(plan(), guide, 'W0003-poi-13', -1);
    expect(idsOn(p, '2031-05-08')).toEqual(['W0003-poi-13', 'W0003-poi-14', 'W0003-poi-12', 'W0003-poi-06']);
    expect(T.shift(plan(), guide, 'W0003-poi-04', 1)).toMatchObject({ days: plan().days });
  });
  it('writes notes, frees, adds and removes days', () => {
    let p = T.setNote(plan(), '2031-05-04', '  Levar\ncasaco ');
    expect(p.days[2]!.note).toBe('Levar casaco');
    p = T.setNote(p, '2031-05-04', '   ');
    expect(p.days[2]).not.toHaveProperty('note');
    expect(T.freeDay(plan(), '2031-05-02').days[0]).toEqual({ date: '2031-05-02', ids: [], note: 'Dia de exemplo' });
    expect(T.addDay(plan(), '2031-05-01').days[0]!.date).toBe('2031-05-01');
    expect(T.addDay(plan(), '2031-05-02')).toMatchObject({ days: plan().days });
    expect(T.dropDay(plan(), '2031-05-04').days).toHaveLength(9);
    expect(T.blankDays('2031-05-09', '2031-05-07')).toBeNull();
    expect(T.blankDays('2031-01-01', '2032-06-01')).toBeNull();
  });
});

describe('the private file', () => {
  const pin: Pin = { id: 'stay:W0008.2031-05-05', lat: 10, lon: 20, crs: 'WGS84', accuracy: 9, verification: 'user-pin', label: 'Pousada Exemplo Rio', at: 5 };
  const visit = { planId: 'main' as const, poiId: 'W0003-poi-01', at: 7 };
  it('brings back what it took', () => {
    const { name, text } = writePrivate({ plan: { ...plan(), paused: true }, visits: [visit], pins: [pin] }, new Date(2031, 4, 9, 12));
    // The name is one that .gitignore already keeps out of the repository.
    expect(name).toBe('private-meihua-2031-05-09.json');
    const r = readPrivate(text, guide);
    expect(r).toMatchObject({ ok: true, kind: 'backup', paused: true, visits: [visit], pins: [pin] });
    expect(r.ok && r.trip).toEqual(trip());
  });
  it('also reads a bare trip', () => {
    expect(readPrivate(example, guide)).toMatchObject({ ok: true, kind: 'trip', visits: [], pins: [] });
  });
  it('refuses what is broken, too big, newer or not a mark', () => {
    const bad = (change: object) => {
      const f = JSON.parse(writePrivate({ plan: plan(), visits: [visit], pins: [pin] }).text) as object;
      const r = readPrivate(JSON.stringify({ ...f, ...change }), guide);
      return r.ok ? 'accepted' : r.problem;
    };
    expect(readPrivate('{', guide)).toEqual({ ok: false, problem: 'not-json' });
    expect(readPrivate(`"${'x'.repeat(T.MAX_TRIP_BYTES)}"`, guide)).toEqual({ ok: false, problem: 'too-big' });
    expect(bad({ version: 2 })).toBe('newer');
    expect(bad({ visits: [{ poiId: 'W0003-poi-99', at: 1 }] })).toBe('marks');
    expect(bad({ pins: [{ ...pin, crs: 'GCJ02' }] })).toBe('marks');
    expect(bad({ pins: [{ ...pin, id: 'hotel' }] })).toBe('marks');
    expect(bad({ trip: { schema: 'x' } })).toBe('format');
    expect(bad({ trip: null })).toBe('accepted');
  });
});
