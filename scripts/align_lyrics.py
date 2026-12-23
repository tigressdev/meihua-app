#!/usr/bin/env python3
"""Align a listener's word-by-word LRC to the kit's lyric lines (timing only).

The kit text stays authoritative: the output LRC carries the kit's simplified lines, never the
file's text. Lines are matched after a traditional→simplified conversion used for matching only
(pip install opencc-python-reimplemented). Lines the kit does not have are not exported; their
starts become pauses so the highlight stops. Long line-final words (the timing tool folds
instrumental stretches into them) are capped at the average word duration of the song.

Usage: python -I scripts/align_lyrics.py WORDS.lrc public/content/music.json [SECTIONS] > OUT.lrc
SECTIONS (optional, from the listener's own lyric sheet): rows of the timing file, 1-based,
e.g. "verse@1,chorus@9,instrumental@14+,chorus@15" ("+" = at the capped end of that row).
They become "#verse" / "#chorus" / "#instrumental" rows: timing markers, never lyrics.
"""
import json, re, statistics, sys
from pathlib import Path

try:
    from opencc import OpenCC
    t2s = OpenCC('t2s').convert
except ImportError:
    sys.exit('Install opencc-python-reimplemented (matching only).')

TAG = re.compile(r'<(\d+):(\d+(?:\.\d+)?)>([^<]*)')
LINE = re.compile(r'^\[(\d+):(\d+(?:\.\d+)?)\](.*)$')
ms = lambda m, s: round(60000 * int(m) + 1000 * float(s))
norm = lambda s: re.sub(r'[\s\W_]+', '', t2s(s))


def parse(path):
    rows = []
    for raw in Path(path).read_text(encoding='utf-8-sig').splitlines():
        m = LINE.match(raw.strip())
        if not m:
            continue
        words = [(ms(a, b), w.strip()) for a, b, w in TAG.findall(m.group(3)) if w.strip()]
        if not words:
            words = [(ms(m.group(1), m.group(2)), ch) for ch in re.sub(r'<.*?>', '', m.group(3)).strip()]
        rows.append(words)
    rows.sort(key=lambda r: r[0][0])
    return rows


def main(lrc, music, sections=''):
    rows = parse(lrc)
    row_end = []
    kit = json.loads(Path(music).read_text(encoding='utf-8'))['lines']
    # Average word length from words that are followed by another word in the same line.
    inner = [b[0] - a[0] for r in rows for a, b in zip(r, r[1:])]
    avg = round(statistics.mean(inner))
    cues = []  # (startMs, kit line index or None)
    report = []
    for i, words in enumerate(rows):
        nxt = rows[i + 1][0][0] if i + 1 < len(rows) else None
        last_end = min(words[-1][0] + avg, nxt) if nxt else words[-1][0] + avg
        row_end.append(last_end)
        chars = ''.join(norm(w) for _, w in words)
        starts = []  # start time of each normalised char
        for t, w in words:
            starts += [t] * len(norm(w))
        pos = 0
        matched = False
        for k, line in enumerate(kit):
            target = norm(line['text']['zh-CN'])
            j = chars.find(target, pos)
            if target and j >= 0:
                cues.append((starts[j], k))
                pos = j + len(target)
                matched = True
                report.append(f"{starts[j]/1000:7.2f}s  kit line {line['id']}  {line['text']['zh-CN']}")
        cues.append((last_end, None))
        if not matched:
            report.append(f"{words[0][0]/1000:7.2f}s  (not in kit) {''.join(w for _, w in words)}")
    # Drop a pause that coincides with the next cue.
    cues.sort(key=lambda c: (c[0], c[1] is not None))
    clean = [c for i, c in enumerate(cues) if not (c[1] is None and i + 1 < len(cues) and cues[i + 1][0] <= c[0])]
    # A pause only matters right after a kit line.
    clean = [c for i, c in enumerate(clean) if c[1] is not None or (i > 0 and clean[i - 1][1] is not None)]
    stamp = lambda t: f'[{t // 60000:02d}:{t % 60000 / 1000:06.3f}]'
    by_line = {}
    for t, k in clean:
        by_line.setdefault(k, []).append(t)
    print('[re:Meihua align_lyrics.py; kit text, listener timing]')
    for k in sorted(x for x in by_line if x is not None):
        print(''.join(stamp(t) for t in by_line[k]) + kit[k]['text']['zh-CN'])
    print(''.join(stamp(t) for t in by_line.get(None, [])))
    marks = {}
    for spec in filter(None, sections.split(',')):
        name, _, row = spec.partition('@')
        end = row.endswith('+')
        i = int(row.rstrip('+')) - 1
        marks.setdefault(name, []).append(row_end[i] if end else rows[i][0][0])
    for name, times in marks.items():
        print(''.join(stamp(t) for t in sorted(times)) + f'#{name}')
    print(f'average word: {avg} ms', file=sys.stderr)
    print('\n'.join(report), file=sys.stderr)


if __name__ == '__main__':
    main(*sys.argv[1:4])
