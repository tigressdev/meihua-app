import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { isAutoHidden, type Content } from '../content/store';
import type { Entry, Trilingual } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { Reading } from '../components/Reading';
import { Zh } from '../components/Zh';
import { AudioButton } from '../audio/AudioButton';
import { Glossary, TopicCover, Visual } from './Context';
import relationsJson from './relations.json';
import mediaJson from './media.json';
import coversJson from './covers.json';
import glossJson from './gloss.json';

/* ---------- Relations: [origin, relation, target] triples joined to the existing graph by ID ---------- */

type Triple = [string, string, string];
const RELATIONS = relationsJson as Triple[];
const OUT = new Map<string, Triple[]>();
for (const r of RELATIONS) OUT.set(r[0], [...(OUT.get(r[0]) ?? []), r]);

/** Targets of one relation from one node, in file order. */
export function related(from: string, rel: string): string[] {
  return (OUT.get(from) ?? []).filter((r) => r[1] === rel).map((r) => r[2]);
}

const GLOSS = glossJson as Record<string, Trilingual>;
const COVERS = coversJson as Record<string, string>;
const MEDIA_IDS = new Set(mediaJson.map((m) => m.id));

export type Locale3 = 'pt-BR' | 'en' | 'zh-CN';

/* ---------- Art and documentary images ---------- */

/** Public URL of an approved journey artwork, or '' while it is still a placeholder. */
export function artUrl(c: Content, artId: string | undefined): string {
  if (!artId || !c.artApproved.has(artId)) return '';
  const item = c.art.get(artId);
  return item ? `${import.meta.env.BASE_URL}${item.path.replace(/^public\//, '')}` : '';
}

/** The local artwork of a stop, used as the immediate fallback for that city's photographs. */
export function cityArt(c: Content, cityId: string | undefined): string {
  return cityId ? artUrl(c, c.journey.find((s) => s.city === cityId)?.art) : '';
}

export function topicArt(c: Content, topic: string): string {
  return artUrl(c, COVERS[topic]);
}

type Credit = { id: string; local: boolean; localSrc: string };
let creditsPromise: Promise<Map<string, Credit>> | null = null;

/** public/culture/credits.json (scripts/culture-credits.mjs): which documentary images are saved locally. */
export function useLocalMedia(): Map<string, Credit> | null {
  const [map, setMap] = useState<Map<string, Credit> | null>(null);
  useEffect(() => {
    creditsPromise ??= fetch(`${import.meta.env.BASE_URL}culture/credits.json`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list: Credit[]) => new Map(list.map((x) => [x.id, x])))
      .catch(() => new Map());
    let live = true;
    creditsPromise.then((m) => live && setMap(m));
    return () => {
      live = false;
    };
  }, []);
  return map;
}

/** One documentary image, or a two-record gallery. Each falls back to local art marked as illustration. */
export function MediaVisuals({ ids, fallback }: { ids: string[]; fallback: string }) {
  const { locale } = useLocale();
  const list = ids.filter((id) => MEDIA_IDS.has(id));
  if (!list.length) return null;
  const pics = list.map((id) => <Visual key={id} id={id} locale={locale as Locale3} fallback={fallback} />);
  return list.length > 1 ? <div className="mh-gallery">{pics}</div> : pics[0]!;
}

/** Culture card cover: the article's own photo or artwork when saved locally, else the topic's journey art. */
export function CultureCover({ topic, mediaIds }: { topic: string; mediaIds: string[] }) {
  const c = useContent();
  const local = useLocalMedia();
  const own = mediaIds.map((id) => local?.get(id)).find((x) => x?.local);
  const src = own ? `${import.meta.env.BASE_URL}${own.localSrc.replace(/^\//, '')}` : topicArt(c, topic);
  return <TopicCover topic={topic as Parameters<typeof TopicCover>[0]['topic']} src={src} />;
}

/* ---------- Glossary that expands in place ---------- */

export type GlossContext =
  | { kind: 'highlight'; cityId: string; highlightId: string }
  | { kind: 'article'; articleId: string }
  | { kind: 'city'; cityId: string }
  | { kind: 'topic'; key: string }
  | { kind: 'routes' };

const SAVED = 'meihua.gloss.return';

function findHighlight(c: Content, id: string) {
  for (const [cityId, ext] of c.cityExt) {
    const h = ext.highlights.find((x) => x.id === id);
    if (h) return { cityId, h };
  }
  return null;
}

/**
 * Wraps the kit's Glossary for Culture, Journey and Connections. IDs are merged in order without
 * duplicates; personal and never-auto-show entries stay out. Only "Abrir ficha completa" navigates.
 */
export function ContextGlossary({
  ids,
  context,
  ret,
  visibleMedia = [],
  label,
}: {
  ids: string[];
  context: GlossContext;
  ret: string;
  visibleMedia?: string[];
  label?: string;
}) {
  const c = useContent();
  const { locale } = useLocale();
  const { pathname, search } = useLocation();
  const box = useRef<HTMLDivElement>(null);
  const key = `${pathname}${search}|${ret}|${JSON.stringify(context)}`;
  const [initial] = useState(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem(SAVED) ?? 'null') as { key: string; open: string; top: number } | null;
      return s && s.key === key ? s : null;
    } catch {
      return null;
    }
  });
  const entries = useMemo(
    () =>
      [...new Set(ids)]
        .map((id) => c.entries.get(id))
        .filter((e): e is Entry => !!e && !isAutoHidden(e)),
    [c, ids],
  );

  useLayoutEffect(() => {
    if (!initial) return;
    sessionStorage.removeItem(SAVED);
    // After the route's own scroll-to-top has run, put the open term back at the same height on screen.
    // Repeat once late images have settled, so lazy pictures above it cannot push it away.
    const place = () => {
      const btn = box.current?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]');
      if (!btn) return;
      window.scrollBy(0, btn.getBoundingClientRect().top - initial.top);
      btn.focus({ preventScroll: true });
    };
    const id = requestAnimationFrame(() => requestAnimationFrame(place));
    const late = window.setTimeout(place, 350);
    return () => {
      cancelAnimationFrame(id);
      window.clearTimeout(late);
    };
  }, [initial]);

  if (!entries.length) return null;
  const onClickCapture = (ev: React.MouseEvent) => {
    const a = (ev.target as HTMLElement).closest('a');
    const region = a?.closest('[role="region"]');
    // Only the kit's own "Abrir ficha completa" link sits directly in the region.
    if (!a || !region || a.parentElement !== region) return;
    const open = region.querySelector('[data-entry]')?.getAttribute('data-entry');
    const top = region.parentElement?.querySelector('button')?.getBoundingClientRect().top ?? 0;
    if (open) sessionStorage.setItem(SAVED, JSON.stringify({ key, open, top }));
  };
  return (
    <div ref={box} onClickCapture={onClickCapture} aria-label={label} role={label ? 'group' : undefined}>
      <Glossary
        locale={locale as Locale3}
        initialOpen={initial?.open ?? null}
        items={entries.map((e) => ({
          id: e.id,
          label: <GlossLabel entry={e} />,
          render: () => <GlossPanel entry={e} context={context} visibleMedia={visibleMedia} />,
          to: `/e/${e.id}?ret=${ret}`,
        }))}
      />
    </div>
  );
}

function GlossLabel({ entry }: { entry: Entry }) {
  const { pick, locale, readingHelp } = useLocale();
  return (
    <>
      <Zh className="entry-link-zh">{entry.text['zh-CN']}</Zh>
      {readingHelp !== 'none' && (
        <span className="entry-link-guide" lang={readingHelp}>
          {entry.guide[readingHelp]}
        </span>
      )}
      {locale !== 'zh-CN' && (
        <span className="entry-link-gloss" lang={locale}>
          {pick(entry.text)}
        </span>
      )}
    </>
  );
}

function MiniEntry({ entry }: { entry: Entry }) {
  const { pick, locale, readingHelp } = useLocale();
  return (
    <li className="mh-mini">
      <Zh className="entry-link-zh">{entry.text['zh-CN']}</Zh>
      {readingHelp !== 'none' && (
        <span className="entry-link-guide" lang={readingHelp}>
          {entry.guide[readingHelp]}
        </span>
      )}
      {locale !== 'zh-CN' && (
        <span className="entry-link-gloss" lang={locale}>
          {pick(entry.text)}
        </span>
      )}
      <AudioButton refId={entry.id} label={entry.text['zh-CN']} />
    </li>
  );
}

/** Reading, local audio, context text, image, characters and phrase for one entry in one context. */
function GlossPanel({ entry, context, visibleMedia }: { entry: Entry; context: GlossContext; visibleMedia: string[] }) {
  const c = useContent();
  const { t, pick, locale, readingHelp } = useLocale();
  const zh = entry.text['zh-CN'];
  const described = related(entry.id, 'describedBy')
    .map((id) => findHighlight(c, id))
    .filter((x) => !!x)[0];
  const mentionedHere =
    context.kind === 'highlight' && !described && related(entry.id, 'mentionedIn').includes(context.highlightId) ? findHighlight(c, context.highlightId) : null;
  const article = context.kind === 'article' ? c.articles.find((a) => a.id === context.articleId) : undefined;
  const isCity = c.cityIds.has(entry.id);
  const stop = isCity ? c.cityExt.get(entry.id) : undefined;
  const pictureFrom = described ? related(described.h.id, 'illustratedBy') : [];
  const pictures = pictureFrom.filter((id) => !visibleMedia.includes(id));
  const chars = related(entry.id, 'character');
  const signs = related(entry.id, 'sign')
    .map((id) => c.entries.get(id))
    .filter((e): e is Entry => !!e && !isAutoHidden(e));
  const phrases = related(entry.id, 'phrase')
    .map((id) => c.entries.get(id))
    .filter((e): e is Entry => !!e && !isAutoHidden(e));
  const gloss = GLOSS[entry.id];
  const cityName = (id: string) => c.entries.get(id)?.text['zh-CN'] ?? '';

  let ctx: ReactNode = null;
  if (described) {
    ctx = (
      <div className="mh-ctx">
        <p className="eyebrow">
          {t('glossPlace')} · <Zh>{cityName(described.cityId)}</Zh>
        </p>
        <p className="mh-ctx-title">
          <Zh>{described.h.title['zh-CN']}</Zh>
          {locale !== 'zh-CN' && <span lang={locale}> · {pick(described.h.title)}</span>}
        </p>
        <p lang={locale}>{pick(described.h.body)}</p>
        <p className="observe" lang={locale}>
          <strong>{t('cultureObserve')}:</strong> {pick(described.h.observe)}
        </p>
      </div>
    );
  } else if (mentionedHere) {
    ctx = (
      <div className="mh-ctx">
        <p className="eyebrow">{t('glossInPassage')}</p>
        <p className="mh-ctx-title">
          <Zh>{mentionedHere.h.title['zh-CN']}</Zh>
          {locale !== 'zh-CN' && <span lang={locale}> · {pick(mentionedHere.h.title)}</span>}
        </p>
        <p className="observe" lang={locale}>
          <strong>{t('cultureObserve')}:</strong> {pick(mentionedHere.h.observe)}
        </p>
      </div>
    );
  } else if (stop) {
    ctx = (
      <div className="mh-ctx">
        <p className="eyebrow">{t('glossStop')}</p>
        <p lang={locale}>{pick(stop.intro)}</p>
        <p>
          <Link to={`/journey/${entry.id}`}>
            {t('glossOpenStop')} <Zh>{zh}</Zh>
          </Link>
        </p>
      </div>
    );
  } else if (article) {
    ctx = (
      <div className="mh-ctx">
        <p className="eyebrow">{t('glossInArticle')}</p>
        <p className="mh-ctx-title" lang={locale}>
          {pick(article.title)}
        </p>
      </div>
    );
  }

  return (
    <div className="mh-panel" data-entry={entry.id}>
      <div className="mh-panel-head">
        <Reading zh={zh} guide={entry.guide} tones={entry.tone} size="lg" />
        <AudioButton refId={entry.id} label={zh} withSpeed showMissing />
      </div>
      {gloss && (
        <div className="mh-ctx">
          <p className="eyebrow">{t('glossHere')}</p>
          <p lang={locale}>{pick(gloss)}</p>
        </div>
      )}
      {ctx}
      {pictures.length > 0 && <MediaVisuals ids={pictures} fallback={cityArt(c, described?.cityId)} />}
      {!pictures.length && stop && cityArt(c, entry.id) && (
        <figure className="mh-photo">
          <img loading="lazy" src={cityArt(c, entry.id)} alt="" />
          <figcaption>{t('glossIllustration')}</figcaption>
        </figure>
      )}
      {chars.length > 0 && (
        <div className="mh-ctx">
          <p className="eyebrow">{t('glossChars')}</p>
          <ul className="mh-chars">
            {chars.map((g) => {
              const ch = c.characters.find((x) => x.text['zh-CN'] === g);
              return (
                <li key={g}>
                  <Link to={`/g/${encodeURIComponent(g)}`}>
                    <Zh className="hanzi-md">{g}</Zh>
                    {ch && readingHelp !== 'none' && (
                      <span className="entry-link-guide" lang={readingHelp}>
                        {ch.guide[readingHelp]}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {signs.length > 0 && (
        <div className="mh-ctx">
          <p className="eyebrow">{t('glossSigns')}</p>
          <ul className="mh-minis">
            {signs.map((e) => (
              <MiniEntry key={e.id} entry={e} />
            ))}
          </ul>
        </div>
      )}
      {phrases.map((p) => (
        <div key={p.id} className="mh-ctx">
          <p className="eyebrow">{t('glossPhrase')}</p>
          <div className="mh-panel-head">
            <Reading zh={p.text['zh-CN']} guide={p.guide} tones={p.tone} />
            <AudioButton refId={p.id} label={p.text['zh-CN']} withSpeed showMissing />
          </div>
          {locale !== 'zh-CN' && <p lang={locale}>{pick(p.text)}</p>}
        </div>
      ))}
    </div>
  );
}
