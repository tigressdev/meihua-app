import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ReturnBar } from '../components/ReturnBar';
import { useLocale } from '../i18n/locale';
import { exposures, saveSession } from '../learning/persistence/record';
import { isIntro, MODES, planQueue, QUICK, SIZES } from '../learning/planner';
import { newSession } from '../learning/sessions/session';
import { favorites, learningState, sessions, useCollection } from '../persistence/collection';
import { Hub, type Wish } from '../practice/Hub';
import { SessionView } from '../practice/SessionView';
import { usePracticeContext } from '../practice/usePracticeContext';

/**
 * Dicionário → Praticar. The address says what is on screen: `?modo=city&id=W0001` proposes a practice,
 * `?s=<id>` is a session, running or finished. `ret` keeps the way back to the song, a city or an article.
 */
export function Practice() {
  const { t } = useLocale();
  const x = usePracticeContext();
  const [params, setParams] = useSearchParams();
  const saved = useCollection(sessions);
  const [nothing, setNothing] = useState(false);
  const id = params.get('s');
  const session = id ? saved.get(id) : undefined;
  const mode = MODES.find((m) => m === params.get('modo'));
  const about = params.get('id');
  const wish: Wish | null = mode ? { mode, ...(about ? { id: about } : {}) } : null;

  const go = (patch: Record<string, string>, replace = false) => {
    const ret = params.get('ret');
    setNothing(false);
    setParams({ ...patch, ...(ret ? { ret } : {}) }, { replace });
  };
  const start = (w: Wish, size: number, replace = false) => {
    if (!x) return;
    const now = Date.now();
    const request = { ...w, size: w.mode === 'quick' ? QUICK.size : size, seed: now % 2147483647 };
    const kept = [...favorites.snapshot.values()].sort((a, b) => b.updatedAt - a.updatedAt).map((f) => f.id.split(':')[1] ?? '');
    const queue = planQueue(x, request, { states: learningState.snapshot, seen: exposures(), favorites: kept }, now);
    if (!queue.some((k) => !isIntro(k))) return setNothing(true);
    const s = newSession(request, queue, now);
    void saveSession(s);
    go({ s: s.id }, replace);
  };

  const preparing = (
    <p role="status" className="muted">
      {t('px_preparing')}
    </p>
  );
  if (!x) return <div className="page">{preparing}</div>;
  if (session) {
    const plan = session.plan as Wish & { size: number };
    return (
      <div className="page px-page">
        {session.finishedAt !== null && <ReturnBar />}
        <SessionView key={session.id} x={x} session={session} onLeave={() => go({})} onAgain={() => start(plan, plan.size)} />
      </div>
    );
  }
  // "Praticar esta palavra" means now: no second screen in between, and Back leads to the word again.
  if (wish?.mode === 'entry' && wish.id && !nothing)
    return (
      <div className="page px-page">
        {preparing}
        <Once key={wish.id} run={() => start(wish, SIZES[0], true)} />
      </div>
    );
  return (
    <div className="page px-page">
      <ReturnBar />
      {id && <p role="alert">{t('px_gone')}</p>}
      <Hub key={`${wish?.mode ?? ''}|${wish?.id ?? ''}`} x={x} wish={wish} nothing={nothing} onStart={start} onOpen={(s) => go({ s })} />
    </div>
  );
}

function Once({ run }: { run: () => void }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    run();
  });
  return null;
}

