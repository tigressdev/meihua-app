import { useCallback, useEffect, useRef, useState } from 'react';
import { useContent, useSoft } from '../content/ContentProvider';
import { recordExposure } from '../learning/persistence/record';
import { clipFor, clipUrl, currentClip, DEFAULT_VOICE, onExclusiveChange, playExclusive } from './clips';
import { applySpeed, onSpeedChange } from './speed';

/** E0225 to E0232: heard at a counter, never offered as something to say. */
const STAFF = /^E02(2[5-9]|3[0-2])$/;
const STAFF_VOICE = 'zh-CN-YunxiNeural';

export type ClipState = 'idle' | 'loading' | 'playing' | 'error';

/** The approved clip of (ref, voice), played by the one shared player. `url` is null when there is no clip. */
export function useClip(refId: string, voice = DEFAULT_VOICE) {
  const c = useContent();
  const known = useSoft('AUDIO');
  const own = known ? clipFor(c.audio, refId, voice) : undefined;
  // What staff answer was recorded in the other voice only. A voice that was asked for by name is never exchanged.
  const job = own ?? (known && voice === DEFAULT_VOICE && STAFF.test(refId) ? clipFor(c.audio, refId, STAFF_VOICE) : undefined);
  const url = job ? clipUrl(import.meta.env.BASE_URL, job) : null;
  const [state, setState] = useState<ClipState>('idle');
  const el = useRef<HTMLAudioElement | null>(null);

  useEffect(
    () =>
      onExclusiveChange(() => {
        if (el.current && currentClip() !== el.current) setState((s) => (s === 'playing' || s === 'loading' ? 'idle' : s));
      }),
    [],
  );
  // A new item in the same place (next card, next step) must not keep the previous clip.
  useEffect(() => {
    setState('idle');
    return () => {
      el.current?.pause();
      el.current = null;
    };
  }, [url]);
  // A speed change also affects a clip that is already playing.
  useEffect(() => onSpeedChange(() => el.current && applySpeed(el.current)), []);

  const toggle = () => {
    if (!url) return;
    if (!el.current) {
      const a = new Audio(url);
      a.addEventListener('playing', () => {
        setState('playing');
        void recordExposure(refId, 'heard');
      });
      // The sound stopped to wait for the rest of the file: it is not playing.
      a.addEventListener('waiting', () => setState((s) => (s === 'playing' ? 'loading' : s)));
      a.addEventListener('ended', () => setState('idle'));
      a.addEventListener('pause', () => setState((s) => (s === 'error' ? s : 'idle')));
      a.addEventListener('error', () => {
        // Forget the broken element, so that pressing play again makes a new request.
        if (el.current === a) el.current = null;
        setState('error');
      });
      el.current = a;
    }
    const a = el.current;
    if (state === 'playing' || (state === 'loading' && !a.paused)) {
      a.pause();
      return;
    }
    setState('loading');
    playExclusive(a);
    applySpeed(a);
    a.currentTime = 0;
    a.play().catch((e: unknown) => {
      // Another clip taking over aborts this one; that is not a failure.
      if (!(e instanceof DOMException && e.name === 'AbortError')) setState('error');
    });
  };

  const stop = () => el.current?.pause();
  /** The second that is being heard. */
  const at = useCallback(() => el.current?.currentTime ?? 0, []);

  return { known, url, state, toggle, stop, at };
}
