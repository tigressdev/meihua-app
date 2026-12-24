/**
 * The bundled Chinese fonts hold the glyphs the content uses (tools/fonts/subset_fonts.py). These are the
 * complete typefaces, hundreds of small slices with a large stylesheet, fetched only when a character
 * outside that set has to be shown: something typed in the search box, or content newer than the subsets.
 */
let once: Promise<unknown> | null = null;

export function loadFullFonts(): Promise<unknown> {
  return (once ??= Promise.all([import('@fontsource/noto-sans-sc/400.css'), import('@fontsource/noto-sans-sc/700.css'), import('lxgw-wenkai-webfont/lxgwwenkai-regular.css')]).catch(() => {
    once = null;
  }));
}

const CJK = /[\u2e80-\u9fff\uf900-\ufaff\u{20000}-\u{2fa1f}]/u;

/** For text the reader typed: loads the complete fonts when it has a character the subsets lack. */
export async function ensureGlyphs(text: string): Promise<void> {
  if (!CJK.test(text)) return;
  const { glyphs, notInTypeface } = (await import('../assets/fonts/coverage.json')).default;
  if ([...text].some((ch) => CJK.test(ch) && !glyphs.includes(ch) && !notInTypeface.includes(ch))) await loadFullFonts();
}
