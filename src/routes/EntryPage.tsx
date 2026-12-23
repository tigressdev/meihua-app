import { useEffect } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { componentsOf, glyphsOf, kindOf, notesFor, occurrencesOf, pathsThrough, variantFor } from '../content/store';
import type { Entry } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { Reading } from '../components/Reading';
import { CategoryBadge, EntryLink, useCarry } from '../components/EntryLink';
import { ReturnBar } from '../components/ReturnBar';
import { Zh } from '../components/Zh';
import { isShortThirdPair, ToneContour } from '../components/ToneContour';
import { AudioButton } from '../audio/AudioButton';

export const LAST_ENTRY = 'meihua.lastEntry';

export function EntryPage() {
  const { id = '' } = useParams();
  const c = useContent();
  const { t } = useLocale();
  const entry = c.entries.get(id);
  useEffect(() => {
    if (entry) localStorage.setItem(LAST_ENTRY, entry.id);
  }, [entry]);
  if (!entry) return <NotFound />;
  return (
    <article className="page entry" aria-labelledby="entry-title">
      <ReturnBar />
      <RouteStepper entryId={entry.id} />
      <EntryHeader entry={entry} />
      {kindOf(entry.id) === 'character' ? <CharacterDetail entry={entry} /> : <WordDetail entry={entry} />}
      <EditorialNotes zh={entry.text['zh-CN']} />
      <PathsList entryId={entry.id} />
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
  const { tones } = useContent();
  const kind = kindOf(entry.id);
  return (
    <header className="entry-head">
      <h1 id="entry-title" className={`entry-title entry-title-${kind}`}>
        <Reading zh={entry.text['zh-CN']} guide={entry.guide} tones={entry.tone} size="xl" />
      </h1>
      <div className="entry-meta">
        <AudioButton refId={entry.id} label={entry.text['zh-CN']} showMissing withSpeed />
        {locale !== 'zh-CN' && (
          <p className="gloss" lang={locale}>
            {pick(entry.text)}
          </p>
        )}
        <CategoryBadge entry={entry} />
        {isShortThirdPair(entry.tone) && kind === 'word' && (
          <details className="connected">
            <summary>{t('tone')}</summary>
            <p lang={locale}>{pick(tones.connected[0]!)}</p>
            <ToneContour tones={entry.tone} mode="connected" />
          </details>
        )}
        {'personalExample' in entry && entry.personalExample && <p className="notice">{t('personal')}</p>}
      </div>
    </header>
  );
}

function CharacterDetail({ entry }: { entry: Entry }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const carry = useCarry();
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
      {c.nav.flags.writingEnabled && c.strokes.has(glyph) && (
        <p>
          <Link className="btn" to={`/writing/${encodeURIComponent(glyph)}`}>
            {t('writing')} →
          </Link>
        </p>
      )}
      {'contextCheck' in entry && entry.contextCheck && <p className="notice">{t('contextCheck')}</p>}

      {parts.length > 0 && (
        <section aria-labelledby="parts">
          <h2 id="parts">{t('visibleParts')}</h2>
          <ul className="chips">
            {parts.map((p) => (
              <li key={p}>
                <GlyphLink glyph={p} to={carry(`/g/${encodeURIComponent(p)}`)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {asPartIn.length > 0 && (
        <section aria-labelledby="partof">
          <h2 id="partof">{t('components')}</h2>
          <ul className="chips">
            {asPartIn.map((p) => (
              <li key={p}>
                <GlyphLink glyph={p} to={carry(`/g/${encodeURIComponent(p)}`)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {variant && <VariantNote simple={variant.simple} traditional={variant.traditional} />}
      <Occurrences list={occ} />
    </>
  );
}

function WordDetail({ entry }: { entry: Entry }) {
  const c = useContent();
  const { t } = useLocale();
  const carry = useCarry();
  const glyphs = glyphsOf(entry);
  const variant = variantFor(c, entry.text['zh-CN']);
  const containing = occurrencesOf(c, entry.text['zh-CN'], entry.id);
  return (
    <>
      {glyphs.length > 1 && (
        <section aria-labelledby="glyphs">
          <h2 id="glyphs">{t('glyphs')}</h2>
          <ul className="chips chips-glyphs">
            {glyphs.map((g) => (
              <li key={g}>
                <GlyphLink glyph={g} to={carry(`/g/${encodeURIComponent(g)}`)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {variant && <VariantNote simple={variant.simple} traditional={variant.traditional} />}
      <Occurrences list={containing} />
    </>
  );
}

function GlyphLink({ glyph, to }: { glyph: string; to: string }) {
  const c = useContent();
  const { pick, locale } = useLocale();
  const e = c.byGlyph.get(glyph);
  return (
    <Link to={to} className="glyph-link">
      <Zh className="glyph-link-zh">{glyph}</Zh>
      {e && locale !== 'zh-CN' && (
        <span className="entry-link-gloss" lang={locale}>
          {pick(e.text)}
        </span>
      )}
    </Link>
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
  const shown = list.slice(0, 24);
  return (
    <section aria-labelledby="occ">
      <h2 id="occ">{title ?? t('related')}</h2>
      <p className="muted small">{t('spellingNote')}</p>
      <ul className="chips">
        {shown.map((e) => (
          <li key={e.id}>
            <EntryLink entry={e} />
          </li>
        ))}
      </ul>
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
