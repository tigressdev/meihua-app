import { CircleAlert, CloudDownload, Download, FolderOpen } from 'lucide-react';
import { useEffect, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { SpeedControl } from '../audio/SpeedControl';
import { HelpSelect, LocaleSelect } from '../components/Layout';
import { handFile } from '../components/handFile';
import { say } from '../components/Toaster';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { JOURNEY_GUIDE } from '../journeyGuide/flag';
import { useConnectionLine } from '../offline/status';
import { currentData, exportBackup, importBackup, preview, readBackup, undoImport, type Backup, type PreviewRow } from '../persistence/backup';
import { isDurable } from '../persistence/db';
import { TourSetting } from '../tour/parts';

const icon = { size: 20, strokeWidth: 1.7, 'aria-hidden': true } as const;
const LICENCES = [
  ['Noto Sans SC', 'NotoSansSC-OFL.txt'],
  ['LXGW WenKai', 'LXGWWenKai-OFL.txt'],
  ['Belleza', 'Belleza-OFL.txt'],
  ['Marcellus', 'Marcellus-OFL.txt'],
  ['Jost', 'Jost-OFL.txt'],
  ['Forum', 'Forum-OFL.txt'],
  ['Parisienne', 'Parisienne-OFL.txt'],
  ['Roboto', 'Roboto-OFL.txt'],
] as const;

export function SettingsPage() {
  const { t, locale, readingHelp, setReadingHelp } = useLocale();
  const c = useContent();
  const line = useConnectionLine();
  const [durable, setDurable] = useState(true);
  useEffect(() => {
    let alive = true;
    void isDurable().then((d) => alive && setDurable(d));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className="page settings-page">
      <h1>{t('settings')}</h1>
      <div className="settings-rows">
        <div className="settings-row">
          <label htmlFor="set-lang">{t('lang')}</label>
          <LocaleSelect id="set-lang" />
        </div>
        <div className="settings-row">
          <span>
            {t('readingHelp')}
            {locale === 'ru' && <span className="muted small settings-hint">{t('readingHelpNote')}</span>}
          </span>
          <HelpSelect id="set-help" value={readingHelp} onChange={setReadingHelp} t={t} />
        </div>
        <div className="settings-row">
          <span>{t('audioSpeed')}</span>
          <SpeedControl />
        </div>
        <div className="settings-row">
          <span>
            {t('offline')}
            <span className="muted small settings-hint">{line.text}</span>
          </span>
          <Link className="btn" to="/offline">
            <CloudDownload {...icon} /> {t('packs')}
          </Link>
        </div>
        <TourSetting />
      </div>
      <BackupSection contentVersion={c.version.content} durable={durable} />
      <section aria-labelledby="about-h" className="settings-about">
        <h2 id="about-h">{t('license')}</h2>
        <p className="muted small">
          {t('appVersion', { content: c.version.content })}
          {' · '}
          {LICENCES.map(([name, file], i) => (
            <span key={file}>
              {i > 0 && ', '}
              <a href={`${import.meta.env.BASE_URL}licenses/${file}`}>{name}</a>
            </span>
          ))}
        </p>
      </section>
    </div>
  );
}

type Opened = { backup: Backup; rows: PreviewRow[]; skipped: number };

function BackupSection({ contentVersion, durable }: { contentVersion: string; durable: boolean }) {
  const { t, locale } = useLocale();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [problem, setProblem] = useState('');
  const [asking, setAsking] = useState(false);

  const save = async () => {
    const { name, text } = await exportBackup(contentVersion);
    if ((await handFile(name, text, 'application/json')) !== 'saved') return;
    say(t('backupSaved', { name }));
  };

  const open = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setProblem('');
    setOpened(null);
    setAsking(false);
    const r = readBackup(await f.text());
    if (!r.ok) return setProblem(t(`backup_${r.problem}`));
    setOpened({ backup: r.backup, skipped: r.skipped, rows: preview(await currentData(), r.backup.data) });
  };

  const bring = async (how: 'merge' | 'replace') => {
    if (!opened) return;
    const kept = await importBackup(opened.backup, how);
    setOpened(null);
    setAsking(false);
    say(t(kept ? 'backupDone' : 'backupHalf'), { label: t('undo'), run: () => void undoImport().then((ok) => ok && say(t('backupUndone'))) });
  };

  const when = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(d);
  };
  return (
    <section aria-labelledby="backup-h" className="backup">
      <h2 id="backup-h">{t('backup')}</h2>
      <p>{t('backupNote')}</p>
      {JOURNEY_GUIDE && (
        <p>
          {t('backupTrip')} <Link to="/journey/plan#private">{t('backupTripCopy')}</Link>
        </p>
      )}
      {!durable && (
        <p className="pack-trouble" role="status">
          <CircleAlert {...icon} /> {t('notDurable')}
        </p>
      )}
      <div className="backup-actions">
        <button type="button" className="btn" onClick={() => void save()}>
          <Download {...icon} /> {t('backupSave')}
        </button>
        <label className="btn file-btn">
          <FolderOpen {...icon} /> {t('backupOpen')}
          <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => void open(e)} data-testid="backup-input" />
        </label>
      </div>
      {problem && (
        <p role="alert" className="pack-trouble">
          <CircleAlert {...icon} /> {problem}
        </p>
      )}
      {opened && (
        <div className="backup-preview" role="group" aria-labelledby="preview-h">
          <h3 id="preview-h">{t('backupFrom', { date: when(opened.backup.createdAt) })}</h3>
          <table>
            <thead>
              <tr>
                <td />
                <th scope="col">{t('backupHas')}</th>
                <th scope="col">{t('backupNew')}</th>
                <th scope="col">{t('backupDiffer')}</th>
              </tr>
            </thead>
            <tbody>
              {opened.rows
                .filter((r) => r.total > 0)
                .map((r) => (
                  <tr key={r.key}>
                    <th scope="row">{t(`count_${r.key}`)}</th>
                    <td>{r.total}</td>
                    <td>{r.added}</td>
                    <td>{r.changed}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {opened.skipped > 0 && <p className="muted small">{t('backupSkipped', { n: opened.skipped })}</p>}
          {asking ? (
            <div className="pack-ask">
              <p>{t('backupReplaceAsk')}</p>
              <button type="button" className="btn" onClick={() => void bring('replace')}>
                {t('backupReplaceYes')}
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setAsking(false)}>
                {t('doCancel')}
              </button>
            </div>
          ) : (
            <div className="backup-actions">
              <button type="button" className="btn" onClick={() => void bring('merge')}>
                {t('backupMerge')}
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setAsking(true)}>
                {t('backupReplace')}
              </button>
              <p className="muted small">{t('backupMergeNote')}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
