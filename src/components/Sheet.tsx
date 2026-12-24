import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useLocale } from '../i18n/locale';
import { IconButton } from './IconButton';

/**
 * A panel that rises from the bottom of the phone. It is a native modal dialog, so Escape closes it, the page
 * behind cannot be reached, and the browser returns the focus to the button that opened it.
 */
export function Sheet({ title, titleLang, onClose, children }: { title: string; titleLang?: string; onClose: () => void; children: ReactNode }) {
  const { t } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
  }, []);
  // Closed by the browser, not by removing it from the page: that is what gives the focus back.
  const close = () => (ref.current?.open && ref.current.close ? ref.current.close() : onClose());
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={id} onClose={onClose} onClick={(e) => e.target === ref.current && close()}>
      <div className="sheet-in">
        <div className="sheet-head">
          <h2 id={id} lang={titleLang}>
            {title}
          </h2>
          <IconButton icon="close" label={t('close')} onClick={close} />
        </div>
        {children}
      </div>
    </dialog>
  );
}
