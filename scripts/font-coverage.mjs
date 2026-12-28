// Which Chinese glyphs the app can show, and whether the bundled font subsets cover them.
// Usage: node scripts/font-coverage.mjs           check (runs before every build; warns, never fails)
//        node scripts/font-coverage.mjs --write   write tools/fonts/glyphs.txt for tools/fonts/subset_fonts.py
// Uncovered glyphs still render: the app then loads the complete sliced fonts (src/styles/fullFonts.ts).
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const GLYPHS = join(root, 'tools/fonts/glyphs.txt');
export const COVERAGE = join(root, 'src/assets/fonts/coverage.json');
/** CJK, radicals, kana-free punctuation, full-width forms and the few typographic marks used beside Chinese. */
const wanted = (cp) => cp >= 0x2e80 || [0xb7, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2026, 0x2192, 0xd7].includes(cp);

export function contentGlyphs() {
  const files = [];
  const content = join(root, 'public/content');
  if (existsSync(content)) for (const f of readdirSync(content, { recursive: true })) if (f.endsWith('.json') && !/^(audio|art-candidates|strokes)/.test(f)) files.push(join(content, f));
  const song = join(root, 'public/media/song');
  if (existsSync(song)) for (const f of readdirSync(song)) if (/\.(json|lrc)$/.test(f)) files.push(join(song, f));
  for (const d of ['src/i18n', 'src/meihuaUX', 'src/data', 'src/learning', 'src/practice', 'src/knowledge', 'src/editorial', 'src/routes', 'src/routes/album', 'src/components', 'src/offline', 'src/pocket', 'src/audio', 'src/journeyGuide', 'src/journeyGuide/data', 'src/journeyGuide/core', 'src/journeyGuide/ui', 'src/meihuaJourney', 'src/tour'])
    if (existsSync(join(root, d))) for (const f of readdirSync(join(root, d))) if (/\.(tsx?|json)$/.test(f) && !/audio-manifest|\.test\./.test(f)) files.push(join(root, d, f));
  const set = new Set();
  for (const f of files) for (const ch of readFileSync(f, 'utf8').replace(/"fontGap":"[^"]*"/, '')) if (wanted(ch.codePointAt(0))) set.add(ch);
  return [...set].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
}

export function missingGlyphs() {
  if (!existsSync(COVERAGE)) return contentGlyphs();
  // Characters that neither complete typeface has are not a gap of the subsets: the system font draws them.
  const { glyphs, notInTypeface } = JSON.parse(readFileSync(COVERAGE, 'utf8'));
  const have = new Set([...glyphs, ...notInTypeface]);
  return contentGlyphs().filter((g) => !have.has(g));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--write')) {
    const list = contentGlyphs();
    writeFileSync(GLYPHS, list.join('') + '\n');
    console.log(`${list.length} glyphs → tools/fonts/glyphs.txt`);
  } else {
    const miss = missingGlyphs();
    if (miss.length) console.warn(`Fonts: ${miss.length} glyph(s) outside the bundled subsets: ${miss.slice(0, 40).join('')}. They load from the complete fonts; rebuild the subsets with tools/fonts/subset_fonts.py.`);
    else console.log('Fonts: the bundled subsets cover every glyph in the content.');
  }
}
