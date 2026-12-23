import { Link, useSearchParams } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { search } from '../content/search';
import { useLocale } from '../i18n/locale';
import { EntryLink } from '../components/EntryLink';
import { Zh } from '../components/Zh';
import { useMemo } from 'react';

export function SearchPage() {
  const [params] = useSearchParams();
  const q = params.get('q') ?? '';
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const hits = useMemo(() => search(c, q), [c, q]);
  return (
    <div className="page">
      <h1>
        {t('search')}: <span className="query">{q}</span>
      </h1>
      {hits.length === 0 ? (
        <p role="status">{t('noResults')}</p>
      ) : (
        <ul className="results" role="list">
          {hits.map((h) =>
            h.kind === 'entry' ? (
              <li key={h.entry.id}>
                <EntryLink entry={h.entry} />
              </li>
            ) : (
              <li key={h.radical.id}>
                <Link className="entry-link" to={`/g/${encodeURIComponent(h.radical.text['zh-CN'])}`}>
                  <Zh className="entry-link-zh">{h.radical.text['zh-CN']}</Zh>
                  <span className="muted">{h.radical.id}</span>
                  {locale !== 'zh-CN' && <span lang={locale}>{pick(h.radical.text)}</span>}
                </Link>
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}
