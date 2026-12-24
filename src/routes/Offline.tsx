import { Check, CircleAlert, CloudDownload, Download, Pause, Play, RefreshCw, ShieldCheck, Smartphone, Trash2, WifiOff } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { forgetRecording, ownRecording } from '../audio/recording';
import { useContent, useSoft } from '../content/ContentProvider';
import { Zh } from '../components/Zh';
import { useLocale } from '../i18n/locale';
import { packManager, type PackView, type Room } from '../offline/packManager';
import { formatBytes } from '../offline/packs';
import { rehearse, type Rehearsal } from '../offline/rehearsal';
import { usePacks } from '../offline/usePacks';
import { applyUpdate, askWorker, useAppOffline } from '../offline/worker';

const icon = { size: 20, strokeWidth: 1.7, 'aria-hidden': true } as const;

const isIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Preferences → Available offline: what is stored, what can be, and a rehearsal without the network. */
export function OfflinePage() {
  const { t } = useLocale();
  const { state, views } = usePacks();
  const [room, setRoom] = useState<Room | null>(null);
  const busy = views.some((v) => v.status === 'downloading' || v.status === 'checking');
  useEffect(() => {
    void packManager().room().then(setRoom);
  }, [busy, views.length]);
  const main = views.filter((v) => v.pack.kind !== 'city');
  const cities = views.filter((v) => v.pack.kind === 'city');
  return (
    <div className="page offline-page">
      <h1>{t('offline')}</h1>
      <p className="lead">{t('offlineIntro')}</p>
      <AppState />
      {isIphone() && !isInstalled() && (
        <aside className="install-hint">
          <Smartphone {...icon} size={24} />
          <div>
            <h2>{t('iphoneFirst')}</h2>
            <p>{t('iphoneHow')}</p>
          </div>
        </aside>
      )}
      <section aria-labelledby="packs-h">
        <h2 id="packs-h">{t('packs')}</h2>
        {room && <Space room={room} />}
        {state === 'loading' && (
          <p className="muted loading-line" role="status">
            {t('loading')}
          </p>
        )}
        {(state === 'none' || state === 'unsupported') && <p role="status">{state === 'none' ? t('packsUnavailable') : t('appUnsupported')}</p>}
        {main.length > 0 && (
          <ul className="packs">
            {main.map((v) => (
              <PackRow key={v.pack.packageId} v={v} />
            ))}
          </ul>
        )}
      </section>
      {cities.length > 0 && (
        <section aria-labelledby="cities-h">
          <h2 id="cities-h">{t('packsByCity')}</h2>
          <p className="muted">{t('packsByCityNote')}</p>
          <ul className="packs packs-city">
            {cities.map((v) => (
              <PackRow key={v.pack.packageId} v={v} />
            ))}
          </ul>
        </section>
      )}
      <OwnRecording />
      {state === 'ready' && <RehearsalPanel busy={busy} />}
    </div>
  );
}

/** Her own copy of the song, if she brought one from the device. */
function OwnRecording() {
  const { t, locale } = useLocale();
  const [bytes, setBytes] = useState<number | null>(null);
  useEffect(() => {
    void ownRecording().then((r) => setBytes(r?.bytes ?? null), () => {});
  }, []);
  if (bytes === null) return null;
  return (
    <section aria-labelledby="own-h">
      <h2 id="own-h">{t('recordingTitle')}</h2>
      <p>{t('recordingStored', { size: formatBytes(bytes, locale) })}</p>
      <button type="button" className="btn btn-quiet" onClick={() => void forgetRecording().then(() => setBytes(null))}>
        <Trash2 {...icon} /> {t('recordingRemove')}
      </button>
    </section>
  );
}

/** Is the app itself on this device? Asked of the service worker, not assumed. */
function AppState() {
  const { t } = useLocale();
  const app = useAppOffline();
  const [checked, setChecked] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void askWorker().then((r) => alive && setChecked(r ? r.missing.length === 0 : null));
    return () => {
      alive = false;
    };
  }, [app.ready]);
  const good = app.ready && checked !== false;
  const text = !app.supported ? 'appUnsupported' : good ? 'appStored' : app.failed || checked === false ? 'appStoreFailed' : 'appStoring';
  return (
    <p className="app-state" role="status" data-state={good ? 'ready' : 'not-ready'}>
      {good ? <Check {...icon} /> : app.supported && !app.failed ? <CloudDownload {...icon} /> : <CircleAlert {...icon} />}
      <span>
        {t(text)}
        {app.update && (
          <>
            {' '}
            · {t('updateReady')}{' '}
            <button type="button" className="link-btn" onClick={applyUpdate}>
              {t('updateNow')}
            </button>
          </>
        )}
      </span>
    </p>
  );
}

function Space({ room }: { room: Room }) {
  const { t, locale } = useLocale();
  return (
    <p className="muted small">
      {t('spaceUsed', { used: formatBytes(room.usage, locale), free: formatBytes(Math.max(0, room.quota - room.usage), locale) })} {room.persisted ? t('spaceKept') : t('spaceMayGo')}
    </p>
  );
}

function usePackName() {
  const { t, pick, locale } = useLocale();
  const c = useContent();
  const named = useSoft('DICTIONARY');
  return (id: string): { zh?: string; text: string } => {
    if (!id.startsWith('city-')) return { text: t(`pack_${id}`) };
    const city = named ? c.entries.get(id.slice(5)) : undefined;
    return city ? { ...(locale === 'zh-CN' ? {} : { zh: city.text['zh-CN'] }), text: pick(city.text) } : { text: id };
  };
}

function PackRow({ v }: { v: PackView }) {
  const { t, locale } = useLocale();
  const nameOf = usePackName();
  const [asking, setAsking] = useState(false);
  const m = packManager();
  const uid = useId();
  const { pack, status } = v;
  const id = pack.packageId;
  const name = nameOf(id);
  const size = (n: number) => formatBytes(n, locale);
  const day = (at: number) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(at);
  const { audio, images } = pack.counts;
  const about = id === 'music' && !pack.files.some((f) => f.url.endsWith('/song.mp3')) ? 'packAbout_musicBare' : `packAbout_${id}`;
  const running = status === 'downloading' || status === 'checking';
  const half = ['downloading', 'paused', 'partial', 'outdated', 'damaged'].includes(status);
  const mark = status === 'installed' ? <Check {...icon} size={18} /> : status === 'damaged' || (status === 'partial' && v.trouble) ? <CircleAlert {...icon} size={18} /> : null;
  return (
    <li className="pack" id={id} data-pack={id} data-status={status}>
      <div className="pack-text">
        <h3 id={uid}>
          {name.zh && <Zh>{name.zh}</Zh>} {name.text}
        </h3>
        {pack.kind !== 'city' && <p className="pack-about">{t(about)}</p>}
        <p className="muted small">
          {audio && images ? t('packFiles', { size: size(pack.totalBytes), audio, images }) : t(audio ? 'packFilesAudio' : 'packFilesImages', { size: size(pack.totalBytes), audio, images })}
          {status === 'absent' && v.haveBytes > 0 && ` · ${t('packShared', { size: size(v.haveBytes) })}`}
        </p>
      </div>
      <div className="pack-side">
        <p className={`pack-state is-${status}`} role="status">
          {mark}
          {t(`st_${status}`)}
          {half && ` · ${t('packToGo', { size: size(v.missingBytes) })}`}
        </p>
        <div className="pack-actions">
          {!running && status !== 'installed' && (
            <button type="button" className="btn" onClick={() => void m.download(id)} aria-describedby={uid}>
              {status === 'absent' ? <Download {...icon} /> : status === 'damaged' ? <RefreshCw {...icon} /> : status === 'outdated' ? <RefreshCw {...icon} /> : <Play {...icon} />}
              {t(status === 'absent' ? 'doDownload' : status === 'damaged' ? 'doRepair' : status === 'outdated' ? 'updateNow' : 'continue')}
            </button>
          )}
          {status === 'downloading' && (
            <button type="button" className="btn" onClick={() => m.pause(id)} aria-describedby={uid}>
              <Pause {...icon} /> {t('pause')}
            </button>
          )}
          {status === 'installed' && (
            <button type="button" className="btn btn-quiet" onClick={() => void m.verify(id)} aria-describedby={uid}>
              <ShieldCheck {...icon} /> {t('doVerify')}
            </button>
          )}
          {!running && (v.installedAt !== null || half) && !asking && (
            <button type="button" className="btn btn-quiet" onClick={() => setAsking(true)} aria-describedby={uid}>
              <Trash2 {...icon} /> {t('doRemove')}
            </button>
          )}
        </div>
      </div>
      {running && (
        <div className="pack-progress">
          <progress max={status === 'checking' ? pack.files.length : pack.totalBytes} value={status === 'checking' ? v.checked : v.haveBytes} aria-labelledby={uid} />
          <span className="small muted">
            {status === 'checking' ? t('packProgress', { done: v.checked, total: pack.files.length }) : `${Math.floor((100 * v.haveBytes) / Math.max(1, pack.totalBytes))}% · ${t('packProgress', { done: size(v.haveBytes), total: size(pack.totalBytes) })}`}
          </span>
        </div>
      )}
      {!running && v.trouble && (
        <p className="pack-trouble" role="alert">
          <CircleAlert {...icon} /> {t(`trouble_${v.trouble}`, { n: v.failed.length })}
        </p>
      )}
      {asking && (
        <div className="pack-ask" role="group" aria-labelledby={uid}>
          <p>{m.freedBy(id) > 0 ? t('removeAsk', { size: size(m.freedBy(id)) }) : t('removeAskShared')}</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setAsking(false);
              void m.remove(id);
            }}
          >
            {t('doRemove')}
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => setAsking(false)}>
            {t('doCancel')}
          </button>
        </div>
      )}
      {v.installedAt !== null && !asking && (
        <p className="pack-dates muted small">
          {[t('packVersion', { version: pack.version }), t('packInstalledAt', { date: day(v.installedAt) }), v.verifiedAt ? t('packVerifiedAt', { date: day(v.verifiedAt) }) : ''].filter(Boolean).join(' · ')}
        </p>
      )}
    </li>
  );
}

function RehearsalPanel({ busy }: { busy: boolean }) {
  const { t } = useLocale();
  const nameOf = usePackName();
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Rehearsal | null>(null);
  const run = async () => {
    setRunning(true);
    setResult(null);
    try {
      setResult(await rehearse(packManager()));
    } finally {
      setRunning(false);
    }
  };
  const bad = result?.packs.filter((p) => p.missing.length || p.damaged.length) ?? [];
  const good = !!result && result.app && !bad.length && result.audio !== false && result.picture !== false;
  return (
    <section className="rehearsal" aria-labelledby="rehearsal-h">
      <h2 id="rehearsal-h">{t('rehearsal')}</h2>
      <p>{t('rehearsalNote')}</p>
      <button type="button" className="btn" onClick={() => void run()} disabled={running || busy}>
        <WifiOff {...icon} /> {t(running ? 'rehearsalRunning' : 'rehearsalStart')}
      </button>
      <div role="status" className="rehearsal-result" data-ok={result ? good : undefined}>
        {result && !result.app && (
          <p>
            <CircleAlert {...icon} /> {t('rehearsalApp')}
          </p>
        )}
        {bad.map((p) => (
          <p key={p.packageId}>
            <CircleAlert {...icon} /> {t('rehearsalBad', { name: nameOf(p.packageId).text, n: p.missing.length + p.damaged.length })}
          </p>
        ))}
        {good && (
          <p>
            <Check {...icon} /> {result.packs.length ? t('rehearsalOk', { n: result.files }) : t('rehearsalNoPacks')}
          </p>
        )}
      </div>
    </section>
  );
}
