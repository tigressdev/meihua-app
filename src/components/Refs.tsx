import { ExternalLink } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';

const ext = { size: 16, strokeWidth: 1.7, 'aria-hidden': true } as const;

/** sources.json ids as outbound links. A citation does not license any image. */
export function SourceList({ ids }: { ids: string[] }) {
  const c = useContent();
  const { t } = useLocale();
  const list = ids.map((id) => c.sources.get(id)).filter(Boolean);
  if (!list.length) return null;
  return (
    <div className="sources">
      <p className="eyebrow">{t('cultureSources')}</p>
      <ul>
        {list.map((s) => (
          <li key={s!.id}>
            <a href={s!.url} target="_blank" rel="noopener noreferrer">
              {s!.title} <ExternalLink {...ext} />
            </a>{' '}
            <span className="muted small">· {s!.publisher}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Full credit of the documentary images on a page, folded away: the short credit already sits under each
 * picture. Author, licence, source page and the changes made stay one tap away, offline too.
 */
export function MediaCredits({ ids }: { ids: string[] }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const list = ids.map((id) => c.media.get(id)).filter((m) => !!m);
  if (!list.length) return null;
  return (
    <details className="media-credits">
      <summary>{t('cultureImageCredit')}</summary>
      <ul>
        {list.map((m) => {
          const local = c.localMedia.get(m.id);
          return (
            <li key={m.id}>
              <span lang={locale}>{pick(m.caption)}</span>
              <span className="muted small credit-line">
                {local ? local.attribution.split(' · ').slice(1).join(' · ') : `${m.author} · ${m.license}`}
              </span>
              <span className="credit-links">
                <a href={m.url} target="_blank" rel="noopener noreferrer">
                  {t('imageSource')} <ExternalLink {...ext} />
                </a>
                <a href={m.licenseUrl} target="_blank" rel="license noopener noreferrer">
                  {t('license')}: {m.license} <ExternalLink {...ext} />
                </a>
              </span>
              <span className="muted small" lang={locale}>
                {local ? t('imageChanges') : t('noImageBundled')}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
