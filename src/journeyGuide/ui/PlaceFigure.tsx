import { useState } from 'react';
import { fileUrl, isPanorama } from '../../components/DocPicture';
import { Zoomable } from '../../components/PhotoViewer';
import type { Trilingual } from '../../content/schemas';
import type { UiLocale } from '../../i18n/preferences';
import type { Place } from '../core/guide';
import { placeShownBy, type PlacePhoto, type PlaceScene } from '../photos';
import { captionOf, photoNoteOf } from '../words';
import { useWords } from './parts';

interface Text {
  lang: string;
  text: string;
}

/** Not every caption is translated. Readers of Chinese then get the name of the place the picture shows, which may be a neighbour. */
function wordsOfPhoto(place: Place, photo: PlacePhoto, locale: UiLocale, pick: (text: Trilingual) => string): { caption: Text; note?: Text } {
  const { record } = photo;
  const lang = locale === 'ru' ? 'ru' : 'en';
  const shows = photo.use === 'subject' ? place : placeShownBy(photo.id);
  const zh = locale === 'zh-CN' && !photo.caption ? (record.caption['zh-CN'] ?? shows?.name['zh-CN']) : undefined;
  const pt = photo.caption ?? record.caption['pt-BR'];
  const translated = captionOf(photo.caption ? place.id : photo.id, locale) ?? (record.caption.en ? pick({ 'zh-CN': '', ...record.caption, en: record.caption.en }) : undefined);
  const caption = locale === 'pt-BR' ? undefined : zh ? { lang: 'zh-CN', text: zh } : translated ? { lang, text: translated } : undefined;
  const note = photo.note && (locale === 'pt-BR' ? photo.note : photoNoteOf(place.id, locale));
  return { caption: caption ?? { lang: 'pt-BR', text: pt }, note: note ? { lang: locale === 'pt-BR' ? locale : lang, text: note } : undefined };
}

/** The photograph of an open place, uncropped, with what it shows, who made it and under which licence. */
export function PlaceFigure({ place, photo }: { place: Place; photo: PlacePhoto }) {
  const { locale, pick } = useWords();
  return <Figure of={photo} {...wordsOfPhoto(place, photo, locale, pick)} />;
}

/** A landscape of the region. It has its own note, because it does not identify the place. */
export function SceneFigure({ scene, onLost }: { scene: PlaceScene; onLost?: () => void }) {
  const { locale } = useWords();
  const lang = locale === 'zh-CN' && !scene.note['zh-CN'] ? 'en' : locale;
  return <Figure of={scene} scenic onLost={onLost} caption={{ lang: locale, text: scene.record.caption[locale] }} note={{ lang, text: scene.note[lang] ?? scene.note.en }} />;
}

interface FigureProps {
  of: Pick<PlacePhoto, 'file' | 'id'> & { record: { author: string; license: string; licenseUrl: string; url: string } };
  caption: Text;
  note?: Text;
  scenic?: boolean;
  /** The file could not be read, and nothing is shown for it. */
  onLost?: () => void;
}
function Figure({ of, caption, note, scenic, onLost }: FigureProps) {
  const { t } = useWords();
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  const { file, record } = of;
  const pano = isPanorama(file);
  const words = (
    <>
      <span lang={caption.lang}>{caption.text}</span>
      {note && (
        <span className="small muted" lang={note.lang}>
          {note.text}
        </span>
      )}
      <details className="mh-rights">
        <summary>
          {record.author} · {record.license}
        </summary>
        <span className="jg-photo-credit">
          {t(scenic ? 'landscapeLabel' : 'photoLabel')}:{' '}
          <a href={record.licenseUrl} target="_blank" rel="license noopener noreferrer">
            {record.license}
          </a>{' '}
          ·{' '}
          <a href={record.url} target="_blank" rel="noopener noreferrer">
            {t('imageSource')}
          </a>
        </span>
        <span className="jg-photo-credit">{t('imageChanges')}</span>
      </details>
    </>
  );
  const img = (
    <Zoomable file={file} alt={caption.text} lang={caption.lang} credit={words}>
      <img
        loading="lazy"
        decoding="async"
        width={file.width}
        height={file.height}
        style={file.tint ? { backgroundColor: file.tint } : undefined}
        src={fileUrl(pano ? file.readingSrc : file.cardSrc)}
        alt={caption.text}
        lang={caption.lang}
        onLoad={(e) => {
          e.currentTarget.style.backgroundColor = '';
        }}
        onError={() => {
          setFailed(true);
          onLost?.();
        }}
      />
    </Zoomable>
  );
  return (
    <figure className={pano ? 'jg-photo mh-photo-pano' : 'jg-photo'} data-scenic={scenic || undefined}>
      {pano ? (
        <div className="pano" tabIndex={0} role="group" aria-label={t('panorama')}>
          {img}
        </div>
      ) : (
        img
      )}
      <figcaption>{words}</figcaption>
    </figure>
  );
}

/** Meihua's own drawing of the city, said to be one, for a place nobody has published a free photograph of. */
export function PlaceArt({ src }: { src: string }) {
  const { t } = useWords();
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return (
    <figure className="jg-photo" data-art>
      <img loading="lazy" decoding="async" src={src} alt="" onError={() => setFailed(true)} />
      <figcaption>
        <span>{t('glossIllustration')}</span>
        <span className="small muted">{t('jg_artNote')}</span>
      </figcaption>
    </figure>
  );
}
