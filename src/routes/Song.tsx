import { Play } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { useContent } from "../content/ContentProvider";
import { useLocale } from "../i18n/locale";
import { Reading } from "../components/Reading";
import { LexemeList } from "../components/InlineLexeme";
import { Zh } from "../components/Zh";
import { BringRecording } from "../audio/BringRecording";
import { songTiming, type SongTiming } from "../audio/recording";
import { SongMedia, type SongMediaState } from "../audio/SongMedia";
import { SongPlayer, useSongBundle } from "../audio/SongPlayer";
import { useAppOffline } from "../offline/worker";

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
  const verse = params.get("verse")?.match(/^v\d{2}$/)?.[0];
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
  const [brought, setBrought] = useState(0);
  const bundle = useSongBundle(playback ? zhLines : [], brought);
  const bundled = playback && !!bundle;
  // Published without the recording, but with its timing: her own copy can take its place on the device.
  const { ready } = useAppOffline();
  const [timing, setTiming] = useState<SongTiming | null>(null);
  const bare = playback && bundle === null;
  useEffect(() => {
    if (bare) void songTiming().then(setTiming);
  }, [bare]);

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
          verse={verse}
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
            if (timing && ready) return <BringRecording timing={timing} onKept={() => setBrought((n) => n + 1)} />;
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
                <LexemeList ids={line.vocab} ret={`song:${line.id}`} label={t("words")} study />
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
              <LexemeList key={i} ids={group} ret={`song:${c.music.lines[0]?.id ?? 1}`} />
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
