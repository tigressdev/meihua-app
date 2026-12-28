import { ArrowLeft } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { domainsForReturn } from '../content/domains';
import { Need } from '../content/Need';
import { useLocale } from '../i18n/locale';
import { forPlace } from '../meihuaJourney/words';
import type { Content } from '../content/store';

export interface ReturnTarget {
  to: string;
  label: string;
}

/** An unfinished practice, or the practice page when the id is not one of ours. */
const practiceAt = (id = '') => `/dictionary/review${/^[\w-]{1,64}$/.test(id) ? `?s=${id}` : ''}`;

/** Resolves the opaque ret token carried through exploration. Unknown tokens are ignored. */
export function resolveReturn(token: string | null, c: Content, t: (k: string) => string, pick: (x: { 'pt-BR': string; en: string; 'zh-CN': string }) => string): ReturnTarget | null {
  if (!token) return null;
  const [kind, arg] = token.split(':');
  if (kind === 'song' && arg && /^\d+$/.test(arg) && c.music.lines.some((l) => String(l.id) === arg))
    return { to: `/song?line=${arg}#line-${arg}`, label: t('returnSong') };
  // A word picked in the recording comes back to the verse it was picked in.
  if (kind === 'song' && arg && c.songVerses.some((v) => v.id === arg)) return { to: `/song?verse=${arg}`, label: t('returnSong') };
  if (kind === 'city' && arg && c.cityIds.has(arg)) {
    const e = c.entries.get(arg);
    return { to: `/journey/${arg}`, label: `${t('returnTo')} ${e ? e.text['zh-CN'] : ''}` };
  }
  if (kind === 'poi' && arg) {
    const place = forPlace(arg, c.entries);
    if (place?.items.length) return { to: place.toWords, label: `${t('returnTo')} ${place.meta.zh}` };
  }
  if (kind === 'scene' && arg) {
    const s = c.scenes.find((x) => x.id === arg);
    if (s) return { to: `/travel/${s.id}`, label: `${t('returnTo')} ${pick(s.title)}` };
  }
  if (kind === 'practice') return { to: practiceAt(arg), label: t('px_return') };
  if (kind === 'routes') return { to: '/routes', label: `${t('returnTo')} ${t('routes')}` };
  if (kind === 'culture' && arg) {
    const a = c.articles.find((x) => x.id === arg);
    if (a) return { to: `/culture/${a.topicKey}/${a.id}`, label: `${t('returnTo')} ${pick(a.title)}` };
    const topic = c.culture.find((x) => x.key === arg);
    if (topic) return { to: `/culture/${topic.key}`, label: `${t('returnTo')} ${pick(topic.title)}` };
  }
  return null;
}

/** Where a well-formed token leads when the place's name cannot be read (its content failed to load). */
export function plainReturn(token: string | null): string | null {
  const [kind, arg = ''] = (token ?? '').split(':');
  if (!/^[\w-]*$/.test(arg)) return null;
  if (kind === 'song' && /^\d+$/.test(arg)) return `/song?line=${arg}#line-${arg}`;
  if (kind === 'song' && /^v\d{2}$/.test(arg)) return `/song?verse=${arg}`;
  if (kind === 'scene' && arg) return `/travel/${arg}`;
  if (kind === 'culture') return '/culture';
  return null;
}

export function ReturnBar() {
  const [params] = useSearchParams();
  const token = params.get('ret');
  const { t } = useLocale();
  if (!token) return null;
  const plain = plainReturn(token);
  return (
    <Need domains={domainsForReturn(token)} loading={null} failed={plain ? <ReturnLink target={{ to: plain, label: t('back') }} /> : null}>
      <NamedReturn token={token} />
    </Need>
  );
}

function NamedReturn({ token }: { token: string }) {
  const c = useContent();
  const { t, pick } = useLocale();
  const target = resolveReturn(token, c, t, pick);
  return target && <ReturnLink target={target} />;
}

function ReturnLink({ target }: { target: ReturnTarget }) {
  const { t } = useLocale();
  return (
    <nav className="return-bar" aria-label={t('back')}>
      <Link to={target.to} className="btn btn-return">
        <ArrowLeft size={24} strokeWidth={1.7} aria-hidden="true" />
        <span>{target.label}</span>
      </Link>
    </nav>
  );
}
