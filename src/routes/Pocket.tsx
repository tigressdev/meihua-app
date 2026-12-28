import { ArrowDown, ArrowUp, Briefcase, Pin, PinOff, Signpost } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AudioButton } from '../audio/AudioButton';
import { SpeedControl } from '../audio/SpeedControl';
import { Icon } from '../components/Icon';
import { ShowCard } from '../components/ShowCard';
import { InlineLexeme, LexemeList, useOneOpen } from '../components/InlineLexeme';
import { Zh } from '../components/Zh';
import { useContent, useSoft } from '../content/ContentProvider';
import { fold } from '../content/search';
import type { Entry } from '../content/schemas';
import { useLocale } from '../i18n/locale';
import { allTexts } from '../i18n/russian';
import { JOURNEY_GUIDE } from '../journeyGuide/flag';
import { PracticeLink } from '../practice/PracticeLink';
import { bookmarks, favorites, recentEntries, travelPocket, useCollection } from '../persistence/collection';
import { ItemMenu, PocketMenuItem, SaveMenuItem, StudyMenuItem } from '../pocket/SaveButton';
import { moveInPocket, pocketRows, setPinned } from '../pocket/saved';
import { isHeard } from '../content/store';
import { arrange, canShow, GROUPS, viewOf, type Group, type Names, type Order, type SavedView } from '../pocket/items';

const icon = { size: 20, strokeWidth: 1.7, 'aria-hidden': true } as const;

/** The names of the guide's places, asked for only when one of them is saved. */
function usePlaceNames(): Names['places'] {
  const saved = useCollection(favorites);
  const pocket = useCollection(travelPocket);
  const wanted = JOURNEY_GUIDE && [...saved.keys(), ...pocket.keys()].some((id) => id.startsWith('poi:'));
  const [names, setNames] = useState<Names['places']>();
  useEffect(() => {
    if (!wanted || names) return;
    let alive = true;
    // Without the file (a first visit that lost the network) the other saved things are listed all the same.
    void import('../journeyGuide/names').then((m) => alive && setNames(m.placeNames), () => {});
    return () => {
      alive = false;
    };
  }, [wanted, names]);
  return names;
}

/** Names of saved things come from five areas; whatever has arrived is listed. */
export function useSavedView(): (id: string) => SavedView | null {
  const c = useContent();
  const journey = useSoft('JOURNEY');
  const travel = useSoft('TRAVEL');
  const culture = useSoft('CULTURE');
  const music = useSoft('MUSIC');
  const places = usePlaceNames();
  return useMemo(() => {
    const names: Names = {
      entries: c.entries,
      cityIds: c.cityIds,
      ...(journey ? { cityExt: c.cityExt } : {}),
      ...(travel ? { scenes: c.scenes, dialogues: c.dialogues } : {}),
      ...(culture ? { articles: c.articles } : {}),
      ...(music ? { music: c.music } : {}),
      ...(places ? { places } : {}),
    };
    return (id: string) => viewOf(names, id);
  }, [c, journey, travel, culture, music, places]);
}

/** Cards of the pocket, ready to hold up. */
export function usePocketCards() {
  const view = useSavedView();
  const rows = useCollection(travelPocket);
  return useMemo(
    () =>
      pocketRows(rows)
        .map((r) => view(r.id))
        .filter((v): v is SavedView => !!v),
    [rows, view],
  );
}

/** A word or a phrase is consulted here; a city, a scene or an article is a place to go. */
const isWord = (v: SavedView): v is SavedView & { entry: Entry } => v.kind === 'entry' && !!v.entry;

function PocketText({ v, children }: { v: SavedView; children: ReactNode }) {
  return isWord(v) ? (
    <div className="pocket-text">{children}</div>
  ) : (
    <Link to={v.to} className="pocket-text">
      {children}
    </Link>
  );
}

export function Pocket() {
  const { t, locale, pick } = useLocale();
  const cards = usePocketCards();
  const [showing, setShowing] = useState<string | null>(null);
  const deck = cards.map((v) => v.entry).filter((e): e is Entry => canShow(e));
  const ids = cards.map((v) => v.id);
  return (
    <div className="page pocket">
      <h1>{t('pocket')}</h1>
      <section aria-labelledby="hand-h">
        <h2 id="hand-h">{t('pocketAtHand')}</h2>
        {cards.length === 0 ? (
          <div className="pocket-empty">
            <p>{t('pocketEmpty')}</p>
            <Link className="btn" to="/travel">
              <Signpost {...icon} /> {t('travel')}
            </Link>
          </div>
        ) : (
          <>
            <SpeedControl />
            <ol className="pocket-cards">
              {cards.map((v, i) => (
                <li key={v.id} className="pocket-card">
                  <PocketText v={v}>
                    <Zh className="pocket-zh">{v.zh}</Zh>
                    {locale !== 'zh-CN' && (
                      <span className="phrase-gloss" lang={locale}>
                        {pick(v.text)}
                      </span>
                    )}
                  </PocketText>
                  <span className="phrase-actions">
                    {v.entry && <AudioButton refId={v.entry.id} label={v.zh} />}
                    {canShow(v.entry) && (
                      <button type="button" className="btn" onClick={() => setShowing(v.entry!.id)}>
                        {t('showShort')}
                        <span className="sr-only">: {v.zh}</span>
                      </button>
                    )}
                    <ItemMenu label={v.zh}>
                      {(close) => (
                        <>
                          <button type="button" disabled={i === 0} onClick={() => (moveInPocket(v.id, -1, ids), close())}>
                            <ArrowUp {...icon} /> {t('moveUp')}
                          </button>
                          <button type="button" disabled={i === cards.length - 1} onClick={() => (moveInPocket(v.id, 1, ids), close())}>
                            <ArrowDown {...icon} /> {t('moveDown')}
                          </button>
                          <SaveMenuItem id={v.id} done={close} />
                          <PocketMenuItem id={v.id} done={close} />
                          {isWord(v) && <StudyMenuItem to={v.to} />}
                        </>
                      )}
                    </ItemMenu>
                  </span>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
      <Favourites />
      <Lately />
      {showing && <ShowCard cards={deck} start={showing} onClose={() => setShowing(null)} />}
    </div>
  );
}

function Favourites() {
  const { t, locale, pick } = useLocale();
  const view = useSavedView();
  const saved = useCollection(favorites);
  const [params] = useSearchParams();
  const [group, setGroup] = useState<Group | 'all'>(() => GROUPS.find((g) => g === params.get('group')) ?? 'all');
  const [q, setQ] = useState('');
  const [order, setOrder] = useState<Order>('recent');
  const words = useOneOpen();
  const rows = useMemo(
    () =>
      [...saved.values()].flatMap((row) => {
        const v = view(row.id);
        return v ? [{ row, view: v, pinned: row.pinned, addedAt: row.addedAt }] : [];
      }),
    [saved, view],
  );
  const present = GROUPS.filter((g) => rows.some((r) => r.view.groups.includes(g)));
  const chosen = group !== 'all' && present.includes(group) ? group : 'all';
  const f = fold(q.trim());
  const list = arrange(
    rows.filter((r) => (chosen === 'all' || r.view.groups.includes(chosen)) && (!f || fold(allTexts(r.view.text).join(' ')).includes(f))),
    order,
    (v) => pick(v.text),
    locale,
  );
  const groupLabel = (g: Group) => t(g === 'places' ? 'group_places' : g === 'travel' ? 'pack_travel' : g === 'transport' ? 'group_transport' : g);
  return (
    <section aria-labelledby="fav-h">
      <h2 id="fav-h">{t('count_favorites')}</h2>
      {rows.length === 0 ? (
        <p className="muted">{t('favoritesEmpty')}</p>
      ) : (
        <>
          <div className="fav-groups" role="group" aria-label={t('filter')}>
            {(['all', ...present] as const).map((g) => (
              <button key={g} type="button" className="tag" aria-pressed={chosen === g} onClick={() => setGroup(g)}>
                {g === 'all' ? t('all') : groupLabel(g)}
              </button>
            ))}
          </div>
          <div className="filter-row">
            <div className="filter">
              <label htmlFor="fav-q">{t('favoritesFind')}</label>
              <input id="fav-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
            </div>
            <div className="filter">
              <label htmlFor="fav-order">{t('orderBy')}</label>
              <select id="fav-order" value={order} onChange={(e) => setOrder(e.target.value as Order)}>
                <option value="recent">{t('orderRecent')}</option>
                <option value="name">{t('orderName')}</option>
              </select>
            </div>
          </div>
          <p role="status" className="sr-only">
            {list.length} / {rows.length}
          </p>
          {rows.some((r) => r.view.entry) && <PracticeLink mode="favorites" />}
          {list.length === 0 && <p>{t('noResults')}</p>}
          <ul ref={(el) => void (words.box.current = el)} className="fav-list">
            {list.map(({ row, view: v }) => (
              <li key={v.id} className="fav-row">
                {isWord(v) ? (
                  <InlineLexeme item={v.entry} open={words.open === v.entry.id} instant={words.gone === v.entry.id} onToggle={(b) => words.toggle(v.entry, b)} />
                ) : (
                  <Link to={v.to} className="fav-text">
                    <Zh className="entry-link-zh">{v.zh}</Zh>
                    {locale !== 'zh-CN' && <span lang={locale}>{pick(v.text)}</span>}
                    <span className="muted small">{t(`kind_${v.kind}`)}</span>
                  </Link>
                )}
                <span className="phrase-actions">
                  {row.pinned && <Pin {...icon} size={16} className="fav-pin" aria-hidden={false} aria-label={t('pinned')} role="img" />}
                  {v.entry && !isWord(v) && <AudioButton refId={v.entry.id} label={v.zh} />}
                  <ItemMenu label={v.zh}>
                    {(close) => (
                      <>
                        <button type="button" onClick={() => (setPinned(row, !row.pinned), close())}>
                          {row.pinned ? <PinOff {...icon} /> : <Pin {...icon} />} {t(row.pinned ? 'unpin' : 'pin')}
                        </button>
                        {!(v.entry && isHeard(v.entry)) && <PocketMenuItem id={v.id} done={close} />}
                        <SaveMenuItem id={v.id} done={close} />
                        {isWord(v) && <StudyMenuItem to={v.to} />}
                      </>
                    )}
                  </ItemMenu>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Lately() {
  const { t, locale, pick } = useLocale();
  const view = useSavedView();
  const recent = useCollection(recentEntries);
  const marks = useCollection(bookmarks);
  const seen = [...recent.values()]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((r) => view(r.id))
    .filter((v): v is SavedView => !!v)
    .slice(0, 12);
  const open = [...marks.values()].sort((a, b) => b.updatedAt - a.updatedAt).flatMap((m) => {
    const v = view(m.ref);
    return v ? [{ m, v }] : [];
  });
  if (!seen.length && !open.length) return null;
  return (
    <section aria-labelledby="lately-h">
      <h2 id="lately-h">{t('count_recentEntries')}</h2>
      {open.length > 0 && (
        <ul className="lately-places">
          {open.map(({ m, v }) => (
            <li key={m.id}>
              <Link to={m.path}>
                <span className="muted small">{t(`kind_${v.kind}`)}</span> {locale === 'zh-CN' ? <Zh>{v.zh}</Zh> : <span lang={locale}>{pick(v.text)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {seen.length > 0 && (
        <LexemeList items={seen.flatMap((v) => v.entry ?? [])} label={t('count_recentEntries')} study quiet />
      )}
    </section>
  );
}

/** Three cards at hand and the way to the rest, for the top of travel mode. */
export function PocketStrip() {
  const { t, locale, pick } = useLocale();
  const cards = usePocketCards();
  const [showing, setShowing] = useState<string | null>(null);
  const deck = cards.map((v) => v.entry).filter((e): e is Entry => canShow(e));
  return (
    <section className="pocket-strip" aria-labelledby="strip-h">
      <h2 id="strip-h">
        <Briefcase {...icon} /> <Link to="/pocket">{t('pocket')}</Link>
      </h2>
      {deck.length > 0 ? (
        <ul>
          {deck.slice(0, 3).map((e) => (
            <li key={e.id}>
              <button type="button" className="strip-card" onClick={() => setShowing(e.id)}>
                <span className="sr-only">{t('show')}: </span>
                <Zh>{e.text['zh-CN']}</Zh>
                {locale !== 'zh-CN' && (
                  <span className="muted small" lang={locale}>
                    {pick(e.text)}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">
          <Icon of="saved" size={16} /> {t('pocketHint')}
        </p>
      )}
      {showing && <ShowCard cards={deck} start={showing} onClose={() => setShowing(null)} />}
    </section>
  );
}
