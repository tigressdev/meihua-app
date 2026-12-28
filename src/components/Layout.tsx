import { CloudDownload, CloudOff, Settings2, Signpost } from 'lucide-react';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { activeChild, macroFor, visibleChildren } from '../content/nav';
import { useLocale, type ReadingHelp, type UiLocale } from '../i18n/locale';
import { UI_LOCALES, type LocaleMode } from '../i18n/preferences';
import { Icon } from './Icon';
import { SearchField } from './SearchField';
import { Seal } from './Seal';
import { Rail } from '../meihuaUX/Context';
import { useConnectionLine } from '../offline/status';
import { PageGuard } from './PageGuard';
import { Toaster } from './Toaster';
import { UpdateBar } from './UpdateBar';
import { JOURNEY_GUIDE } from '../journeyGuide/flag';

/** Rail order: Dictionary, Music, My journey, Culture (Helen's UX kit). */
const RAIL = ['dictionary', 'music', 'journey', 'culture'] as const;

export const LOCALE_NAMES: Record<UiLocale, string> = {
  'pt-BR': 'Português',
  en: 'English',
  ru: 'Русский',
  'zh-CN': '简体中文',
};

export function Layout() {
  const c = useContent();
  const { t, pick, locale, readingHelp, setReadingHelp } = useLocale();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const location = useLocation();
  const main = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const connection = useConnectionLine();

  useEffect(() => setPrefsOpen(false), [location.pathname]);
  useEffect(() => {
    if (!prefsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPrefsOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [prefsOpen]);

  const icon = { size: 24, strokeWidth: 1.7, 'aria-hidden': true } as const;
  const nav = c.nav;
  const active = macroFor(nav, location.pathname);
  const activeMacro = nav.primary.find((m) => m.id === active);
  const tabs = activeMacro ? visibleChildren(nav, activeMacro) : [];
  const currentTab = activeChild(tabs, location.pathname);
  const travel = nav.global.travelShortcut;
  // A scene, a city and the words of one place have a way back of their own: on a phone the row of areas stays out.
  const ownWay =
    location.pathname.startsWith(`${travel.route}/`) ||
    (JOURNEY_GUIDE && location.pathname.startsWith('/journey/')) ||
    (location.pathname === '/dictionary' && new URLSearchParams(location.search).has('fromPoi'));
  const railPaths = RAIL.map((id) => nav.primary.find((m) => m.id === id)?.route ?? `/${id}`) as [string, string, string, string];
  const railActive = RAIL.indexOf(active as (typeof RAIL)[number]);
  // On a phone the tabs are wider than the screen: the current one is brought into view.
  const tabBar = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = tabBar.current;
    const here = bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!bar) return;
    if (here && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = here.offsetLeft - (bar.clientWidth - here.offsetWidth) / 2;
    const look = () => {
      const start = bar.scrollLeft > 2;
      const end = bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 2;
      bar.dataset.more = start && end ? 'both' : start ? 'start' : end ? 'end' : '';
    };
    look();
    bar.addEventListener('scroll', look, { passive: true });
    window.addEventListener('resize', look);
    void document.fonts?.ready.then(look);
    return () => {
      bar.removeEventListener('scroll', look);
      window.removeEventListener('resize', look);
    };
  }, [currentTab, active, locale]);

  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={() => main.current?.focus()}>
        {t('skip')}
      </a>
      <header className="topbar">
        <Link to="/dictionary" className="brand">
          <Seal />
          <span className="brand-word">Meihua</span>
        </Link>
        <SearchField />
        <Link to={travel.route} className="btn travel-shortcut" aria-current={location.pathname.startsWith(travel.route) ? 'page' : undefined}>
          <Signpost {...icon} />
          <span className="travel-label" lang={locale}>
            {pick(travel.label)}
          </span>
        </Link>
        <div className="lang">
          <label htmlFor="lang" className="sr-only">
            {t('lang')}
          </label>
          <LocaleSelect id="lang" />
          {locale === 'zh-CN' && <HelpSelect id="help" value={readingHelp} onChange={setReadingHelp} t={t} />}
        </div>
        <button ref={toggle} type="button" className="icon-btn prefs-toggle" aria-expanded={prefsOpen} aria-controls="prefs" onClick={() => setPrefsOpen((o) => !o)}>
          <Settings2 {...icon} />
          {!connection.online && <CloudOff className="prefs-mark" size={16} strokeWidth={2} aria-hidden="true" />}
          <span className="sr-only">
            {t('menuMore')}
            {connection.online ? '' : `. ${t('noConnection')}`}
          </span>
        </button>
      </header>
      <div id="prefs" className="prefs" hidden={!prefsOpen}>
        <div className="prefs-lang">
          <label htmlFor="lang-nav" className="sr-only">
            {t('lang')}
          </label>
          <LocaleSelect id="lang-nav" />
          {(locale === 'zh-CN' || locale === 'ru') && <HelpSelect id="help-nav" value={readingHelp} onChange={setReadingHelp} t={t} />}
        </div>
        <nav aria-label={t('menuMore')} className="prefs-links">
          <Link to="/pocket">
            <Icon of="saved" size={20} /> {t('pocket')}
          </Link>
          <Link to="/offline">
            <CloudDownload {...icon} size={20} /> {t('offline')}
          </Link>
          <Link to="/settings">
            <Settings2 {...icon} size={20} /> {t('settings')}
          </Link>
        </nav>
        <p className="prefs-status small muted">{connection.text}</p>
      </div>
      <UpdateBar />
      <div className="shell-body">
        <Rail locale={locale} paths={railPaths} active={railActive} />
        <main id="main" ref={main} tabIndex={-1}>
          {activeMacro && tabs.length > 1 && (
            <nav ref={tabBar} className={`subnav ${ownWay ? 'subnav-scene' : ''} ${tabs.length > 3 ? 'subnav-many' : ''}`} aria-label={pick(activeMacro.label)}>
              <ul>
                {tabs.map((ch) => (
                  <li key={ch.route}>
                    <Link to={ch.route} aria-current={ch.route === currentTab ? 'page' : undefined} lang={locale}>
                      {ch.route === '/hanzi' ? (
                        <>
                          <span className="tab-long">
                            {t('hanziLab')} <span lang="zh-CN">(汉字)</span>
                          </span>
                          <span className="tab-short">{pick(ch.label)}</span>
                        </>
                      ) : ch.route === '/dictionary' ? (
                        // On a phone the first word is enough, and the five tabs fit without being cut.
                        <>
                          <span className="tab-long">{pick(ch.label)}</span>
                          <span className="tab-short">{t('words')}</span>
                        </>
                      ) : (
                        pick(ch.label)
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <PageGuard resetKey={location.pathname}>
            <Suspense
              fallback={
                <p className="page muted loading-line" role="status">
                  {t('loading')}
                </p>
              }
            >
              <Outlet />
            </Suspense>
          </PageGuard>
        </main>
      </div>
      <Toaster />
    </div>
  );
}

/** The language of the interface. The first choice follows the device, and says which language that is now. */
export function LocaleSelect({ id }: { id: string }) {
  const { t, locale, mode, setLocale } = useLocale();
  return (
    <select id={id} value={mode} onChange={(e) => setLocale(e.target.value as LocaleMode)}>
      <option value="auto">
        {t('langAuto')}
        {mode === 'auto' && ` (${LOCALE_NAMES[locale]})`}
      </option>
      {UI_LOCALES.map((l) => (
        <option key={l} value={l} lang={l}>
          {LOCALE_NAMES[l]}
        </option>
      ))}
    </select>
  );
}

export function HelpSelect({ id, value, onChange, t }: { id: string; value: ReadingHelp; onChange: (h: ReadingHelp) => void; t: (k: string) => string }) {
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {t('readingHelp')}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as ReadingHelp)}>
        <option value="none">
          {t('readingHelp')}: {t('none')}
        </option>
        <option value="pt-BR">
          {t('readingHelp')}: {t('helpPt')}
        </option>
        <option value="en">
          {t('readingHelp')}: {t('helpEn')}
        </option>
      </select>
    </>
  );
}
