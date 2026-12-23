/**
 * Editorial review utility for the song layer: `npm run song:check`.
 * Reads public/media/song (timing, mapping, kit-based readings), checks it and writes
 * reports/song-review.json. Fix segmentation or glosses in mapping.json (bump schemaVersion or
 * keep a dated copy) and run it again. Skipped when the song folder is absent.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { alignRows, SongMapping, validateMapping } from './alignment';
import { parseWordLrc } from './karaoke';
import { cuesToLines, parseLrc } from './lrc';

const dir = join(process.cwd(), 'public', 'media', 'song');
const has = existsSync(join(dir, 'mapping.json')) && existsSync(join(dir, 'words.lrc'));

describe.skipIf(!has)('song layer review', () => {
  const read = (f: string) => readFileSync(join(dir, f), 'utf8');
  const rows = has ? parseWordLrc(read('words.lrc')) : [];
  const mapping = has ? SongMapping.parse(JSON.parse(read('mapping.json'))) : null;
  const kitReadings = has && existsSync(join(dir, 'pinyin.json')) ? (JSON.parse(read('pinyin.json')) as { rows: { text: string; chars: { char: string; pinyin: string | null }[] }[] }) : null;

  it('matches all occurrences to the timed rows, covers every character, keeps timing intact', () => {
    const m = mapping!;
    const fileIssues = validateMapping(m);
    const { rows: aligned, issues } = alignRows(m, rows);
    const all = [...fileIssues, ...issues];

    // Timing integrity: token times are the timed words' own times, inside their row, in order.
    const timing: string[] = [];
    aligned.forEach((a, i) => {
      if (!a) return;
      const r = rows[i]!;
      let last = -1;
      for (const t of a.tokens) {
        if (t.startMs < r.startMs || t.endMs > r.endMs || t.startMs >= t.endMs || t.startMs < last) timing.push(`${a.occurrenceId} ${t.token.tokenId}`);
        last = t.endMs;
      }
    });

    // The JSON's own timestamps are diagnostics only: report how far they are from the app timeline.
    const drift = m.occurrences.map((o, i) => ({
      occurrenceId: o.occurrenceId,
      maxDiffMs: Math.max(0, ...(o.characters ?? []).map((ch) => Math.abs(ch.startMs - (rows[i]?.words[ch.index]?.startMs ?? ch.startMs)))),
    }));

    // Pinyin in the file vs readings built from the kit's approved data.
    const pinyinDiffs: { verseId: string; char: string; kit: string | null; mapping: string }[] = [];
    if (kitReadings) {
      const seen = new Set<string>();
      m.occurrences.forEach((o, i) => {
        if (seen.has(o.verseId)) return;
        seen.add(o.verseId);
        const v = m.verses.find((x) => x.verseId === o.verseId)!;
        const syl = v.tokens.flatMap((t) => t.phonetics.pinyin.trim().split(/\s+/));
        kitReadings.rows[i]?.chars.forEach((ch, k) => {
          if (ch.pinyin !== syl[k]) pinyinDiffs.push({ verseId: v.verseId, char: ch.char, kit: ch.pinyin, mapping: syl[k] ?? '' });
        });
      });
    }
    const noGloss = m.verses.flatMap((v) => v.tokens.filter((t) => !t.semantic?.en).map((t) => t.tokenId));
    const kitLines = cuesToLines(parseLrc(read('kit.lrc')), ['雪花飘飘', '北风萧萧']).filter((c) => c.line !== null).length;

    const report = {
      generated: new Date().toISOString(),
      mappingVersion: m.schemaVersion,
      mappingStatus: m.quality?.status ?? null,
      occurrences: m.occurrences.length,
      timedRows: rows.length,
      matchedOccurrences: aligned.filter(Boolean).length,
      charactersCovered: aligned.reduce((n, a) => n + (a ? [...a.verse.hanziTraditional].length : 0), 0),
      kitLineCues: kitLines,
      issues: all,
      timingProblems: timing,
      jsonTimestampDrift: drift,
      pinyinDifferencesFromKit: pinyinDiffs,
      tokensWithoutGloss: noGloss,
      draftLayers: ['pt-BR', 'ru'],
      notes: m.quality?.notes ?? [],
    };
    mkdirSync(join(process.cwd(), 'reports'), { recursive: true });
    writeFileSync(join(process.cwd(), 'reports', 'song-review.json'), JSON.stringify(report, null, 2));
    console.log(
      `song:check — ${report.matchedOccurrences}/${report.occurrences} occurrences, ${report.charactersCovered} characters, ` +
        `${all.filter((x) => x.level === 'error').length} errors, ${all.filter((x) => x.level === 'warn').length} warnings, ` +
        `${pinyinDiffs.length} pinyin differences from kit data → reports/song-review.json`,
    );

    expect(report.matchedOccurrences).toBe(20);
    expect(report.timedRows).toBe(20);
    expect(all.filter((x) => x.level === 'error')).toEqual([]);
    expect(timing).toEqual([]);
    expect(kitLines).toBe(4);
  });
});
