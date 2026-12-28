import { CircleAlert, FolderOpen } from 'lucide-react';
import { useMemo, useState, type ChangeEvent } from 'react';
import { Icon } from '../../components/Icon';
import { ensureGlyphs } from '../../styles/fullFonts';
import { readPrivate, type PrivateResult } from '../core/privateFile';
import { MAX_TRIP_BYTES, reviewTrip, type Finding, type Plan } from '../core/trip';
import { guide } from '../data';
import { adoptTrip } from '../store/journal';
import { useAct, useWords } from './parts';

type Good = Extract<PrivateResult, { ok: true }>;

/** How many of each thing there is to settle, in the order it matters. */
export function tally(findings: Finding[]): { kind: Finding['kind']; n: number }[] {
  const n = new Map<Finding['kind'], number>();
  for (const f of findings) n.set(f.kind, (n.get(f.kind) ?? 0) + (f.kind === 'no-stay' ? f.dates.length : 1));
  return [...n].map(([kind, count]) => ({ kind, n: count }));
}

/**
 * Brings a trip in. The file is read here, on the device, and only shown: what is in it, what it would replace and what
 * still needs a look. Nothing is stored before she says so, and then all of it is, or none.
 */
export function ImportTrip({ now, onDone }: { now: Plan | null; onDone: () => void }) {
  const { t, count, day } = useWords();
  const act = useAct();
  const [problem, setProblem] = useState<Extract<PrivateResult, { ok: false }> | null>(null);
  const [file, setFile] = useState<Good | null>(null);
  const open = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setProblem(null);
    setFile(null);
    // The size is looked at first: a file that is far too big is not even read.
    const r: PrivateResult = f.size > MAX_TRIP_BYTES ? { ok: false, problem: 'too-big' } : readPrivate(await f.text(), guide);
    if (r.ok) setFile(r);
    else setProblem(r);
  };
  const doubts = useMemo(() => (file?.trip ? tally(reviewTrip(file.trip, guide)) : []), [file]);
  const keep = async () => {
    if (!file) return;
    for (const s of file.trip?.stays ?? []) void ensureGlyphs(`${s.zh}${s.address ?? ''}`);
    if (await act(adoptTrip(file.trip, file), t('jg_planIn'))) {
      setFile(null);
      onDone();
    }
  };
  const days = file?.trip?.days ?? [];
  const full: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' };
  return (
    <div className="jg-import">
      <label className="btn btn-primary file-btn">
        <Icon of={FolderOpen} size={20} /> {t('jg_chooseFile')}
        <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => void open(e)} data-testid="trip-input" />
      </label>
      {problem && (
        <div role="alert" className="jg-ask">
          <p className="jg-pend">
            <Icon of={CircleAlert} size={18} /> {t(`jg_file_${problem.problem.replaceAll('-', '_')}`)}
          </p>
          <p className="small muted">{problem.at ? t('jg_fileAt', { at: problem.at }) : t('jg_fileSafe')}</p>
        </div>
      )}
      {file && (
        <div className="jg-preview" role="group" aria-labelledby="jg-infile">
          <h3 id="jg-infile">{t('jg_inFile')}</h3>
          <ul>
            <li>{days.length ? t('jg_fileDays', { n: days.length, from: day(days[0]!.date, full), to: day(days.at(-1)!.date, full) }) : t('jg_fileNoDays')}</li>
            {days.length > 0 && <li>{t('jg_fileVisits', { n: days.reduce((n, d) => n + d.ids.length, 0) })}</li>}
            {file.trip && <li>{t('jg_fileStays', { n: file.trip.stays.length })}</li>}
            {file.kind === 'backup' && <li>{t('jg_fileSeen', { n: file.visits.length })}</li>}
            {file.kind === 'backup' && <li>{t('jg_filePins', { n: file.pins.length })}</li>}
          </ul>
          {doubts.length > 0 && (
            <>
              <h4>{t('jg_fileDoubts')}</h4>
              <ul>
                {doubts.map((d) => (
                  <li key={d.kind}>
                    {d.kind === 'no-stay' ? count('jg_f_no_stay', d.n) : `${t(`jg_f_${d.kind.replaceAll('-', '_')}`)}${d.n > 1 ? ` (${d.n})` : ''}`}
                  </li>
                ))}
              </ul>
            </>
          )}
          {now && file.trip && (now.days.length > 0 || now.stays.length > 0) && <p className="jg-notice">{t('jg_fileReplaces', { n: now.days.length, m: now.stays.length })}</p>}
          <div className="jg-ways">
            <button type="button" className="btn btn-primary" onClick={() => void keep()}>
              <Icon of="check" size={20} /> {t('jg_usePlan')}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setFile(null)}>
              {t('doCancel')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
