import { ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { LocalMedia } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { fileUrl } from './fileUrl';
import { Icon } from './Icon';
import { IconButton } from './IconButton';

const STEPS = [1, 1.5, 2, 3, 4];

interface Props {
  file: LocalMedia;
  /** What the picture shows, in the language of `lang`. */
  alt: string;
  lang?: string;
  /** Caption, author, licence and source, as they stand under the picture on the page. */
  credit: ReactNode;
}

/** A picture on the page that opens in the viewer. The large file is only asked for there. */
export function Zoomable({ children, ...props }: Props & { children: ReactNode }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="mh-zoomable" style={{ '--r': props.file.width / props.file.height } as CSSProperties} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {children}
        <span className="sr-only">{t('photoOpen')}</span>
        <span className="mh-zoomable-ic" aria-hidden="true">
          <Icon of="expand" size={17} />
        </span>
      </button>
      {open && createPortal(<Viewer {...props} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

/**
 * The photograph on the whole screen. A native modal dialog: Escape closes it and the browser gives the focus back to
 * the picture that opened it. Enlarged, the picture scrolls in its frame, by finger, wheel or arrow keys.
 */
function Viewer({ file, alt, lang, credit, onClose }: Props & { onClose: () => void }) {
  const { t } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const centre = useRef({ x: 0.5, y: 0.5 });
  const [step, setStep] = useState(0);
  const [large, setLarge] = useState(false);
  const scale = STEPS[step]!;

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
    // The card-sized file is already on screen; it stays when the large one cannot be read.
    const img = new Image();
    img.onload = () => setLarge(true);
    img.src = fileUrl(file.readingSrc);
    return () => {
      img.onload = null;
    };
  }, [file]);

  // Growing keeps the point that was in the middle in the middle.
  useLayoutEffect(() => {
    const s = stage.current;
    if (s) s.scrollTo?.(centre.current.x * s.scrollWidth - s.clientWidth / 2, centre.current.y * s.scrollHeight - s.clientHeight / 2);
  }, [step]);
  const zoom = (to: number, at?: { x: number; y: number }) => {
    const s = stage.current;
    if (s) centre.current = at ?? { x: (s.scrollLeft + s.clientWidth / 2) / (s.scrollWidth || 1), y: (s.scrollTop + s.clientHeight / 2) / (s.scrollHeight || 1) };
    setStep(Math.max(0, Math.min(STEPS.length - 1, to)));
  };
  const close = () => (ref.current?.open && ref.current.close ? ref.current.close() : onClose());

  return (
    <dialog
      ref={ref}
      className="mh-viewer"
      aria-label={alt}
      lang={lang}
      onClose={onClose}
      onKeyDown={(e) => {
        if (e.key === '+' || e.key === '=') zoom(step + 1);
        else if (e.key === '-') zoom(step - 1);
        else if (e.key === '0') zoom(0);
      }}
    >
      <div className="mh-viewer-bar">
        <IconButton icon={ZoomOut} label={t('photoSmaller')} aria-disabled={step === 0} onClick={() => zoom(step - 1)} />
        <span className="mh-viewer-size" role="status">
          {Math.round(scale * 100)}%
        </span>
        <IconButton icon={ZoomIn} label={t('photoLarger')} aria-disabled={step === STEPS.length - 1} onClick={() => zoom(step + 1)} />
        <IconButton icon="close" label={t('close')} onClick={close} />
      </div>
      {/* Reachable by keyboard only while there is something to scroll. */}
      <div ref={stage} className="mh-viewer-stage" role="group" aria-label={alt} tabIndex={step ? 0 : -1}>
        <img
          src={fileUrl(large ? file.readingSrc : file.cardSrc)}
          alt={alt}
          width={file.width}
          height={file.height}
          style={{ '--r': file.width / file.height, '--z': scale } as CSSProperties}
          onDoubleClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            zoom(step ? 0 : 2, { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
          }}
        />
      </div>
      <div className="mh-viewer-credit">{credit}</div>
    </dialog>
  );
}
