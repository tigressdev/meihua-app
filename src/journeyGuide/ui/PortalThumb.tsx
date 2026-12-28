import { useState, type ReactNode } from 'react';
import gate from './paifang.svg';

/**
 * A small photograph inside a paifang gate, for the button that opens a place. It only repeats the name next to it, so
 * readers of a screen reader do not hear it. The first of the pictures that can be read is shown; without any, the usual icon.
 */
export function PortalThumb({ pictures, fallback }: { pictures: { src: string; focus?: string }[]; fallback: ReactNode }) {
  const [failed, setFailed] = useState<string[]>([]);
  const shown = pictures.find((p) => !failed.includes(p.src));
  if (!shown) return <>{fallback}</>;
  const { src, focus = '50% 50%' } = shown;
  return (
    <span className="mh-portal" aria-hidden="true">
      <img key={src} alt="" className="mh-portal-photo" src={src} style={{ objectPosition: focus }} loading="lazy" decoding="async" width="96" height="78" onError={() => setFailed((x) => [...x, src])} />
      <img alt="" className="mh-portal-frame" src={gate} width="128" height="96" />
    </span>
  );
}
