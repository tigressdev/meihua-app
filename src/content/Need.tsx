import { RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLocale } from '../i18n/locale';
import { useOnline } from '../offline/online';
import { useDomains } from './ContentProvider';
import type { Domain } from './domains';

/**
 * Shows its children once the named content is there. While it loads: a quiet line. If it fails: what
 * happened and a way to try again, in this spot only; navigation and the other pages keep working.
 */
export function Need({
  domains,
  children,
  inline = false,
  loading,
  failed,
}: {
  domains: readonly Domain[];
  children: ReactNode;
  /** A part of a page rather than the page itself. */
  inline?: boolean;
  /** Replaces the loading line (null for nothing). */
  loading?: ReactNode;
  /** Replaces the error panel (null for nothing). */
  failed?: ReactNode;
}) {
  const { status, error, retry } = useDomains(domains);
  const { t } = useLocale();
  if (status === 'ready') return children;
  if (status === 'loading')
    return loading !== undefined ? (
      loading
    ) : (
      <p className={`${inline ? '' : 'page '}muted loading-line`} role="status">
        {t('loading')}
      </p>
    );
  if (failed !== undefined) return failed;
  return <Trouble detail={error?.message ?? ''} network={error?.reason === 'network'} retry={retry} inline={inline} />;
}

export function Trouble({ detail, network, retry, inline = false }: { detail: string; network: boolean; retry: () => void; inline?: boolean }) {
  const { t, locale } = useLocale();
  const online = useOnline();
  const offline = network && !online;
  return (
    <div className={inline ? 'trouble trouble-inline' : 'page trouble'} role="alert">
      <p lang={locale}>{offline ? t('notOnDevice') : t('contentError')}</p>
      {offline ? (
        <p className="muted small" lang={locale}>
          {t('notOnDeviceHint')} <Link to="/offline">{t('offlineTitle')}</Link>
        </p>
      ) : (
        <p className="muted small trouble-detail">{detail}</p>
      )}
      <button type="button" className="btn" onClick={retry}>
        <RefreshCw size={20} strokeWidth={1.7} aria-hidden="true" /> {t('retry')}
      </button>
    </div>
  );
}
