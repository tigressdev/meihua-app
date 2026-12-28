import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ListenButton } from '../audio/ListenButton';
import { useContent } from '../content/ContentProvider';
import { phraseParts } from '../content/phraseParts';
import type { Trilingual } from '../content/schemas';
import { isAutoHidden } from '../content/store';
import { useLocale } from '../i18n/locale';
import { contextOf, recordExposure } from '../learning/persistence/record';
import { savedIdOf } from '../pocket/items';
import { noteRecent } from '../pocket/saved';
import { useGloss } from '../practice/gloss';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { holdStill, showPanel, slideFrom } from './stillness';
import { Zh } from './Zh';

/** A word, a phrase, a character or an index radical: whatever has a reading and a translation. */
export interface Lexeme {
  id: string;
  text: Trilingual;
  guide: { 'pt-BR': string; en: string };
}

/** Longer than the closing transition in lexeme.css. */
const GONE = 240;

/** The full study page. Reached on purpose only, never from a quick look at a word. */
export const studyPath = (id: string, ret?: string | null) => `/${id[0] === 'R' ? 'radical' : 'e'}/${id}${ret ? `?ret=${ret}` : ''}`;

/**
 * One word that is consulted where it stands. Closed: characters, the reader's phonetics and a chevron. Open, right
 * below: the sound and the translation, and nothing else. It never changes the address or the history.
 */
export function InlineLexeme({
  item,
  open,
  onToggle,
  instant = false,
  mark,
  hideGuide = false,
}: {
  item: Lexeme;
  open: boolean;
  onToggle: (button: HTMLButtonElement) => void;
  /** Leaves at once instead of folding: used when another word further down takes its place. */
  instant?: boolean;
  /** A small drawing or number that identifies the word, above it. */
  mark?: ReactNode;
  hideGuide?: boolean;
}) {
  const id = useId();
  const [kept, setKept] = useState(open);
  useEffect(() => {
    if (open) return setKept(true);
    const timer = window.setTimeout(() => setKept(false), GONE);
    return () => window.clearTimeout(timer);
  }, [open]);
  return (
    <div className="lexeme" data-id={item.id} data-open={open || undefined}>
      <button type="button" className="lexeme-word" aria-expanded={open} aria-controls={id} onClick={(e) => onToggle(e.currentTarget)}>
        <LexemeFace item={item} mark={mark} hideGuide={hideGuide} />
        <Icon of="next" size={16} className="lexeme-chevron" />
      </button>
      <div id={id} className="lexeme-panel" data-open={open || undefined} inert={!open}>
        {(open || (kept && !instant)) && (
          <div className="lexeme-fold">
            <LexemeAnswer item={item} />
          </div>
        )}
      </div>
    </div>
  );
}

/** With nothing left to open: a touch anywhere on the word starts its sound. */
function LexemeTold({ item }: { item: Lexeme }) {
  return (
    <div className="lexeme" data-id={item.id}>
      <div className="lexeme-word">
        <LexemeFace item={item} told />
        <ListenButton refId={item.id} label={item.text['zh-CN']} always />
      </div>
    </div>
  );
}

function LexemeFace({ item, mark, hideGuide, told }: { item: Lexeme; mark?: ReactNode; hideGuide?: boolean; told?: boolean }) {
  const { readingHelp } = useLocale();
  const { lang, gloss } = useGloss();
  return (
    <>
      {mark}
      <span className="lexeme-text">
        <Zh className="lexeme-zh">{item.text['zh-CN']}</Zh>
        {!hideGuide && readingHelp !== 'none' && (
          <span className="lexeme-guide" lang={readingHelp}>
            {item.guide[readingHelp]}
          </span>
        )}
        {told && (
          <span className="lexeme-says" lang={lang}>
            {gloss(item.text)}
          </span>
        )}
      </span>
    </>
  );
}

/** Sound and translation. Without a recording the translation stands alone beside a button that says so. */
export function LexemeAnswer({ item }: { item: Lexeme }) {
  const c = useContent();
  const { lang, gloss } = useGloss();
  // An index radical has no recording of its own; the character that is written and read the same way has one.
  const twin = item.id[0] === 'R' ? c.byGlyph.get(item.text['zh-CN']) : undefined;
  const refId = twin && twin.guide['pt-BR'] === item.guide['pt-BR'] ? twin.id : item.id;
  return (
    <>
      <div className="lexeme-answer">
        <ListenButton refId={refId} label={item.text['zh-CN']} always />
        <p className="lexeme-gloss" lang={lang}>
          {gloss(item.text)}
        </p>
      </div>
      <Parts id={item.id} />
    </>
  );
}

/** The phrase in blocks, each with what it says. For a reader of Chinese a block is repeated only when it is explained. */
function Parts({ id }: { id: string }) {
  const { locale } = useLocale();
  const parts = phraseParts(id);
  if (!parts) return null;
  return (
    <ul className="mh-parts">
      {parts.map(({ zh, gloss }) => (
        <li key={zh}>
          <b lang="zh-CN">{zh}</b> {gloss[locale] !== zh && <span lang={locale}>{gloss[locale]}</span>}
        </li>
      ))}
    </ul>
  );
}

/** Which word of a group is open. Opening one closes the other, and the word under the finger does not move. */
export function useOneOpen(ret?: string | null, quiet = false, first: string | null = null) {
  const c = useContent();
  const [open, setOpen] = useState<string | null>(first);
  const [gone, setGone] = useState<string | null>(null);
  const box = useRef<HTMLElement | null>(null);
  const held = useRef<{ button: HTMLElement; top: number; from: HTMLElement | null } | null>(null);

  useLayoutEffect(() => {
    const h = held.current;
    held.current = null;
    if (!h) return;
    const left = holdStill(h.button, h.top);
    if (left && h.from) slideFrom(h.from, left);
    return showPanel(h.button);
  }, [open]);

  const toggle = (item: Lexeme, button: HTMLButtonElement) => {
    if (open === item.id) {
      setGone(null);
      return setOpen(null);
    }
    const last = open ? (box.current?.querySelector<HTMLElement>(`.lexeme[data-id="${open}"]`) ?? null) : null;
    const above = !!last && !!(last.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING);
    held.current = { button, top: button.getBoundingClientRect().top, from: above ? last : null };
    setGone(above ? open : null);
    setOpen(item.id);
    void recordExposure(item.id, 'opened', contextOf(ret ?? null));
    const entry = c.entries.get(item.id);
    if (entry && !quiet && !isAutoHidden(entry)) void noteRecent(savedIdOf(c, entry));
  };
  return { box, open, gone, toggle };
}

const BACK = 'meihua.lexeme.return';
const isGlyph = (x: Lexeme | undefined) => x?.id[0] === 'C';

/**
 * Words of one group, one open at a time. `study` adds the way to the full pages, outside the quick answer: a
 * switch under the list (true), or one that the page itself draws ('on' and 'off').
 */
export function LexemeList({
  items,
  ids,
  label,
  ret,
  study,
  grid = false,
  told = false,
  mark,
  foot,
  className = '',
  quiet = false,
  first,
  onOpen,
}: {
  items?: Lexeme[];
  /** Entries by id. Repeated, personal and never-auto-show ones are left out. */
  ids?: string[];
  label?: string;
  ret?: string;
  study?: boolean | 'on' | 'off';
  /** Cells side by side, for single characters. */
  grid?: boolean;
  /** Reading, translation and sound in sight from the start. Characters that follow one another stand side by side. */
  told?: boolean;
  mark?: (item: Lexeme) => ReactNode;
  /** What follows the list, with the switch in the place the page has for it. */
  foot?: (turn: ReactNode) => ReactNode;
  className?: string;
  /** Does not count as recently seen: the list is the list of recent words itself. */
  quiet?: boolean;
  /** Open from the start, on the way back from another page. */
  first?: string;
  /** Tells which one is open now. */
  onOpen?: (id: string | null) => void;
}) {
  const c = useContent();
  const { t } = useLocale();
  const [params] = useSearchParams();
  const { pathname, search } = useLocation();
  const back = ret ?? params.get('ret');
  const list = useMemo<Lexeme[]>(
    () => items ?? [...new Set(ids)].flatMap((id) => (c.entries.get(id) && !isAutoHidden(c.entries.get(id)!) ? [c.entries.get(id)!] : [])),
    [items, ids, c],
  );
  const { box, open, gone, toggle } = useOneOpen(back, quiet, first ?? null);
  const key = `${pathname}${search}|${label ?? ''}|${list[0]?.id ?? ''}`;
  const [came] = useState(() => (study === true ? backAt(key) : null));
  const [own, setOwn] = useState(!!came);
  const links = study === 'on' || (study === true && own);

  // Back from a full page opened here: the same list, the same word at the same height, and the focus on it.
  useEffect(() => {
    if (!came) return;
    dropBack();
    const place = () => {
      const a = box.current?.querySelector<HTMLElement>(`[data-id="${came.id}"] .lexeme-word`);
      if (!a) return;
      holdStill(a, came.top);
      a.focus({ preventScroll: true });
    };
    const frame = requestAnimationFrame(() => requestAnimationFrame(place));
    const late = window.setTimeout(place, 350);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(late);
    };
  }, [came, box]);

  if (!list.length) return null;
  const turn = study === true && (
    <button type="button" className="text-btn lexemes-study" aria-pressed={own} onClick={() => setOwn(!own)}>
      <Icon of="book" size={18} /> {t(own ? 'lx_quick' : 'lx_study')}
    </button>
  );
  return (
    <>
      <ul ref={(el) => void (box.current = el)} className={`lexemes ${grid ? 'lexemes-grid' : ''} ${told ? 'lexemes-told' : ''} ${className}`} aria-label={label}>
        {list.map((item, i) => (
          <li key={item.id} className={told && isGlyph(item) && (isGlyph(list[i - 1]) || isGlyph(list[i + 1])) ? 'lexemes-cell' : undefined}>
            {links ? (
              <div className="lexeme" data-id={item.id}>
                <Link
                  className="lexeme-word"
                  to={studyPath(item.id, back)}
                  onClick={(e) => study === true && keepBack({ key, id: item.id, top: e.currentTarget.getBoundingClientRect().top })}
                >
                  <LexemeFace item={item} mark={mark?.(item)} told={told} />
                  <Icon of="book" size={18} className="lexeme-go" />
                </Link>
              </div>
            ) : told ? (
              <LexemeTold item={item} />
            ) : (
              <InlineLexeme item={item} open={open === item.id} instant={gone === item.id} mark={mark?.(item)} onToggle={(b) => (toggle(item, b), onOpen?.(open === item.id ? null : item.id))} />
            )}
          </li>
        ))}
      </ul>
      {foot ? foot(turn) : turn}
    </>
  );
}

/** The way to the full pages from a page that is itself a list: while it is on, a word opens its page. */
export function StudySwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const { t } = useLocale();
  return <IconButton icon="book" className="ib-soft" label={t('lx_study')} pressed={on} onClick={() => onChange(!on)} />;
}

interface Back {
  key: string;
  id: string;
  top: number;
}
function keepBack(b: Back) {
  try {
    sessionStorage.setItem(BACK, JSON.stringify(b));
  } catch {
    /* private session: the list simply opens at the top */
  }
}
/** Reading changes nothing, since a list may be drawn twice before it is seen; it is dropped once it is on the screen. */
function backAt(key: string): Back | null {
  try {
    const b = JSON.parse(sessionStorage.getItem(BACK) ?? 'null') as Back | null;
    return b?.key === key ? b : null;
  } catch {
    return null;
  }
}
function dropBack() {
  try {
    sessionStorage.removeItem(BACK);
  } catch {
    /* nothing was kept */
  }
}
