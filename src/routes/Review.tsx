import { useContent } from '../content/ContentProvider';
import { useLocale } from '../i18n/locale';

/** Unresolved data is reported here and the dependent feature stays hidden. */
export function Review() {
  const c = useContent();
  const { t } = useLocale();
  return (
    <div className="page">
      <h1>{t('reviewReport')}</h1>
      <p className="muted">
        Kit {c.version.kit} · {c.version.status} · {c.version.content}
      </p>
      <table className="review">
        <thead>
          <tr>
            <th scope="col">Area</th>
            <th scope="col">Ref</th>
            <th scope="col">Detail</th>
          </tr>
        </thead>
        <tbody>
          {c.review.map((r, i) => (
            <tr key={i}>
              <td>{r.area}</td>
              <td>{r.ref}</td>
              <td>{r.detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
