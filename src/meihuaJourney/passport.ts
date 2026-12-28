import stamps from './stamps.json';

/** The stamps of the cities, in ink. The one without a city is the award for having all of them. */
export const inkOf = (city: string | null) => stamps.find((s) => s.cityId === city);

const cities = stamps.flatMap((s) => s.cityId ?? []);

/** How many of the eleven cities are stamped. The award is worked out from them, and kept nowhere. */
export function passportState(earned: ReadonlySet<string>) {
  const count = cities.filter((id) => earned.has(id)).length;
  return { count, total: cities.length, bonus: cities.length === 11 && count === 11 };
}
