import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { useLocale } from '../i18n/locale';
import { usePocketCards } from '../routes/Pocket';

/** The way to the pocket, with how many things are in it now. */
export function PocketShortcut() {
  const { t } = useLocale();
  const n = usePocketCards().length;
  return (
    <Link to="/pocket" className="row-link">
      <Icon of="pocket" />
      <span>{t('pocket')}</span>
      <small>{n === 0 ? t('sc_pocketNone') : t(n === 1 ? 'sc_pocketOne' : 'sc_pocketMany', { n })}</small>
      <Icon of="next" size={18} />
    </Link>
  );
}
