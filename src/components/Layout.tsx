import { Search, Settings2, Signpost } from 'lucide-react';
import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { activeChild, macroFor, visibleChildren } from '../content/nav';
import { LOCALES, type Locale } from '../content/schemas';
import { useLocale, type ReadingHelp } from '../i18n/locale';
import { Seal } from './Seal';
import { Rail } from '../meihuaUX/Context';

/** Rail order: Dictionary, Music, My journey, Culture (Helen's UX kit). */
const RAIL = ['dictionary', 'music', 'journey', 'culture'] as const;

const LOCALE_NAMES: Record<Locale, string> = {
  'pt-BR': 'Português',
  en: 'English',
  'zh-CN': '中文',
};

export function Layout() {
  const c = useContent();
  const { t, pick, locale, setLocale, zhHelp, setZhHelp } = useLocale();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const main = useRef<HTMLElement>(null);

  useEffect(() => setPrefsOpen(false), [location.pathname]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (q.trim()) navigate(`/search?q=${encodeURIComponent(q.trim())}`);
  };

  const icon = { size: 24, strokeWidth: 1.7, 'aria-hidden': true } as const;
  const nav = c.nav;
  const active = macroFor(nav, location.pathname);
  const activeMacro = nav.primary.find((m) => m.id === active);
  const tabs = activeMacro ? visibleChildren(nav, activeMacro) : [];
  const currentTab = activeChild(tabs, location.pathname);
  const travel = nav.global.travelShortcut;
  const railPaths = RAIL.map((id) => nav.primary.find((m) => m.id === id)?.route ?? `/${id}`) as [string, string, string, string];
  const railActive = RAIL.indexOf(active as (typeof RAIL)[number]);

  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={() => main.current?.focus()}>
        {t('skip')}
      </a>
      <header className="topbar">
        <Link to="/dictionary" className="brand" aria-label="Meihua · 梅花">
          <Seal />
          <span className="brand-word">Meihua</span>
        </Link>
        <form className="search" role="search" onSubmit={submit}>
          <label htmlFor="q" className="sr-only">
            {t('search')}
          </label>
          <input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search')} autoComplete="off" />
          <button type="submit" className="icon-btn">
            <Search {...icon} />
            <span className="sr-only">{t('search')}</span>
          </button>
        </form>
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
          <select id="lang" value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
            {LOCALES.map((l) => (
              <option key={l} value={l} lang={l}>
                {LOCALE_NAMES[l]}
              </option>
            ))}
          </select>
          {locale === 'zh-CN' && <HelpSelect id="help" value={zhHelp} onChange={setZhHelp} t={t} />}
        </div>
        <button type="button" className="icon-btn prefs-toggle" aria-expanded={prefsOpen} aria-controls="prefs" onClick={() => setPrefsOpen((o) => !o)}>
          <Settings2 {...icon} />
          <span className="sr-only">{t('lang')}</span>
        </button>
      </header>
      <div id="prefs" className="prefs" hidden={!prefsOpen}>
        <label htmlFor="lang-nav" className="sr-only">
          {t('lang')}
        </label>
        <select id="lang-nav" value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
          {LOCALES.map((l) => (
            <option key={l} value={l} lang={l}>
              {LOCALE_NAMES[l]}
            </option>
          ))}
        </select>
        {locale === 'zh-CN' && <HelpSelect id="help-nav" value={zhHelp} onChange={setZhHelp} t={t} />}
      </div>
      <div className="shell-body">
        <Rail locale={locale} paths={railPaths} active={railActive} />
        <main id="main" ref={main} tabIndex={-1}>
          {activeMacro && tabs.length > 1 && (
            <nav className="subnav" aria-label={pick(activeMacro.label)}>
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
                      ) : (
                        pick(ch.label)
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          <Suspense
            fallback={
              <p className="page muted" role="status">
                {t('loading')}
              </p>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}

function HelpSelect({ id, value, onChange, t }: { id: string; value: ReadingHelp; onChange: (h: ReadingHelp) => void; t: (k: string) => string }) {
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
