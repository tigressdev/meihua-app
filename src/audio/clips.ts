import type { AudioIndex, AudioJob } from '../content/schemas';

export const DEFAULT_VOICE = 'zh-CN-XiaoxiaoNeural';

/** What a player needs to know about a clip. */
export type Clip = Pick<AudioJob, 'path' | 'voice' | 'status'>;

/** Index jobs by (ref, voice): the same phrase can exist in a traveller voice and a staff voice. */
export function indexAudio(plan: Record<string, AudioJob>): Map<string, AudioJob> {
  const map = new Map<string, AudioJob>();
  for (const job of Object.values(plan)) for (const r of job.refs) if (!map.has(`${r}|${job.voice}`)) map.set(`${r}|${job.voice}`, job);
  return map;
}

/**
 * The same map from audio-index.json, which lists only playable clips. scripts/sync-content.mjs puts a
 * clip there after checking that its MP3 exists, so the app does not ask the server about each one.
 */
export function indexClips({ voices, folders, clips }: AudioIndex): Map<string, Clip> {
  const map = new Map<string, Clip>();
  for (const [id, folder, voice, refs] of clips) {
    const clip: Clip = { path: `${folders[folder]}${id}.mp3`, voice: voices[voice]!, status: 'verified' };
    for (const r of refs) if (!map.has(`${r}|${clip.voice}`)) map.set(`${r}|${clip.voice}`, clip);
  }
  return map;
}

/** Only a clip a person listened to and approved (audio/approved.csv → status "verified") is offered. */
export function clipFor<T extends Clip>(index: Map<string, T>, ref: string, voice = DEFAULT_VOICE): T | undefined {
  const job = index.get(`${ref}|${voice}`);
  return job && job.status === 'verified' ? job : undefined;
}

export const clipUrl = (base: string, job: Pick<Clip, 'path'>) => `${base}${job.path.replace(/^public\//, '')}`;

const probes = new Map<string, Promise<boolean>>();

/**
 * The dev server and most hosts answer a missing file with index.html (status 200), so a plain
 * status check would offer a silent button. Only an audio answer counts.
 */
export function probeClip(url: string, fetcher: (u: string, init?: RequestInit) => Promise<Response> = (u, i) => fetch(u, i)): Promise<boolean> {
  let p = probes.get(url);
  if (!p) {
    p = fetcher(url, { method: 'HEAD' })
      .then((r) => r.ok && /^audio\//i.test(r.headers.get('content-type') ?? ''))
      .catch(() => false);
    probes.set(url, p);
  }
  return p;
}

/** A file that was missing may have arrived: ask again next time. */
export function forgetProbe(url: string) {
  probes.delete(url);
}

export function resetProbes() {
  probes.clear();
}

/** One clip at a time across the app. */
let current: HTMLAudioElement | null = null;
const listeners = new Set<() => void>();
export function playExclusive(el: HTMLAudioElement) {
  if (current && current !== el) current.pause();
  current = el;
  listeners.forEach((l) => l());
}
export function onExclusiveChange(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export const currentClip = () => current;
