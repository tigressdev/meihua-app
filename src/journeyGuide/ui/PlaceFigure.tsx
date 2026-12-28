import { useState } from 'react';
import { fileUrl, isPanorama, srcSetOf } from '../../components/DocPicture';
import type { Place } from '../core/guide';
import { placeShownBy, type PlacePhoto } from '../photos';
import { useWords } from './parts';

/** The photograph of an open place, uncropped, with what it shows, who made it and under which licence. */
export function PlaceFigure({ place, photo }: { place: Place; photo: PlacePhoto }) {
  const { t, locale } = useWords();
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  const { file, record, use } = photo;
  // Not every caption is translated. Readers of Chinese then get the name of the place the picture shows, which may be a neighbour.
  const shows = use === 'subject' ? place : placeShownBy(photo.id);
  const own = photo.caption ? undefined : record.caption[locale] ?? (locale === 'zh-CN' ? shows?.name['zh-CN'] : undefined);
  const caption = own ?? photo.caption ?? record.caption['pt-BR'];
  const lang = own ? locale : 'pt-BR';
  const pano = isPanorama(file);
  const img = (
    <img
      loading="lazy"
      decoding="async"
      width={file.width}
      height={file.height}
      style={file.tint ? { backgroundColor: file.tint } : undefined}
      src={fileUrl(pano ? file.readingSrc : file.cardSrc)}
      srcSet={pano ? undefined : srcSetOf(file)}
      sizes={pano ? undefined : '(min-width: 860px) 560px, 100vw'}
      alt={caption}
      lang={lang}
      onLoad={(e) => {
        e.currentTarget.style.backgroundColor = '';
      }}
      onError={() => setFailed(true)}
    />
  );
  return (
    <figure className={pano ? 'jg-photo mh-photo-pano' : 'jg-photo'}>
      {pano ? (
        <div className="pano" tabIndex={0} role="group" aria-label={t('panorama')}>
          {img}
        </div>
      ) : (
        img
      )}
      <figcaption>
        <span lang={lang}>{caption}</span>
        {photo.note && (
          <span className="small muted" lang="pt-BR">
            {photo.note}
          </span>
        )}
        <span className="jg-photo-credit">
          {t('photoLabel')}: {record.author} ·{' '}
          <a href={record.licenseUrl} target="_blank" rel="license noopener noreferrer">
            {record.license}
          </a>{' '}
          ·{' '}
          <a href={record.url} target="_blank" rel="noopener noreferrer">
            {t('imageSource')}
          </a>
        </span>
        <span className="jg-photo-credit">{t('imageChanges')}</span>
      </figcaption>
    </figure>
  );
}
