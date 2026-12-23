import { Loader2, Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { clipFor, clipUrl, currentClip, DEFAULT_VOICE, onExclusiveChange, playExclusive, probeClip } from './clips';
import { applySpeed, onSpeedChange } from './speed';
import { SpeedControl } from './SpeedControl';

type State = 'idle' | 'loading' | 'playing' | 'error';

/**
 * Plays an approved clip for (ref, voice). Renders nothing while the MP3 is absent or unapproved,
 * or a quiet "not available yet" note when `showMissing` is set.
 */
export function AudioButton({
  refId,
  voice = DEFAULT_VOICE,
  label,
  showMissing = false,
  withSpeed = false,
}: {
  refId: string;
  voice?: string;
  label: string;
  showMissing?: boolean;
  /** Show the shared 0,75× / 0,9× / 1× selector next to this button. */
  withSpeed?: boolean;
}) {
  const c = useContent();
  const { t } = useLocale();
  const job = clipFor(c.audio, refId, voice);
  const url = job ? clipUrl(import.meta.env.BASE_URL, job) : null;
  const [ok, setOk] = useState<boolean | null>(null);
  const [state, setState] = useState<State>('idle');
  const el = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let alive = true;
    if (url) void probeClip(url).then((v) => alive && setOk(v));
    return () => {
      alive = false;
    };
  }, [url]);

  useEffect(
    () =>
      onExclusiveChange(() => {
        if (el.current && currentClip() !== el.current) setState((s) => (s === 'playing' || s === 'loading' ? 'idle' : s));
      }),
    [],
  );
  useEffect(() => () => el.current?.pause(), []);
  // A speed change also affects a clip that is already playing.
  useEffect(() => onSpeedChange(() => el.current && applySpeed(el.current)), []);

  if (!url || !ok) return showMissing ? <span className="muted small">{t('travelNoAudio')}</span> : null;

  const toggle = () => {
    if (!el.current) {
      const a = new Audio(url);
      a.addEventListener('playing', () => setState('playing'));
      a.addEventListener('ended', () => setState('idle'));
      a.addEventListener('pause', () => setState((s) => (s === 'error' ? s : 'idle')));
      a.addEventListener('error', () => setState('error'));
      el.current = a;
    }
    const a = el.current;
    if (state === 'playing') {
      a.pause();
      return;
    }
    setState('loading');
    playExclusive(a);
    applySpeed(a);
    a.currentTime = 0;
    a.play().catch(() => setState('error'));
  };

  const icon = { size: 20, strokeWidth: 1.7, 'aria-hidden': true } as const;
  return (
    <span className="audio-btn-wrap">
      <button type="button" className="icon-btn audio-btn" onClick={toggle} aria-busy={state === 'loading'}>
        {state === 'loading' ? <Loader2 {...icon} className="spin" /> : state === 'playing' ? <Pause {...icon} /> : <Play {...icon} />}
        <span className="sr-only">
          {state === 'playing' ? t('pause') : t('play')}: {label}
        </span>
      </button>
      {state === 'error' && (
        <span role="alert" className="small">
          {t('audioError')}
        </span>
      )}
      {state === 'loading' && <span className="sr-only">{t('audioLoading')}</span>}
      {withSpeed && <SpeedControl />}
    </span>
  );
}
