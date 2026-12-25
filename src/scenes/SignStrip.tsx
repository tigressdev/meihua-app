import { useId } from 'react';
import { Icon } from '../components/Icon';
import { LexemeAnswer, useOneOpen } from '../components/InlineLexeme';
import { Zh } from '../components/Zh';
import type { Entry } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { signIcon } from './look';

/**
 * The words to recognise on the spot, consulted without leaving the picture: the answer opens on a line of its own
 * under the strip. Up to four share one line; more continue on a second one. `first` is open from the start (on the
 * way back from another page); `onOpen` tells which one is open now.
 */
export function SignStrip({ signs, ret, first, onOpen }: { signs: Entry[]; ret: string; first?: string; onOpen?: (id: string | null) => void }) {
  const { t, readingHelp } = useLocale();
  const id = useId();
  const { box, open, toggle } = useOneOpen(ret, false, first ?? null);
  if (!signs.length) return null;
  const shown = signs.find((e) => e.id === open);
  return (
    <div className="signs" ref={(el) => void (box.current = el)}>
      <ul className={signs.length > 4 ? 'signs-row signs-many' : 'signs-row'} aria-label={t('travelSigns')}>
        {signs.map((e) => (
          <li key={e.id}>
            <button type="button" data-id={e.id} aria-expanded={open === e.id} aria-controls={id} onClick={(ev) => (toggle(e, ev.currentTarget), onOpen?.(open === e.id ? null : e.id))}>
              <Icon of={signIcon(e.id)} size={25} />
              <Zh className="signs-zh">{e.text['zh-CN']}</Zh>
              {readingHelp !== 'none' && (
                <span className="signs-name" lang={readingHelp}>
                  {e.guide[readingHelp]}
                </span>
              )}
              <Icon of="next" size={12} className="lexeme-chevron" />
            </button>
          </li>
        ))}
      </ul>
      <div id={id} className="lexeme-panel signs-answer" data-open={shown ? true : undefined} aria-live="polite">
        {shown && (
          <div className="lexeme-fold">
            <LexemeAnswer key={shown.id} item={shown} />
          </div>
        )}
      </div>
    </div>
  );
}
