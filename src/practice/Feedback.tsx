import { ArrowRight, Check, CircleAlert } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { AudioButton } from '../audio/AudioButton';
import { Reading } from '../components/Reading';
import { Zh } from '../components/Zh';
import { useContent, useSoft } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import type { Knowledge } from '../knowledge/registry';
import type { Question } from '../learning/generators';
import type { Answered } from './Exercise';
import { useGloss } from './gloss';

interface Props {
  q: Question;
  k: Knowledge;
  answered: Answered;
  ret: string;
  last: boolean;
  onNext: () => void;
}

/** After the answer: right or not yet, the whole entry, and one thing worth noticing, all from the collection. */
export function Feedback({ q, k, answered, ret, last, onNext }: Props) {
  const c = useContent();
  const { t } = useLocale();
  const { lang, gloss } = useGloss();
  const box = useRef<HTMLElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // The button is described by the verdict and the entry, so a screen reader reads them on arrival.
    next.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const e = c.entries.get(q.entityId)!;
  const zh = e.text['zh-CN'];
  const mine = answered.right ? undefined : q.choices.find((o) => o.id === answered.response[0]);
  const chosen = mine?.entry && mine.entry !== q.entityId ? c.entries.get(mine.entry) : undefined;
  return (
    <>
      <section ref={box} className={`px-feedback ${answered.right ? 'is-right' : 'is-wrong'}`} aria-label={t('px_feedback')}>
        <div id="px-verdict">
          <p className="px-verdict">
            {answered.right ? <Check size={24} strokeWidth={2} aria-hidden="true" /> : <CircleAlert size={24} strokeWidth={1.8} aria-hidden="true" />}
            {t(answered.right ? 'px_right' : answered.revealed ? 'px_shown' : 'px_wrong')}
          </p>
          <div className="px-entry">
            <Reading zh={zh} guide={e.guide} tones={e.tone} />
            <span className="px-gloss" lang={lang}>
              {gloss(e.text)}
            </span>
          </div>
        </div>
        <AudioButton refId={e.id} label={zh} withSpeed />
        {chosen && (
          <p className="px-chosen">
            {t('px_youChose')} <Zh>{chosen.text['zh-CN']}</Zh>, <span lang={lang}>{gloss(chosen.text)}</span>
          </p>
        )}
        <Because q={q} k={k} wrong={!answered.right && !answered.revealed} />
        <Link className="cx-full" to={`/e/${e.id}?ret=${ret}`}>
          {t('cx_open')} <Zh>{zh}</Zh>
        </Link>
      </section>
      <div className="px-next">
        <button ref={next} type="button" className="btn btn-primary" aria-describedby="px-verdict" onClick={onNext}>
          {t(last ? 'px_finish' : 'px_continue')} <ArrowRight size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

/** The reason or the place behind the answer. Nothing is written here that the content does not say. */
function Because({ q, k, wrong }: { q: Question; k: Knowledge; wrong: boolean }) {
  const c = useContent();
  const { t, pick } = useLocale();
  const { lang, gloss } = useGloss();
  const toneTexts = useSoft('PRONUNCIATION');
  const p = q.prompt;
  if (q.type === 'radical') {
    const r = c.radicals.get(q.answer[0]!)!;
    return (
      <p>
        {t('px_filed')} <Zh className="cx-part">{[r.text['zh-CN'], ...r.forms].join(' ')}</Zh> <span lang={lang}>{gloss(r.text)}</span>.{wrong && ` ${t('px_radicalNote')}`}
      </p>
    );
  }
  if (p.show === 'words')
    return (
      <>
        <ul className="px-found">
          {p.entries.map((id) => {
            const w = c.entries.get(id)!;
            return (
              <li key={id}>
                <Zh>{w.text['zh-CN']}</Zh> <span lang={lang}>{gloss(w.text)}</span>
              </li>
            );
          })}
        </ul>
        <p className="muted small">{t('spellingNote')}</p>
      </>
    );
  if (q.type === 'tones') {
    if (!toneTexts) return null;
    // tones.json: the four tones and, last, the neutral one.
    const notes = [...new Set(q.answer[0]!.split('-').map(Number))].flatMap((n) => c.tones.tones[n === 0 ? 4 : n - 1] ?? []);
    return (
      <ul className="px-found">
        {notes.map((note, i) => (
          <li key={i} lang={lang}>
            {gloss(note)}
          </li>
        ))}
      </ul>
    );
  }
  if (p.show === 'situation')
    return (
      <p>
        {t('cx_travel')}: <Link to={p.path}>{`${pick(p.scene)}, ${pick(p.group)}`}</Link>
      </p>
    );
  if (p.show === 'picture') {
    const m = c.media.get(p.media);
    return (
      <p>
        {t('cx_journey')}: <Link to={p.path}>{m ? pick(m.caption) : t('trip')}</Link>
      </p>
    );
  }
  if (p.show === 'verse')
    return (
      <p>
        <Link to={`/song?verse=${p.verse}`}>{t('px_hearInSong')}</Link>
      </p>
    );
  if (q.type === 'assembly' && wrong && q.entityId[0] === 'E') return <p className="muted small">{t('px_orderNote')}</p>;
  // Otherwise one place where the reader meets it.
  const found = k.getOccurrences(q.entityId);
  if (found.song[0])
    return (
      <p>
        {t('cx_music')}:{' '}
        <Link to={found.song[0].path} lang="zh-Hant">
          {found.song[0].verse.zh}
        </Link>
      </p>
    );
  const [where, node] = found.landmarks[0] ? ['cx_journey', found.landmarks[0].node] : found.scenes[0] ? ['cx_travel', found.scenes[0].node] : found.articles[0] ? ['cx_culture', found.articles[0].node] : [];
  return node?.path ? (
    <p>
      {t(where!)}: <Link to={node.path}>{node.text ? pick(node.text) : node.zh}</Link>
    </p>
  ) : null;
}
