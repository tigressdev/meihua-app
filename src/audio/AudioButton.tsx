import { Loader2, Pause } from 'lucide-react';
import { Icon } from '../components/Icon';
import { useLocale } from '../i18n/locale';
import { isOnline } from '../offline/online';
import { SpeedControl } from './SpeedControl';
import { useClip } from './useClip';
import { Wave } from './Wave';

/**
 * Plays an approved clip for (ref, voice). Renders nothing for an item without a clip,
 * or a quiet "not available yet" note when `showMissing` is set. audio-index.json only lists clips whose
 * MP3 exists, so there is no request until the reader presses play.
 */
export function AudioButton({
  refId,
  voice,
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
  const { t } = useLocale();
  const { known, url, state, toggle } = useClip(refId, voice);

  if (!url) return showMissing && known ? <span className="muted small">{t('travelNoAudio')}</span> : null;

  const icon = { size: 20, strokeWidth: 1.7, 'aria-hidden': true } as const;
  return (
    <span className="audio-btn-wrap">
      <button type="button" className="icon-btn audio-btn" onClick={toggle} data-state={state} aria-busy={state === 'loading'}>
        {state === 'loading' ? <Loader2 {...icon} className="spin" /> : state === 'playing' ? <Pause {...icon} size={15} /> : <Icon of="audio" size={20} />}
        <Wave />
        <span className="sr-only">
          {state === 'playing' ? t('pause') : t('play')}: {label}
        </span>
      </button>
      {state === 'error' && (
        <span role="alert" className="small">
          {t(isOnline() ? 'audioError' : 'audioNotOnDevice')}
        </span>
      )}
      {state === 'loading' && <span className="sr-only">{t('audioLoading')}</span>}
      {withSpeed && <SpeedControl />}
    </span>
  );
}
