import type { ContentStore } from './content/contentStore';
import { preloadPage } from './routes/pages';
import { loadFullFonts } from './styles/fullFonts';

type Idle = (fn: () => void, opts?: { timeout: number }) => void;

/**
 * Once the first page is up and the device is idle, fetch the little that the next tap most likely needs:
 * the entry page and the relations it shows. Skipped when the reader asked the browser to save data.
 */
export function warmUp(store: ContentStore) {
  const idle: Idle = 'requestIdleCallback' in window ? window.requestIdleCallback.bind(window) : (fn) => void setTimeout(fn, 1200);
  const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  const start = () => {
    if (saveData) return;
    idle(
      () => {
        preloadPage('/e');
        for (const d of ['DICTIONARY', 'AUDIO', 'KNOWLEDGE'] as const) void store.load(d).catch(() => {});
      },
      { timeout: 4000 },
    );
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
  // Content added after the last font build brings its own characters: use the complete typefaces then.
  void store
    .load('CORE')
    .then(() => (store.snapshot.fontGap ? loadFullFonts() : undefined))
    .catch(() => {});
}
