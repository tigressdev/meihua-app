import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useLocale } from "../i18n/locale";
import { probeClip } from "./clips";
import {
  activeLine,
  cuesToLines,
  firstStart,
  parseLrc,
  parseSections,
  sectionAt,
  type LineCue,
  type SectionMark,
} from "./lrc";
import { lastRowBefore, parseWordLrc, rowAt, type TimedRow } from "./karaoke";
import { alignRows, SongMapping, tokenAt, validateMapping, type AlignedRow, type Issue } from "./alignment";
import { AlignedLine, LayerControls, loadView } from "./AlignedLine";
import { ownRecording } from "./recording";
import type { SongMediaState } from "./SongMedia";

interface Manifest {
  audio: string;
  words: string;
  kit: string;
  pinyin?: string;
  mapping?: string;
  credit?: string;
  /** "device" in a published build: the recording is not on the server (scripts/build-pwa.mjs). */
  recording?: string;
}
/** One reading per character of a timed row, built by scripts/song_pinyin.py from approved kit data. */
export interface PinyinRow {
  row: number;
  text: string;
  chars: { index: number; char: string; pinyin: string | null }[];
}
export interface SongBundle {
  url: string;
  credit: string;
  rows: TimedRow[];
  cues: LineCue[];
  sections: SectionMark[];
  /** Per timed row; null where the row's characters do not match the timing file (shown without pinyin). */
  pinyin: (string | null)[][] | null;
  /** Multilingual layer (mapping.json) attached to the timed rows; null without the file. */
  aligned: (AlignedRow | null)[] | null;
  alignIssues: Issue[];
  /** tokenId → kit dictionary entry (from scripts/song_pinyin.py). */
  tokenEntries: Record<string, string>;
}
type Loaded = SongBundle;

const DIR = `${import.meta.env.BASE_URL}media/song/`;

async function fetchText(
  url: string,
  expect: "json" | "lrc",
): Promise<string | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const text = await r.text();
    // A missing file comes back as the app's index.html: reject it.
    if (
      expect === "json"
        ? !text.trim().startsWith("{")
        : !text.trim().startsWith("[")
    )
      return null;
    return text;
  } catch {
    return null;
  }
}

/**
 * Readings attach to the timing file's own rows by row number and character index. A row whose text or
 * length differs is left without pinyin (never shifted).
 */
export function attachPinyin(
  rows: TimedRow[],
  data: unknown,
): (string | null)[][] | null {
  const list = (data as { rows?: PinyinRow[] } | null)?.rows;
  if (!Array.isArray(list)) return null;
  return rows.map((r, i) => {
    const p = list.find((x) => x.row === i);
    const chars = r.words.map((w) => w.text).join("");
    if (!p || p.text !== chars || p.chars.length !== chars.length)
      return r.words.map(() => null);
    return p.chars.map((ch, k) =>
      ch.char === chars[k] &&
      typeof ch.pinyin === "string" &&
      !/\d/.test(ch.pinyin)
        ? ch.pinyin
        : null,
    );
  });
}

export async function loadBundle(lines: string[]): Promise<Loaded | null> {
  const m = await fetchText(`${DIR}manifest.json`, "json");
  if (!m) return null;
  let man: Manifest;
  try {
    man = JSON.parse(m) as Manifest;
  } catch {
    return null;
  }
  const safe = (f: unknown) => typeof f === "string" && /^[\w.-]+$/.test(f);
  if (!safe(man.audio) || !safe(man.words) || !safe(man.kit)) return null;
  const url = `${DIR}${man.audio}`;
  const [ok, words, kit] = await Promise.all([
    // A published build has no recording: then only the reader's own copy, kept on the device, counts.
    man.recording === "device" ? ownRecording().then((own) => !!own && probeClip(url)) : probeClip(url),
    fetchText(`${DIR}${man.words}`, "lrc"),
    fetchText(`${DIR}${man.kit}`, "lrc"),
  ]);
  if (!ok || !words || !kit) return null;
  const [pinyinText, mappingText] = await Promise.all([
    safe(man.pinyin) ? fetchText(`${DIR}${man.pinyin}`, "json") : null,
    safe(man.mapping) ? fetchText(`${DIR}${man.mapping}`, "json") : null,
  ]);
  try {
    const rows = parseWordLrc(words);
    let pinyin: (string | null)[][] | null = null;
    let tokenEntries: Record<string, string> = {};
    try {
      const pj = pinyinText ? (JSON.parse(pinyinText) as { tokenEntries?: Record<string, string> }) : null;
      pinyin = pj ? attachPinyin(rows, pj) : null;
      if (pj?.tokenEntries && typeof pj.tokenEntries === "object") tokenEntries = pj.tokenEntries;
    } catch {
      pinyin = null;
    }
    let aligned: (AlignedRow | null)[] | null = null;
    let alignIssues: Issue[] = [];
    if (mappingText) {
      try {
        const parsed = SongMapping.safeParse(JSON.parse(mappingText));
        if (parsed.success) {
          const r = alignRows(parsed.data, rows);
          aligned = r.rows;
          alignIssues = [...validateMapping(parsed.data), ...r.issues];
        } else alignIssues = [{ level: "error", where: "mapping.json", detail: parsed.error.issues[0]?.message ?? "schema" }];
      } catch {
        alignIssues = [{ level: "error", where: "mapping.json", detail: "invalid JSON" }];
      }
    }
    return {
      url,
      credit: typeof man.credit === "string" ? man.credit : "",
      rows,
      cues: cuesToLines(parseLrc(kit), lines),
      sections: parseSections(kit),
      pinyin,
      aligned,
      alignIssues,
      tokenEntries,
    };
  } catch {
    return null;
  }
}

/** undefined while loading, null when no bundle is present. */
export function useSongBundle(lines: string[], version = 0): SongBundle | null | undefined {
  const [data, setData] = useState<SongBundle | null | undefined>(undefined);
  const key = lines.join("|");
  useEffect(() => {
    let alive = true;
    void loadBundle(key.split("|")).then((d) => alive && setData(d));
    return () => {
      alive = false;
    };
  }, [key, version]);
  return data;
}

/**
 * The recording in public/media/song with Helen's word-by-word timing, shown as she supplied it, and
 * pinyin under the large line (her request for this page only). One clock: the audio element's time.
 */
export function SongPlayer({
  data,
  lines,
  onState,
  seekRef,
  target,
  verse,
}: {
  data: SongBundle;
  lines: { id: number; zh: string }[];
  onState: (s: SongMediaState) => void;
  seekRef: RefObject<((lineId: number) => void) | null>;
  /** Kit line id from a return token (?line=N): the first timed row that sings it is shown and focused. */
  target?: number;
  /** Verse id from a saved passage (?verse=v03): its first sung occurrence is shown and focused. */
  verse?: string;
}) {
  const { t } = useLocale();
  const [now, setNow] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const rowRefs = useRef(new Map<number, HTMLElement>());
  const [view, setView] = useState(loadView);
  // Smooth word highlight while playing; timeupdate alone fires only about four times a second.
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    let raf = 0;
    const tick = () => {
      setNow(a.currentTime * 1000);
      if (!a.paused) raf = requestAnimationFrame(tick);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    a.addEventListener("play", start);
    a.addEventListener("seeked", tick);
    a.addEventListener("timeupdate", tick);
    return () => {
      cancelAnimationFrame(raf);
      a.removeEventListener("play", start);
      a.removeEventListener("seeked", tick);
      a.removeEventListener("timeupdate", tick);
    };
  }, [data]);

  const kitIdx = data ? activeLine(data.cues, now) : -1;
  const timedKey = data
    ? lines
        .map((_, i) => (data.cues.some((c) => c.line === i) ? 1 : 0))
        .join("")
    : "";
  useEffect(() => {
    if (!data) return;
    onState({
      active: kitIdx >= 0 ? lines[kitIdx]!.id : null,
      timed: new Set(
        lines.filter((_, i) => timedKey[i] === "1").map((l) => l.id),
      ),
    });
  }, [data, kitIdx, lines, onState, timedKey]);

  const seekTo = (ms: number) => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = ms / 1000;
    setNow(ms);
    void a.play().catch(() => undefined);
  };
  useEffect(() => {
    seekRef.current = (lineId: number) => {
      const s = firstStart(
        data.cues,
        lines.findIndex((l) => l.id === lineId),
      );
      if (s !== null) seekTo(s);
    };
  });

  const targetRow = useMemo(() => {
    if (verse) return data.aligned?.findIndex((r) => r?.verse.verseId === verse) ?? -1;
    if (target === undefined || !Number.isFinite(target)) return -1;
    const s = firstStart(
      data.cues,
      lines.findIndex((l) => l.id === target),
    );
    return s === null
      ? -1
      : data.rows.findIndex((r) => r.startMs <= s && s < r.endMs);
  }, [data, lines, target, verse]);
  useEffect(() => {
    const el = rowRefs.current.get(targetRow);
    if (!el) return;
    el.scrollIntoView({
      block: "center",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
    el.focus({ preventScroll: true });
  }, [targetRow]);

  const { row, word } = rowAt(data.rows, now);
  const section0 = sectionAt(data.sections, now);
  // Between two sung rows keep the previous one on screen (no flicker); during the solo show the solo.
  const shownRow = row >= 0 ? row : section0 === "instrumental" ? -1 : lastRowBefore(data.rows, now);
  const aligned = shownRow >= 0 ? (data.aligned?.[shownRow] ?? null) : null;
  const section = sectionAt(data.sections, now);
  const focusRow = row >= 0 ? row : lastRowBefore(data.rows, now);
  const groups: { section: string | null; rows: number[] }[] = [];
  data.rows.forEach((r, i) => {
    const s = sectionAt(data.sections, r.startMs);
    const g = groups[groups.length - 1];
    if (g && g.section === s) g.rows.push(i);
    else groups.push({ section: s, rows: [i] });
  });

  return (
    <section className="karaoke" aria-label={t("listenSong")}>
      {data.credit && <p className="muted small song-credit">{data.credit}</p>}
      <audio
        ref={audio}
        src={data.url}
        controls
        preload="metadata"
      />
      <p className="song-section">
        {t("section")}:{" "}
        <strong>{section ? t(`section_${section}`) : "—"}</strong>
      </p>
      {data.aligned && <LayerControls view={view} setView={setView} />}
      <div className={`karaoke-now ${aligned ? "karaoke-now-aligned" : ""}`} aria-hidden={aligned ? undefined : true}>
        {aligned ? (
          <AlignedLine
            key={aligned.occurrenceId}
            row={aligned}
            timed={data.rows[shownRow]!}
            word={row >= 0 ? word : -1}
            activeToken={row >= 0 ? tokenAt(aligned, now) : -1}
            view={view}
            now={now}
            entries={data.tokenEntries}
            onSeek={seekTo}
          />
        ) : row >= 0 ? (
          <KaraokeRow
            r={data.rows[row]!}
            word={word}
            now={now}
            big
            pinyin={data.pinyin?.[row] ?? null}
          />
        ) : (
          <p className="karaoke-rest">
            {section === "instrumental" ? t("section_instrumental") : "…"}
          </p>
        )}
      </div>
      <section className="karaoke-all" aria-labelledby="all-h">
        <h3 id="all-h" className="sr-only">
          {t("fullLyrics")}
        </h3>
        {groups.map((g, gi) => (
          <div key={gi}>
            {g.section && (
              <p className="eyebrow">{t(`section_${g.section}`)}</p>
            )}
            <ol className="karaoke-list">
              {g.rows.map((i) => {
                const r = data.rows[i]!;
                return (
                  <li
                    key={i}
                    aria-current={i === row ? "true" : undefined}
                    className={`${i === focusRow ? "karaoke-focus" : ""} ${i === targetRow ? "karaoke-target" : ""}`}
                    id={i === targetRow ? (verse ? `verse-${verse}` : `line-${target}`) : undefined}
                    tabIndex={-1}
                    ref={(el) => {
                      if (el) rowRefs.current.set(i, el);
                    }}
                  >
                    <button
                      type="button"
                      className="karaoke-line"
                      onClick={() => seekTo(r.startMs)}
                    >
                      <KaraokeRow
                        r={r}
                        word={i === row ? word : -1}
                        now={now}
                      />
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </section>
    </section>
  );
}

function KaraokeRow({
  r,
  word,
  now,
  big = false,
  pinyin = null,
}: {
  r: TimedRow;
  word: number;
  now: number;
  big?: boolean;
  pinyin?: (string | null)[] | null;
}) {
  const cls = (i: number, w: TimedRow["words"][number]) =>
    i === word
      ? "kw kw-now"
      : w.endMs <= now && now >= r.startMs && now < r.endMs
        ? "kw kw-sung"
        : "kw";
  return (
    <span
      className={`karaoke-row ${big ? "karaoke-big" : ""} ${pinyin ? "has-ruby" : ""}`}
      lang="zh-Hant"
    >
      {r.words.map((w, i) =>
        pinyin ? (
          // Same word index and timestamps as the hanzi: the reading follows the one clock.
          <ruby key={i} className={cls(i, w)}>
            {w.text}
            <rt lang="zh-Latn-pinyin">{pinyin[i] ?? "\u00a0"}</rt>
          </ruby>
        ) : (
          <span key={i} className={cls(i, w)}>
            {w.text}
          </span>
        ),
      )}
    </span>
  );
}
