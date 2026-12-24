// Runs the app's own TypeScript modules from a Node script, so that reports use the same code as the app.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** `load('/src/knowledge/registry.ts')`; call `close()` at the end. */
export async function appModules() {
  const vite = await createServer({ root, configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] } });
  return { load: (path) => vite.ssrLoadModule(path), close: () => vite.close() };
}

/** The complete content, read from public/content through the app's own store and checks. */
export async function appContent(load) {
  const { ContentStore } = await load('/src/content/contentStore.ts');
  const store = new ContentStore('/', async (url) => new Response(readFileSync(join(root, 'public', url.slice(1)), 'utf8')), []);
  return store.loadAll();
}

export const csv = (head, rows) => [head, ...rows].map((r) => r.map((x) => (/[",\n]/.test(String(x ?? '')) ? `"${String(x).replaceAll('"', '""')}"` : String(x ?? ''))).join(',')).join('\n') + '\n';
