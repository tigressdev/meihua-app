import { useState } from 'react';
import { useLocale } from '../i18n/locale';
import { applyUpdate, useAppOffline } from '../offline/worker';

/** A new version is stored and ready. The reader chooses the moment: nothing reloads by itself. */
export function UpdateBar() {
  const { t } = useLocale();
  const { update } = useAppOffline();
  const [later, setLater] = useState(false);
  if (!update || later) return null;
  return (
    <div className="update-bar" role="status">
      <span>
        {t('updateReady')} <span className="muted small">{t('updateNote')}</span>
      </span>
      <button type="button" className="btn" onClick={applyUpdate}>
        {t('updateNow')}
      </button>
      <button type="button" className="link-btn" onClick={() => setLater(true)}>
        {t('close')}
      </button>
    </div>
  );
}
