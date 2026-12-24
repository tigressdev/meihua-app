import { REHEARSAL_HEADER } from '../sw/routing';
import type { CheckReport, PackManager } from './packManager';
import { askWorker } from './worker';

export interface Rehearsal {
  /** Every file of the app itself answered without the network. */
  app: boolean;
  appMissing: string[];
  packs: CheckReport[];
  files: number;
  /** One stored clip and one stored picture were really decoded; null when there was none to try. */
  audio: boolean | null;
  picture: boolean | null;
}

const fromDevice = (url: string) => fetch(url, { headers: { [REHEARSAL_HEADER]: '1' } });

async function plays(url: string): Promise<boolean> {
  try {
    const data = await (await fromDevice(url)).arrayBuffer();
    const sound = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(data);
    return sound.duration > 0;
  } catch {
    return false;
  }
}
async function shows(url: string): Promise<boolean> {
  try {
    const picture = await createImageBitmap(await (await fromDevice(url)).blob());
    const ok = picture.width > 0;
    picture.close();
    return ok;
  } catch {
    return false;
  }
}

/**
 * The real path, not a look at a list: every file is requested as the app requests it, with the service
 * worker told to leave the network alone, and compared with its checksum.
 */
export async function rehearse(m: PackManager): Promise<Rehearsal> {
  const worker = await askWorker();
  const index = worker ? await fromDevice('/index.html').catch(() => null) : null;
  const packs: CheckReport[] = [];
  const wanted = m.getSnapshot().filter((v) => v.status !== 'absent' && v.status !== 'downloading' && (v.installedAt !== null || v.status !== 'installed'));
  for (const v of wanted) packs.push(await m.verify(v.pack.packageId));
  const good = wanted.filter((_, i) => !packs[i]!.missing.length && !packs[i]!.damaged.length).flatMap((v) => v.pack.files.map((f) => f.url));
  const clip = good.find((u) => u.startsWith('/audio/'));
  const picture = good.find((u) => u.endsWith('.webp'));
  return {
    app: !!worker && !worker.missing.length && !!index?.ok,
    appMissing: worker?.missing ?? [],
    packs,
    files: (worker ? worker.files - worker.missing.length : 0) + new Set(good).size,
    audio: clip ? await plays(clip) : null,
    picture: picture ? await shows(picture) : null,
  };
}
