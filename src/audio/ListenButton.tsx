import { CloudOff, Loader2, VolumeX } from 'lucide-react';
import { Icon } from '../components/Icon';
import { useLocale } from '../i18n/locale';
import { isOnline } from '../offline/online';
import { useClip } from './useClip';
import { Wave } from './Wave';

/**
 * The same player as AudioButton with the loudspeaker of the scenes: a round button beside a title, or the main
 * action of a phrase (`wide`). Without a clip the round one is absent and the wide one says so in words; with
 * `always` the round one stays in its place, switched off.
 */
export function ListenButton({ refId, ...look }: { refId: string } & Look) {
  return <ListenFace clip={useClip(refId)} {...look} />;
}

interface Look {
  label: string;
  wide?: boolean;
  always?: boolean;
}

/** The button alone, for a clip that something else on the page starts as well. */
export function ListenFace({ clip, label, wide = false, always = false }: { clip: ReturnType<typeof useClip> } & Look) {
  const { t } = useLocale();
  const { known, url, state, toggle } = clip;
  // While the list of recordings is being read, the wide one keeps its place, so that nothing moves.
  if (!url && always)
    return (
      <button type="button" className="audio-btn ib ib-glass" data-state={known ? 'none' : 'waiting'} disabled>
        {known ? <VolumeX size={20} strokeWidth={1.65} aria-hidden="true" /> : <Icon of="speaker" size={20} />}
        <span className="sr-only">
          {t(known ? 'travelNoAudio' : 'loading')}: {label}
        </span>
      </button>
    );
  if (!url)
    return !wide ? null : !known ? (
      <span className="act act-wait" />
    ) : (
      <span className="act-none">
        <VolumeX size={16} strokeWidth={1.65} aria-hidden="true" /> <span className="act-word">{t('travelNoAudio')}</span>
      </span>
    );
  const word = t(state === 'playing' ? 'pause' : 'listen');
  const away = state === 'error' && !isOnline();
  return (
    <>
      <button type="button" className={`audio-btn ${wide ? 'act act-main' : 'ib ib-glass'}`} data-state={away ? 'offline' : state} onClick={toggle} aria-busy={state === 'loading'}>
        {state === 'loading' ? (
          <Loader2 size={20} strokeWidth={1.65} aria-hidden="true" className="spin" />
        ) : wide && state === 'playing' ? null : (
          <Icon of={away ? CloudOff : state === 'playing' ? 'pause' : 'speaker'} size={state === 'playing' ? 15 : 20} />
        )}
        {/* The wide button says "Pause" in words; the round one keeps the sign beside the bars. */}
        <Wave />
        {wide && <span className="act-word">{word}</span>}
        <span className="sr-only">{wide ? `: ${label}` : `${word}: ${label}`}</span>
      </button>
      {state === 'error' && (
        <span role="alert" className="act-error small">
          {t(away ? 'audioNotOnDevice' : 'audioError')}
        </span>
      )}
    </>
  );
}
