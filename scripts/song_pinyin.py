#!/usr/bin/env python3
"""Build public/media/song/pinyin.json: traditional character → pinyin with tone mark, per lyric row.

Requested by Helen (2026-12-20) for the song player only. Sources, in order:
  1. kit + extension dictionary entries (internal.pinyin), longest word match on the simplified
     form of each row (traditional→simplified via OpenCC is used for lookup only);
  2. a single character that occurs only inside other entries, when every occurrence agrees.
Connected-speech tones are applied only where the entry carries a kit sandhiHint ('33', 'yi', 'bu4'),
following kit/data/tones.json. A character with no approved reading gets null and its row is
listed for review: syllables are never shifted to fill a gap. No tone numbers are written out.

Usage: python -I scripts/song_pinyin.py public/media/song/words.lrc [public/media/song/mapping.json] > public/media/song/pinyin.json
With the mapping file, each token (tokenId) is also linked to the kit entry with the same simplified
text, when one exists ("tokenEntries"), so the player can open its dictionary card.
"""
import json, re, sys
from pathlib import Path

try:
    from opencc import OpenCC
    t2s = OpenCC('t2s').convert
except ImportError:
    sys.exit('Install opencc-python-reimplemented (lookup only).')

ROOT = Path(__file__).resolve().parents[1]
CJK = re.compile(r'[\u3400-\u9fff]')
MARKS = {'a': 'āáǎà', 'e': 'ēéěè', 'i': 'īíǐì', 'o': 'ōóǒò', 'u': 'ūúǔù', 'ü': 'ǖǘǚǜ'}


def mark(syl: str, tone: int) -> str:
    s = syl.replace('u:', 'ü').replace('v', 'ü')
    if tone not in (1, 2, 3, 4):
        return s
    for target in ('a', 'e'):
        if target in s:
            return s.replace(target, MARKS[target][tone - 1], 1)
    if 'ou' in s:
        return s.replace('o', MARKS['o'][tone - 1], 1)
    for i in range(len(s) - 1, -1, -1):
        if s[i] in MARKS:
            return s[:i] + MARKS[s[i]][tone - 1] + s[i + 1:]
    return s


def split(p: str):
    m = re.fullmatch(r'([a-zü:v]+)([0-5])', p)
    return (m.group(1), int(m.group(2))) if m else (p, 0)


def load_entries():
    words, chars = {}, {}
    for f in ('kit/data/dictionary.json', 'extension/data/dictionary-extension.json'):
        for group in json.loads((ROOT / f).read_text(encoding='utf-8')).values():
            for e in group:
                py = e.get('internal', {}).get('pinyin')
                zh = e['text']['zh-CN']
                cj = CJK.findall(zh)
                if not py or len(cj) != len(py):
                    continue
                key = ''.join(cj)
                words.setdefault(key, (e['id'], py, e.get('sandhiHints', [])))
                for c, p in zip(cj, py):
                    chars.setdefault(c, set()).add(p)
    return words, chars


def spoken(py, hints):
    out = [list(split(p)) + [None] for p in py]
    for start, _end, kind in hints:
        if start + 1 >= len(out):
            continue
        nxt = out[start + 1][1]
        if kind == '33' and out[start][1] == 3 and nxt == 3:
            out[start][1], out[start][2] = 2, 'third-tone'
        elif kind == 'yi' and out[start][0] == 'yi':
            out[start][1], out[start][2] = (2 if nxt == 4 else 4), 'yi'
        elif kind == 'bu4' and out[start][0] == 'bu' and nxt == 4:
            out[start][1], out[start][2] = 2, 'bu'
    return out


def rows_of(lrc: str):
    rows = []
    for raw in Path(lrc).read_text(encoding='utf-8-sig').splitlines():
        m = re.match(r'^\[(\d+):(\d+(?:\.\d+)?)\](.*)$', raw.strip())
        if not m:
            continue
        words = re.findall(r'<(\d+):(\d+(?:\.\d+)?)>([^<]*)', m.group(3))
        rows.append([(round(60000 * int(a) + 1000 * float(b)), w.strip()) for a, b, w in words if w.strip()])
    return sorted(rows, key=lambda r: r[0][0])


def main(lrc, mapping=None):
    words, chars = load_entries()
    maxlen = max(len(k) for k in words)
    out, review = [], []
    for ri, row in enumerate(rows_of(lrc)):
        trad = ''.join(w for _, w in row)
        times = [t for t, w in row for _ in w]
        simp = t2s(trad)
        cells = [None] * len(trad)
        i = 0
        while i < len(simp):
            for n in range(min(maxlen, len(simp) - i), 0, -1):
                hit = words.get(simp[i:i + n])
                if hit:
                    eid, py, hints = hit
                    for k, (syl, tone, sandhi) in enumerate(spoken(py, hints)):
                        cells[i + k] = {'pinyin': mark(syl, tone), 'source': eid, **({'sandhi': sandhi} if sandhi else {})}
                    i += n
                    break
            else:
                seen = chars.get(simp[i], set())
                if len(seen) == 1:
                    syl, tone = split(next(iter(seen)))
                    cells[i] = {'pinyin': mark(syl, tone), 'source': 'character-in-entries'}
                i += 1
        chars_out = [{'index': k, 'char': trad[k], 'startMs': times[k], **(cells[k] or {'pinyin': None})} for k in range(len(trad))]
        missing = [c['char'] for c in chars_out if c['pinyin'] is None]
        if missing:
            review.append({'row': ri, 'text': trad, 'reason': f"no approved reading for {''.join(missing)}"})
        out.append({'row': ri, 'startMs': row[0][0], 'text': trad, 'chars': chars_out})
    links = {}
    if mapping:
        for v in json.loads(Path(mapping).read_text(encoding='utf-8'))['verses']:
            for tk in v['tokens']:
                hit = words.get(t2s(tk['hanzi']))
                if hit:
                    links[tk['tokenId']] = hit[0]
    json.dump({'source': 'kit 1.0 + extension internal readings; sandhi only where the kit marks it', 'rows': out, 'review': review, 'tokenEntries': links}, sys.stdout, ensure_ascii=False, indent=1)
    for r in review:
        print(f"review row {r['row'] + 1}: {r['text']} — {r['reason']}", file=sys.stderr)


if __name__ == '__main__':
    main(*sys.argv[1:3])
