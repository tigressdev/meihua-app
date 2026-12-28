import { useState, type ReactNode } from 'react';
import gate from './paifang.svg';

/**
 * A small photograph inside a paifang gate, for the button that opens a place. It only repeats the name next to it, so
 * readers of a screen reader do not hear it. Without a file, or when it cannot be read, the usual icon is there.
 */
export function PortalThumb({ src, fallback, focus = '50% 50%' }: { src?: string; fallback: ReactNode; focus?: string }) {
  const [failed, setFailed] = useState<string>();
  if (!src || failed === src) return <>{fallback}</>;
  return (
    <span className="mh-portal" aria-hidden="true">
      <img alt="" className="mh-portal-photo" src={src} style={{ objectPosition: focus }} loading="lazy" decoding="async" width="96" height="78" onError={() => setFailed(src)} />
      <img alt="" className="mh-portal-frame" src={gate} width="128" height="96" />
    </span>
  );
}
