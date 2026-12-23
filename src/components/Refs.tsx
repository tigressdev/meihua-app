import { ExternalLink } from 'lucide-react';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { isAutoHidden } from '../content/store';
import { EntryLink } from './EntryLink';

const ext = { size: 16, strokeWidth: 1.7, 'aria-hidden': true } as const;

/** Entry chips for selected IDs. Personal and never-auto-show entries are left out of these automatic lists. */
export function EntryChips({ ids, ret, label }: { ids: string[]; ret?: string; label?: string }) {
  const c = useContent();
  const list = ids.map((id) => c.entries.get(id)).filter((e) => e && !isAutoHidden(e));
  if (!list.length) return null;
  return (
    <ul className="chips" aria-label={label}>
      {list.map((e) => (
        <li key={e!.id}>
          <EntryLink entry={e!} to={ret ? `/e/${e!.id}?ret=${ret}` : undefined} />
        </li>
      ))}
    </ul>
  );
}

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

/** Documentary image references: caption, author, licence and the source page. No binaries are bundled. */
export function MediaCredits({ ids, shown = false }: { ids: string[]; shown?: boolean }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const list = ids.map((id) => c.media.get(id)).filter(Boolean);
  if (!list.length) return null;
  return (
    <div className="media-credits">
      <p className="eyebrow">
        {t('mediaDocumentary')} · {t('cultureImageCredit')}
      </p>
      <ul>
        {list.map((m) => (
          <li key={m!.id}>
            <span lang={locale}>{pick(m!.caption)}</span>
            <span className="muted small">
              {' '}
              · {m!.author} ·{' '}
              <a href={m!.licenseUrl} target="_blank" rel="noopener noreferrer license">
                {m!.license}
              </a>{' '}
              ·{' '}
              <a href={m!.url} target="_blank" rel="noopener noreferrer">
                {t('imagePage')} <ExternalLink {...ext} />
              </a>
            </span>
          </li>
        ))}
      </ul>
      {!shown && <p className="muted small">{t('noImageBundled')}</p>}
    </div>
  );
}
