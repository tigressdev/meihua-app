/**
 * The drawings of the readings, by the name each one has in atlas.json: interpretations made for Meihua, which
 * accompany a name and do not document it. Each is a file of the app, stored with it for reading without a network
 * (scripts/build-pwa.mjs). As text inside the code they would be a megabyte and a half to read before the first line.
 */
const files = import.meta.glob<string>('./ink/*.webp', { eager: true, query: '?url', import: 'default' });

export const art: Record<string, string> = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.slice('./ink/'.length, -'.webp'.length), url]));

/** Two were cut from their sheet with a piece of the next drawing at the right edge: how much of the width stays hidden. */
export const TRIM: Record<string, string> = { food10: '3.5%', symbol4: '1.5%' };
