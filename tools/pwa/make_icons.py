"""App icons from the approved seal: the glyph 梅 in Noto Sans SC Bold on wine, as in public/favicon.svg.

  .venv-media/Scripts/python tools/pwa/make_icons.py

Nothing is redrawn: the glyph outline comes from the typeface. Writes public/icons/*.png and favicon.svg
(with the outline as a path, because a browser tab cannot use the app's web fonts).
"""
import io
import json
import re
import sys
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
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
    font.flavor = None
    ttf = io.BytesIO()
    font.save(ttf)

    def draw(size: int, scale: float, full: bool) -> Image.Image:
        big = size * 4
        img = Image.new("RGBA", (big, big), WINE if full else (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        if not full:
            d.rounded_rectangle([big * 1.5 / 40, big * 1.5 / 40, big * 38.5 / 40, big * 38.5 / 40], radius=big * 5 / 40, fill=WINE)
        ttf.seek(0)
        f = ImageFont.truetype(ttf, round(big * scale))
        x0, y0, x1, y1 = d.textbbox((0, 0), GLYPH, font=f)
        d.text(((big - (x1 - x0)) / 2 - x0, (big - (y1 - y0)) / 2 - y0), GLYPH, font=f, fill=PAPER)
        img = img.resize((size, size), Image.LANCZOS)
        return img.convert("RGB") if full else img

    out = ROOT / "public/icons"
    out.mkdir(parents=True, exist_ok=True)
    for name, size, scale, full in [
        ("icon-192.png", 192, 25 / 40, False),
        ("icon-512.png", 512, 25 / 40, False),
        # Android may cut a maskable icon to a circle of 80 %: the glyph stays well inside it.
        ("icon-maskable-512.png", 512, 0.5, True),
        # iOS rounds the corners itself and shows transparency as black.
        ("apple-touch-icon.png", 180, 0.6, True),
    ]:
        draw(size, scale, full).save(out / name, optimize=True)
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
