import { ArrowRight, Pause } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioButton } from '../audio/AudioButton';
import { Reading } from '../components/Reading';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { isQuestion, make, type PracticeContext, type Question } from '../learning/generators';
import { parseKey } from '../learning/generators/question';
import { recordEvidence, recordExposure, saveSession } from '../learning/persistence/record';
import { isIntro } from '../learning/planner';
import { currentKey, finish, giveAnswer, goOn, progressOf, seedOf } from '../learning/sessions/session';
import type { SavedSession } from '../learning/types';
import { Exercise, type Answered } from './Exercise';
import { Feedback } from './Feedback';
import { useGloss } from './gloss';
import { Result } from './Result';

interface Props {
  x: PracticeContext;
  session: SavedSession;
  onLeave: () => void;
  onAgain: () => void;
}

/**
 * Runs a saved session and then sums it up. Every answer is stored at once, already pointing at the next
 * question, so closing the app in the middle of an explanation loses nothing and asks nothing twice.
 */
export function SessionView({ x, session, onLeave, onAgain }: Props) {
  const { t } = useLocale();
  const top = useRef<HTMLDivElement>(null);
  /** The question on screen while its answer is being read; the stored session is already one step ahead. */
  const [shown, setShown] = useState<{ q: Question; a: Answered; step: number } | null>(null);
  const [hint, setHint] = useState(false);
  const started = useRef(0);
  const key = currentKey(session);
  const seed = key ? seedOf(session, key) : '';
  const made = useMemo(() => (key && !isIntro(key) ? make(x, key, seed) : null), [x, key, seed]);
  const q = shown?.q ?? (made && isQuestion(made) ? made : null);
  const { done, total } = progressOf(session);
  const step = shown?.step ?? session.position;
  const over = !shown && session.finishedAt !== null;

  // Content that has gone since the session was planned (a clip without connection, say) is passed over.
  useEffect(() => {
    if (!shown && made && !isQuestion(made)) void saveSession(goOn(session, Date.now()));
  }, [shown, made, session]);
  useEffect(() => {
    started.current = performance.now();
    setHint(false);
    if (step === 0) return;
    top.current?.scrollIntoView({ block: 'start' });
    top.current?.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll: true });
  }, [step, over]);

  const onAnswer = useCallback(
    (a: Answered) => {
      if (!q || shown) return;
      const now = Date.now();
      const given = giveAnswer(session, q, { right: a.right, revealed: a.revealed, hintUsed: hint, responseTimeMs: performance.now() - started.current }, now);
      setShown({ q, a, step: session.position });
      void recordEvidence(given.event);
      void saveSession(goOn(given.session, now));
    },
    [q, shown, session, hint],
  );

  if (over)
    return (
      <div ref={top} className="px-session">
        <Result x={x} session={session} onAgain={onAgain} onOther={onLeave} />
      </div>
    );
  const quick = session.plan.mode === 'quick';
  // While an answer is read, the counter still shows the question it belongs to.
  const at = t('px_step', { done: Math.max(1, Math.min(total, shown ? done : done + 1)), total });
  return (
    <div className="px-session" ref={top}>
      <div className="px-top">
        <button type="button" className="px-pause" onClick={onLeave}>
          <Pause size={20} strokeWidth={1.7} aria-hidden="true" /> {t('px_leave')}
        </button>
        <span className="muted">{quick ? t('px_quick') : at}</span>
        <button type="button" className="px-pause" onClick={() => (setShown(null), void saveSession(finish(session, Date.now())))}>
          {t('px_end')}
        </button>
      </div>
      {!quick && <progress className="px-progress" value={done} max={Math.max(1, total)} aria-label={at} />}
      {q ? (
        <>
          <Exercise key={step} q={q} answered={shown?.a ?? null} hint={hint} onHint={() => setHint(true)} onAnswer={onAnswer} />
          {shown && <Feedback q={shown.q} k={x.k} answered={shown.a} ret={`practice:${session.id}`} last={session.finishedAt !== null} onNext={() => setShown(null)} />}
        </>
      ) : (
        key && isIntro(key) && <Introduction key={step} id={parseKey(key).entityId} onNext={() => void saveSession(goOn(session, Date.now()))} />
      )}
    </div>
  );
}

/** First meeting with an entry: seen and heard before anything is asked. An exposure, not an answer. */
function Introduction({ id, onNext }: { id: string; onNext: () => void }) {
  const c = useContent();
  const { t } = useLocale();
  const { lang, gloss } = useGloss();
  const e = c.entries.get(id);
  useEffect(() => {
    void recordExposure(id, 'opened', { type: 'review', id: 'introduction' });
  }, [id]);
  if (!e) return null;
  const zh = e.text['zh-CN'];
  return (
    <div className="px px-intro">
      <h1 className="px-task">{t('px_meet')}</h1>
      <div id="px-meet" className="px-stage">
        <Reading zh={zh} guide={e.guide} tones={e.tone} size={[...zh].length > 4 ? 'lg' : 'xl'} />
        <p className="px-meaning" lang={lang}>
          {gloss(e.text)}
        </p>
      </div>
      <div className="px-sound-row">
        <AudioButton refId={e.id} label={zh} withSpeed />
      </div>
      <div className="px-next">
        <button data-focus type="button" className="btn btn-primary" aria-describedby="px-meet" onClick={onNext}>
          {t('px_continue')} <ArrowRight size={20} strokeWidth={1.8} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
