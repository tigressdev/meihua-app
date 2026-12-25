import { useRef } from 'react';
import { ListenButton } from '../audio/ListenButton';
import { Icon } from '../components/Icon';
import { IconButton } from '../components/IconButton';
import { Reading } from '../components/Reading';
import { useContent } from '../content/ContentProvider';
import type { Entry } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { canShow, savedIdOf } from '../pocket/items';
import { useInPocket } from '../pocket/SaveButton';
import { ReplyTraining } from './ReplyTraining';
import type { Replies } from './situations';

/**
 * One phrase at a time. Buttons, a sideways swipe and the arrow keys change it; scrolling up and down stays
 * the browser's. The number is only the place in this list, not progress in learning. What the traveller
 * should not say (staff answers, personal samples) is dropped here too, whoever calls.
 */
export function PhraseDeck({ cards, at, onMove, onShow, label, replies }: { cards: Entry[]; at: string | undefined; onMove: (id: string) => void; onShow: (id: string) => void; label: string; replies?: Replies }) {
  const { t, pick, locale } = useLocale();
  const touch = useRef<{ x: number; y: number } | null>(null);
  const deck = cards.filter(canShow);
  const i = Math.max(0, deck.findIndex((e) => e.id === at));
  const e = deck[i];
  if (!e) return null;
  const n = deck.length;
  const go = (d: number) => n > 1 && onMove(deck[(i + d + n) % n]!.id);
  const zh = e.text['zh-CN'];
  const reply = replies?.get(e.id);
  return (
    <section
      className="deck"
      aria-label={label}
      onKeyDown={(k) => {
        if (k.altKey || k.ctrlKey || k.metaKey) return;
        if (k.key === 'ArrowRight') go(1);
        else if (k.key === 'ArrowLeft') go(-1);
        else return;
        k.preventDefault();
      }}
      onTouchStart={(ev) => (touch.current = ev.touches.length === 1 ? { x: ev.touches[0]!.clientX, y: ev.touches[0]!.clientY } : null)}
      onTouchCancel={() => (touch.current = null)}
      onTouchEnd={(ev) => {
        const from = touch.current;
        const to = ev.changedTouches[0];
        touch.current = null;
        if (!from || !to) return;
        const dx = to.clientX - from.x;
        if (Math.abs(dx) > 50 && Math.abs(dx) > 1.6 * Math.abs(to.clientY - from.y)) go(dx < 0 ? 1 : -1);
      }}
    >
      <div className="deck-top">
        {n > 1 && (
          <p className="deck-count">
            <span className="deck-track" aria-hidden="true">
              <i style={{ width: `${100 / n}%`, left: `${(100 * i) / n}%` }} />
            </span>
            <span aria-hidden="true">
              {String(i + 1).padStart(2, '0')} / {String(n).padStart(2, '0')}
            </span>
            <span className="sr-only">{t('sc_at', { n: i + 1, total: n })}</span>
          </p>
        )}
        <div className="deck-tools">
          {n > 1 && (
            <>
              <IconButton icon="prev" size={20} label={t('sc_prev')} onClick={() => go(-1)} />
              <IconButton icon="next" size={20} label={t('sc_next')} onClick={() => go(1)} />
            </>
          )}
          <PocketMark entry={e} />
        </div>
      </div>
      <div className="deck-text" aria-live="polite">
        <Reading key={e.id} zh={zh} guide={e.guide} tones={e.tone} />
        {locale !== 'zh-CN' && (
          <p className="deck-own" lang={locale}>
            {pick(e.text)}
          </p>
        )}
      </div>
      <div className="acts">
        <ListenButton refId={e.id} label={zh} wide />
        <button type="button" className="act" onClick={() => onShow(e.id)}>
          <Icon of="expand" size={19} />
          {t('showShort')}
          <span className="sr-only">: {zh}</span>
        </button>
      </div>
      {reply && <ReplyTraining key={e.id} reply={reply} />}
    </section>
  );
}

/** Puts a word or a phrase in the travel pocket; filled while it is there. */
export function PocketMark({ entry }: { entry: Entry }) {
  const c = useContent();
  const { t } = useLocale();
  const { inside, toggle } = useInPocket(savedIdOf(c, entry));
  return <IconButton icon="bookmark" className="ib-mark" label={`${t('pocketAdd')}: ${entry.text['zh-CN']}`} pressed={inside} onClick={toggle} />;
}
