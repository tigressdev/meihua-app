import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Presentation } from 'lucide-react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { Need } from '../content/Need';
import { componentsOf, glyphsOf, isAutoHidden, isHeard, kindOf, notesFor, occurrencesOf, pathsThrough, variantFor } from '../content/store';
import type { Entry } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { Reading } from '../components/Reading';
import { WhereItAppears } from '../components/Connections';
import { CategoryBadge } from '../components/EntryLink';
import { EntryContext } from '../components/EntryContext';
import { GlyphList } from '../components/GlyphList';
import { LexemeList } from '../components/InlineLexeme';
import { ReturnBar } from '../components/ReturnBar';
import { Zh } from '../components/Zh';
import { isShortThirdPair, ToneContour } from '../components/ToneContour';
import { ShowCard } from '../components/ShowCard';
import { AudioButton } from '../audio/AudioButton';
import { ListenButton } from '../audio/ListenButton';
import { SpeedControl } from '../audio/SpeedControl';
import { Icon } from '../components/Icon';
import { usePhone } from '../state/usePhone';
import { ItemMenu, PocketMenuItem, SaveButton } from '../pocket/SaveButton';
import { noteRecent } from '../pocket/saved';
import { canShow, savedIdOf } from '../pocket/items';
import { contextOf, recordExposure } from '../learning/persistence/record';
import { EntryRecord } from '../practice/EntryRecord';
import { PracticeLink } from '../practice/PracticeLink';

export const LAST_ENTRY = 'meihua.lastEntry';

export function EntryPage() {
  const { id = '' } = useParams();
  const c = useContent();
  const { t } = useLocale();
  const [params] = useSearchParams();
  const entry = c.entries.get(id);
  useEffect(() => {
    try {
      if (entry) localStorage.setItem(LAST_ENTRY, entry.id);
    } catch {
      /* private session: nothing to remember */
    }
    if (entry && !isAutoHidden(entry)) {
      void noteRecent(savedIdOf(c, entry));
      void recordExposure(entry.id, 'opened', contextOf(params.get('ret')));
    }
    // Only a new entry counts, not content that arrives later for the same one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry]);
  if (!entry) return <NotFound />;
  return (
    <article className="page entry" aria-labelledby="entry-title">
      <ReturnBar />
      <Need domains={['KNOWLEDGE']} loading={null} failed={null}>
        <RouteStepper entryId={entry.id} />
      </Need>
      <EntryHeader entry={entry} />
      <EntryContext id={entry.id} />
      {/* Reading, translation and audio never wait for the graph; only the relations below do. */}
      <Need domains={['KNOWLEDGE']} inline>
        {kindOf(entry.id) === 'character' ? <CharacterDetail entry={entry} /> : <WordDetail entry={entry} />}
        <EditorialNotes zh={entry.text['zh-CN']} />
        <PathsList entryId={entry.id} />
        {!isAutoHidden(entry) && <WhereItAppears entry={entry} />}
      </Need>
      <EntryRecord id={entry.id} />
      <p className="muted small">{t(entry.topic)}</p>
    </article>
  );
}

function NotFound() {
  const { t } = useLocale();
  return (
    <div className="page">
      <ReturnBar />
      <p role="alert">{t('notFound')}</p>
      <Link to="/">{t('home')}</Link>
    </div>
  );
}

function EntryHeader({ entry }: { entry: Entry }) {
  const { pick, locale, t } = useLocale();
  const { thirdToneNote } = useContent();
  const phone = usePhone();
  const kind = kindOf(entry.id);
  return (
    <header className="entry-head">
      <h1 id="entry-title" className={`entry-title entry-title-${kind}`}>
        <Reading zh={entry.text['zh-CN']} guide={entry.guide} tones={entry.tone} size="xl" />
      </h1>
      <div className="entry-meta">
        {!phone && <AudioButton refId={entry.id} label={entry.text['zh-CN']} showMissing withSpeed />}
        {locale !== 'zh-CN' && (
          <p className="gloss" lang={locale}>
            {pick(entry.text)}
          </p>
        )}
        <CategoryBadge entry={entry} />
        {isHeard(entry) && <p className="muted small">{t('travelStaff')}</p>}
        {phone && <PhoneActions entry={entry} />}
        <EntryActions entry={entry} />
        {isShortThirdPair(entry.tone) && kind === 'word' && (
          <details className="connected">
            <summary>{t('tone')}</summary>
            <p lang={locale}>{pick(thirdToneNote)}</p>
            <ToneContour tones={entry.tone} mode="connected" />
          </details>
        )}
        {'personalExample' in entry && entry.personalExample && <p className="notice">{t('personal')}</p>}
      </div>
    </header>
  );
}

/** The two things done most, in the shape they have in the travel scenes. */
function PhoneActions({ entry }: { entry: Entry }) {
  const { t } = useLocale();
  const [showing, setShowing] = useState(false);
  const zh = entry.text['zh-CN'];
  return (
    <>
      <div className="acts acts-entry">
        <ListenButton refId={entry.id} label={zh} wide />
        {canShow(entry) && (
          <button type="button" className="act" onClick={() => setShowing(true)}>
            <Icon of="expand" size={19} />
            {t('showShort')}
            <span className="sr-only">: {zh}</span>
          </button>
        )}
      </div>
      <SpeedControl />
      {showing && <ShowCard cards={[entry]} start={entry.id} onClose={() => setShowing(false)} />}
    </>
  );
}

/** Save is always at hand; showing and the pocket wait behind "…". */
function EntryActions({ entry }: { entry: Entry }) {
  const c = useContent();
  const { t } = useLocale();
  const phone = usePhone();
  const [showing, setShowing] = useState(false);
  // Staff answers and personal samples are not the reader's own phrases: nothing to save or show.
  if (isAutoHidden(entry)) return null;
  const zh = entry.text['zh-CN'];
  const id = savedIdOf(c, entry);
  return (
    <div className="entry-actions">
      <SaveButton id={id} label={zh} text />
      {canShow(entry) && (
        <ItemMenu label={zh}>
          {(close) => (
            <>
              {!phone && (
                <button type="button" onClick={() => (close(), setShowing(true))}>
                  <Presentation size={20} strokeWidth={1.7} aria-hidden="true" /> {t('show')}
                </button>
              )}
              <PocketMenuItem id={id} done={close} />
            </>
          )}
        </ItemMenu>
      )}
      <PracticeLink mode="entry" id={entry.id} />
      {showing && <ShowCard cards={[entry]} start={entry.id} onClose={() => setShowing(false)} />}
    </div>
  );
}

function CharacterDetail({ entry }: { entry: Entry }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const glyph = entry.text['zh-CN'];
  const radical = 'radical' in entry ? c.radicals.get(entry.radical) : undefined;
  const parts = componentsOf(c, glyph);
  const asPartIn = c.graph.components[glyph] ?? [];
  const occ = occurrencesOf(c, glyph, entry.id);
  const variant = variantFor(c, glyph);
  return (
    <>
      <dl className="facts">
        {'strokes' in entry && (
          <div>
            <dt>{t('writing')}</dt>
            <dd>
              {entry.strokes} {t('strokes')}
            </dd>
          </div>
        )}
        {radical && (
          <div>
            <dt>{t('indexRadical')}</dt>
            <dd>
              <Link to={`/radical/${radical.id}`}>
                <Zh className="hanzi-sm">{radical.text['zh-CN']}</Zh> <span className="muted">{radical.id}</span>
              </Link>
              {locale !== 'zh-CN' && <span lang={locale}> · {pick(radical.text)}</span>}
              {radical.forms.length > 0 && (
                <span className="muted">
                  {' '}
                  · {t('variants')}: <Zh>{radical.forms.join(' ')}</Zh>
                </span>
              )}
            </dd>
          </div>
        )}
      </dl>
      {c.nav.flags.writingEnabled && (
        <Need domains={['WRITING']} loading={null} failed={null}>
          <WritingLink glyph={glyph} />
        </Need>
      )}
      {'contextCheck' in entry && entry.contextCheck && <p className="notice">{t('contextCheck')}</p>}

      {parts.length > 0 && (
        <section aria-labelledby="parts">
          <h2 id="parts">{t('visibleParts')}</h2>
          <GlyphList glyphs={parts} />
        </section>
      )}
      {asPartIn.length > 0 && (
        <section aria-labelledby="partof">
          <h2 id="partof">{t('components')}</h2>
          <GlyphList glyphs={asPartIn} />
        </section>
      )}
      {variant && <VariantNote simple={variant.simple} traditional={variant.traditional} />}
      <Occurrences list={occ} />
    </>
  );
}

/** Stroke data is only requested while writing practice is switched on (navigation.json). */
function WritingLink({ glyph }: { glyph: string }) {
  const c = useContent();
  const { t } = useLocale();
  if (!c.strokes.has(glyph)) return null;
  return (
    <p>
      <Link className="btn" to={`/writing/${encodeURIComponent(glyph)}`}>
        {t('writing')} →
      </Link>
    </p>
  );
}

function WordDetail({ entry }: { entry: Entry }) {
  const c = useContent();
  const { t } = useLocale();
  const glyphs = glyphsOf(entry);
  const variant = variantFor(c, entry.text['zh-CN']);
  const containing = occurrencesOf(c, entry.text['zh-CN'], entry.id);
  return (
    <>
      {glyphs.length > 1 && (
        <section aria-labelledby="glyphs">
          <h2 id="glyphs">{t('glyphs')}</h2>
          <GlyphList glyphs={glyphs} />
        </section>
      )}
      {variant && <VariantNote simple={variant.simple} traditional={variant.traditional} />}
      <Occurrences list={containing} />
    </>
  );
}

function VariantNote({ simple, traditional }: { simple: string; traditional: string }) {
  const { t } = useLocale();
  return (
    <aside className="variant" aria-label={t('traditional')}>
      <p className="eyebrow">{t('traditional')}</p>
      <p>
        <Zh className="hanzi-md">{simple}</Zh> <span aria-hidden="true">·</span> <Zh className="hanzi-md variant-trad">{traditional}</Zh>
      </p>
      <p className="muted small">
        {t('simplified')}: <Zh>{simple}</Zh> · {t('original')}: <Zh>{traditional}</Zh>
      </p>
    </aside>
  );
}

export function Occurrences({ list, title }: { list: Entry[]; title?: string }) {
  const { t } = useLocale();
  if (!list.length) return null;
  return (
    <section aria-labelledby="occ">
      <h2 id="occ">{title ?? t('related')}</h2>
      <p className="muted small">{t('spellingNote')}</p>
      <LexemeList items={list.slice(0, 24)} study />
    </section>
  );
}

function EditorialNotes({ zh }: { zh: string }) {
  const c = useContent();
  const { pick, t, locale } = useLocale();
  const notes = notesFor(c, zh);
  if (!notes.length) return null;
  return (
    <aside className="editorial" aria-label={t('editorial')}>
      <p className="eyebrow">{t('editorial')}</p>
      {notes.map((n, i) => (
        <p key={i} lang={locale}>
          {pick(n.body)}
        </p>
      ))}
    </aside>
  );
}

function PathsList({ entryId }: { entryId: string }) {
  const c = useContent();
  const { t } = useLocale();
  const [params] = useSearchParams();
  const through = pathsThrough(c, entryId).filter((p) => String(p.path) !== params.get('path'));
  if (!through.length) return null;
  return (
    <section aria-labelledby="paths">
      <h2 id="paths">{t('routes')}</h2>
      <ul className="path-list">
        {through.map(({ path, step }) => {
          const q = new URLSearchParams(params);
          q.set('path', String(path));
          q.set('step', String(step));
          return (
            <li key={path}>
              <Link to={`/e/${entryId}?${q}`}>
                <Zh>{c.graph.paths[path]!.map((id) => c.entries.get(id)?.text['zh-CN']).join(' → ')}</Zh>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Previous / next along graph.paths while keeping the return token. */
function RouteStepper({ entryId }: { entryId: string }) {
  const c = useContent();
  const { t } = useLocale();
  const [params] = useSearchParams();
  const pathIdx = Number(params.get('path'));
  const path = Number.isInteger(pathIdx) && params.has('path') ? c.graph.paths[pathIdx] : undefined;
  if (!path) return null;
  const step = path.indexOf(entryId);
  if (step < 0) return <Navigate to={`/e/${entryId}`} replace />;
  const link = (i: number) => {
    const q = new URLSearchParams(params);
    q.set('step', String(i));
    return `/e/${path[i]}?${q}`;
  };
  const prev = step > 0 ? c.entries.get(path[step - 1]!) : undefined;
  const next = step < path.length - 1 ? c.entries.get(path[step + 1]!) : undefined;
  return (
    <nav className="stepper" aria-label={t('route')}>
      <ol className="stepper-trail">
        {path.map((id, i) => (
          <li key={id} aria-current={i === step ? 'step' : undefined}>
            {i === step ? <Zh>{c.entries.get(id)?.text['zh-CN']}</Zh> : <Link to={link(i)}><Zh>{c.entries.get(id)?.text['zh-CN']}</Zh></Link>}
          </li>
        ))}
      </ol>
      <p className="stepper-count">
        {t('step')} {step + 1} {t('of')} {path.length}
      </p>
      <div className="stepper-buttons">
        {prev && (
          <Link className="btn" to={link(step - 1)} rel="prev">
            <ArrowLeft size={24} strokeWidth={1.7} aria-hidden="true" />
            <span>{t('previous')}</span> <Zh>{prev.text['zh-CN']}</Zh>
          </Link>
        )}
        {next && (
          <Link className="btn btn-primary" to={link(step + 1)} rel="next">
            <span>{t('next')}</span> <Zh>{next.text['zh-CN']}</Zh>
            <ArrowRight size={24} strokeWidth={1.7} aria-hidden="true" />
          </Link>
        )}
      </div>
    </nav>
  );
}
