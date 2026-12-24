import { Eraser, Eye, EyeOff, Play } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import type { StrokeData } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { Zh } from '../components/Zh';

const icon = { size: 24, strokeWidth: 1.7, 'aria-hidden': true } as const;

export function WritingIndex() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const glyphs = c.writing.glyphs.filter((g) => c.strokes.has(g));
  return (
    <div className="page">
      <h1>{t('writing')}</h1>
      <p className="muted">{t('writingIntro')}</p>
      <ul className="glyph-grid">
        {glyphs.map((g) => {
          const e = c.byGlyph.get(g);
          return (
            <li key={g}>
              <Link to={`/writing/${encodeURIComponent(g)}`} className="glyph-cell">
                <Zh className="glyph-cell-zh">{g}</Zh>
                {e && locale !== 'zh-CN' && <span lang={locale} className="glyph-cell-gloss">{pick(e.text)}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      <Credit />
    </div>
  );
}

function Credit() {
  const { t } = useLocale();
  return (
    <p className="muted small credit">
      {t('strokeCredit')} <a href="/licenses/ARPHICPL.txt">{t('license')}</a>
    </p>
  );
}

/** Ungraded, transient tracing over vetted stroke-order data. Nothing is stored or scored. */
export function WritingPage() {
  const { glyph = '' } = useParams();
  const c = useContent();
  const { t, pick } = useLocale();
  const data = c.strokes.get(glyph);
  const entry = c.byGlyph.get(glyph);
  const [shown, setShown] = useState<number>(data?.strokes.length ?? 0);
  const [model, setModel] = useState(true);
  const [stepIdx, setStepIdx] = useState(0);
  const timers = useRef<number[]>([]);
  const stop = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  useEffect(() => {
    setShown(data?.strokes.length ?? 0);
    return stop;
  }, [data]);

  const play = useCallback(() => {
    if (!data) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setShown((s) => (s >= data.strokes.length ? 1 : s + 1));
      return;
    }
    stop();
    setShown(0);
    timers.current = data.strokes.map((_, i) => window.setTimeout(() => setShown(i + 1), 450 * (i + 1)));
  }, [data]);

  if (!data || !c.writing.glyphs.includes(glyph))
    return (
      <div className="page">
        <p role="alert">{t('notFound')}</p>
        <Link to="/writing">{t('writing')}</Link>
      </div>
    );
  const idx = c.writing.glyphs.indexOf(glyph);
  const next = c.writing.glyphs[idx + 1];
  return (
    <article className="page writing">
      <nav className="return-bar" aria-label={t('back')}>
        <Link to="/writing" className="btn btn-return">
          ← {t('writing')}
        </Link>
      </nav>
      <h1>
        <Zh>{glyph}</Zh> {entry && <span className="h1-sub">{pick(entry.text)}</span>}
      </h1>
      <ol className="writing-steps">
        {c.writing.steps.map((s, i) => (
          <li key={i} aria-current={i === stepIdx ? 'step' : undefined}>
            <button type="button" className={`btn ${i === stepIdx ? 'btn-primary' : ''}`} onClick={() => { setStepIdx(i); setModel(i < 2); if (i === 0) play(); }}>
              {i + 1}. {pick(s)}
            </button>
          </li>
        ))}
      </ol>
      <div className="writing-board">
        <StrokeModel data={data} shown={shown} visible={model} />
        <TracePad label={t('traceArea')} />
      </div>
      <div className="stepper-buttons">
        <button type="button" className="btn" onClick={play}>
          <Play {...icon} /> {t('playStrokes')}
        </button>
        <button type="button" className="btn" aria-pressed={!model} onClick={() => setModel((m) => !m)}>
          {model ? <EyeOff {...icon} /> : <Eye {...icon} />} {model ? t('hideModel') : t('showModel')}
        </button>
        <ClearButton />
        {next && (
          <Link className="btn btn-primary" to={`/writing/${encodeURIComponent(next)}`}>
            <Zh>{next}</Zh> →
          </Link>
        )}
      </div>
      <p className="muted small" aria-live="polite">
        {t('strokeN')} {Math.min(shown, data.strokes.length)} / {data.strokes.length}
      </p>
      <Credit />
    </article>
  );
}

/** Make Me a Hanzi grid: 1024 units, y axis up from baseline 900. */
function StrokeModel({ data, shown, visible }: { data: StrokeData; shown: number; visible: boolean }) {
  return (
    <svg viewBox="0 0 1024 1024" className="stroke-model" aria-hidden="true" style={{ visibility: visible ? 'visible' : 'hidden' }}>
      <g className="grid">
        <rect x="4" y="4" width="1016" height="1016" />
        <line x1="512" y1="4" x2="512" y2="1020" />
        <line x1="4" y1="512" x2="1020" y2="512" />
      </g>
      <g transform="translate(0, 900) scale(1, -1)">
        {data.strokes.map((d, i) => (
          <path key={i} d={d} className={i < shown ? 'stroke-on' : 'stroke-off'} />
        ))}
        {data.medians.map((m, i) =>
          i < shown && m[0] ? (
            <circle key={`s${i}`} cx={m[0][0]} cy={m[0][1]} r="22" className="stroke-start" />
          ) : null,
        )}
      </g>
      <g>
        {data.medians.map((m, i) =>
          i < shown && m[0] ? (
            <text key={`n${i}`} x={m[0][0]} y={900 - m[0][1] + 12} className="stroke-num" textAnchor="middle">
              {i + 1}
            </text>
          ) : null,
        )}
      </g>
    </svg>
  );
}

const clearBus = new EventTarget();
function ClearButton() {
  const { t } = useLocale();
  return (
    <button type="button" className="btn" onClick={() => clearBus.dispatchEvent(new Event('clear'))}>
      <Eraser {...icon} /> {t('clear')}
    </button>
  );
}

function TracePad({ label }: { label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const fit = () => {
      const r = cv.getBoundingClientRect();
      cv.width = r.width * devicePixelRatio;
      cv.height = r.height * devicePixelRatio;
    };
    fit();
    const clear = () => cv.getContext('2d')?.clearRect(0, 0, cv.width, cv.height);
    clearBus.addEventListener('clear', clear);
    window.addEventListener('resize', fit);
    return () => {
      clearBus.removeEventListener('clear', clear);
      window.removeEventListener('resize', fit);
    };
  }, []);
  const pos = (e: PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) * devicePixelRatio, (e.clientY - r.top) * devicePixelRatio] as const;
  };
  return (
    <canvas
      ref={ref}
      className="trace-pad"
      aria-label={label}
      role="img"
      onPointerDown={(e) => {
        const ctx = e.currentTarget.getContext('2d');
        if (!ctx) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = true;
        ctx.lineWidth = 14 * devicePixelRatio;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#292828';
        ctx.beginPath();
        ctx.moveTo(...pos(e));
      }}
      onPointerMove={(e) => {
        if (!drawing.current) return;
        const ctx = e.currentTarget.getContext('2d');
        ctx?.lineTo(...pos(e));
        ctx?.stroke();
      }}
      onPointerUp={() => (drawing.current = false)}
      onPointerCancel={() => (drawing.current = false)}
    />
  );
}
