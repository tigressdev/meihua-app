import { BookOpenCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { SpeedControl } from '../audio/SpeedControl';
import { Icon } from '../components/Icon';
import { LexemeList } from '../components/InlineLexeme';
import { Sheet } from '../components/Sheet';
import { Zh } from '../components/Zh';
import { useContent } from '../content/ContentProvider';
import { visibleChildren } from '../content/nav';
import type { Dialogue, Entry, Scene, SceneExtension, Situation } from '../content/schemas';
import { fold } from '../content/search';
import { isAutoHidden } from '../content/store';
import { useLocale } from '../i18n/locale';
import { allTexts } from '../i18n/russian';
import { practicePath } from '../practice/PracticeLink';
import { artUrl } from '../meihuaUX/integration';
import { lookOf } from './look';
import { keepPlace } from './memory';
import { NarrowRow } from './NarrowRow';
import { DialogueView, PhraseGroups, type PhraseGroup } from './parts';
import { PhraseDeck } from './PhraseDeck';
import { PocketShortcut } from './PocketShortcut';
import { SceneHero } from './SceneHero';
import { SignStrip } from './SignStrip';
import type { Replies } from './situations';
import { useNarrow } from './useNarrow';

export interface SceneProps {
  scene: Scene;
  ext: SceneExtension | undefined;
  groups: PhraseGroup[];
  /** Every phrase of the groups that may be shown to somebody, in order. */
  deck: Entry[];
  dialogues: Dialogue[];
  /** Study situations of this scene, and the one a link asked for. */
  situations: Situation[];
  asked: string | null;
  askedPhrase: string | null;
  /** The phrases a sign suggests. */
  suggest: (signId: string) => Entry[];
  replies: Replies;
  /** The stop this visit started from, when it is a real one. */
  city: string | null;
  back: string;
  onShow: (id: string) => void;
}

/** A travel scene on the phone: the picture with its title and signs, one phrase, and panels for the rest. */
export function ScenePhone({ scene, ext, groups, deck, dialogues, situations, asked, askedPhrase, suggest, replies, city, back, onShow }: SceneProps) {
  const c = useContent();
  const { t, pick } = useLocale();
  const root = useRef<HTMLElement>(null);
  const look = lookOf(scene.id);
  const zh = scene.title['zh-CN'];
  const word = useMemo(() => c.words.find((e) => e.text['zh-CN'] === zh), [c, zh]);
  const signs = (ext?.entryIds ?? scene.anchors).map((id) => c.entries.get(id)).filter((e): e is Entry => !!e && !isAutoHidden(e));
  const n = useNarrow({ sceneId: scene.id, signs, deck, situations, suggest, asked, askedPhrase });
  const { before, situation } = n;
  const [panel, setPanel] = useState<string | null>(before.link ? (before.panel ?? null) : null);
  const src = artUrl(c, scene.id);
  const alt = c.art.get(scene.id)?.alt;
  const close = () => setPanel(null);

  // Back from a page opened here: the same phrase, the same panel, and the focus on the link that was used.
  useEffect(() => {
    const { link } = before;
    if (!link) return;
    keepPlace(scene.id, { link: undefined });
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const a = [...(root.current?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])].find((x) => x.getAttribute('href') === link && (!before.panel || x.closest('dialog')));
        a?.focus();
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [before, scene.id]);
  const leaving = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a');
    if (a && a.target !== '_blank') keepPlace(scene.id, { phrase: n.current, panel: panel ?? undefined, link: a.getAttribute('href') ?? undefined });
  };

  return (
    <article ref={root} className="page scene-phone" onClickCapture={leaving}>
      <SceneHero
        title={scene.title}
        word={word}
        icon={look.icon}
        place={t(look.place)}
        onPlace={() => setPanel('places')}
        back={back}
        backLabel={`${t('back')}: ${t('travel')}`}
        art={src ? { src, alt: alt ? pick(alt) : '' } : undefined}
        clear={look.clear}
        paper={look.paper}
        keep={look.keep}
      >
        <SignStrip signs={signs} ret={`scene:${scene.id}`} first={before.sign} onOpen={n.openSign} />
      </SceneHero>

      {deck.length > 0 && (
        <>
          <div className="sec">
            <h2>{t('sc_phrases')}</h2>
            <button type="button" className="sec-link" onClick={() => setPanel('all')} aria-haspopup="dialog">
              {t('sc_all')} <Icon of="next" size={16} />
            </button>
          </div>
          <NarrowRow n={n} situations={situations} />
          <PhraseDeck cards={n.cards} at={n.current} onMove={n.move} onShow={onShow} label={t('sc_phrases')} replies={replies} />
          {situation && <LexemeList key={situation.id} ids={situation.entryIds} label={`${t('words')}: ${pick(situation.title)}`} ret={`scene:${scene.id}`} study />}
        </>
      )}

      <div className="rows">
        <PocketShortcut />
        <Link to={practicePath('scene', scene.id)} className="row-link">
          <Icon of={BookOpenCheck} />
          <span>{t('px_do_scene')}</span>
          <Icon of="next" size={18} />
        </Link>
        {ext && (
          <button type="button" className="row-link" onClick={() => setPanel('about')} aria-haspopup="dialog">
            <Icon of="book" />
            <span>{t('sc_about')}</span>
            <Icon of="next" size={18} />
          </button>
        )}
      </div>
      {dialogues.map((d) => (
        <DialogueView key={d.id} d={d} />
      ))}

      {panel === 'places' && <Places scene={scene} city={city} back={back} onClose={close} />}
      {panel === 'about' && ext && <About ext={ext} signs={signs} ret={`scene:${scene.id}`} city={city} onClose={close} />}
      {panel === 'all' && <AllPhrases groups={groups} sceneId={scene.id} onShow={onShow} replies={replies} onClose={close} />}
    </article>
  );
}

const sceneLink = (id: string, city: string | null) => `/travel/${id}${city ? `?city=${city}` : ''}`;

/** Where to go from here: the list, the itinerary, the passport and the other scenes. */
function Places({ scene, city, back, onClose }: { scene: Scene; city: string | null; back: string; onClose: () => void }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const macro = c.nav.primary.find((m) => m.id === 'journey');
  const pages = macro ? visibleChildren(c.nav, macro).filter((x) => x.route !== '/travel') : [];
  const stop = city ? c.entries.get(city) : undefined;
  return (
    <Sheet title={t('sc_go')} onClose={onClose}>
      <div className="rows">
        <Link to={back} className="row-link">
          <Icon of="list" />
          <span>{t('travel')}</span>
          <Icon of="next" size={18} />
        </Link>
        {stop && (
          <Link to={`/journey/${stop.id}`} className="row-link">
            <Icon of="pin" />
            <span>
              <Zh>{stop.text['zh-CN']}</Zh>
              {locale !== 'zh-CN' && <span lang={locale}> {pick(stop.text)}</span>}
            </span>
            <Icon of="next" size={18} />
          </Link>
        )}
        {pages.map((p) => (
          <Link key={p.route} to={p.route} className="row-link">
            <Icon of={p.route === '/passport' ? 'passport' : 'map'} />
            <span lang={locale}>{pick(p.label)}</span>
            <Icon of="next" size={18} />
          </Link>
        ))}
      </div>
      <h3>{t('scenes')}</h3>
      <ul className="scene-pick">
        {c.scenes.map((s) => (
          <li key={s.id}>
            <Link to={sceneLink(s.id, city)} aria-current={s.id === scene.id ? 'page' : undefined} onClick={s.id === scene.id ? onClose : undefined}>
              <Icon of={lookOf(s.id).icon} />
              <span>
                <Zh>{s.title['zh-CN']}</Zh>
                {locale !== 'zh-CN' && <small lang={locale}>{pick(s.title)}</small>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function About({ ext, signs, ret, city, onClose }: { ext: SceneExtension; signs: Entry[]; ret: string; city: string | null; onClose: () => void }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const near = ext.relatedSceneIds.map((id) => c.scenes.find((s) => s.id === id)).filter((s) => !!s);
  return (
    <Sheet title={t('sc_about')} onClose={onClose}>
      <p lang={locale}>{pick(ext.intro)}</p>
      <h3>{t('travelSigns')}</h3>
      <p lang={locale}>{pick(ext.recognise)}</p>
      <LexemeList items={signs} label={t('travelSigns')} ret={ret} study />
      <h3>{t('practical')}</h3>
      <p lang={locale}>{pick(ext.practicalNote)}</p>
      {near.length > 0 && (
        <>
          <h3>{t('relatedScenes')}</h3>
          <div className="rows">
            {near.map((s) => (
              <Link key={s.id} to={sceneLink(s.id, city)} className="row-link">
                <Icon of={lookOf(s.id).icon} />
                <span>
                  <Zh>{s.title['zh-CN']}</Zh>
                  {locale !== 'zh-CN' && <span lang={locale}> {pick(s.title)}</span>}
                </span>
                <Icon of="next" size={18} />
              </Link>
            ))}
          </div>
        </>
      )}
    </Sheet>
  );
}

/** Every phrase under its heading, with a search over the characters, the reading and the translations. */
function AllPhrases({ groups, sceneId, onShow, replies, onClose }: { groups: PhraseGroup[]; sceneId: string; onShow: (id: string) => void; replies: Replies; onClose: () => void }) {
  const c = useContent();
  const { t, locale } = useLocale();
  const [q, setQ] = useState('');
  const f = fold(q.trim());
  const found = groups
    .map((g) => ({
      ...g,
      // Under a search only the phrases found are of interest.
      terms: f ? undefined : g.terms,
      expressionIds: g.expressionIds.filter((id) => {
        const e = c.entries.get(id);
        return !!e && !isAutoHidden(e) && (!f || fold([...allTexts(e.text), e.guide['pt-BR'], e.guide.en].join(' ')).includes(f));
      }),
    }))
    .filter((g) => g.expressionIds.length);
  const n = found.reduce((sum, g) => sum + g.expressionIds.length, 0);
  return (
    <Sheet title={t('sc_phrases')} onClose={onClose}>
      <div className="filter">
        <label htmlFor="scene-q">{t('sc_find')}</label>
        <input id="scene-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      </div>
      <SpeedControl />
      <p className="muted small" lang={locale}>
        {t('travelChoose')}
      </p>
      <p role="status" className={n ? 'sr-only' : undefined}>
        {n || t('noResults')}
      </p>
      <PhraseGroups groups={found} sceneId={sceneId} onShow={onShow} replies={replies} />
    </Sheet>
  );
}
