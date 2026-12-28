"""The stamps of the passport: art/stamps/*.png (the originals) -> public/meihua/stamps/*.webp, without losing a pixel.

Usage: python -X utf8 tools/media/ink_stamps.py [--check]
"""
import sys
from pathlib import Path

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[2]
SOURCE, OUT = ROOT / 'art/stamps', ROOT / 'public/meihua/stamps'


def same(a: Image.Image, b: Image.Image) -> bool:
    """The same drawing: equal ink wherever there is any, and equal transparency everywhere."""
    if a.size != b.size or ImageChops.difference(a.getchannel('A'), b.getchannel('A')).getbbox():
        return False
    white = Image.new('RGBA', a.size, 'white')
    return not ImageChops.difference(Image.alpha_composite(white, a).convert('RGB'), Image.alpha_composite(white, b).convert('RGB')).getbbox()


bad = 0
OUT.mkdir(parents=True, exist_ok=True)
for png in sorted(SOURCE.glob('*.png')):
    webp = OUT / f'{png.stem}.webp'
    art = Image.open(png).convert('RGBA')
    if '--check' not in sys.argv:
        art.save(webp, 'WEBP', lossless=True, quality=75, method=6)
    ok = webp.exists() and same(art, Image.open(webp).convert('RGBA'))
    bad += not ok
    print(f'{png.stem:12} {png.stat().st_size:7} -> {webp.stat().st_size if webp.exists() else 0:7}  {"same" if ok else "DIFFERENT"}', flush=True)
sys.exit(bad and 1)
