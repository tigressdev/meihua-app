import { z } from 'zod';

/** dist/pwa/packs.json, written by scripts/build-pwa.mjs. Files are kept once and packs point at them. */
const PackListFile = z.object({
  format: z.literal(1),
  contentVersion: z.string(),
  createdAt: z.string(),
  files: z.array(z.tuple([z.string().startsWith('/'), z.number().int().nonnegative(), z.string().regex(/^[0-9a-f]{16}$/)])),
  packs: z.array(
    z.object({
      packageId: z.string(),
      kind: z.enum(['app', 'section', 'city', 'all']),
      version: z.string(),
      contentVersion: z.string(),
      createdAt: z.string(),
      files: z.array(z.number().int().nonnegative()),
      totalBytes: z.number().int().nonnegative(),
      dependencies: z.array(z.string()),
      checksum: z.string(),
      counts: z.object({ audio: z.number(), images: z.number(), other: z.number() }),
    }),
  ),
});

export interface PackFile {
  url: string;
  bytes: number;
  hash: string;
}
export interface Pack extends Omit<z.infer<typeof PackListFile>['packs'][number], 'files'> {
  files: PackFile[];
}
export interface PackList {
  contentVersion: string;
  createdAt: string;
  packs: Pack[];
}

export function parsePackList(json: unknown): PackList {
  const list = PackListFile.parse(json);
  const files = list.files.map(([url, bytes, hash]) => ({ url, bytes, hash }));
  return {
    contentVersion: list.contentVersion,
    createdAt: list.createdAt,
    packs: list.packs.map((p) => ({
      ...p,
      files: p.files.map((i) => {
        const f = files[i];
        if (!f) throw new Error(`Pack ${p.packageId} points at a file that is not listed`);
        return f;
      }),
    })),
  };
}

/** Null while developing, or when this build has no packs. */
export async function loadPackList(base = import.meta.env.BASE_URL): Promise<PackList | null> {
  const res = await fetch(`${base}pwa/packs.json`);
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
  return parsePackList(await res.json());
}

/** "4,9 MB": the reader's decimal sign, one digit, never "0 MB". */
export function formatBytes(n: number, locale: string): string {
  const units = ['B', 'kB', 'MB', 'GB'];
  let i = 0;
  let v = n;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  const digits = i >= 2 && v < 100 ? 1 : 0;
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(v)} ${units[i]}`;
}
