import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import guide from '../journeyGuide/data/guide.json';
import { moodIcon } from '../journeyGuide/ui/moodIcon';
import { INK, PATHS } from './Icon';

const DIR = 'art/icons';
const files = readdirSync(DIR).filter((f) => f.endsWith('.svg'));

describe('the icon set of Meihua', () => {
  it('draws exactly the 24 originals', () => {
    expect(files.map((f) => f.slice(0, -4)).sort()).toEqual(Object.keys(INK).sort());
    expect(files).toHaveLength(24);
    for (const f of files) {
      const svg = readFileSync(`${DIR}/${f}`, 'utf8');
      expect(svg, f).toContain('viewBox="0 0 24 24"');
      expect(svg, f).toContain('stroke="currentColor" stroke-width="1.75"');
      expect([...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]), f).toEqual([INK[f.slice(0, -4) as keyof typeof INK]]);
    }
  });

  it('has a drawing for every filter of the guide, whose data is never edited', () => {
    const drawn = guide.moods.map((m) => PATHS[moodIcon(m.icon)]);
    expect(drawn.every(Boolean)).toBe(true);
    expect(new Set(drawn).size).toBe(guide.moods.length);
  });
});
