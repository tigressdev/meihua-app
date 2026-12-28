"""App icons from the masters of the visual identity (tools/pwa/masters), and favicon.svg from the same glyph, 梅 in
Noto Sans SC Bold on wine.

  .venv-media/Scripts/python tools/pwa/make_icons.py

Nothing is redrawn: the glyph outline comes from the typeface. Writes public/icons/*.png and favicon.svg
(with the outline as a path, because a browser tab cannot use the app's web fonts).
"""
import json
import re
import sys
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
MASTERS = Path(__file__).resolve().parent / "masters"
WINE, PAPER, GLYPH = "#922145", "#FCFBF8", "梅"


def slice_with(glyph: str) -> TTFont:
    folder = ROOT / "node_modules/@fontsource/noto-sans-sc"
    ranges = json.loads((folder / "unicode.json").read_text("utf-8"))
    code = ord(glyph)
    for name, text in ranges.items():
        for part in text.split(","):
            a, _, b = re.sub(r"[Uu]\+", "", part.strip()).partition("-")
            if int(a, 16) <= code <= int(b or a, 16):
                file = folder / "files" / f"noto-sans-sc-{name.strip('[]')}-700-normal.woff2"
                if file.exists():
                    return TTFont(file)
    raise SystemExit(f"{glyph} not found in Noto Sans SC")


def main() -> int:
    font = slice_with(GLYPH)
    out = ROOT / "public/icons"
    out.mkdir(parents=True, exist_ok=True)
    for name, size, master, solid in [
        ("icon-192.png", 192, "PWA-512", False),
        ("icon-512.png", 512, "PWA-512", False),
        # Android may cut a maskable icon to a circle of 80 %: the glyph of this master stays well inside it.
        ("icon-maskable-512.png", 512, "Android-1024", True),
        # iOS rounds the corners itself and shows transparency as black.
        ("apple-touch-icon.png", 180, "iOS-1024", True),
    ]:
        img = Image.open(MASTERS / f"Meihua-{master}.png").convert("RGBA")
        if img.size != (size, size):
            img = img.resize((size, size), Image.LANCZOS)
        (img.convert("RGB") if solid else img).save(out / name, optimize=True)
        print(name, (out / name).stat().st_size, "bytes")

    gs = font.getGlyphSet()
    glyph = gs[font.getBestCmap()[ord(GLYPH)]]
    bounds = BoundsPen(gs)
    glyph.draw(bounds)
    x0, y0, x1, y1 = bounds.bounds
    k = 25 / font["head"].unitsPerEm
    pen = SVGPathPen(gs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
    glyph.draw(TransformPen(pen, (k, 0, 0, -k, 20 - k * (x0 + x1) / 2, 20 + k * (y0 + y1) / 2)))
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><title>梅</title><rect x="1.5" y="1.5" width="37" height="37" rx="5" fill="{WINE}"/><path fill="{PAPER}" d="{pen.getCommands()}"/></svg>\n'
    (ROOT / "public/favicon.svg").write_text(svg, "utf-8", newline="\n")
    print("favicon.svg", len(svg), "bytes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
