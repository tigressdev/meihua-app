import { X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { AudioButton } from './AudioButton';
import { DRAFT_LANGS, type AlignedRow, type TranslationLang } from './alignment';
import type { TimedRow } from './karaoke';

export type Reading = 'pinyin' | 'customPt';
export type Tr = TranslationLang | 'off';
export interface View {
  reading: Reading;
  tr: Tr;
}
const KEY = 'meihua.song.view.v1';

export function loadView(): View {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { reading?: string; tr?: string };
    return {
      // Her own phonetics until a layer is chosen; a choice that was saved is kept.
      reading: v.reading === 'pinyin' ? 'pinyin' : 'customPt',
      tr: (['en', 'pt-BR', 'ru', 'off'] as const).find((x) => x === v.tr) ?? 'en',
    };
  } catch {
    return { reading: 'customPt', tr: 'en' };
  }
}

/** Discreet selectors for the reading layer and the translation language, remembered locally. */
export function LayerControls({ view, setView }: { view: View; setView: (v: View) => void }) {
  const { t } = useLocale();
  // Written only when somebody chooses: opening the page is not a choice.
  const choose = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(KEY, JSON.stringify(v));
    } catch {
      /* keep in memory */
    }
  };
  const LANGS: { v: Tr; label: string }[] = [
    { v: 'en', label: 'English' },
    { v: 'pt-BR', label: `Português (${t('draft')})` },
    { v: 'ru', label: `Русский (${t('draft')})` },
    { v: 'off', label: t('hideTranslation') },
  ];
  return (
    <div className="aligned-controls">
      <label>
        <span className="sr-only">{t('readingLayer')}</span>
        <select value={view.reading} onChange={(e) => choose({ ...view, reading: e.target.value as Reading })}>
          <option value="pinyin">Pinyin</option>
          <option value="customPt">{t('customPhonetic')}</option>
        </select>
      </label>
      <label>
        <span className="sr-only">{t('translationLayer')}</span>
        <select value={view.tr} onChange={(e) => choose({ ...view, tr: e.target.value as Tr })}>
          {LANGS.map((l) => (
            <option key={l.v} value={l.v}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

/**
 * The sung line with its layers. Two separate states: the token the clock is on (activeToken) and the
 * token the reader picked (picked). Picking never pauses or moves the music; "Ir para este trecho" does,
 * on request.
 */
export function AlignedLine({
  row,
  timed,
  word,
  activeToken,
  now,
  entries,
  onSeek,
  view,
}: {
  row: AlignedRow;
  timed: TimedRow;
  word: number;
  activeToken: number;
  now: number;
  entries: Record<string, string>;
  onSeek: (ms: number) => void;
  view: View;
}) {
  const { t } = useLocale();
  const c = useContent();
  const [picked, setPicked] = useState<number | null>(null);

  const verse = row.verse;
  const chars = [...verse.hanziTraditional];
  // Character index → timed word index (the timing file has one character per word).
  const wordOf: number[] = [];
  let k = 0;
  chars.forEach((ch) => wordOf.push(/[\s\p{P}\p{S}]/u.test(ch) ? -1 : k++));
  const cls = (ci: number) => {
    const wi = wordOf[ci]!;
    if (wi < 0) return 'kw';
    const w = timed.words[wi];
    if (wi === word) return 'kw kw-now';
    return w && w.endMs <= now && now >= timed.startMs ? 'kw kw-sung' : 'kw';
  };
  const tr = view.tr;
  const sel = picked !== null ? row.tokens[picked] : null;
  const entryId = sel ? entries[sel.token.tokenId] : undefined;
  const entry = entryId ? c.entries.get(entryId) : undefined;

  return (
    <div className="aligned">
      <p className="karaoke-row karaoke-big aligned-hanzi" lang="zh-Hant">
        {row.tokens.map((x, ti) => {
          const [a, b] = x.token.charRange;
          const perChar = view.reading === 'pinyin' ? x.pinyinPerChar : null;
          const classes = `tok ${ti === activeToken ? 'tok-now' : ''} ${ti === picked ? 'tok-picked' : ''}`;
          return (
            <button
              key={x.token.tokenId}
              type="button"
              className={classes}
              aria-pressed={ti === picked}
              aria-label={x.token.hanzi}
              onClick={() => setPicked((p) => (p === ti ? null : ti))}
            >
              <span className="tok-chars">
                {chars.slice(a, b).map((ch, j) =>
                  perChar ? (
                    <ruby key={j} className={cls(a + j)}>
                      {ch}
                      <rt lang="zh-Latn-pinyin">{perChar[j]}</rt>
                    </ruby>
                  ) : (
                    <span key={j} className={cls(a + j)}>
                      {ch}
                    </span>
                  ),
                )}
              </span>
              {!perChar && (
                <span className="tok-reading" lang={view.reading === 'pinyin' ? 'zh-Latn-pinyin' : 'pt-BR'}>
                  {view.reading === 'pinyin' ? x.token.phonetics.pinyin : x.token.phonetics.customPt}
                </span>
              )}
            </button>
          );
        })}
      </p>

      {tr !== 'off' && (
        <div className="aligned-tr">
          <p className="aligned-line-tr" lang={tr}>
            {verse.translations[tr] ?? <span className="muted">{t('translationPending')}</span>}
            {DRAFT_LANGS.includes(tr) && verse.translations[tr] && <span className="draft-tag"> · {t('draft')}</span>}
          </p>
          {/* Glosses are per token, not substrings of the poetic line: they are listed, never searched for. */}
          <ul className="gloss-list" aria-label={t('glosses')}>
            {row.tokens.map((x, ti) => {
              const g = x.token.semantic?.[tr];
              if (!g) return null;
              return (
                <li key={x.token.tokenId}>
                  <button
                    type="button"
                    className={`gloss ${ti === activeToken ? 'gloss-now' : ''} ${ti === picked ? 'gloss-picked' : ''}`}
                    aria-pressed={ti === picked}
                    onClick={() => setPicked((p) => (p === ti ? null : ti))}
                  >
                    <span lang="zh-Hant">{x.token.hanzi}</span> <span lang={tr}>{g}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {sel && (
        <aside className="token-card" aria-label={sel.token.hanzi}>
          <button type="button" className="icon-btn token-close" onClick={() => setPicked(null)}>
            <X size={20} strokeWidth={1.7} aria-hidden="true" />
            <span className="sr-only">{t('close')}</span>
          </button>
          <p className="token-zh" lang="zh-Hant">
            {sel.token.hanzi}
          </p>
          <p className="token-read">
            <span lang="zh-Latn-pinyin">{sel.token.phonetics.pinyin}</span> · <span lang="pt-BR">{sel.token.phonetics.customPt}</span>
          </p>
          <dl className="token-gloss">
            {(['en', 'pt-BR', 'ru'] as const).map((l) =>
              sel.token.semantic?.[l] ? (
                <div key={l}>
                  <dt>{l === 'en' ? 'EN' : l === 'pt-BR' ? 'PT' : 'RU'}</dt>
                  <dd lang={l}>
                    {sel.token.semantic[l]}
                    {DRAFT_LANGS.includes(l) && <span className="draft-tag"> · {t('draft')}</span>}
                  </dd>
                </div>
              ) : null,
            )}
          </dl>
          <div className="token-actions">
            {entry && (
              <>
                <Link className="btn btn-small" to={`/e/${entry.id}?ret=song:${verse.verseId}`}>
                  {t('dictionary')}: <span lang="zh-CN">{entry.text['zh-CN']}</span>
                </Link>
                <AudioButton refId={entry.id} label={entry.text['zh-CN']} showMissing />
              </>
            )}
            <button type="button" className="btn btn-small" onClick={() => onSeek(sel.startMs)}>
              {t('goToPassage')}
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
