import { CircleAlert, Circle, CircleCheck, CloudDownload, Download, Pause, Play, WifiOff } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/Icon';
import { packManager, type Room } from '../../offline/packManager';
import { formatBytes } from '../../offline/packs';
import { rehearse } from '../../offline/rehearsal';
import { usePacks } from '../../offline/usePacks';
import { askWorker, useAppOffline } from '../../offline/worker';
import { deviceOf } from '../core/maps';
import { isBase } from '../core/trip';
import { useJournal, useToday } from '../store/journal';
import { useWords } from './parts';
import { noteDone, useDone, type Done } from './prepared';

/** What the trip needs without internet: the voices and pictures of the 11 cities, and the phrases. */
const PACKS = ['journey', 'travel'];

/** One after the other: the phrases do not compete with the cities for the same connection. */
async function getPacks() {
  for (const id of PACKS) await packManager().download(id);
}

const installed = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Getting the phone ready at home. What the app can check it checks; what only she can do, she ticks. */
export function PreparePage() {
  const { t, locale, count, moment } = useWords();
  const device = deviceOf(navigator);
  const { state, views } = usePacks();
  const { ready, stored } = useJournal();
  const today = useToday();
  const done = useDone();
  const app = useAppOffline();
  const [whole, setWhole] = useState<boolean | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [test, setTest] = useState<{ files: number; ok: boolean } | 'running' | null>(null);

  const packs = PACKS.map((id) => views.find((v) => v.pack.packageId === id)).filter((v) => !!v);
  const missing = packs.reduce((n, v) => n + v.missingBytes, 0);
  const busy = packs.some((v) => v.status === 'downloading' || v.status === 'checking');
  const allIn = packs.length === PACKS.length && packs.every((v) => v.status === 'installed');
  const trouble = packs.find((v) => v.trouble)?.trouble;
  const size = (n: number) => formatBytes(n, locale);
  useEffect(() => {
    let alive = true;
    void askWorker().then((r) => alive && setWhole(r ? r.missing.length === 0 : null));
    void packManager().room().then((r) => alive && setRoom(r));
    return () => {
      alive = false;
    };
  }, [app.ready, busy, allIn]);

  const icon = installed();
  const appIn = app.ready && whole !== false;
  const open = (stored?.stays ?? []).filter((s) => s.end >= today && !isBase(s)).length;
  const free = room ? Math.max(0, room.quota - room.usage) : null;
  const checks: { id: string; ok: boolean; title: string; tick?: Done; body: ReactNode }[] = [
    {
      id: 'install',
      ok: icon,
      title: t('jg_p_install'),
      body: <p>{t(icon ? 'jg_p_installDone' : device === 'ios' ? 'jg_p_installText' : 'jg_p_installOther')}</p>,
    },
    {
      id: 'app',
      ok: appIn,
      title: t('jg_p_app'),
      body: <p>{t(!app.supported ? 'appUnsupported' : appIn ? 'appStored' : app.failed || whole === false ? 'appStoreFailed' : 'appStoring')}</p>,
    },
    {
      id: 'packs',
      ok: allIn,
      title: t('jg_p_packs'),
      body: (
        <>
          <p>{state === 'none' ? t('packsUnavailable') : state === 'unsupported' ? t('appUnsupported') : t(allIn ? 'jg_p_packsDone' : 'jg_p_packsText')}</p>
          {busy && (
            <p className="small muted" role="status">
              {t('jg_p_packsBusy', { size: size(missing) })}
            </p>
          )}
          {!busy && !allIn && free !== null && free < missing && <p className="jg-pend">{t('jg_p_packsRoom', { size: size(free) })}</p>}
          {!busy && trouble && (
            <p className="jg-pend" role="alert">
              <Icon of={CircleAlert} size={18} /> {t(`trouble_${trouble}`, { n: packs.find((v) => v.trouble)!.failed.length })}
            </p>
          )}
          {state === 'ready' && (
            <div className="acts">
              {!allIn && !busy && (
                <button type="button" className="act act-main" onClick={() => void getPacks()}>
                  <Icon of={packs.some((v) => v.status === 'paused' || v.status === 'partial') ? Play : CloudDownload} size={19} /> {t('jg_p_packsGet', { size: size(missing) })}
                </button>
              )}
              {busy && (
                <button type="button" className="act" onClick={() => PACKS.forEach((id) => packManager().pause(id))}>
                  <Icon of={Pause} size={19} /> {t('pause')}
                </button>
              )}
              <Link className="act" to="/offline">
                <Icon of="list" size={19} /> {t('jg_p_packsOpen')}
              </Link>
            </div>
          )}
        </>
      ),
    },
    {
      id: 'plan',
      ok: !!stored && (stored.days.length > 0 || stored.stays.length > 0) && open === 0,
      title: t('jg_p_plan'),
      body: (
        <>
          <p>{!ready ? ' ' : !stored ? t('jg_p_planNone') : open ? count('jg_p_planOpen', open) : stored.stays.length ? t('jg_p_planDone') : t('jg_noStay')}</p>
          <div className="acts">
            <Link className="act" to={stored ? '/journey/plan#stays' : '/journey/plan#import'}>
              <Icon of="calendar" size={19} /> {t(stored ? 'jg_openPlan' : 'jg_import')}
            </Link>
          </div>
        </>
      ),
    },
    {
      id: 'copy',
      ok: !!done.copy,
      title: t('jg_p_copy'),
      body: (
        <>
          <p>{done.copy ? t('jg_p_copyDone', { when: moment(done.copy) }) : t('jg_p_copyText')}</p>
          {stored && (
            <div className="acts">
              <Link className="act" to="/journey/plan#private">
                <Icon of={Download} size={19} /> {t('jg_privateCopy')}
              </Link>
            </div>
          )}
        </>
      ),
    },
    {
      id: 'test',
      ok: !!done.offline,
      tick: 'offline',
      title: t('jg_p_test'),
      body: (
        <>
          <p>{t('jg_p_testText')}</p>
          <div className="acts">
            <button
              type="button"
              className="act"
              disabled={test === 'running' || busy || state === 'loading'}
              onClick={() => {
                setTest('running');
                void rehearse(packManager()).then(
                  (r) => setTest({ files: r.files, ok: r.app && r.audio !== false && r.picture !== false && r.packs.every((p) => !p.missing.length && !p.damaged.length) }),
                  () => setTest({ files: 0, ok: false }),
                );
              }}
            >
              <Icon of={WifiOff} size={19} /> {t(test === 'running' ? 'rehearsalRunning' : 'rehearsalStart')}
            </button>
          </div>
          <p role="status" className={test && test !== 'running' && !test.ok ? 'jg-pend' : 'jg-said'}>
            {test && test !== 'running' ? t(test.ok ? 'jg_p_testOk' : 'jg_p_testBad', { n: test.files }) : ''}
          </p>
        </>
      ),
    },
    {
      id: 'maps',
      ok: !!done.maps,
      tick: 'maps',
      title: t('jg_p_maps'),
      body: (
        <>
          <p>{t('jg_p_mapsText')}</p>
          <p>{t('jg_p_mapsMountain')}</p>
          {device === 'android' && <p>{t('jg_p_mapsAndroid')}</p>}
        </>
      ),
    },
    { id: 'locate', ok: !!done.locate, tick: 'locate', title: t('jg_p_locate'), body: <p>{t('jg_p_locateText')}</p> },
  ];
  const labels: Record<Done, string> = { copy: '', offline: t('jg_p_testTick'), maps: t('jg_p_mapsTick'), locate: t('jg_p_locateTick') };
  const n = checks.filter((x) => x.ok).length;
  return (
    <article className="page jg-prepare">
      <nav className="return-bar" aria-label={t('back')}>
        <Link to="/journey" className="btn btn-return">
          ← {t('trip')}
        </Link>
      </nav>
      <h1>{t('jg_prepare')}</h1>
      <p className="lead">{t('jg_prepareIntro')}</p>
      <p className="jg-ready" role="status">
        <progress max={checks.length} value={n} aria-hidden="true" /> {t('jg_ready', { n, m: checks.length })}
      </p>
      <ol className="jg-checks">
        {checks.map((x) => (
          <li key={x.id} data-ok={x.ok || undefined}>
            <h2>
              <Icon of={x.ok ? CircleCheck : Circle} size={24} />
              <span>{x.title}</span>
              <small>{t(x.ok ? 'jg_done' : 'jg_pending')}</small>
            </h2>
            <div className="jg-check-in">
              {x.body}
              {x.tick && (
                <label className="jg-tick">
                  <input type="checkbox" checked={x.ok} onChange={(e) => noteDone(x.tick!, e.target.checked)} />
                  <span>{labels[x.tick]}</span>
                </label>
              )}
            </div>
          </li>
        ))}
      </ol>
    </article>
  );
}
