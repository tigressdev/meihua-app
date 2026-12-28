"""Builds the small Chinese font files the app loads first and keeps for offline use.

  node scripts/font-coverage.mjs --write
  python -m venv .venv-media && .venv-media/Scripts/python -m pip install fonttools brotli
  .venv-media/Scripts/python tools/fonts/subset_fonts.py

Same approved typefaces and the same outlines (Noto Sans SC 400/700, LXGW WenKai 400, all SIL OFL 1.1);
only the glyphs the content uses are kept. The complete sliced fonts from node_modules stay in the build
and load on demand for any other character (typing in the search box, for example).
Run it again after adding content with new characters; `npm run build` says when that is needed.
"""
from __future__ import annotations

import io
import json
import re
import sys
from pathlib import Path

from fontTools import subset
from fontTools.merge import Merger, Options as MergeOptions
from fontTools.ttLib import TTFont

for s in (sys.stdout, sys.stderr):
    s.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parents[2]
NODE = ROOT / "node_modules"
OUT = ROOT / "src" / "assets" / "fonts"
TMP = ROOT / "media-work" / "fonts"
LATIN = [chr(c) for c in range(0x20, 0x7F)] + list("·×–—‘’“”…→°")
DROP = ["GSUB", "GPOS", "GDEF", "BASE", "JSTF", "vhea", "vmtx", "VORG", "DSIG", "STAT", "avar", "MVAR", "HVAR", "VVAR", "kern", "gasp", "FFTM", "meta", "LTSH", "hdmx", "VDMX", "PCLT"]


def slices(css: Path, family_dir: Path) -> list[tuple[Path, set[int]]]:
    """Every sliced woff2 with the characters its @font-face declares."""
    out = []
    for block in re.findall(r"@font-face\s*{(.*?)}", css.read_text(encoding="utf-8"), re.S):
        url = re.search(r"url\(['\"]?\./([^)'\"]+\.woff2)", block)
        rng = re.search(r"unicode-range:\s*([^;}]+)", block)
        if not url:
            continue
        cps: set[int] = set()
        for part in (rng.group(1) if rng else "").replace("U+", "").replace("u+", "").split(","):
            part = part.strip()
            if not part:
                continue
            a, _, b = part.partition("-")
            cps.update(range(int(a, 16), int(b or a, 16) + 1))
        out.append((family_dir / url.group(1), cps))
    return out


def cut(path: Path, text: set[str]) -> tuple[TTFont, set[str]] | None:
    font = TTFont(path, lazy=False)
    have = {chr(c) for c in font.getBestCmap()}
    keep = text & have
    if not keep:
        return None
    opt = subset.Options()
    opt.drop_tables = DROP
    opt.layout_features = []
    opt.hinting = False
    opt.notdef_outline = True
    opt.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    opt.glyph_names = False
    opt.legacy_kern = False
    s = subset.Subsetter(opt)
    s.populate(text="".join(keep))
    s.subset(font)
    font.flavor = None
    return font, keep


def build(name: str, sources: list[tuple[Path, set[int] | None]], wanted: list[str]) -> dict:
    TMP.mkdir(parents=True, exist_ok=True)
    left = set(wanted)
    parts: list[str] = []
    for path, declared in sources:
        ask = left if declared is None else {ch for ch in left if ord(ch) in declared}
        if not ask:
            continue
        got = cut(path, ask)
        if not got:
            continue
        font, kept = got
        f = TMP / f"{name}-{len(parts)}.ttf"
        font.save(f)
        parts.append(str(f))
        left -= kept
        if not left:
            break
    if len(parts) == 1:
        merged = TTFont(parts[0])
    else:
        opt = MergeOptions()
        opt.drop_tables = DROP
        merged = Merger(options=opt).merge(parts)
    # A cut-down font is a modified font: it gets its own name; copyright and licence records stay.
    family = {"noto-sans-sc-700": "Meihua Sans SC", "noto-sans-sc-400": "Meihua Sans SC", "lxgw-wenkai-400": "Meihua WenKai"}[name]
    style = "Bold" if name.endswith("700") else "Regular"
    table = merged["name"]
    for rec in list(table.names):
        if rec.nameID in (1, 2, 3, 4, 6, 16, 17, 21, 22, 25):
            table.removeNames(nameID=rec.nameID, platformID=rec.platformID, platEncID=rec.platEncID, langID=rec.langID)
    for nid, value in {1: family, 2: style, 3: f"{family} {style} subset", 4: f"{family} {style}", 6: f"{family.replace(' ', '')}-{style}"}.items():
        table.setName(value, nid, 3, 1, 0x409)
    merged.flavor = "woff2"
    OUT.mkdir(parents=True, exist_ok=True)
    target = OUT / f"{name}.woff2"
    buf = io.BytesIO()
    merged.save(buf)
    target.write_bytes(buf.getvalue())
    covered = {chr(c) for c in TTFont(target).getBestCmap()}
    print(f"{name}: {len(covered)} characters from {len(parts)} source file(s), {target.stat().st_size / 1024:.0f} kB" + (f"; not in the typeface: {''.join(sorted(left))}" if left else ""))
    return {"file": target.name, "bytes": target.stat().st_size, "characters": len(covered), "missing": "".join(sorted(left))}


def main() -> int:
    glyphs = [g for g in (ROOT / "tools/fonts/glyphs.txt").read_text(encoding="utf-8").strip("\n")]
    wanted = sorted(set(glyphs) | set(LATIN))
    noto = NODE / "@fontsource" / "noto-sans-sc"
    wenkai = NODE / "lxgw-wenkai-webfont"
    report = {}
    for weight in ("700", "400"):
        full = [(noto / "files" / f"noto-sans-sc-{s}-{weight}-normal.woff2", None) for s in ("latin", "chinese-simplified")]
        report[f"noto-sans-sc-{weight}"] = build(f"noto-sans-sc-{weight}", full + slices(noto / f"{weight}.css", noto), wanted)
    # LXGW WenKai sets single characters (word parts, components, reference forms) and the verses of Culture, never running text.
    singles = json.loads((ROOT / "public/content/dictionary.json").read_text(encoding="utf-8"))
    chips = {ch for k in singles for e in singles[k] for ch in e["text"]["zh-CN"]}
    chips |= {ch for r in json.loads((ROOT / "public/content/radicals.json").read_text(encoding="utf-8")) for ch in r["text"]["zh-CN"] + "".join(r["forms"])}
    chips |= {ch for v in json.loads((ROOT / "public/content/variants.json").read_text(encoding="utf-8")) for ch in "".join(v.values())}
    graph = json.loads((ROOT / "public/content/graph.json").read_text(encoding="utf-8"))
    chips |= set("".join(graph["components"])) | {ch for v in graph["components"].values() for ch in "".join(v)}
    chips |= {ch for e in json.loads((ROOT / "src/routes/album/atlas.json").read_text(encoding="utf-8")) for line in e["lines"] for ch in line["zh"]}
    chips = {ch for ch in chips if ord(ch) >= 0x2E80}
    report["lxgw-wenkai-400"] = build("lxgw-wenkai-400", slices(wenkai / "lxgwwenkai-regular.css", wenkai), sorted(chips))
    uncovered = set(report["noto-sans-sc-700"]["missing"]) | set(report["noto-sans-sc-400"]["missing"])
    (OUT / "coverage.json").write_text(json.dumps({"glyphs": "".join(g for g in glyphs if g not in uncovered), "notInTypeface": "".join(sorted(uncovered)), "files": report}, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
