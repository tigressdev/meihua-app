import { useState } from 'react';
import { dayLabel } from '../journeyGuide/core/chinaTime';
import { useLocale } from '../i18n/locale';
import { InkStamp } from '../meihuaJourney/InkStamp';
import { inkOf } from '../meihuaJourney/passport';

/** One small drawing for each city, for the stamp that is set in type. */
const MOTIFS: Record<string, string> = {
  W0001: 'M24 1v3M17 9q5-1 7-5q2 4 7 5ZM13 16q7-1 11-6q4 5 11 6ZM9 23q10-1 15-6q5 5 15 6ZM14 23v3m20-3v3M7 26h34',
  W0002: 'M6 26V12h36v14ZM6 12V8h4v4m4 0V8h4v4m4 0V8h4v4m4 0V8h4v4m4 0V8h4v4M19 26v-4a5 5 0 0 1 10 0v4',
  W0003: 'M24 1v4M26 7a2 2 0 1 1-4 0a2 2 0 1 1 4 0M24 9v4M28 17a4 4 0 1 1-8 0a4 4 0 1 1 8 0M21 21l-3 5m9-5l3 5M24 21v5M7 26V15h6v11M35 26V11l5-3v18M3 26h42',
  W0004: 'M6 26V10q1-4 4-4t4 5v15M18 26V6q1-4 4-4t5 5v19M31 26V13q1-4 4-4t5 5v12M9 14h2M21 10h3M34 17h3M3 26h42',
  W0005: 'M5 11l7-6 7 6M7 11v6h10v-6M4 17h40M23 17v7M28 17v5M33 17v7M38 17v5M4 26q5-2 10 0t10 0t10 0t10 0',
  W0006: 'M5 10l8-6 8 6M21 10l7-5 9 5M8 10v7h10v-7M24 10v7h10v-7M10 17v7m6-7v7M26 17v7m6-7v7M4 26q5-2 10 0t10 0t10 0t10 0',
  W0007: 'M6 24V16Q8 5 21 5q17 0 21 19M6 24h4v-4q0-6 5-6t5 6v4h22M4 27h40',
  W0008: 'M2 20Q6 4 11 4t8 16M18 13q3-9 7-9t8 16M32 13q2-5 5-5t8 12M10 24h24q-1 3-4 3H14q-3 0-4-3M28 24v-7',
  W0009: 'M24 1v5M20 6h8M20 6q5 11-3 20M28 6q-5 11 3 20M21 11h6M22 16h4M20 21h8M10 26h28',
  W0010: 'M8 19q0 7 16 7t16-7M8 19q4-3 8 0t8 0t8 0t8 0M17 12q-3-3 0-5t0-5M24 12q-3-3 0-5t0-5M31 12q-3-3 0-5t0-5',
  W0011: 'M24 1l4 8v17h-8V9ZM24 9v17M10 26V14h6v12M33 26V11l6 3v12M4 26h40',
};

interface Props {
  text: string;
  /** null is the award for all the cities. */
  city?: string | null;
  day?: string;
  faded?: boolean;
  fresh?: boolean;
}

/**
 * The stamp of a city in the passport: the drawing in ink or, when its file cannot be read, one set in type with the
 * checked name from journey.json. Decorative in both forms: the name, the day and the state are in words beside it.
 */
export function PassportStamp({ text, city, day, faded = false, fresh = false }: Props) {
  const { locale } = useLocale();
  const [failed, setFailed] = useState(false);
  if (city !== undefined && !failed && inkOf(city)) return <InkStamp city={city} earned={!faded} fresh={fresh} onError={() => setFailed(true)} />;
  const motif = city ? MOTIFS[city] : undefined;
  return (
    <span className={`pstamp ${faded ? 'pstamp-faded' : ''} ${fresh ? 'pstamp-fresh' : ''}`} aria-hidden="true">
      {motif && (
        <svg className="pstamp-motif" viewBox="0 0 48 28" width="60" height="35" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d={motif} />
        </svg>
      )}
      <span className="pstamp-text" lang="zh-CN">
        {text}
      </span>
      {day && !faded && <span className="pstamp-day">{dayLabel(day, locale, { day: '2-digit', month: '2-digit', year: 'numeric' })}</span>}
    </span>
  );
}
