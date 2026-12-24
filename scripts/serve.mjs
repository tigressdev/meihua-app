// Static server for the production build that behaves like Vercel does with this repo's vercel.json:
// real files first, then the rewrites, then the headers; Range, HEAD, ETag/304 and brotli/gzip included.
// Used by the browser suites, the performance measurements and local checks on a phone.
// Usage: node scripts/serve.mjs [--dir=dist] [--port=4173] [--host] [--config=vercel.json] [--https=cert.pem,key.pem]
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.lrc': 'text/plain; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};
const COMPRESS = /^(text\/|application\/(json|manifest\+json)|image\/svg)/;

/** `source` in vercel.json is path-to-regexp; this repo only uses literals, one-group regexes and `(.*)`. */
const toRegExp = (source) => new RegExp(`^${source.replace(/\/:path\*/g, '(?:/.*)?')}$`);

export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!m || (!m[1] && !m[2])) return null;
  let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end || start >= size) return 'unsatisfiable';
  return { start, end };
}

/**
 * Starts the server. `state` can be changed while it runs, so a test can simulate a new deploy or a broken one:
 * state.dir (folder), state.fail (RegExp of paths answered with 503), state.delay (ms per file), state.log (array).
 */
export function startServer({ dir = join(ROOT, 'dist'), port = 4173, host = '127.0.0.1', config = join(ROOT, 'vercel.json'), tls = null } = {}) {
  const vercel = config && existsSync(config) ? JSON.parse(readFileSync(config, 'utf8')) : {};
  const rewrites = (vercel.rewrites ?? []).map((r) => ({ re: toRegExp(r.source), to: r.destination }));
  const headers = (vercel.headers ?? []).map((h) => ({ re: toRegExp(h.source), set: h.headers }));
  const compressed = new Map();
  const state = { dir, fail: null, delay: 0, log: null };

  const fileFor = (path) => {
    const base = normalize(state.dir);
    const full = normalize(join(base, path));
    if (full !== base && !full.startsWith(base.endsWith(sep) ? base : base + sep)) return null;
    try {
      const st = statSync(full);
      if (st.isFile()) return { full, st };
      const index = join(full, 'index.html');
      return existsSync(index) ? { full: index, st: statSync(index) } : null;
    } catch {
      return null;
    }
  };

  const handler = async (req, res) => {
    let path;
    try {
      path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    state.log?.push({ method: req.method, path, range: req.headers.range });
    if (state.delay) await new Promise((r) => setTimeout(r, state.delay));
    if (state.fail?.test(path)) {
      res.writeHead(503, { 'content-type': 'text/plain' }).end('simulated failure');
      return;
    }
    let hit = fileFor(path);
    if (!hit) {
      const rule = rewrites.find((r) => r.re.test(path));
      if (rule) hit = fileFor(rule.to);
    }
    if (!hit) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }).end('Not found');
      return;
    }
    const type = MIME[extname(hit.full).toLowerCase()] ?? 'application/octet-stream';
    const out = {
      'content-type': type,
      'cache-control': 'public, max-age=0, must-revalidate',
      etag: `"${hit.st.size.toString(36)}-${Math.round(hit.st.mtimeMs).toString(36)}"`,
      'accept-ranges': 'bytes',
    };
    for (const h of headers) if (h.re.test(path)) for (const { key, value } of h.set) out[key.toLowerCase()] = value;
    if (req.headers['if-none-match'] === out.etag && !req.headers.range) {
      res.writeHead(304, out).end();
      return;
    }
    if (COMPRESS.test(type) && !req.headers.range) {
      const enc = /\bbr\b/.test(req.headers['accept-encoding'] ?? '') ? 'br' : /\bgzip\b/.test(req.headers['accept-encoding'] ?? '') ? 'gzip' : '';
      const key = `${enc}|${hit.full}|${out.etag}`;
      let body = compressed.get(key);
      if (!body) {
        const raw = readFileSync(hit.full);
        body = enc === 'br' ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : enc === 'gzip' ? gzipSync(raw) : raw;
        compressed.set(key, body);
      }
      if (enc) out['content-encoding'] = enc;
      out.vary = 'Accept-Encoding';
      out['content-length'] = body.length;
      res.writeHead(200, out).end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    const range = parseRange(req.headers.range, hit.st.size);
    if (range === 'unsatisfiable') {
      res.writeHead(416, { 'content-range': `bytes */${hit.st.size}` }).end();
      return;
    }
    if (range) {
      out['content-range'] = `bytes ${range.start}-${range.end}/${hit.st.size}`;
      out['content-length'] = range.end - range.start + 1;
      res.writeHead(206, out);
    } else {
      out['content-length'] = hit.st.size;
      res.writeHead(200, out);
    }
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(hit.full, range || undefined)
      .on('error', () => res.destroy())
      .pipe(res);
  };

  const server = tls ? https.createServer(tls, handler) : http.createServer(handler);
  return new Promise((done, fail) => {
    server.on('error', fail);
    server.listen(port, host, () => {
      const real = server.address().port;
      done({ url: `${tls ? 'https' : 'http'}://localhost:${real}`, port: real, state, close: () => (server.closeAllConnections?.(), server.close()) });
    });
  });
}

/** Short content fingerprint, shared by the build scripts. */
export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  const arg = (n, d) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split('=').slice(1).join('=') ?? d;
  const open = process.argv.includes('--host');
  const pair = arg('https', '').split(',').filter(Boolean);
  const s = await startServer({
    dir: normalize(join(process.cwd(), arg('dir', 'dist'))),
    port: Number(arg('port', '4173')),
    host: open ? '0.0.0.0' : '127.0.0.1',
    config: join(process.cwd(), arg('config', 'vercel.json')),
    tls: pair.length === 2 ? { cert: readFileSync(pair[0]), key: readFileSync(pair[1]) } : null,
  });
  console.log(`Meihua build at ${s.url}`);
  if (open) for (const list of Object.values(networkInterfaces())) for (const n of list ?? []) if (n.family === 'IPv4' && !n.internal) console.log(`On this Wi-Fi: ${s.url.replace('localhost', n.address)}`);
}
