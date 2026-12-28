import { CloudOff, Loader2, Pause, Play, VolumeX } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useLocale } from '../i18n/locale';
import { isOnline } from '../offline/online';
import { useClip } from './useClip';

/** From which second to which one there is a voice in the file, and how loud it is along the way, from 0 to 9. */
export type Loudness = readonly [from: number, to: number, bars: string];

const STEP = 8;
/** One upright line for each step of the recording. */
const drawing = (bars: string) => [...bars].map((n, i) => `M${i * STEP + STEP / 2} ${20 - 1.4 - Number(n) * 1.9}v${2.8 + Number(n) * 3.8}`).join('');

/**
 * The name of something, to be heard: one round button and, beside it, the recording as it really sounds, filled in
 * as it is spoken. A recording that was not measured has the button alone.
 */
export function Voice({ refId, label, loudness }: { refId: string; label: string; loudness?: Loudness }) {
  const { t } = useLocale();
  const { known, url, state, toggle, at } = useClip(refId);
  const wave = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const box = wave.current;
    if (state !== 'playing' || !box || !loudness) return;
    const [from, to] = loudness;
    let frame = 0;
    const follow = () => {
      box.style.setProperty('--heard', `${Math.min(100, Math.max(0, (100 * (at() - from)) / (to - from)))}%`);
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => {
      cancelAnimationFrame(frame);
      box.style.removeProperty('--heard');
    };
  }, [state, loudness, at]);

  if (!url)
    return (
      <p className="mh-voice" data-state={known ? 'none' : 'waiting'}>
        {known && (
          <>
            <VolumeX size={20} strokeWidth={1.65} aria-hidden="true" /> {t('travelNoAudio')}
          </>
        )}
      </p>
    );
  const away = state === 'error' && !isOnline();
  const line = loudness && drawing(loudness[2]);
  const box = loudness && `0 0 ${loudness[2].length * STEP} 40`;
  return (
    <>
      <button type="button" className="mh-voice" data-state={away ? 'offline' : state} aria-busy={state === 'loading'} onClick={toggle}>
        <span className="mh-voice-btn">
          {state === 'loading' ? (
            <Loader2 size={24} aria-hidden="true" className="spin" />
          ) : away ? (
            <CloudOff size={24} aria-hidden="true" />
          ) : state === 'playing' ? (
            <Pause size={24} fill="currentColor" strokeWidth={0} aria-hidden="true" />
          ) : (
            <Play size={24} fill="currentColor" strokeWidth={1.6} strokeLinejoin="round" aria-hidden="true" />
          )}
        </span>
        {line && (
          <span className="mh-voice-line" aria-hidden="true" ref={wave}>
            <svg viewBox={box} preserveAspectRatio="none">
              <path d={line} />
            </svg>
            <svg viewBox={box} preserveAspectRatio="none">
              <path d={line} />
            </svg>
          </span>
        )}
        <span className="sr-only">
          {t(state === 'playing' ? 'pause' : 'listen')}: {label}
        </span>
      </button>
      {state === 'error' && (
        <p role="alert" className="act-error small">
          {t(away ? 'audioNotOnDevice' : 'audioError')}
        </p>
      )}
    </>
  );
}
