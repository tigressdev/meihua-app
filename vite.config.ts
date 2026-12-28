/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

/**
 * Re-runs the content sync while `npm run dev` is open, so a new row in
 * art/approved.csv or a new image in public/art shows up after a page reload,
 * without restarting the server.
 */
function contentSync(): Plugin {
  const watched = [resolve('art/approved.csv'), resolve('public/art'), resolve('audio/approved.csv'), resolve('public/audio'), resolve('src/data/audio-manifest.json')];
  // The pronunciation batch writes thousands of MP3s here; the manifest (written at the end of a run) is the signal instead.
  const ignored = [resolve('public/audio/zh-CN')];
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    name: 'meihua-content-sync',
    apply: 'serve',
    configureServer(server) {
      server.watcher.add(watched);
      const rerun = (file: string) => {
        const f = resolve(file);
        if (!watched.some((w) => f === w || f.startsWith(w)) || ignored.some((w) => f.startsWith(w))) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          try {
            execFileSync(process.execPath, [resolve('scripts/sync-content.mjs')], { stdio: 'inherit' });
            server.ws.send({ type: 'full-reload' });
          } catch {
            server.config.logger.error('Content sync failed; see the message above.');
          }
        }, 400);
      };
      server.watcher.on('change', rerun);
      server.watcher.on('add', rerun);
    },
  };
}

export default defineConfig({
  plugins: [react(), contentSync()],
  build: {
    target: 'es2022',
    sourcemap: false,
    rolldownOptions: {
      output: {
        // Libraries change less often than the app: in files of their own, an app update leaves them cached.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
            { name: 'zod', test: /node_modules[\\/]zod[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    // Longer than what a test may wait for one thing to appear (src/test/setup.ts), so that the report says which thing it was.
    testTimeout: 20_000,
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
