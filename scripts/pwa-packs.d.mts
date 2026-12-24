export const APP_CONTENT: string[];
export const SONG_SYNC: string[];
export const RECORDING: string;
export const PACK_IDS: string[];
export function refsIn(value: unknown, out?: Set<string>): Set<string>;
export function buildPacks(input: {
  files: Map<string, { bytes: number; hash: string }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  content: Record<string, any>;
  appFiles: string[];
  contentVersion: string;
  createdAt: string;
}): { format: number; contentVersion: string; createdAt: string; files: [string, number, string][]; packs: { packageId: string; kind: string; version: string; files: number[]; totalBytes: number; dependencies: string[]; checksum: string; counts: { audio: number; images: number; other: number } }[] };
