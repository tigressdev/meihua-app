import { ArrowRight } from 'lucide-react';
import type { JSX } from 'react';
import { Link } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import { ArtSlot } from '../components/ArtSlot';
import { Reading } from '../components/Reading';
import { Zh } from '../components/Zh';
import { songCityPath } from '../content/slice';
import { LAST_ENTRY } from './EntryPage';
import { updateProgress, useProgress } from '../state/progress';
import { RefreshCw } from 'lucide-react';

type Discovery = { kind: 'culture'; i: number } | { kind: 'path'; i: number } | { kind: 'scene'; i: number };

/** Interleaves culture topics, graph paths and scenes so the tile rotates across kinds. */
export function discoveries(counts: { culture: number; path: number; scene: number }): Discovery[] {
  const out: Discovery[] = [];
  const max = Math.max(counts.culture, counts.path, counts.scene);
  for (let i = 0; i < max; i++) {
    if (i < counts.culture) out.push({ kind: 'culture', i });
    if (i < counts.path) out.push({ kind: 'path', i });
    if (i < counts.scene) out.push({ kind: 'scene', i });
  }
  return out;
}

function DiscoveryTile() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const p = useProgress();
  const list = discoveries({ culture: c.culture.length, path: c.graph.paths.length, scene: c.scenes.length });
  const day = Math.floor(Date.now() / 86_400_000);
  const d = list[(day + p.discovery) % list.length]!;
  let to: string;
  let body: JSX.Element;
  if (d.kind === 'culture') {
    const x = c.culture[d.i]!;
    to = `/culture/${x.key}`;
    body = (
      <>
        <strong lang={locale}>{pick(x.title)}</strong>
        <span lang={locale} className="muted">
          {pick(x.body)}
        </span>
      </>
    );
  } else if (d.kind === 'path') {
    const path = c.graph.paths[d.i]!;
    to = `/e/${path[0]}?path=${d.i}&step=0`;
    body = <Zh className="tile-zh tile-zh-sm">{path.map((id) => c.entries.get(id)?.text['zh-CN']).join(' → ')}</Zh>;
  } else {
    const s = c.scenes[d.i]!;
    to = `/travel/${s.id}`;
    body = (
      <>
        <Zh className="tile-zh">{s.title['zh-CN']}</Zh>
        {locale !== 'zh-CN' && <span lang={locale}>{pick(s.title)}</span>}
      </>
    );
  }
  return (
    <div className="tile tile-discovery">
      {c.artApproved.has('bird') && <ArtSlot id="bird" className="tile-bird" decorative />}
      <p className="eyebrow">{t('discover')}</p>
      <Link to={to} className="tile-main">
        {body}
      </Link>
      <button type="button" className="btn tile-another" onClick={() => updateProgress((q) => ({ ...q, discovery: q.discovery + 1 }))}>
        <RefreshCw size={20} strokeWidth={1.7} aria-hidden="true" /> {t('another')}
      </button>
    </div>
  );
}

export function Home() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const title = c.entries.get(c.music.title);
  const first = c.music.lines[0];
  const last = typeof localStorage !== 'undefined' ? c.entries.get(localStorage.getItem(LAST_ENTRY) ?? '') : undefined;
  const cityPath = songCityPath(c);
  return (
    <div className="page home">
      <header className="hero">
        <ArtSlot id="paper" className="layer layer-paper" decorative />
        <ArtSlot id="mist" className="layer layer-mist" decorative />
        <ArtSlot id="hero" className="layer layer-hero" decorative />
        <div className="hero-text">
          <p className="eyebrow">{t('today')}</p>
          <h1>
            <Zh className="hero-zh">梅花</Zh>
          </h1>
          {first && (
            <Link className="hero-line" to={`/song?line=${first.id}#line-${first.id}`}>
              <Reading zh={first.text['zh-CN']} guide={first.guide} tones={first.tone} size="lg" />
              {locale !== 'zh-CN' && <span className="translation" lang={locale}>{pick(first.text)}</span>}
            </Link>
          )}
        </div>
      </header>

      <section className="tiles" aria-label={t('explore')}>
        <Link to="/song" className="tile tile-song">
          <p className="eyebrow">{t('song')}</p>
          {title && <Zh className="tile-zh">{title.text['zh-CN']}</Zh>}
          {title && locale !== 'zh-CN' && <span lang={locale}>{pick(title.text)}</span>}
          <span className="tile-go">
            {t('start')} <ArrowRight size={24} strokeWidth={1.7} aria-hidden="true" />
          </span>
        </Link>
        {cityPath >= 0 && (
          <Link to={`/e/${c.graph.paths[cityPath]![0]}?path=${cityPath}&step=0`} className="tile">
            <p className="eyebrow">{t('route')}</p>
            <Zh className="tile-zh tile-zh-sm">{c.graph.paths[cityPath]!.map((id) => c.entries.get(id)?.text['zh-CN']).join(' → ')}</Zh>
            <span className="tile-go">
              {t('start')} <ArrowRight size={24} strokeWidth={1.7} aria-hidden="true" />
            </span>
          </Link>
        )}
        <Link to="/journey" className="tile">
          <p className="eyebrow">{t('trip')}</p>
          <Zh className="tile-zh tile-zh-sm">{c.journey.map((s) => s.stamp).slice(0, 4).join(' · ')} …</Zh>
          <span lang={locale}>
            {c.journey.length} · {t('stop')}
          </span>
        </Link>
        <DiscoveryTile />
        {last && (
          <Link to={`/e/${last.id}`} className="tile">
            <p className="eyebrow">{t('continue')}</p>
            <Zh className="tile-zh">{last.text['zh-CN']}</Zh>
            {locale !== 'zh-CN' && <span lang={locale}>{pick(last.text)}</span>}
          </Link>
        )}
      </section>
    </div>
  );
}
