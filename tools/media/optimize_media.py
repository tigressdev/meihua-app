"""Makes the WebP renditions the app loads: thumb ≤480 px, card ≤800 px, reading ≤1440 px.

  python tools/media/optimize_media.py [--only ID] [--force] [--quality 80] [--compare-avif]

Smaller originals are never enlarged. EXIF orientation is applied, then metadata is dropped
(authorship lives in the credits manifest). Colours are converted to sRGB.
"""
from __future__ import annotations

import argparse
import io

from common import RENDITIONS, STATE, original_for, read_json, records, rendition_paths, sha256, write_json


def render(im, longest: int, quality: int, fmt: str = "WEBP") -> tuple[bytes, int, int]:
    from PIL import Image

    out = im
    if max(im.size) > longest:
        out = im.copy()
        out.thumbnail((longest, longest), Image.Resampling.LANCZOS, reducing_gap=3.0)
    buf = io.BytesIO()
    out.save(buf, fmt, quality=quality, **({"method": 6} if fmt == "WEBP" else {"speed": 6}))
    return buf.getvalue(), out.width, out.height


def open_rgb(path):
    from PIL import Image, ImageCms, ImageOps

    im = ImageOps.exif_transpose(Image.open(path))
    icc = im.info.get("icc_profile")
    if icc:
        try:
            im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)), ImageCms.createProfile("sRGB"), outputMode="RGB")
        except ImageCms.PyCMSError:
            pass
    return im.convert("RGB")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", action="append", default=[])
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--quality", type=int, default=80)
    ap.add_argument("--compare-avif", action="store_true", help="also report what AVIF would weigh, without saving it")
    args = ap.parse_args()
    state = read_json(STATE, {}) or {}
    made = kept = 0
    for r in records():
        if args.only and r["id"] not in args.only:
            continue
        src = original_for(r["id"])
        if not src:
            print(f"no original     {r['id']}")
            continue
        paths = rendition_paths(r["id"])
        st = state.setdefault(r["id"], {})
        digest = sha256(src.read_bytes())
        key = f"{digest[:16]}-q{args.quality}"
        fresh = st.get("renditionKey") == key and all(p.exists() for p in paths.values())
        if fresh and not args.force:
            kept += 1
            continue
        im = open_rgb(src)
        sizes = {}
        for name, longest in RENDITIONS.items():
            data, w, h = render(im, longest, args.quality)
            paths[name].parent.mkdir(parents=True, exist_ok=True)
            paths[name].write_bytes(data)
            sizes[name] = {"width": w, "height": h, "bytes": len(data), "sha256": sha256(data)}
            if args.compare_avif:
                sizes[name]["avifBytes"] = len(render(im, longest, 60, "AVIF")[0])
        # A one-pixel average keeps the space calm while the picture loads.
        px = im.resize((1, 1)).getpixel((0, 0))
        st.update({"renditions": sizes, "renditionKey": key, "tint": "#%02x%02x%02x" % px, "quality": args.quality})
        made += 1
        print(f"{r['id']:<18} {im.width}x{im.height} → " + ", ".join(f"{k} {v['width']}x{v['height']} {v['bytes'] // 1024} kB" + (f" (avif {v['avifBytes'] // 1024})" if "avifBytes" in v else "") for k, v in sizes.items()))
    write_json(STATE, state)
    print(f"{made} made, {kept} already up to date")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
