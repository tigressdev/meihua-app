import { useId, useState, type ReactNode } from 'react';
import { Zh } from '../components/Zh';
import { useLocale } from '../i18n/locale';
import type { PracticeContext } from '../learning/generators';
import { saveSession } from '../learning/persistence/record';
import { dueNow, recentMistakes } from '../learning/due';
import { SIZES, type Mode } from '../learning/planner';
import { SCHEDULE } from '../learning/scheduler';
import { finish, progressOf } from '../learning/sessions/session';
import type { SavedSession } from '../learning/types';
import { favorites, learningState, sessions, useCollection } from '../persistence/collection';
import { useOrderedStops } from '../state/stops';

export interface Wish {
  mode: Mode;
  id?: string;
}

/** Name of what a practice is about: 北京, Hotel, 水 água… */
export function useWishName(x: PracticeContext): (w: { mode: string; id?: string }) => ReactNode {
  const { c } = x.k;
  const { t, pick, locale } = useLocale();
  return ({ mode, id }) => {
    if (mode === 'scene') {
      const scene = x.k.has('TRAVEL') ? c.scenes.find((s) => s.id === id) : undefined;
      return scene ? pick(scene.title) : t('px_scene');
    }
    if (mode === 'article') {
      const a = x.k.has('CULTURE') ? c.articles.find((v) => v.id === id) : undefined;
      return a ? <span lang={locale}>{pick(a.title)}</span> : t('px_article');
    }
    const thing = mode === 'radical' ? c.radicals.get(id ?? '') : id ? c.entries.get(id) : undefined;
    if (!thing) return t(`px_${mode}`);
    return (
      <>
        <Zh>{thing.text['zh-CN']}</Zh>
        {locale !== 'zh-CN' && ` ${pick(thing.text)}`}
      </>
    );
  };
}

/** Where practice starts: today's review first, then what was left unfinished, then a choice of subjects. */
export function Hub({ x, wish, onStart, onOpen, nothing }: { x: PracticeContext; wish: Wish | null; onStart: (w: Wish, size: number) => void; onOpen: (id: string) => void; nothing: boolean }) {
  const { t } = useLocale();
  const name = useWishName(x);
  const states = useCollection(learningState);
  const saved = useCollection(sessions);
  const [size, setSize] = useState<number>(10);
  const [now] = useState(Date.now);
  const due = new Set(dueNow(states.values(), now).map((s) => s.entityId)).size;
  const open = [...saved.values()].filter((s) => s.finishedAt === null).sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    <>
      <h1>{t('px_title')}</h1>
      {nothing && (
        <p role="alert" className="notice">
          {t('px_nothing')}
        </p>
      )}
      {wish && wish.mode !== 'today' ? (
        <section className="px-main" aria-labelledby="px-wish">
          <h2 id="px-wish">{name(wish)}</h2>
          <p className="muted">{t(`px_do_${wish.mode}`)}</p>
          {wish.mode !== 'quick' && <Size value={size} onChange={setSize} />}
          <button type="button" className="btn btn-primary" onClick={() => onStart(wish, size)}>
            {t('px_start')}
          </button>
        </section>
      ) : (
        <section className="px-main" aria-labelledby="px-today">
          <h2 id="px-today">{t('px_today')}</h2>
          <p>{due === 0 ? t('px_todayNone') : due === 1 ? t('px_todayDueOne') : t('px_todayDue', { n: due })}</p>
          <Size value={size} onChange={setSize} />
          <div className="px-actions">
            <button type="button" className="btn btn-primary" onClick={() => onStart({ mode: 'today' }, size)}>
              {t('px_start')}
            </button>
            <button type="button" className="btn" onClick={() => onStart({ mode: 'quick' }, size)}>
              {t('px_quick')}
            </button>
          </div>
        </section>
      )}
      {open.length > 0 && <Unfinished list={open.slice(0, 3)} name={name} onOpen={onOpen} />}
      <Subjects x={x} now={now} size={size} onStart={onStart} />
      <details className="px-how">
        <summary>{t('px_how')}</summary>
        <p>{t('px_how1', { days: SCHEDULE.intervalsDays.join(', ') })}</p>
        <p>{t('px_how2')}</p>
        <p>{t('px_how3')}</p>
      </details>
    </>
  );
}

function Size({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const { t } = useLocale();
  return (
    <div className="px-size" role="group" aria-label={t('px_size')}>
      <span className="muted">{t('px_size')}</span>
      {SIZES.map((n) => (
        <button key={n} type="button" aria-pressed={value === n} onClick={() => onChange(n)}>
          {n}
        </button>
      ))}
    </div>
  );
}

function Unfinished({ list, name, onOpen }: { list: SavedSession[]; name: (w: { mode: string; id?: string }) => ReactNode; onOpen: (id: string) => void }) {
  const { t } = useLocale();
  return (
    <section aria-labelledby="px-open">
      <h2 id="px-open">{t('px_unfinished')}</h2>
      <ul className="px-rows">
        {list.map((s) => {
          const { done, total } = progressOf(s);
          return (
            <li key={s.id}>
              <p>
                {name(s.plan)} <span className="muted small">{t('px_at', { done: Math.min(done + 1, total), total })}</span>
              </p>
              <span className="px-actions">
                <button type="button" className="btn btn-small" onClick={() => onOpen(s.id)}>
                  {t('px_resume')}
                </button>
                <button type="button" className="link-btn" onClick={() => void saveSession(finish(s, Date.now()))}>
                  {t('px_end')}
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Subjects({ x, now, size, onStart }: { x: PracticeContext; now: number; size: number; onStart: (w: Wish, size: number) => void }) {
  const { c } = x.k;
  const { t, pick, locale } = useLocale();
  const stops = useOrderedStops();
  const saved = useCollection(favorites);
  const states = useCollection(learningState);
  const wrong = new Set(recentMistakes(states.values(), now).map((s) => s.entityId)).size;
  const kept = [...saved.keys()].filter((id) => /^(entry|city):[CWE]\d{4}$/.test(id)).length;
  const label = (e: { text: { 'pt-BR': string; en: string; 'zh-CN': string } }) => (locale === 'zh-CN' ? e.text['zh-CN'] : `${e.text['zh-CN']} ${pick(e.text)}`);
  const radicals = [...c.lessonsByRadical.keys()].sort();
  return (
    <section aria-labelledby="px-subjects">
      <h2 id="px-subjects">{t('px_bySubject')}</h2>
      <ul className="px-rows">
        <Choose title={t('px_city')} options={stops.map((s) => [s.city, label(c.entries.get(s.city)!)])} onGo={(id) => onStart({ mode: 'city', id }, size)} />
        {x.k.has('TRAVEL') && <Choose title={t('px_scene')} options={c.scenes.map((s) => [s.id, pick(s.title)])} onGo={(id) => onStart({ mode: 'scene', id }, size)} />}
        <Choose title={t('px_radical')} options={radicals.map((id) => [id, label(c.radicals.get(id)!)])} start="R085" onGo={(id) => onStart({ mode: 'radical', id }, size)} />
        {x.k.has('MUSIC') && c.songVerses.length > 0 && <Plain title={t('px_song')} onGo={() => onStart({ mode: 'song' }, size)} />}
        <Plain title={t('px_favorites')} count={kept} empty={t('px_noFavorites')} onGo={() => onStart({ mode: 'favorites' }, size)} />
        <Plain title={t('px_errors')} count={wrong} empty={t('px_noErrors')} onGo={() => onStart({ mode: 'errors' }, size)} />
      </ul>
    </section>
  );
}

function Choose({ title, options, start, onGo }: { title: string; options: [string, string][]; start?: string; onGo: (id: string) => void }) {
  const { t } = useLocale();
  const id = useId();
  const [value, setValue] = useState(start && options.some(([v]) => v === start) ? start : (options[0]?.[0] ?? ''));
  return (
    <li>
      <label htmlFor={id}>{title}</label>
      <span className="px-actions">
        <select id={id} value={value} onChange={(e) => setValue(e.target.value)}>
          {options.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-small" onClick={() => onGo(value)} aria-label={`${t('px_start')}: ${title}`}>
          {t('px_start')}
        </button>
      </span>
    </li>
  );
}

function Plain({ title, count, empty, onGo }: { title: string; count?: number; empty?: string; onGo: () => void }) {
  const { t } = useLocale();
  return (
    <li>
      <p>
        {title} {count ? <span className="muted small">{count}</span> : null}
      </p>
      {count === 0 ? (
        <p className="muted small">{empty}</p>
      ) : (
        <button type="button" className="btn btn-small" onClick={onGo} aria-label={`${t('px_start')}: ${title}`}>
          {t('px_start')}
        </button>
      )}
    </li>
  );
}
