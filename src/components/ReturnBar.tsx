import { ArrowLeft } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';
import type { Content } from '../content/store';

export interface ReturnTarget {
  to: string;
  label: string;
}

/** Resolves the opaque ret token carried through exploration. Unknown tokens are ignored. */
export function resolveReturn(token: string | null, c: Content, t: (k: string) => string, pick: (x: { 'pt-BR': string; en: string; 'zh-CN': string }) => string): ReturnTarget | null {
  if (!token) return null;
  const [kind, arg] = token.split(':');
  if (kind === 'song' && arg && /^\d+$/.test(arg) && c.music.lines.some((l) => String(l.id) === arg))
    return { to: `/song?line=${arg}#line-${arg}`, label: t('returnSong') };
  if (kind === 'city' && arg && c.cityIds.has(arg)) {
    const e = c.entries.get(arg);
    return { to: `/journey/${arg}`, label: `${t('returnTo')} ${e ? e.text['zh-CN'] : ''}` };
  }
  if (kind === 'scene' && arg) {
    const s = c.scenes.find((x) => x.id === arg);
    if (s) return { to: `/travel/${s.id}`, label: `${t('returnTo')} ${pick(s.title)}` };
  }
  if (kind === 'routes') return { to: '/routes', label: `${t('returnTo')} ${t('routes')}` };
  if (kind === 'culture' && arg) {
    const a = c.articles.find((x) => x.id === arg);
    if (a) return { to: `/culture/${a.topicKey}/${a.id}`, label: `${t('returnTo')} ${pick(a.title)}` };
    const topic = c.culture.find((x) => x.key === arg);
    if (topic) return { to: `/culture/${topic.key}`, label: `${t('returnTo')} ${pick(topic.title)}` };
  }
  return null;
}

export function ReturnBar() {
  const [params] = useSearchParams();
  const c = useContent();
  const { t, pick } = useLocale();
  const target = resolveReturn(params.get('ret'), c, t, pick);
  if (!target) return null;
  return (
    <nav className="return-bar" aria-label={t('back')}>
      <Link to={target.to} className="btn btn-return">
        <ArrowLeft size={24} strokeWidth={1.7} aria-hidden="true" />
        <span>{target.label}</span>
      </Link>
    </nav>
  );
}
