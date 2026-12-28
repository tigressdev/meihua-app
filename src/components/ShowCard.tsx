import { ArrowLeft, ArrowRight, Briefcase, Languages, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AudioButton } from '../audio/AudioButton';
import { SpeedControl } from '../audio/SpeedControl';
import { useContent } from '../content/ContentProvider';
import type { Entry } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { useInPocket, useSaved } from '../pocket/SaveButton';
import { canShow, savedIdOf } from '../pocket/items';
import { hangs, layoutCard } from './cardLines';
import { Icon } from './Icon';
import { Zh } from './Zh';

const icon = { size: 24, strokeWidth: 1.7, 'aria-hidden': true } as const;

/**
 * Full-screen card to hold up to somebody: large Chinese, the reader's language small below (or hidden),
 * and the controls out of the way at the bottom. Cards come from the caller's list; anything the traveller
 * should not show (staff answers, personal samples) is dropped here as well, whoever calls.
 */
export function ShowCard({ cards, start, onClose }: { cards: Entry[]; start: string; onClose: () => void }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const ref = useRef<HTMLDialogElement>(null);
  const deck = cards.filter(canShow);
  const [id, setId] = useState(start);
  const [own, setOwn] = useState(true);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const at = Math.max(0, deck.findIndex((e) => e.id === id));
  const entry = deck[at];

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal?.();
  }, []);
  if (!entry) return null;
  // Closed by the browser, so that it also returns the focus to the button that opened the card.
  const close = () => (ref.current?.open && ref.current.close ? ref.current.close() : onClose());
  const go = (delta: number) => {
    const next = deck[at + delta];
    if (next) setId(next.id);
  };
  const zh = entry.text['zh-CN'];
  return (
    <dialog
      ref={ref}
      className="showcard"
      onClose={onClose}
      aria-label={zh}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(1);
        if (e.key === 'ArrowLeft') go(-1);
      }}
      onTouchStart={(e) => (touch.current = e.touches.length === 1 ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null)}
      onTouchEnd={(e) => {
        const from = touch.current;
        const to = e.changedTouches[0];
        touch.current = null;
        if (!from || !to) return;
        const dx = to.clientX - from.x;
        if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(to.clientY - from.y)) go(dx < 0 ? 1 : -1);
      }}
    >
      <button type="button" className="icon-btn showcard-close" onClick={close}>
        <X {...icon} />
        <span className="sr-only">{t('close')}</span>
      </button>
      <div className="showcard-main" aria-live="polite">
        <Sentence zh={zh} />
        {locale !== 'zh-CN' && own && (
          <p className="showcard-own" lang={locale}>
            {pick(entry.text)}
          </p>
        )}
      </div>
      <div className="showcard-tools">
        <span className="showcard-audio">
          <AudioButton refId={entry.id} label={zh} showMissing />
          <SpeedControl />
        </span>
        <span className="showcard-marks">
          {locale !== 'zh-CN' && (
            <button type="button" className="icon-btn" aria-pressed={own} onClick={() => setOwn((o) => !o)} title={t('translation')}>
              <Languages {...icon} />
              <span className="sr-only">{t('translation')}</span>
            </button>
          )}
          <Marks id={savedIdOf(c, entry)} label={zh} />
        </span>
        {deck.length > 1 && (
          <span className="showcard-nav">
            <button type="button" className="icon-btn" disabled={at === 0} onClick={() => go(-1)}>
              <ArrowLeft {...icon} />
              <span className="sr-only">{t('cardPrevious')}</span>
            </button>
            <span className="small muted">
              {at + 1} / {deck.length}
            </span>
            <button type="button" className="icon-btn" disabled={at === deck.length - 1} onClick={() => go(1)}>
              <ArrowRight {...icon} />
              <span className="sr-only">{t('cardNext')}</span>
            </button>
          </span>
        )}
      </div>
    </dialog>
  );
}

/** As large as the space allows, measured again when the phone turns. */
export function Sentence({ zh, name }: { zh: string; name?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 350, height: 420 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => el.clientWidth && setRoom({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watch?.observe(el);
    return () => watch?.disconnect();
  }, []);
  const { lines, fontSize } = layoutCard(zh, room.width, room.height, name);
  return (
    <div ref={box} className="showcard-room">
      <Zh as="p" className="showcard-zh">
        <span className="sr-only">{zh}</span>
        <span id="showcard-zh" aria-hidden="true" style={{ fontSize }}>
          {lines.map((l, i) => (
            <span key={i} className={hangs(l) ? 'showcard-line showcard-hang' : 'showcard-line'}>
              {l}
            </span>
          ))}
        </span>
      </Zh>
    </div>
  );
}

function Marks({ id, label }: { id: string; label: string }) {
  const { t } = useLocale();
  const { saved, toggle } = useSaved(id);
  const pocket = useInPocket(id);
  return (
    <>
      <button type="button" className="icon-btn" aria-pressed={saved} onClick={toggle} title={t(saved ? 'unsave' : 'save')}>
        <Icon of="saved" size={icon.size} filled={saved} />
        <span className="sr-only">
          {t('save')}: {label}
        </span>
      </button>
      <button type="button" className="icon-btn" aria-pressed={pocket.inside} onClick={pocket.toggle} title={t(pocket.inside ? 'pocketRemove' : 'pocketAdd')}>
        <Briefcase {...icon} fill={pocket.inside ? 'var(--wine-soft)' : 'none'} />
        <span className="sr-only">
          {t('pocketAdd')}: {label}
        </span>
      </button>
    </>
  );
}
