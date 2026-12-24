import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ListenButton } from '../audio/ListenButton';
import { Icon, type AnyIcon } from '../components/Icon';
import { Zh } from '../components/Zh';
import type { Entry, Trilingual } from '../content/schemas';
import { useLocale } from '../i18n/locale';

/**
 * The opening of a screen on the phone: way back, where we are, the Chinese title with its sound, over the
 * picture. Only the title gets a veil in the colour of the paper; the picture itself is never altered.
 * Without an approved picture it is a short band and shows no empty frame.
 */
export function SceneHero({
  title,
  word,
  icon,
  place,
  onPlace,
  back,
  backLabel,
  art,
  clear = 'left',
  paper,
  keep,
  children,
}: {
  title: Trilingual;
  /** The dictionary entry with exactly this title, when there is one: its sound and reading. */
  word?: Entry;
  icon: AnyIcon;
  place: string;
  onPlace: () => void;
  back: string;
  backLabel: string;
  art?: { src: string; alt: string };
  clear?: 'left' | 'right';
  paper?: string;
  keep?: string;
  /** The strip that rests on the lower edge of the picture. */
  children?: ReactNode;
}) {
  const { t, pick, locale, readingHelp } = useLocale();
  return (
    <header className="sh" data-art={art ? 'yes' : 'no'} data-clear={clear}>
      <div className="sh-pane" style={paper ? ({ '--paper': paper } as CSSProperties) : undefined}>
        {art && <img className="sh-art" src={art.src} alt={art.alt} style={keep ? { objectPosition: keep } : undefined} decoding="async" fetchPriority="high" />}
        <div className="sh-text">
          <div className="sh-where">
            <Link to={back} className="ib ib-glass" aria-label={backLabel}>
              <Icon of="back" size={20} />
            </Link>
            <button type="button" className="sh-place" onClick={onPlace} aria-haspopup="dialog">
              <Icon of={icon} size={17} />
              <span>{place}</span>
              <Icon of="next" size={14} className="sh-down" />
              <span className="sr-only">: {t('sc_change')}</span>
            </button>
          </div>
          <div className="sh-title">
            <h1>
              <Zh>{title['zh-CN']}</Zh>
            </h1>
            {word && <ListenButton refId={word.id} label={title['zh-CN']} />}
          </div>
          {(locale !== 'zh-CN' || (word && readingHelp !== 'none')) && (
            <p className="sh-sub">
              {locale !== 'zh-CN' && <span lang={locale}>{pick(title)}</span>}
              {word && readingHelp !== 'none' && (
                <span className="sh-guide" lang={readingHelp}>
                  {word.guide[readingHelp]}
                </span>
              )}
            </p>
          )}
        </div>
      </div>
      {children}
    </header>
  );
}
