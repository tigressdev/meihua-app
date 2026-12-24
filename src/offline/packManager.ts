import { downloadPackages } from '../persistence/collection';
import { getDb, tryWrite, type DownloadedPack } from '../persistence/db';
import { DIRECT_HEADER, HASH_HEADER, isGoodFile, PACK_CACHE, REHEARSAL_HEADER, sha256Short } from '../sw/routing';
import { isOnline, probe, REACHABLE_EVENT } from './online';
import type { Pack, PackFile, PackList } from './packs';

export type PackStatus =
  /** Nothing asked for yet (some files may be here thanks to another pack). */
  | 'absent'
  | 'downloading'
  | 'paused'
  /** Started and not finished: closed half way, or some files did not arrive. */
  | 'partial'
  | 'installed'
  /** Complete before; the content has newer files. What is here keeps working. */
  | 'outdated'
  | 'checking'
  /** A check found missing or broken files. */
  | 'damaged';
export type PackTrouble = 'offline' | 'no-space' | 'files' | null;

export interface PackView {
  pack: Pack;
  status: PackStatus;
  trouble: PackTrouble;
  haveFiles: number;
  haveBytes: number;
  missingBytes: number;
  failed: string[];
  installedAt: number | null;
  verifiedAt: number | null;
  /** While checking: files read so far. */
  checked: number;
}
export interface Room {
  usage: number;
  quota: number;
  persisted: boolean | null;
}
export interface CheckReport {
  packageId: string;
  files: number;
  missing: string[];
  damaged: string[];
}

export interface Env {
  caches: () => CacheStorage | undefined;
  fetch: (req: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  storage: () => StorageManager | undefined;
  online: () => boolean;
  /** Finds out whether the site answers, after a request failed. */
  probe: () => Promise<unknown>;
  now: () => number;
  pause: (ms: number) => Promise<void>;
  /** True when a service worker answers this page's requests. */
  controlled: () => boolean;
}
const browser: Env = {
  caches: () => (typeof caches === 'undefined' ? undefined : caches),
  fetch: (...a) => fetch(...a),
  storage: () => (typeof navigator === 'undefined' ? undefined : navigator.storage),
  online: isOnline,
  probe,
  now: () => Date.now(),
  pause: (ms) => new Promise((r) => setTimeout(r, ms)),
  controlled: () => typeof navigator !== 'undefined' && !!navigator.serviceWorker?.controller,
};

const AT_ONCE = 4;
const RETRIES = [600, 2500];
/** After this many files in a row fail, the connection is the problem, not the files. */
const GIVE_UP_AFTER = 5;

type Outcome = 'ok' | 'failed' | 'stopped' | 'offline' | 'no-space';

/**
 * Downloads, checks, updates and removes packs. Files live once in Cache Storage whatever the number of packs
 * that use them. A download can stop at any moment (pause, no signal, closed app) and goes on from there:
 * each file is checked against its checksum on arrival and only then counted.
 */
export class PackManager {
  #packs: Pack[] = [];
  /** Address → checksum of what is stored on this device. */
  #have = new Map<string, string>();
  #runs = new Map<string, { stop: AbortController; failed: string[] }>();
  #checks = new Map<string, number>();
  #trouble = new Map<string, PackTrouble>();
  #arriving = new Map<string, Promise<Outcome>>();
  #resumeOnline = new Set<string>();
  #views: PackView[] = [];
  #listeners = new Set<() => void>();
  #timer: ReturnType<typeof setTimeout> | null = null;
  #opened: Promise<void> | null = null;

  constructor(private env: Env = browser) {}

  get supported() {
    return !!this.env.caches() && typeof crypto !== 'undefined' && !!crypto.subtle;
  }

  /** Reads what is stored and compares it with what this version of the app offers. */
  open(list: PackList): Promise<void> {
    return (this.#opened ??= (async () => {
      this.#packs = list.packs.filter((p) => p.kind !== 'app');
      await downloadPackages.load();
      await this.#scan();
      if (typeof window !== 'undefined') for (const e of ['online', REACHABLE_EVENT]) window.addEventListener(e, this.#onOnline);
      this.#changed(true);
    })());
  }

  #onOnline = () => {
    for (const id of [...this.#resumeOnline]) void this.download(id);
  };

  async #scan() {
    const store = this.env.caches();
    if (!store) return;
    const cache = await store.open(PACK_CACHE);
    const db = await getDb();
    const rows = new Map((db ? await db.getAll('assetMetadata').catch(() => []) : []).map((r) => [r.url, r.hash]));
    const wanted = new Set(this.#packs.flatMap((p) => p.files.map((f) => f.url)));
    this.#have.clear();
    for (const req of await cache.keys()) {
      const url = decodeURI(new URL(req.url).pathname);
      if (this.#packs.length && !wanted.has(url)) {
        // No pack of this version uses it any more.
        await cache.delete(req);
        void tryWrite((d) => d.delete('assetMetadata', url));
        continue;
      }
      const hash = rows.get(url) ?? (await cache.match(req))?.headers.get(HASH_HEADER);
      if (hash) this.#have.set(url, hash);
    }
  }

  // -------------------------------------------------------------- state

  subscribe = (fn: () => void) => {
    this.#listeners.add(fn);
    return () => {
      this.#listeners.delete(fn);
    };
  };
  getSnapshot = () => this.#views;

  #changed(now = false) {
    const tell = () => {
      this.#timer = null;
      this.#views = this.#packs.map((p) => this.#view(p));
      this.#listeners.forEach((l) => l());
    };
    if (now) {
      if (this.#timer) clearTimeout(this.#timer);
      tell();
    } else this.#timer ??= setTimeout(tell, 150);
  }

  #view(pack: Pack): PackView {
    const rec = downloadPackages.get(pack.packageId);
    const here = pack.files.filter((f) => this.#have.get(f.url) === f.hash);
    const haveBytes = here.reduce((n, f) => n + f.bytes, 0);
    const complete = here.length === pack.files.length;
    const status: PackStatus = this.#checks.has(pack.packageId)
      ? 'checking'
      : this.#runs.has(pack.packageId)
        ? 'downloading'
        : complete
          ? 'installed'
          : !rec
            ? 'absent'
            : rec.status === 'damaged'
              ? 'damaged'
              : rec.status === 'paused'
                ? 'paused'
                : rec.installedAt !== null && rec.version !== pack.version
                  ? 'outdated'
                  : rec.installedAt !== null
                    ? 'damaged'
                    : 'partial';
    return {
      pack,
      status,
      trouble: this.#trouble.get(pack.packageId) ?? null,
      haveFiles: here.length,
      haveBytes,
      missingBytes: pack.totalBytes - haveBytes,
      failed: rec?.failed ?? [],
      installedAt: rec?.installedAt ?? null,
      verifiedAt: rec?.verifiedAt ?? null,
      checked: this.#checks.get(pack.packageId) ?? 0,
    };
  }
  view = (id: string) => this.#views.find((v) => v.pack.packageId === id);

  #pack(id: string): Pack {
    const p = this.#packs.find((x) => x.packageId === id);
    if (!p) throw new Error(`Unknown pack ${id}`);
    return p;
  }

  async #record(pack: Pack, change: Partial<DownloadedPack>) {
    const old = downloadPackages.get(pack.packageId);
    await downloadPackages.put({
      packageId: pack.packageId,
      version: old?.version ?? pack.version,
      contentVersion: old?.contentVersion ?? pack.contentVersion,
      status: 'partial',
      installedAt: old?.installedAt ?? null,
      verifiedAt: old?.verifiedAt ?? null,
      failed: [],
      ...change,
      updatedAt: this.env.now(),
    });
  }

  async room(): Promise<Room | null> {
    const s = this.env.storage();
    try {
      const e = await s?.estimate?.();
      if (!e || e.quota === undefined) return null;
      return { usage: e.usage ?? 0, quota: e.quota, persisted: (await s?.persisted?.()) ?? null };
    } catch {
      return null;
    }
  }

  // -------------------------------------------------------------- download

  async download(id: string): Promise<PackView | undefined> {
    const pack = this.#pack(id);
    if (this.#runs.has(id)) return this.view(id);
    const run = { stop: new AbortController(), failed: [] as string[] };
    this.#runs.set(id, run);
    this.#trouble.delete(id);
    this.#resumeOnline.delete(id);
    const need = pack.files.filter((f) => this.#have.get(f.url) !== f.hash);
    await this.#record(pack, { status: 'partial' });
    this.#changed(true);

    const bytes = need.reduce((n, f) => n + f.bytes, 0);
    const room = await this.room();
    let end = 'ok' as Outcome;
    if (room && bytes > room.quota - room.usage) end = 'no-space';
    else {
      // Asks the browser not to clear these files when the device runs short. It may say no.
      void this.env
        .storage()
        ?.persist?.()
        .catch(() => false);
      const awake = await keepAwake();
      let inARow = 0;
      const worker = async () => {
        for (let f = need.shift(); f && end === 'ok'; f = need.shift()) {
          const r = await this.#bring(f, run.stop.signal);
          if (r === 'ok') inARow = 0;
          else if (r === 'failed') {
            run.failed.push(f.url);
            if (++inARow >= GIVE_UP_AFTER) end = this.env.online() ? 'failed' : 'offline';
          } else end = r;
          this.#changed();
        }
      };
      await Promise.all(Array.from({ length: AT_ONCE }, worker));
      awake?.();
    }

    this.#runs.delete(id);
    if (end === 'ok' && !run.failed.length) {
      const now = this.env.now();
      await this.#record(pack, { status: 'installed', version: pack.version, contentVersion: pack.contentVersion, installedAt: now, verifiedAt: now });
    } else if (end === 'stopped') await this.#record(pack, { status: 'paused' });
    else {
      await this.#record(pack, { status: end === 'offline' ? 'paused' : 'failed', failed: run.failed });
      this.#trouble.set(id, end === 'offline' || end === 'no-space' ? end : 'files');
      if (end === 'offline') this.#resumeOnline.add(id);
    }
    this.#changed(true);
    return this.view(id);
  }

  /** What has arrived stays; `download` goes on from there, also after the app was closed. */
  pause(id: string) {
    this.#resumeOnline.delete(id);
    this.#runs.get(id)?.stop.abort();
  }

  /** Two packs that need the same file at the same time share one request. */
  #bring(f: PackFile, signal: AbortSignal): Promise<Outcome> {
    if (this.#have.get(f.url) === f.hash) return Promise.resolve('ok');
    const same = this.#arriving.get(f.url);
    if (same) return same.then((r) => (r === 'stopped' && !signal.aborted ? this.#bring(f, signal) : r));
    const job = this.#get(f, signal).finally(() => this.#arriving.delete(f.url));
    this.#arriving.set(f.url, job);
    return job;
  }

  async #get(f: PackFile, signal: AbortSignal): Promise<Outcome> {
    for (let attempt = 0; ; attempt++) {
      if (signal.aborted) return 'stopped';
      try {
        const res = await this.env.fetch(f.url, { signal, cache: 'no-cache', credentials: 'same-origin', headers: { [DIRECT_HEADER]: '1' } });
        if (!isGoodFile(f.url, res)) throw new Error(`HTTP ${res.status}`);
        const body = await res.arrayBuffer();
        if ((await sha256Short(body)) !== f.hash) throw new Error('checksum');
        const cache = await this.env.caches()!.open(PACK_CACHE);
        await cache.put(f.url, new Response(body, { headers: { 'content-type': res.headers.get('content-type') ?? 'application/octet-stream', 'content-length': String(body.byteLength), [HASH_HEADER]: f.hash } }));
        this.#have.set(f.url, f.hash);
        void tryWrite((db) => db.put('assetMetadata', { url: f.url, hash: f.hash, bytes: body.byteLength, savedAt: this.env.now() }));
        return 'ok';
      } catch (e) {
        if (signal.aborted) return 'stopped';
        if (e instanceof DOMException && e.name === 'QuotaExceededError') return 'no-space';
        if (e instanceof TypeError) await this.env.probe();
        if (!this.env.online()) return 'offline';
        const wait = RETRIES[attempt];
        if (wait === undefined) return 'failed';
        await this.env.pause(wait);
      }
    }
  }

  // -------------------------------------------------------------- check and remove

  /**
   * Opens every file of a pack the way the app would with the network switched off, and compares its
   * checksum. Broken files are dropped, so that `download` fetches exactly those again.
   */
  async verify(id: string): Promise<CheckReport> {
    const pack = this.#pack(id);
    const report: CheckReport = { packageId: id, files: pack.files.length, missing: [], damaged: [] };
    if (this.#runs.has(id) || this.#checks.has(id)) return report;
    this.#checks.set(id, 0);
    this.#changed(true);
    const cache = await this.env.caches()!.open(PACK_CACHE);
    const queue = [...pack.files];
    const worker = async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        const res = await this.#fromDevice(cache, f.url);
        if (!res) {
          report.missing.push(f.url);
          this.#have.delete(f.url);
        } else if ((await sha256Short(await res.arrayBuffer())) !== f.hash) {
          // An older version of a file is fine to keep until the update; anything else is damage.
          if (this.#have.get(f.url) === f.hash) {
            report.damaged.push(f.url);
            this.#have.delete(f.url);
            await cache.delete(f.url);
          } else report.missing.push(f.url);
        }
        this.#checks.set(id, (this.#checks.get(id) ?? 0) + 1);
        this.#changed();
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    this.#checks.delete(id);
    const ok = !report.missing.length && !report.damaged.length;
    if (ok) await this.#record(pack, { status: 'installed', version: pack.version, installedAt: downloadPackages.get(id)?.installedAt ?? this.env.now(), verifiedAt: this.env.now() });
    else if (downloadPackages.get(id)) await this.#record(pack, { status: 'damaged', failed: [...report.missing, ...report.damaged] });
    this.#changed(true);
    return report;
  }

  /** The stored file, provided the service worker also hands it out without a network. */
  async #fromDevice(cache: Cache, url: string): Promise<Response | undefined> {
    const res = await cache.match(url);
    if (!res || !this.env.controlled()) return res;
    try {
      return (await this.env.fetch(url, { method: 'HEAD', headers: { [REHEARSAL_HEADER]: '1' } })).ok ? res : undefined;
    } catch {
      return undefined;
    }
  }

  /** Deletes the files only this pack uses. Progress, favourites and the reader's recording are elsewhere. */
  async remove(id: string): Promise<void> {
    const pack = this.#pack(id);
    this.pause(id);
    const others = new Set(this.#packs.filter((p) => p.packageId !== id && downloadPackages.get(p.packageId)).flatMap((p) => p.files.map((f) => f.url)));
    const cache = await this.env.caches()!.open(PACK_CACHE);
    const mine = pack.files.filter((f) => !others.has(f.url));
    for (const f of mine) {
      await cache.delete(f.url);
      this.#have.delete(f.url);
    }
    void tryWrite(async (db) => {
      const tx = db.transaction('assetMetadata', 'readwrite');
      await Promise.all([...mine.map((f) => tx.store.delete(f.url)), tx.done]);
    });
    this.#trouble.delete(id);
    await downloadPackages.remove(id);
    this.#changed(true);
  }

  /** What removing would really free: shared files stay. */
  freedBy(id: string): number {
    const others = new Set(this.#packs.filter((p) => p.packageId !== id && downloadPackages.get(p.packageId)).flatMap((p) => p.files.map((f) => f.url)));
    return this.#pack(id).files.reduce((n, f) => n + (this.#have.has(f.url) && !others.has(f.url) ? f.bytes : 0), 0);
  }

  /** Has the reader this file on the device? For labels such as "not downloaded". */
  has = (url: string) => this.#have.has(url);

  close() {
    if (typeof window !== 'undefined') for (const e of ['online', REACHABLE_EVENT]) window.removeEventListener(e, this.#onOnline);
  }
}

/** Keeps a phone's screen on while a pack arrives; a locked phone stops the page. */
async function keepAwake(): Promise<(() => void) | null> {
  try {
    const lock = await navigator.wakeLock?.request('screen');
    return lock ? () => void lock.release().catch(() => {}) : null;
  } catch {
    return null;
  }
}

let shared: PackManager | null = null;
export const packManager = () => (shared ??= new PackManager());
