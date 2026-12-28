import { useSyncExternalStore } from 'react';

/** Playback speeds for pronunciation clips. The browser keeps the pitch (preservesPitch), so the voice is not deformed. */
export const SPEEDS = [0.75, 0.9, 1] as const;
export type Speed = (typeof SPEEDS)[number];

const KEY = 'meihua.audioSpeed';
const listeners = new Set<() => void>();

function read(): Speed {
  try {
    const v = Number(localStorage.getItem(KEY));
    return (SPEEDS as readonly number[]).includes(v) ? (v as Speed) : 1;
  } catch {
    return 1;
  }
}

// With storage blocked even naming it throws, so the question is asked inside read().
let current: Speed = read();

export const getSpeed = () => current;

export function setSpeed(s: Speed) {
  current = s;
  try {
    localStorage.setItem(KEY, String(s));
  } catch {
    /* private mode: keep it for this session only */
  }
  listeners.forEach((l) => l());
}

export function onSpeedChange(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const useSpeed = () => useSyncExternalStore(onSpeedChange, getSpeed, () => 1 as Speed);

/** Applies the chosen speed to a clip, keeping the pitch. */
export function applySpeed(a: HTMLAudioElement, s: Speed = current) {
  a.playbackRate = s;
  a.preservesPitch = true;
}
