import { useSyncExternalStore } from 'react';
import { readLocal, saveSetting } from '../persistence/settings';

/** "Estou em…": the stop the reader chose. Never asked from the device's location, never dated. */
const KEY = 'meihua.here';
const listeners = new Set<() => void>();
const read = () => {
  const v = readLocal(KEY);
  return v && /^W\d{4}$/.test(v) ? v : '';
};
let here = read();

export function setHere(cityId: string) {
  here = cityId;
  saveSetting(KEY, cityId || null);
  listeners.forEach((l) => l());
}
export function useHere(): string {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => here,
    () => here,
  );
}
/** After a backup or a restored setting, and in tests. */
export function rereadHere() {
  here = read();
  listeners.forEach((l) => l());
}
