import { FileAudio } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { useLocale } from '../i18n/locale';
import { keepRecording, type Kept, type SongTiming } from './recording';

/** Shown on the song page only when the app has the timing but not the recording. */
export function BringRecording({ timing, onKept }: { timing: SongTiming; onKept: () => void }) {
  const { t } = useLocale();
  const [state, setState] = useState<Kept | 'busy' | null>(null);
  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setState('busy');
    const r = await keepRecording(f, timing);
    setState(r);
    if (r === 'kept') onKept();
  };
  return (
    <section className="bring-recording" aria-labelledby="bring-h">
      <h2 id="bring-h">{t('recordingTitle')}</h2>
      <p>{t('recordingWhy')}</p>
      {timing.credit && <p className="muted small">{t('recordingFor', { credit: timing.credit })}</p>}
      <label className="btn file-btn" aria-disabled={state === 'busy'}>
        <FileAudio size={20} strokeWidth={1.7} aria-hidden /> {t('recordingPick')}
        <input type="file" accept="audio/*,.mp3,.m4a" onChange={(e) => void pick(e)} disabled={state === 'busy'} className="sr-only" />
      </label>
      <p role="status">{state === 'busy' ? t('loading') : state && state !== 'kept' ? t(`recording_${state}`) : ''}</p>
    </section>
  );
}
