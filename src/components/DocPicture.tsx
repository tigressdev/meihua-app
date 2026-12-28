import { useState } from "react";
import { useContent } from "../content/ContentProvider";
import type { LocalMedia } from "../content/schemas";
import { useLocale } from "../i18n/locale";
import { fileUrl } from "./fileUrl";
import { Zoomable } from "./PhotoViewer";

export { fileUrl };

/** A strip much wider than tall (a panorama) is shown at its own height and slides sideways. */
export const isPanorama = (m: Pick<LocalMedia, "width" | "height">) =>
  m.width / m.height > 3;

export const srcSetOf = (m: LocalMedia) => {
  // A small original gives two equal sizes; listing the same width twice is invalid.
  return [m.thumbnailSrc, m.cardSrc, m.readingSrc]
    .flatMap((s, i) =>
      m.widths.indexOf(m.widths[i]!) === i
        ? [`${fileUrl(s)} ${m.widths[i]}w`]
        : [],
    )
    .join(", ");
};

/** Card-sized file for covers; a panorama needs its full size to fill a short, wide box. */
export const coverSrc = (m: LocalMedia) =>
  fileUrl(isPanorama(m) ? m.readingSrc : m.cardSrc);

/**
 * A documentary photograph or a museum reproduction, saved in the app and labelled as what it is.
 * When the file cannot be read (offline and not downloaded), Meihua's own illustration takes its place
 * and says so, and the photographer is not credited for it.
 */
export function DocPicture({ id, fallback }: { id: string; fallback: string }) {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const [step, setStep] = useState(0);
  const m = c.media.get(id);
  const local = c.localMedia.get(id);
  if (!m) return null;
  const chain: ("photo" | "art")[] = [
    ...(local ? (["photo"] as const) : []),
    ...(fallback ? (["art"] as const) : []),
  ];
  const now = chain[step];
  if (!now) return null;
  const failed = () => setStep((n) => n + 1);
  if (now === "art")
    return (
      <figure className="mh-photo">
        <img
          key="art"
          loading="lazy"
          decoding="async"
          src={fallback}
          alt=""
          onError={failed}
        />
        <figcaption>{t("glossIllustration")}</figcaption>
      </figure>
    );
  const pano = isPanorama(local!);
  const words = (
    <>
      <span className="photo-kind">
        {t(local!.kind === "artwork" ? "artworkLabel" : "photoLabel")}
      </span>{" "}
      <span lang={locale}>{pick(m.caption)}</span> · {m.author} ·{" "}
      <a href={m.licenseUrl} target="_blank" rel="license noopener noreferrer">
        {m.license}
      </a>
    </>
  );
  const img = (
    <Zoomable key="photo" file={local!} alt={pick(m.caption)} credit={words}>
      <img
        loading="lazy"
        decoding="async"
        width={local!.width}
        height={local!.height}
        style={local!.tint ? { backgroundColor: local!.tint } : undefined}
        src={fileUrl(pano ? local!.readingSrc : local!.cardSrc)}
        srcSet={pano ? undefined : srcSetOf(local!)}
        sizes={pano ? undefined : "(min-width: 860px) 700px, 100vw"}
        alt={pick(m.caption)}
        onLoad={(e) => {
          e.currentTarget.style.backgroundColor = "";
        }}
        onError={failed}
      />
    </Zoomable>
  );
  return (
    <figure className={pano ? "mh-photo mh-photo-pano" : "mh-photo"}>
      {pano ? (
        <div
          className="pano"
          tabIndex={0}
          role="group"
          aria-label={t("panorama")}
        >
          {img}
        </div>
      ) : (
        img
      )}
      <figcaption>{words}</figcaption>
    </figure>
  );
}
