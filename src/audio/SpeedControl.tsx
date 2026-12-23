import { useLocale } from '../i18n/locale';
import { setSpeed, SPEEDS, useSpeed } from './speed';

const label = (s: number) => `${String(s).replace('.', ',')}×`;

/** Three toggle buttons (0,75× · 0,9× · 1×). The choice is shared by every pronunciation clip and remembered. */
export function SpeedControl() {
  const { t } = useLocale();
  const speed = useSpeed();
  return (
    <span className="speed-control" role="group" aria-label={t('audioSpeed')}>
      {SPEEDS.map((s) => (
        <button key={s} type="button" className="speed-btn" aria-pressed={speed === s} onClick={() => setSpeed(s)}>
          {label(s)}
        </button>
      ))}
    </span>
  );
}
