import { ChevronRight, CloudCheck, CloudDownload, MapPin } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useContent, useSoft } from '../content/ContentProvider';
import { fold } from '../content/search';
import { isAutoHidden } from '../content/store';
import { useLocale } from '../i18n/locale';
import { ArtSlot } from '../components/ArtSlot';
import { LexemeList } from '../components/InlineLexeme';
import { ShowCard } from '../components/ShowCard';
import { Zh } from '../components/Zh';
import { formatBytes } from '../offline/packs';
import { usePacks } from '../offline/usePacks';
import { favorites, useCollection } from '../persistence/collection';
import { noteBookmark } from '../pocket/saved';
import { setHere, useHere } from '../pocket/here';
import { canShow } from '../pocket/items';
import { PocketStrip } from './Pocket';
import { PracticeLink } from '../practice/PracticeLink';
import { forgetPlaces } from '../scenes/memory';
import { DialogueView, PhraseGroups } from '../scenes/parts';
import { ScenePhone, type SceneProps } from '../scenes/ScenePhone';
import { SituationLinks } from '../scenes/SituationLinks';
import { NarrowRow } from '../scenes/NarrowRow';
import { groupsOf, repliesOf, suggestedBy } from '../scenes/situations';
import { useNarrow } from '../scenes/useNarrow';
import { useOrderedStops } from '../state/stops';
import { usePhone } from '../state/usePhone';
import { AudioButton } from '../audio/AudioButton';
import { SpeedControl } from '../audio/SpeedControl';
import type { Entry, Trilingual } from '../content/schemas';

const hay = (...tri: Trilingual[]) => fold(tri.flatMap((x) => [x['pt-BR'], x.en, x['zh-CN']]).join(' '));
/** What an entry says and how it is read. Reserved entries are never matched. */
const hayOf = (list: (Entry | undefined)[]) => fold(list.flatMap((e) => (e && !isAutoHidden(e) ? [e.text['pt-BR'], e.text.en, e.text['zh-CN'], e.guide['pt-BR'], e.guide.en] : [])).join(' '));

/** Travel mode: the pocket, scenes as tasks, a filter, and "Estou em…", which orders but never hides. */
export function Travel() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const [params, setParams] = useSearchParams();
  const here = useHere();
  const stops = useOrderedStops();
  // A link that names a city wins for this visit; otherwise the place the reader chose last.
  const asked = params.get('city') ?? here;
  const city = c.cityIds.has(asked) ? asked : '';
  const [q, setQ] = useState('');
  useEffect(forgetPlaces, []);
  const f = fold(q.trim());
  // Study situations answer the search too; the list works without them.
  const more = useSoft(...(f ? (['SITUATIONS'] as const) : []));
  const rows = useMemo(
    () =>
      c.scenes.map((s) => {
        const ext = c.sceneExt.get(s.id);
        const own = ext ? [...ext.entryIds, ...ext.groups.flatMap((g) => g.expressionIds)].map((id) => c.entries.get(id)) : [];
        return { s, ext, text: `${hay(s.title, ...(ext ? [ext.intro, ext.recognise, ...ext.groups.map((g) => g.title)] : []))} ${hayOf(own)}` };
      }),
    [c],
  );
  const inside = useMemo(
    () =>
      f && more
        ? c.situations.flatMap((x) => {
            // An answer that matches leads to the phrase of the traveller it belongs to.
            const said = x.exchanges.find((y) => hayOf([c.entries.get(y.traveller), c.entries.get(y.reply)]).includes(f));
            return said || `${hay(x.title)} ${hayOf(x.entryIds.map((id) => c.entries.get(id)))}`.includes(f) ? [{ x, at: said?.traveller }] : [];
          })
        : [],
    [c, f, more],
  );
  const at = new Map(inside.flatMap((y) => (y.at ? [[y.x.id, y.at] as const] : [])));
  const matched = f ? rows.filter((r) => r.text.includes(f) || inside.some((y) => y.x.sceneId === r.s.id)) : rows;
  const inCity = (r: (typeof rows)[number]) => !!city && !!r.ext?.cityIds.includes(city);
  const ordered = city ? [...matched.filter(inCity), ...matched.filter((r) => !inCity(r))] : matched;
  return (
    <div className="page">
      <header className="travel-head">
        <h1>{t('travel')}</h1>
        {c.artApproved.has('xiaomei') && <ArtSlot id="xiaomei" className="guide-figure" decorative />}
      </header>
      <PocketStrip />
      <div className="travel-controls">
        <div className="filter">
          <label htmlFor="travel-city">{t('iAmIn')}</label>
          <select
            id="travel-city"
            value={city}
            onChange={(e) => {
              setHere(e.target.value);
              const next = new URLSearchParams(params);
              if (e.target.value) next.set('city', e.target.value);
              else next.delete('city');
              setParams(next, { replace: true });
            }}
          >
            <option value="">{t('allCities')}</option>
            {stops.map((s) => {
              const e = c.entries.get(s.city);
              return (
                <option key={s.city} value={s.city}>
                  {e ? `${e.text['zh-CN']}${locale !== 'zh-CN' ? ` · ${pick(e.text)}` : ''}` : s.city}
                </option>
              );
            })}
          </select>
        </div>
        <div className="filter">
          <label htmlFor="travel-q">{t('filterScenes')}</label>
          <input id="travel-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
        </div>
      </div>
      {city && !f && <HereNow city={city} />}
      {city && <p className="muted small">{t('cityFirst')}</p>}
      <p role="status" className="sr-only">
        {ordered.length} / {rows.length}
      </p>
      {ordered.length === 0 && <p>{t('noResults')}</p>}
      <ul className="task-list">
        {ordered.map(({ s, ext }) => (
          <li key={s.id} className={inCity({ s, ext, text: '' }) ? 'task-here' : undefined}>
            <Link to={`/travel/${s.id}${city ? `?city=${city}` : ''}`} className="task-tile">
              <span className="task-head">
                <Zh className="scene-zh">{s.title['zh-CN']}</Zh>
                {locale !== 'zh-CN' && <span lang={locale}>{pick(s.title)}</span>}
              </span>
              {ext && (
                <span className="muted small" lang={locale}>
                  {pick(ext.intro)}
                </span>
              )}
              <ChevronRight size={20} strokeWidth={1.7} aria-hidden="true" className="task-go" />
            </Link>
            <SituationLinks list={inside.filter((y) => y.x.sceneId === s.id).map((y) => y.x)} city={city || null} at={at} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The chosen city in a few lines: its sights and words, saved phrases that serve here, and its download. */
function HereNow({ city }: { city: string }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const named = useSoft('JOURNEY');
  const more = useSoft('SITUATIONS');
  const saved = useCollection(favorites);
  const entry = c.entries.get(city);
  const stop = c.journey.find((s) => s.city === city);
  if (!entry || !stop) return null;
  const sights = named ? (c.cityExt.get(city)?.highlights ?? []) : [];
  const phrases = new Set([...c.sceneExt.values()].filter((x) => x.cityIds.includes(city)).flatMap((x) => x.groups.flatMap((g) => g.expressionIds)));
  const entries = (ids: string[]) => ids.map((id) => c.entries.get(id)).filter((e): e is Entry => !!e && !isAutoHidden(e));
  const mine = entries([...phrases, ...stop.links].filter((id) => saved.has(`entry:${id}`))).slice(0, 6);
  const sightNames = new Set(sights.map((h) => h.title['zh-CN']));
  const words = entries(stop.links.filter((id) => id !== city)).filter((e) => !sightNames.has(e.text['zh-CN'])).slice(0, 6);
  return (
    <section className="here" aria-labelledby="here-h">
      <h2 id="here-h">
        <MapPin size={20} strokeWidth={1.7} aria-hidden="true" />
        <Link to={`/journey/${city}`}>
          <Zh>{entry.text['zh-CN']}</Zh>
          {locale !== 'zh-CN' && <span lang={locale}> {pick(entry.text)}</span>}
        </Link>
        <AudioButton refId={city} label={entry.text['zh-CN']} />
      </h2>
      <HereRow label={t('hereSights')} items={sights.map((h) => ({ key: h.id, to: `/journey/${city}#hl-${h.id}`, text: h.title }))} />
      {more && (
        <div className="here-row">
          <p className="eyebrow">{t('sc_situations')}</p>
          <SituationLinks list={c.situations.filter((x) => x.cityIds.includes(city))} city={city} />
        </div>
      )}
      <HereWords label={t('words')} items={words} ret={`city:${city}`} />
      <HereWords label={t('savedForHere')} items={mine} />
      <CityPack city={city} />
    </section>
  );
}

function HereWords({ label, items, ret }: { label: string; items: Entry[]; ret?: string }) {
  if (!items.length) return null;
  return (
    <div className="here-row">
      <p className="eyebrow">{label}</p>
      <LexemeList items={items} label={label} ret={ret} />
    </div>
  );
}

/** Sights lead to their place in the city's page. */
function HereRow({ label, items }: { label: string; items: { key: string; to: string; text: Trilingual }[] }) {
  const { pick, locale } = useLocale();
  if (!items.length) return null;
  return (
    <div className="here-row">
      <p className="eyebrow">{label}</p>
      <ul aria-label={label}>
        {items.map((x) => (
          <li key={x.key}>
            <Link to={x.to}>
              <Zh>{x.text['zh-CN']}</Zh>
              {locale !== 'zh-CN' && <span lang={locale}>{pick(x.text)}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CityPack({ city }: { city: string }) {
  const { t, locale } = useLocale();
  const { state, views } = usePacks();
  const v = state === 'ready' ? views.find((x) => x.pack.packageId === `city-${city}`) : undefined;
  if (!v) return null;
  const stored = v.haveFiles === v.pack.files.length;
  const Icon = stored ? CloudCheck : CloudDownload;
  return (
    <p className="here-pack small">
      <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
      {stored ? t('cityStored') : <Link to={`/offline#city-${city}`}>{t('cityStore', { size: formatBytes(v.missingBytes, locale) })}</Link>}
    </p>
  );
}

export function SceneView() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const c = useContent();
  const { t } = useLocale();
  const phone = usePhone();
  const [card, setCard] = useState<string | null>(null);
  const more = useSoft('SITUATIONS');
  const scene = c.scenes.find((s) => s.id === id);
  const found = !!scene;
  useEffect(() => {
    if (found) noteBookmark('travel', `scene:${id}`, `/travel/${id}`);
  }, [found, id]);
  if (!scene)
    return (
      <div className="page">
        <p role="alert">{t('notFound')}</p>
        <Link to="/travel">{t('travel')}</Link>
      </div>
    );
  const ext = c.sceneExt.get(scene.id);
  const city = params.get('city');
  const back = city && c.cityIds.has(city) ? `/travel?city=${city}` : '/travel';
  const dialogues = c.dialogues.filter((d) => d.sceneId === scene.id);
  // Without the complement, fall back to the kit's single show card.
  // The scene's own phrases come first and in their order; study situations follow.
  const situations = more ? c.situations.filter((s) => s.sceneId === scene.id) : [];
  const own = ext?.groups ?? [{ id: 'card', title: c.ui.cardFor ?? scene.title, expressionIds: [scene.showCard] }];
  const groups = [...own, ...groupsOf(situations)];
  const deck = [...new Set(groups.flatMap((g) => g.expressionIds))].map((x) => c.entries.get(x)).filter((e): e is Entry => canShow(e));
  const props = { scene, ext, groups, deck, dialogues, situations, asked: params.get('s'), askedPhrase: params.get('p'), suggest: (sign: string) => suggestedBy(more ? c.sceneSigns.get(`${scene.id} ${sign}`) : undefined, deck), replies: repliesOf(c, situations), city: city && c.cityIds.has(city) ? city : null, back, onShow: setCard };
  // The open card belongs to neither layout: turning the phone sideways must not close it.
  return (
    <>
      {phone ? <ScenePhone key={scene.id} {...props} /> : <SceneWide {...props} />}
      {card && <ShowCard cards={deck} start={card} onClose={() => setCard(null)} />}
    </>
  );
}

/** The page on a tablet or a computer. */
function SceneWide({ scene, ext, groups, deck, dialogues, situations, asked, suggest, replies, city, back, onShow }: SceneProps) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const ids = ext?.entryIds ?? scene.anchors;
  // Here every phrase is on the page, so only a sign narrows them.
  const n = useNarrow({ sceneId: scene.id, signs: ids.map((id) => c.entries.get(id)).filter((e): e is Entry => !!e), deck, situations, suggest, asked: null, askedPhrase: null });
  // A link that names a situation opens the page at it.
  const target = situations.find((s) => s.id === asked)?.groups[0]?.id;
  useEffect(() => {
    if (target) document.getElementById(`g-${target}`)?.scrollIntoView({ block: 'start' });
  }, [target]);
  return (
    <article className="page scene">
      <nav className="return-bar" aria-label={t('back')}>
        <Link to={back} className="btn btn-return">
          ← {t('travel')}
        </Link>
        {city && (
          <Link to={`/journey/${city}`} className="btn btn-return">
            ← <Zh>{c.entries.get(city)?.text['zh-CN']}</Zh>
          </Link>
        )}
      </nav>
      <h1>
        <Zh>{scene.title['zh-CN']}</Zh>
        {locale !== 'zh-CN' && (
          <span className="h1-sub" lang={locale}>
            {pick(scene.title)}
          </span>
        )}
      </h1>
      <ArtSlot id={scene.id} className="scene-art" />
      {ext && (
        <p className="lead" lang={locale}>
          {pick(ext.intro)}
        </p>
      )}
      <section aria-labelledby="signs">
        <h2 id="signs">{t('travelSigns')}</h2>
        {ext && <p lang={locale}>{pick(ext.recognise)}</p>}
        <LexemeList ids={ids} ret={`scene:${scene.id}`} label={t('travelSigns')} study first={n.before.sign} onOpen={n.openSign} />
        <PracticeLink mode="scene" id={scene.id} />
      </section>
      {ext && (
        <aside className="editorial">
          <p className="eyebrow">{t('practical')}</p>
          <p lang={locale}>{pick(ext.practicalNote)}</p>
        </aside>
      )}
      <section aria-labelledby="cards">
        <h2 id="cards">{t('travelCards')}</h2>
        <SpeedControl />
        <p className="notice" lang={locale}>
          {t('travelChoose')}
        </p>
        <NarrowRow n={n} situations={[]} />
        <PhraseGroups groups={n.signed ? [{ id: n.signed.id, title: n.signed.text, expressionIds: n.cards.map((e) => e.id) }] : groups} sceneId={scene.id} onShow={onShow} replies={replies} />
      </section>
      {dialogues.map((d) => (
        <DialogueView key={d.id} d={d} />
      ))}
      {ext && ext.relatedSceneIds.length > 0 && (
        <section aria-labelledby="rel">
          <h2 id="rel">{t('relatedScenes')}</h2>
          <ul className="chips">
            {ext.relatedSceneIds.map((rid) => {
              const r = c.scenes.find((x) => x.id === rid);
              return r ? (
                <li key={rid}>
                  <Link className="entry-link" to={`/travel/${rid}${city ? `?city=${city}` : ''}`}>
                    <Zh className="entry-link-zh">{r.title['zh-CN']}</Zh>
                    {locale !== 'zh-CN' && (
                      <span className="entry-link-gloss" lang={locale}>
                        {pick(r.title)}
                      </span>
                    )}
                  </Link>
                </li>
              ) : null;
            })}
          </ul>
        </section>
      )}
    </article>
  );
}
