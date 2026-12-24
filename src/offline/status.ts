import { useEffect, useRef } from 'react';
import { say } from '../components/Toaster';
import { useLocale } from '../i18n/locale';
import { downloadPackages, useCollection } from '../persistence/collection';
import { useOnline } from './online';
import { useAppOffline } from './worker';

/** One quiet line for the menu: connection, whether the app opens without it, and packs left half way. */
export function useConnectionLine(): { online: boolean; text: string } {
  const { t } = useLocale();
  const online = useOnline();
  const app = useAppOffline();
  const packs = useCollection(downloadPackages);
  const before = useRef(online);
  useEffect(() => {
    if (before.current && !online) say(`${t('noConnection')}. ${app.ready ? t('stillWorks') : t('notStoredYet')}`);
    before.current = online;
  }, [online, app.ready, t]);
  const half = [...packs.values()].find((p) => p.status !== 'installed');
  const name = half ? (half.packageId.startsWith('city-') ? t('packsByCity') : t(`pack_${half.packageId}`)) : '';
  const parts = [online ? t('online') : t('noConnection'), app.update ? t('st_outdated') : app.ready ? t('contentReady') : app.preparing ? t('contentPreparing') : '', half ? t('packIncomplete', { name }) : ''];
  return { online, text: parts.filter(Boolean).join(' · ') };
}
