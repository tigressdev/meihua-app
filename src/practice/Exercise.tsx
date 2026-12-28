import { Check, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AudioButton } from '../audio/AudioButton';
import { ToneContour } from '../components/ToneContour';
import { Zh } from '../components/Zh';
import { isPanorama, srcSetOf } from '../components/DocPicture';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { isRight, type Choice, type Question } from '../learning/generators';
import { useGloss } from './gloss';

/** What the reader is asked to do. */
export function taskKey(q: Question): string {
  if (q.type === 'signs') return q.prompt.show === 'picture' ? 'px_q_picture' : 'px_q_signs';
  if (q.type === 'song') return q.prompt.show === 'verse' && q.prompt.gap ? 'px_q_gap' : 'px_q_song';
  if (q.type === 'tones') return q.answer[0]!.includes('-') ? 'px_q_tones' : 'px_q_tone';
  return `px_q_${q.type}`;
}

export interface Answered {
  right: boolean;
  revealed: boolean;
  response: string[];
}
interface Props {
  q: Question;
  answered: Answered | null;
  hint: boolean;
  onHint: () => void;
  onAnswer: (a: Answered) => void;
}

/** One question: a task, one dominant thing to look at or hear, and answers large enough to read and touch. */
export function Exercise({ q, answered, hint, onHint, onAnswer }: Props) {
  const { t } = useLocale();
  const answer = (response: string[]) => !answered && onAnswer({ right: isRight(q, response), revealed: false, response });
  return (
    <div className={`px px-${q.type}`}>
      <h1 className="px-task" data-focus tabIndex={-1}>
        {t(taskKey(q))}
      </h1>
      <PromptView q={q} answered={!!answered} />
      {hint && !answered && <HintView q={q} />}
      {q.type === 'assembly' ? <Assembly q={q} answered={answered} hint={hint} onDone={answer} /> : <Choices q={q} answered={answered} onChoose={(id) => answer([id])} />}
      {!answered && (
        <div className="px-help">
          {q.hint && (
            <button type="button" className="link-btn" onClick={onHint} disabled={hint}>
              {t('px_hint')}
            </button>
          )}
          <button type="button" className="link-btn" onClick={() => onAnswer({ right: false, revealed: true, response: [] })}>
            {t('px_dontKnow')}
          </button>
        </div>
      )}
    </div>
  );
}

const lengthClass = (zh: string) => {
  const n = [...zh].length;
  return n <= 2 ? 'px-zh-1' : n <= 4 ? 'px-zh-2' : n <= 8 ? 'px-zh-3' : 'px-zh-4';
};

function PromptView({ q, answered }: { q: Question; answered: boolean }) {
  const c = useContent();
  const { t, pick } = useLocale();
  const { lang, gloss } = useGloss();
  const e = c.entries.get(q.entityId)!;
  const zh = e.text['zh-CN'];
  switch (q.prompt.show) {
    case 'hanzi':
      return (
        <p className="px-stage">
          <Zh className={`px-zh ${lengthClass(zh)}`}>{zh}</Zh>
        </p>
      );
    case 'meaning':
      return (
        <p className="px-stage px-meaning" lang={lang}>
          {gloss(e.text)}
        </p>
      );
    case 'sound':
      return (
        <div className="px-stage px-sound">
          {/* The label must not say the answer. */}
          <AudioButton refId={e.id} label={t('px_theClip')} withSpeed />
        </div>
      );
    case 'words':
      return (
        <p className="px-stage px-words">
          {q.prompt.entries.map((id) => (
            <Zh key={id}>
              {[...c.entries.get(id)!.text['zh-CN']].map((g, i) => (answered && g === q.answer[0] ? <mark key={i}>{g}</mark> : <span key={i}>{g}</span>))}
            </Zh>
          ))}
        </p>
      );
    case 'situation':
      return (
        <div className="px-stage px-situation">
          <p className="eyebrow">{pick(q.prompt.scene)}</p>
          <p>{pick(q.prompt.group)}</p>
        </div>
      );
    case 'picture':
      return <Picture id={q.prompt.media} />;
    case 'verse':
      return <Verse q={q} answered={answered} />;
  }
}

/** The photograph without its caption, which would name the place. Author and licence stay with it. */
function Picture({ id }: { id: string }) {
  const c = useContent();
  const { t } = useLocale();
  const m = c.media.get(id);
  const local = c.localMedia.get(id);
  if (!m || !local) return null;
  const base = import.meta.env.BASE_URL;
  return (
    <figure className="px-stage px-picture">
      <img src={`${base}${local.cardSrc.replace(/^\//, '')}`} srcSet={isPanorama(local) ? undefined : srcSetOf(local)} sizes="(min-width: 760px) 640px, 100vw" width={local.width} height={local.height} alt={t('px_pictureAlt')} />
      <figcaption>
        {t(local.kind === 'artwork' ? 'artworkLabel' : 'photoLabel')} · {m.author} · {m.license}
      </figcaption>
    </figure>
  );
}

function Verse({ q, answered }: { q: Question; answered: boolean }) {
  const c = useContent();
  const { t } = useLocale();
  if (q.prompt.show !== 'verse') return null;
  const { verse, token, gap } = q.prompt;
  const v = c.songVerses.find((x) => x.id === verse);
  return (
    <p className="px-stage px-verse" lang="zh-Hant">
      {v?.tokens.map((x) =>
        x.id !== token ? (
          <span key={x.id}>{x.zh}</span>
        ) : gap && !answered ? (
          <span key={x.id} className="px-gap" style={{ inlineSize: `${[...x.zh].length}em` }}>
            <span className="sr-only">{t('px_gap')}</span>
          </span>
        ) : (
          <mark key={x.id}>{x.zh}</mark>
        ),
      )}
    </p>
  );
}

function HintView({ q }: { q: Question }) {
  const c = useContent();
  const { t } = useLocale();
  const { lang, helpLang, gloss } = useGloss();
  const e = c.entries.get(q.entityId)!;
  let body: ReactNode = null;
  if (q.hint === 'reading') body = <span lang={helpLang}>{e.guide[helpLang]}</span>;
  if (q.hint === 'meaning') body = <span lang={lang}>{gloss(e.text)}</span>;
  if (q.hint === 'sound') body = <AudioButton refId={e.id} label={t('px_theClip')} />;
  if (q.hint === 'first')
    body = (
      <>
        {t('px_first')} <Zh>{q.answer[0]}</Zh>
      </>
    );
  if (q.hint === 'meanings') {
    const list = q.prompt.show === 'words' ? q.prompt.entries.map((id) => gloss(c.entries.get(id)!.text)) : q.choices.map((o) => (o.text ? `${o.zh} ${gloss(o.text)}` : ''));
    body = list.filter(Boolean).join(' · ');
  }
  return (
    <p className="px-hint" role="status">
      <span className="eyebrow">{t('px_hint')}</span> {body}
    </p>
  );
}

/** Answers. Number keys choose too. After the answer each one says what it was, in words as well as colour. */
function Choices({ q, answered, onChoose }: { q: Question; answered: Answered | null; onChoose: (id: string) => void }) {
  const { t } = useLocale();
  const { lang, helpLang, gloss } = useGloss();
  useEffect(() => {
    if (answered) return;
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName))) return;
      const o = /^[1-9]$/.test(e.key) ? q.choices[Number(e.key) - 1] : undefined;
      if (o) onChoose(o.id);
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [q, answered, onChoose]);
  const face = (o: Choice): ReactNode => {
    if (o.tones) return <ToneContour tones={o.tones} />;
    if (o.guide) return <span lang={helpLang}>{o.guide[helpLang]}</span>;
    if (o.zh) return q.type === 'song' ? <span lang="zh-Hant">{o.zh}</span> : <Zh>{o.zh}</Zh>;
    return <span lang={lang}>{o.text ? gloss(o.text) : ''}</span>;
  };
  // Short things side by side, sentences one below the other.
  const wide = q.choices.some((o) => (o.zh ? [...o.zh].length > 5 : !o.tones && !o.guide));
  return (
    <ol className={`px-choices ${wide ? 'px-list' : 'px-grid'}`}>
      {q.choices.map((o, i) => {
        const isAnswer = o.id === q.answer[0];
        const isMine = answered?.response[0] === o.id;
        const state = !answered ? '' : isAnswer ? 'is-right' : isMine ? 'is-wrong' : 'is-other';
        return (
          <li key={o.id}>
            <button type="button" className={`px-choice ${state}`} disabled={!!answered} onClick={() => onChoose(o.id)}>
              <span className="px-n" aria-hidden="true">
                {i + 1}
              </span>
              <span className={`px-face ${o.zh ? 'px-face-zh' : ''}`}>{face(o)}</span>
              {state === 'is-right' && <Check size={24} strokeWidth={2} aria-hidden="true" />}
              {state === 'is-wrong' && <X size={24} strokeWidth={2} aria-hidden="true" />}
              {answered && (isAnswer || isMine) && <span className="sr-only">{t(isAnswer ? 'px_isAnswer' : 'px_isMine')}</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Characters to put in order, by touch or keyboard: a number places a tile, Backspace takes the last one back. */
function Assembly({ q, answered, hint, onDone }: { q: Question; answered: Answered | null; hint: boolean; onDone: (ids: string[]) => void }) {
  const { t } = useLocale();
  const [placed, setPlaced] = useState<string[]>([]);
  const zh = useMemo(() => new Map(q.choices.map((o) => [o.id, o.zh!])), [q]);
  const full = placed.length === q.choices.length;
  const check = useRef<HTMLButtonElement>(null);
  // The hint puts the first character where it belongs.
  useEffect(() => {
    if (!hint) return;
    const first = q.choices.find((o) => o.zh === q.answer[0])!.id;
    setPlaced((p) => (zh.get(p[0] ?? '') === q.answer[0] ? p : [first, ...p.filter((id) => id !== first)]));
  }, [hint, q, zh]);
  useEffect(() => {
    if (answered) return;
    const press = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[1-9]$/.test(e.key)) {
        const o = q.choices[Number(e.key) - 1];
        if (o) setPlaced((p) => (p.includes(o.id) ? p : [...p, o.id]));
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setPlaced((p) => p.slice(0, -1));
      }
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [q, answered]);
  useEffect(() => {
    if (full && !answered) check.current?.focus();
  }, [full, answered]);
  const text = placed.map((id) => zh.get(id)).join('');
  // One line up to six characters, two even lines beyond that.
  const n = q.choices.length;
  const cols = { '--cols': n <= 6 ? n : Math.ceil(n / 2) } as CSSProperties;
  return (
    <>
      <ol style={cols} className={`px-slots ${answered ? (answered.right ? 'is-right' : 'is-wrong') : ''}`} aria-label={t('px_yourOrder')}>
        {q.choices.map((_, i) => {
          const id = placed[i];
          return (
            <li key={i} className={id ? 'is-full' : ''}>
              {id && (
                <button type="button" disabled={!!answered} onClick={() => setPlaced((p) => p.filter((o) => o !== id))}>
                  <Zh>{zh.get(id)}</Zh>
                  <span className="sr-only">{t('px_takeBack')}</span>
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <p className="sr-only" role="status">
        {text}
      </p>
      {!answered && (
        <>
          <ul style={cols} className="px-tiles" aria-label={t('px_tiles')}>
            {q.choices.map((o) => (
              <li key={o.id}>
                <button type="button" disabled={placed.includes(o.id)} onClick={() => setPlaced((p) => [...p, o.id])}>
                  <Zh>{o.zh}</Zh>
                </button>
              </li>
            ))}
          </ul>
          <button ref={check} type="button" className="btn btn-primary" disabled={!full} onClick={() => onDone(placed)}>
            {t('px_check')}
          </button>
        </>
      )}
    </>
  );
}
