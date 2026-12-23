import { Play } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useContent } from "../content/ContentProvider";
import { pathsThrough } from "../content/store";
import { useLocale } from "../i18n/locale";
import { Reading } from "../components/Reading";
import { EntryLink } from "../components/EntryLink";
import { Zh } from "../components/Zh";
import { SongMedia, type SongMediaState } from "../audio/SongMedia";
import { SongPlayer, useSongBundle } from "../audio/SongPlayer";

const LAST_LINE = "meihua.song.line";

export function Song() {
  const c = useContent();
  const { t, pick, locale } = useLocale();
  const [params] = useSearchParams();
  const { hash } = useLocation();
  const title = c.entries.get(c.music.title);
  const target = Number(
    params.get("line") ?? hash.match(/^#line-(\d+)$/)?.[1] ?? NaN,
  );
  const refs = useRef(new Map<number, HTMLElement>());
  const playback = c.nav.flags.songPlaybackEnabled !== false;
  const [media, setMedia] = useState<SongMediaState>({
    active: null,
    timed: new Set(),
  });
  const onState = useCallback((s: SongMediaState) => setMedia(s), []);
  const seek = useRef<((lineId: number) => void) | null>(null);
  const mediaLines = useMemo(
    () => c.music.lines.map((l) => ({ id: l.id, zh: l.text["zh-CN"] })),
    [c.music.lines],
  );
  const zhLines = useMemo(() => mediaLines.map((l) => l.zh), [mediaLines]);
  // With Helen's recording present the page is only the listening experience (her request).
  const bundle = useSongBundle(playback ? zhLines : []);
  const bundled = playback && !!bundle;

  useEffect(() => {
    if (!Number.isFinite(target)) return;
    const el = refs.current.get(target);
    if (el) {
      el.scrollIntoView({
        block: "center",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
      el.focus({ preventScroll: true });
    }
    // Kit lines render once the recording check has settled.
  }, [target, bundle]);

  return (
    <article className="page song">
      <h1 className="sr-only">
        <span lang="zh-CN">{title?.text["zh-CN"] ?? ""}</span>
        {title && locale !== "zh-CN" && <span lang={locale}> · {pick(title.text)}</span>}
        <span lang="zh-CN"> · {c.music.artist}</span>
      </h1>
      {!bundled && (
        <p className="song-id muted small">
          <Zh>{title?.text["zh-CN"] ?? ""}</Zh> · <Zh>{c.music.artist}</Zh>
          {title && locale !== "zh-CN" && <span lang={locale}> · {pick(title.text)}</span>}
        </p>
      )}
      {bundled && (
        <SongPlayer
          data={bundle}
          lines={mediaLines}
          onState={onState}
          seekRef={seek}
          target={Number.isFinite(target) ? target : undefined}
        />
      )}
      {!bundled && (playback ? bundle !== undefined : true) && (
        <>
          {(() => {
            const notice = (
              <p className="notice" role="note">
                {c.music.lines.every((l) => l.startMs === null)
                  ? t("syncPending")
                  : null}{" "}
                {t("noAudio")}
              </p>
            );
            return playback ? (
              <>
                {notice}
                <SongMedia
                  lines={mediaLines}
                  onState={onState}
                  seekRef={seek}
                />
              </>
            ) : (
              notice
            );
          })()}

          <ol className="lyric-lines">
            {c.music.lines.map((line) => (
              <li
                key={line.id}
                id={`line-${line.id}`}
                className={`lyric ${target === line.id ? "lyric-current" : ""} ${media.active === line.id ? "lyric-playing" : ""}`}
                tabIndex={-1}
                ref={(el) => {
                  if (el) refs.current.set(line.id, el);
                }}
                aria-current={target === line.id ? "location" : undefined}
              >
                <Reading
                  zh={line.text["zh-CN"]}
                  guide={line.guide}
                  tones={line.tone}
                  size="xl"
                />
                {locale !== "zh-CN" && (
                  <p className="translation" lang={locale}>
                    {pick(line.text)}
                  </p>
                )}
                <ul className="chips" aria-label={t("words")}>
                  {line.vocab.map((id) => {
                    const e = c.entries.get(id);
                    if (!e) return null;
                    const p = pathsThrough(c, id).find((x) => x.step === 0);
                    const q = new URLSearchParams({ ret: `song:${line.id}` });
                    if (p) {
                      q.set("path", String(p.path));
                      q.set("step", "0");
                    }
                    return (
                      <li key={id}>
                        <EntryLink entry={e} to={`/e/${id}?${q}`} />
                      </li>
                    );
                  })}
                </ul>
                {media.timed.has(line.id) && (
                  <button
                    type="button"
                    className="btn btn-small"
                    onClick={() => seek.current?.(line.id)}
                  >
                    <Play size={18} strokeWidth={1.7} aria-hidden="true" />{" "}
                    {t("playFromLine")}
                  </button>
                )}
                <SaveLine id={line.id} active={target === line.id} />
              </li>
            ))}
          </ol>

          <section aria-labelledby="themes">
            <h2 id="themes">{t("themes")}</h2>
            {c.music.themes.map((group, i) => (
              <ul className="chips" key={i}>
                {group.map((id) => {
                  const e = c.entries.get(id);
                  return e ? (
                    <li key={id}>
                      <EntryLink
                        entry={e}
                        to={`/e/${id}?ret=song:${c.music.lines[0]?.id ?? 1}`}
                      />
                    </li>
                  ) : null;
                })}
              </ul>
            ))}
          </section>
          <p>
            <Link to="/routes">{t("routes")} →</Link>
          </p>
        </>
      )}
    </article>
  );
}

function SaveLine({ id, active }: { id: number; active: boolean }) {
  useEffect(() => {
    if (active) sessionStorage.setItem(LAST_LINE, String(id));
  }, [active, id]);
  return null;
}
