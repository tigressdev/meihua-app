import { Link } from 'react-router-dom';
import { useContent } from '../content/ContentProvider';
import { componentRouteHops } from '../content/slice';
import { useLocale } from '../i18n/locale';
import { Zh } from '../components/Zh';
import { ContextGlossary } from '../meihuaUX/integration';

export function RoutesPage() {
  const c = useContent();
  const { t } = useLocale();
  const hops = componentRouteHops(c);
  return (
    <div className="page">
      <h1>{t('routes')}</h1>
      <ol className="route-cards">
        {c.graph.paths.map((p, i) => (
          <li key={i}>
            <Link className="route-card" to={`/e/${p[0]}?path=${i}&step=0`}>
              <span className="eyebrow">
                {t('route')} {i + 1}
              </span>
              <Zh className="route-zh">{p.map((id) => c.entries.get(id)?.text['zh-CN']).join(' → ')}</Zh>
            </Link>
          </li>
        ))}
      </ol>
      <section aria-labelledby="route-words">
        <h2 id="route-words">{t('routeWords')}</h2>
        <ContextGlossary ids={c.graph.paths.flat()} context={{ kind: 'routes' }} ret="routes" />
      </section>
      {hops && (
        <section aria-labelledby="comp-route">
          <h2 id="comp-route">{t('components')}</h2>
          <ol className="hop-list">
            {hops.map((h) => (
              <li key={h.from + h.to}>
                <Link to={`/g/${encodeURIComponent(h.from)}`}>
                  <Zh className="hanzi-md">{h.from}</Zh>
                </Link>
                <span aria-hidden="true"> → </span>
                <Link to={`/g/${encodeURIComponent(h.to)}`}>
                  <Zh className="hanzi-md">{h.to}</Zh>
                </Link>
                <span className="muted small"> · {h.via === 'occurrence' ? t('appearsIn') : t('components')}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}
