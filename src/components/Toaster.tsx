import { X } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';
import { useLocale } from '../i18n/locale';

export interface Note {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}

/** One short message at a time, near the thumb. It never covers the bottom bar and never takes the focus. */
let note: Note | null = null;
let next = 1;
const listeners = new Set<() => void>();
const set = (n: Note | null) => {
  note = n;
  listeners.forEach((l) => l());
};

export function say(text: string, action?: Note['action']) {
  set({ id: next++, text, ...(action ? { action } : {}) });
}
export const dismissNote = () => set(null);

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function Toaster() {
  const { t } = useLocale();
  const n = useSyncExternalStore(subscribe, () => note, () => null);
  const id = n?.id;
  const hasAction = !!n?.action;
  useEffect(() => {
    if (id === undefined) return;
    // Long enough to read, longer when there is something to press.
    const timer = setTimeout(() => note?.id === id && set(null), hasAction ? 9000 : 4500);
    return () => clearTimeout(timer);
  }, [id, hasAction]);
  return (
    <div className="toaster" role="status" aria-live="polite">
      {n && (
        <div className="toast" key={n.id}>
          <span>{n.text}</span>
          {n.action && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                n.action!.run();
                set(null);
              }}
            >
              {n.action.label}
            </button>
          )}
          <button type="button" className="toast-close" onClick={() => set(null)}>
            <X size={18} strokeWidth={1.8} aria-hidden="true" />
            <span className="sr-only">{t('close')}</span>
          </button>
        </div>
      )}
    </div>
  );
}
