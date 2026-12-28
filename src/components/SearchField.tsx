import { Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { askedNow } from '../content/address';
import { useLocale } from '../i18n/locale';

const icon = { size: 22, strokeWidth: 1.7, 'aria-hidden': true } as const;

/**
 * The one search of the app. On the dictionary it filters the list as it is typed; from any other page, Enter
 * takes the question there. What is typed stays here and the address follows, so that no letter is lost.
 */
export function SearchField() {
  const { t } = useLocale();
  const { pathname, search, state } = useLocation();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const here = pathname === '/dictionary';
  const asked = here ? (new URLSearchParams(search).get('q') ?? '') : '';
  const [q, setQ] = useState(asked);
  useEffect(() => {
    if (document.activeElement !== input.current) setQ(asked);
  }, [asked, pathname]);

  const ask = (value: string) => {
    setQ(value);
    if (!here) return;
    const next = askedNow({ pathname, search });
    if (value.trim()) next.set('q', value);
    else next.delete('q');
    void navigate({ search: next.toString() }, { replace: true, state });
  };
  return (
    <form
      className="search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const said = q.trim();
        // The glass beside an empty field leads into it.
        if (!said) return input.current?.focus();
        // Puts the keyboard away, so that the results have the whole screen.
        input.current?.blur();
        if (!here) void navigate(`/dictionary?q=${encodeURIComponent(said)}`);
      }}
    >
      <button type="submit" className="icon-btn">
        <Search {...icon} />
        <span className="sr-only">{t('search')}</span>
      </button>
      <label htmlFor="q" className="sr-only">
        {t('search')}
      </label>
      <input ref={input} id="q" type="search" enterKeyHint="search" value={q} onChange={(e) => ask(e.target.value)} placeholder={t('search')} autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} />
      {here && q && (
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            ask('');
            input.current?.focus();
          }}
        >
          <X {...icon} />
          <span className="sr-only">
            {t('clear')}: {t('search')}
          </span>
        </button>
      )}
    </form>
  );
}
