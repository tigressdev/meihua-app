import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';

/**
 * Shows a manifest image only after Helen marks it approved in production.csv.
 * Until then, a calm opal placeholder with the localised alt text. No generated art.
 */
export function ArtSlot({ id, className = '', decorative: forced = false }: { id: string; className?: string; decorative?: boolean }) {
  const c = useContent();
  const { pick, t } = useLocale();
  const item = c.art.get(id);
  if (!item) return null;
  const decorative = forced || !item.alt['pt-BR'];
  const [rw, rh] = item.ratio.split(':').map(Number);
  const style = { aspectRatio: `${rw} / ${rh}` };
  if (c.artApproved.has(id)) {
    return (
      <img
        className={`art ${className}`}
        style={style}
        src={`${import.meta.env.BASE_URL}${item.path.replace(/^public\//, '')}`}
        alt={decorative ? '' : pick(item.alt)}
        loading="lazy"
        decoding="async"
      />
    );
  }
  if (decorative) return <div className={`art art-placeholder ${className}`} style={style} aria-hidden="true" />;
  return (
    <figure className={`art art-placeholder ${className}`} style={style}>
      <figcaption>
        <span className="art-placeholder-title">{pick(item.alt)}</span>
        <span className="art-placeholder-note">{t('artPending')}</span>
      </figcaption>
    </figure>
  );
}
