import { Briefcase, Ellipsis } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { say } from '../components/Toaster';
import { useLocale } from '../i18n/locale';
import { favorites, travelPocket, useCollection } from '../persistence/collection';
import { addFavorite, addToPocket, removeFavorite, removeFromPocket } from './saved';

const icon = { size: 20, strokeWidth: 1.7, 'aria-hidden': true } as const;

export function useSaved(id: string) {
  const { t } = useLocale();
  const saved = useCollection(favorites).has(id);
  return {
    saved,
    toggle: () => {
      if (!saved) return addFavorite(id);
      const back = removeFavorite(id);
      say(t('favoriteRemoved'), { label: t('undo'), run: back });
    },
  };
}
export function useInPocket(id: string) {
  const { t } = useLocale();
  const inside = useCollection(travelPocket).has(id);
  return {
    inside,
    toggle: () => {
      if (!inside) {
        addToPocket(id);
        return say(t('pocketAdded'));
      }
      const back = removeFromPocket(id);
      say(t('pocketRemoved'), { label: t('undo'), run: back });
    },
  };
}

/** The bookmark. With `text` it also says what it does; alone, the name is there for screen readers. */
export function SaveButton({ id, label, text = false }: { id: string; label: string; text?: boolean }) {
  const { t } = useLocale();
  const { saved, toggle } = useSaved(id);
  return (
    <button type="button" className={text ? 'btn btn-small save-btn' : 'icon-btn save-btn'} aria-pressed={saved} onClick={toggle} title={text ? undefined : t(saved ? 'unsave' : 'save')}>
      <Icon of="saved" size={20} filled={saved} />
      {text ? <span>{t(saved ? 'saved' : 'save')}</span> : null}
      <span className="sr-only">{text ? `: ${label}` : `${t('save')}: ${label}`}</span>
    </button>
  );
}

/** Small menu behind "…", for the actions a row does not need to show all the time. */
export function ItemMenu({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('.item-menu a, .item-menu button')?.focus();
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      // Inside a panel or a card, Escape closes only this menu.
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <span className="item-menu-wrap" ref={box}>
      <button ref={button} type="button" className="icon-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <Ellipsis {...icon} />
        <span className="sr-only">
          {t('moreActions')}: {label}
        </span>
      </button>
      <span id={id} className="item-menu" hidden={!open} role="group" aria-label={`${t('moreActions')}: ${label}`}>
        {open && children(close)}
      </span>
    </span>
  );
}

export function SaveMenuItem({ id, done }: { id: string; done: () => void }) {
  const { t } = useLocale();
  const { saved, toggle } = useSaved(id);
  return (
    <button
      type="button"
      onClick={() => {
        toggle();
        done();
      }}
    >
      <Icon of="saved" size={20} filled={saved} /> {t(saved ? 'unsave' : 'save')}
    </button>
  );
}
export function PocketMenuItem({ id, done }: { id: string; done: () => void }) {
  const { t } = useLocale();
  const { inside, toggle } = useInPocket(id);
  return (
    <button
      type="button"
      onClick={() => {
        toggle();
        done();
      }}
    >
      <Briefcase {...icon} /> {t(inside ? 'pocketRemove' : 'pocketAdd')}
    </button>
  );
}

/** The full study page, among the actions that are asked for on purpose. */
export function StudyMenuItem({ to }: { to: string }) {
  const { t } = useLocale();
  return (
    <Link to={to}>
      <Icon of="book" size={20} /> {t('glossFull')}
    </Link>
  );
}
