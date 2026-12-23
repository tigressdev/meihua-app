import { Download, Eraser, FileAudio, FileText, Flag, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import { useLocale } from '../i18n/locale';
import { activeLine, cuesToLines, firstStart, formatLrc, parseLrc, parseSections, sectionAt, type LineCue, type SectionMark } from './lrc';

/** Only line numbers and times are remembered: no lyrics, no media. */
const CUES_KEY = 'meihua.song.cues.v1';
const SECTIONS_KEY = 'meihua.song.sections.v1';
function loadSections(): SectionMark[] {
  try {
    const v = JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? v.filter((m): m is SectionMark => !!m && Number.isFinite((m as SectionMark).startMs) && ['verse', 'chorus', 'instrumental', 'end'].includes((m as SectionMark).section)) : [];
  } catch {
    return [];
  }
}
function loadCues(n: number): LineCue[] {
  try {
    const v = JSON.parse(localStorage.getItem(CUES_KEY) ?? '[]') as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (c): c is LineCue =>
        !!c && typeof c === 'object' && Number.isFinite((c as LineCue).startMs) && ((c as LineCue).line === null || (Number.isInteger((c as LineCue).line) && (c as LineCue).line! >= 0 && (c as LineCue).line! < n)),
    );
  } catch {
    return [];
  }
}
import { playExclusive } from './clips';

/**
 * The listener's own recording, opened from their device as an object URL: nothing is uploaded or stored.
 * Line times come from their LRC or from marking lines by hand while listening. No timing is invented.
 */
export interface SongMediaState {
  active: number | null;
  timed: Set<number>;
}

export function SongMedia({
  lines,
  onState,
  seekRef,
}: {
  lines: { id: number; zh: string }[];
  onState: (s: SongMediaState) => void;
  seekRef: RefObject<((lineId: number) => void) | null>;
}) {
  const { t } = useLocale();
  const [src, setSrc] = useState<string | null>(null);
  const [cues, setCuesState] = useState<LineCue[]>(() => loadCues(lines.length));
  const [history, setHistory] = useState<LineCue[][]>([]);
  const [sections, setSectionsState] = useState<SectionMark[]>(loadSections);
  const setSections = (next: SectionMark[]) => {
    setSectionsState(next);
    try {
      if (next.length) localStorage.setItem(SECTIONS_KEY, JSON.stringify(next));
      else localStorage.removeItem(SECTIONS_KEY);
    } catch {
      /* storage unavailable */
    }
  };
  const setCues = (next: LineCue[]) => {
    setCuesState(next);
    try {
      if (next.length) localStorage.setItem(CUES_KEY, JSON.stringify(next));
      else localStorage.removeItem(CUES_KEY);
    } catch {
      /* storage unavailable: keep in memory */
    }
  };
  const [offset, setOffset] = useState(0);
  const [msg, setMsg] = useState('');
  const audio = useRef<HTMLAudioElement>(null);
  const [now, setNow] = useState(0);

  useEffect(() => () => {
    if (src) URL.revokeObjectURL(src);
  }, [src]);

  const idx = src ? activeLine(cues, now, offset) : -1;
  const section = src ? sectionAt(sections, now, offset) : null;
  const timedKey = lines.map((_, i) => (cues.some((c) => c.line === i) ? 1 : 0)).join('');
  useEffect(() => {
    onState({ active: idx >= 0 ? lines[idx]!.id : null, timed: new Set(src ? lines.filter((_, i) => timedKey[i] === '1').map((l) => l.id) : []) });
  }, [idx, lines, onState, timedKey, src]);
  useEffect(() => {
    seekRef.current = (lineId: number) => {
      const i = lines.findIndex((l) => l.id === lineId);
      const s = firstStart(cues, i);
      const a = audio.current;
      if (!a || s === null || s === undefined) return;
      a.currentTime = Math.max(0, (s + offset) / 1000);
      setNow(a.currentTime * 1000);
      void a.play().catch(() => undefined);
    };
  });

  const pickAudio = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setSrc(URL.createObjectURL(f));
  };
  const pickLrc = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const text = await f.text();
      const mapped = cuesToLines(
        parseLrc(text),
        lines.map((l) => l.zh),
      );
      setSections(parseSections(text));
      setHistory((h) => [...h, cues]);
      setCues(mapped);
      const timed = new Set(mapped.filter((c) => c.line !== null).map((c) => c.line)).size;
      setMsg(`${timed} / ${lines.length} ${t('lrcLoaded')}`);
    } catch (err) {
      setMsg(String(err).includes('kit lines') ? t('lrcNoMatch') : t('lrcError'));
    }
    e.target.value = '';
  };
  const nextUnmarked = lines.findIndex((_, i) => !cues.some((c) => c.line === i));
  const mark = () => {
    if (!audio.current || nextUnmarked < 0) return;
    const at = Math.round(audio.current.currentTime * 1000) - offset;
    setHistory((h) => [...h, cues]);
    setCues([...cues.filter((c) => c.startMs !== at), { startMs: at, line: nextUnmarked }]);
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setCues(prev);
    setHistory(history.slice(0, -1));
  };
  const clear = () => {
    setHistory((h) => [...h, cues]);
    setCues([]);
    setSections([]);
  };
  const exportLrc = () => {
    const text = formatLrc(
      cues,
      lines.map((l) => l.zh),
      sections,
    );
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'meihua-song.lrc';
    a.click();
    URL.revokeObjectURL(url);
  };

  const icon = { size: 20, strokeWidth: 1.7, 'aria-hidden': true } as const;
  return (
    <details className="song-media">
      <summary>
        <FileAudio {...icon} /> {t('localMedia')}
      </summary>
      <p className="muted small">
        {t('mediaLocalOnly')}. {t('timesRemembered')}
      </p>
      <div className="song-media-row">
        <label className="btn file-btn">
          <FileAudio {...icon} /> {t('pickAudio')}
          <input type="file" accept="audio/*" onChange={pickAudio} className="sr-only" />
        </label>
        <label className="btn file-btn">
          <FileText {...icon} /> {t('pickLrc')}
          <input type="file" accept=".lrc,text/plain" onChange={pickLrc} className="sr-only" data-testid="lrc-input" />
        </label>
        <span className="filter inline">
          <label htmlFor="lrc-offset">{t('offset')}</label>
          <input id="lrc-offset" type="number" step={50} value={offset} onChange={(e) => setOffset(Number(e.target.value) || 0)} />
        </span>
      </div>
      {msg && (
        <p role="status" className="small">
          {msg}
        </p>
      )}
      {src && (
        <>
          <audio
            ref={audio}
            src={src}
            controls
            onTimeUpdate={(e) => setNow(e.currentTarget.currentTime * 1000)}
            onSeeked={(e) => setNow(e.currentTarget.currentTime * 1000)}
            onPlay={(e) => playExclusive(e.currentTarget)}
          />
          {sections.length > 0 && (
            <p className="song-section">
              {t('section')}: <strong>{section ? t(`section_${section}`) : '—'}</strong>
            </p>
          )}
          <div className="song-media-row">
            <button type="button" className="btn" onClick={mark} disabled={nextUnmarked < 0}>
              <Flag {...icon} /> {t('markLine')}
              {nextUnmarked >= 0 && <span className="muted small"> · {lines[nextUnmarked]!.zh}</span>}
            </button>
            <button type="button" className="btn" onClick={undo} disabled={!history.length}>
              <Undo2 {...icon} /> {t('undo')}
            </button>
            <button type="button" className="btn" onClick={exportLrc} disabled={!cues.length}>
              <Download {...icon} /> {t('exportLrc')}
            </button>
            <button type="button" className="btn" onClick={clear} disabled={!cues.length}>
              <Eraser {...icon} /> {t('clearTimes')}
            </button>
          </div>
        </>
      )}
    </details>
  );
}
