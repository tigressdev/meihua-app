import { Link } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import type { Content } from '../content/store';
import type { Entry, Trilingual } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { Reading } from '../components/Reading';
import { AudioButton } from '../audio/AudioButton';
import { SpeedControl } from '../audio/SpeedControl';
import { ContourSvg } from '../components/ToneContour';
import { InlineLexeme, LexemeList, useOneOpen } from '../components/InlineLexeme';
import { Zh } from '../components/Zh';

/** Entries named in a text, found only by exact match of whole Chinese runs. */
function namedEntries(c: Content, text: string): Entry[] {
  const out: Entry[] = [];
  for (const run of text.match(/[\u3400-\u9fff]+/g) ?? []) {
    const e = c.byGlyph.get(run);
    if (e && !out.includes(e)) out.push(e);
  }
  return out;
}

function Item({ item, showLinks = true }: { item: Trilingual; showLinks?: boolean }) {
  const c = useContent();
  const { pick, locale } = useLocale();
  const linked = showLinks ? namedEntries(c, item['zh-CN']) : [];
  return (
    <li className="lesson-item">
      <p lang={locale}>{pick(item)}</p>
      {linked.length > 0 && (
        <LexemeList items={linked} />
      )}
    </li>
  );
}

/**
 * The introductory course from tones.json, in file order, opening with 妈 麻 马 骂 吗.
 * No microphone, no pitch scoring. Audio buttons appear only once clips exist.
 */
export function Pronunciation() {
  const c = useContent();
  const { t, pick, locale, readingHelp } = useLocale();
  const { tones } = c;
  return (
    <div className="page pron">
      <h1>{t('pron')}</h1>

      <section aria-labelledby="minimal">
        <h2 id="minimal">{t('minimalSet')}</h2>
        <SpeedControl />
        <ol className="minimal">
          {tones.minimalSet.map((m) => (
            <li key={m.text['zh-CN']}>
              <Reading zh={m.text['zh-CN']} guide={m.guide} tones={m.tone} size="lg" />
              <AudioButton refId={`tone-${m.text['zh-CN']}`} label={m.text['zh-CN']} />
              {locale !== 'zh-CN' && <span lang={locale}>{pick(m.text)}</span>}
            </li>
          ))}
        </ol>
        <p className="muted small">{t('pitchNote')}</p>
      </section>

      <section aria-labelledby="orient">
        <h2 id="orient">{t('orientation')}</h2>
        <ul className="lesson-list">
          {tones.orientation.map((x, i) => (
            <Item key={i} item={x} />
          ))}
        </ul>
      </section>

      <section aria-labelledby="tshapes">
        <h2 id="tshapes">{t('toneShapes')}</h2>
        <ul className="lesson-list">
          {tones.tones.map((x, i) => {
            const n = /^(\d)\./.exec(x['pt-BR'])?.[1];
            const pts = n !== undefined ? tones.pitchLevels[n] : undefined;
            return (
              <li key={i} className="lesson-item lesson-tone">
                {pts && (
                  <span className="tone-big">
                    <ContourSvg points={pts} />
                  </span>
                )}
                <p lang={locale}>{pick(x)}</p>
              </li>
            );
          })}
        </ul>
      </section>

      {(
        [
          ['pairs', 'tonePairs'],
          ['connected', 'connected'],
          ['practice', 'practice'],
          ['sounds', 'sounds'],
        ] as const
      ).map(([key, label]) => (
        <section key={key} aria-labelledby={`sec-${key}`}>
          <h2 id={`sec-${key}`}>{t(label)}</h2>
          <ul className="lesson-list">
            {tones[key].map((x, i) => (
              <Item key={i} item={x} />
            ))}
          </ul>
        </section>
      ))}

      <section aria-labelledby="calib">
        <h2 id="calib">{t('calibration')}</h2>
        <Zh as="p" className="hanzi-md">
          {c.reference['zh-CN']}
        </Zh>
        {readingHelp !== 'none' && (
          <p className="reading-guide" lang={readingHelp}>
            {c.reference[readingHelp]}
          </p>
        )}
        <p>
          <Link to="/song">{t('song')} →</Link>
        </p>
      </section>

      <section aria-labelledby="syl">
        <details>
          <summary>
            <h2 id="syl" className="inline-h2">
              {t('syllableList')} ({c.syllables.length})
            </h2>
          </summary>
          <SyllableList />
        </details>
      </section>
      <p className="notice">{t('noAudio')}</p>
    </div>
  );
}

/** Every syllable with its examples. The reading heads the line, so the examples show only their characters. */
function SyllableList() {
  const c = useContent();
  const { readingHelp } = useLocale();
  const { box, open, gone, toggle } = useOneOpen();
  return (
    <ul ref={(el) => void (box.current = el)} className="syllable-list">
      {c.syllables.map((s, i) => (
        <li key={i}>
          {readingHelp !== 'none' && (
            <span className="syllable-guide" lang={readingHelp}>
              {s.guide[readingHelp]}
            </span>
          )}
          <span className="syllable-examples">
            {/* A few syllables name the same example twice. */}
            {[...new Set(s.examples)].map((id) => {
              // Examples may name a lesson entry or a radical index key (R…).
              const e = c.entries.get(id) ?? c.radicals.get(id);
              return e ? <InlineLexeme key={id} item={e} hideGuide open={open === id} instant={gone === id} onToggle={(b) => toggle(e, b)} /> : null;
            })}
          </span>
        </li>
      ))}
    </ul>
  );
}
