"""Brings the landscape layer into the app from an editorial kit: src/data/media-scenic.json + public/culture/scenic/.

  python tools/media/import_scenic.py <kit>/media

A landscape is chosen for its light and shows the region. It is kept apart from media-manifest.json, whose pictures
document a place. The kit brings the renditions ready; this script never changes a file. It checks every hash, confirms
size and licence at the source, and checks that the original the kit started from is still the one published there.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

from common import PUBLIC, SCENIC, USER_AGENT, check_image, is_free, now, public_src, read_json, sha256, write_json

FOLDER = PUBLIC / "culture" / "scenic"
HOSTS = ("commons.wikimedia.org", "upload.wikimedia.org")


def get(url: str) -> bytes:
    if urllib.parse.urlparse(url).hostname not in HOSTS:
        raise SystemExit(f"Not a Wikimedia address: {url}")
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for last in (False, False, True):
        try:
            with urllib.request.urlopen(request, timeout=90) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code != 429 or last:
                raise
            # The source asks for a pause: take the one it names, never less than a minute.
            time.sleep(min(max(60, int(e.headers.get("Retry-After") or 0)), 300))
    raise AssertionError


def at_source(title: str) -> dict:
    query = {"action": "query", "format": "json", "titles": title, "prop": "imageinfo", "iiprop": "url|size|mime|extmetadata", "iiextmetadatafilter": "LicenseShortName|Restrictions"}
    page = next(iter(json.loads(get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(query)))["query"]["pages"].values()))
    return page["imageinfo"][0]


def main() -> int:
    from PIL import Image

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("kit", type=Path, help="folder with scenic.json, thumb/, card/ and reading/")
    kit = ap.parse_args().kit
    # Confirmed ones are saved as they come: a second run asks the source only for the others.
    out = read_json(SCENIC, []) or []
    done = {m["id"]: m["sha256"] for m in out}
    for s in read_json(kit / "scenic.json"):
        if not re.fullmatch(r"[a-z0-9-]+", s["id"]):
            raise SystemExit(f"Bad id: {s['id']}")
        if done.get(s["id"]) == s["originalSha256"]:
            continue
        info = at_source(s["title"])
        name = info["extmetadata"]["LicenseShortName"]["value"]
        if name != s["license"] or not is_free(name) or info["extmetadata"].get("Restrictions", {}).get("value"):
            raise SystemExit(f"{s['id']}: the source says {name}, the kit {s['license']}")
        original = get(info["url"])
        if sha256(original) != s["originalSha256"]:
            raise SystemExit(f"{s['id']}: the original at the source is not the one the kit used")
        sizes, src = {}, {}
        for size, f in s["files"].items():
            data = (kit / size / f"{s['id']}.webp").read_bytes()
            if sha256(data) != f["sha256"]:
                raise SystemExit(f"{s['id']}: {size} altered since the kit was made")
            got = check_image(data, minimum=(1, 1))
            target = FOLDER / size / f"{s['id']}.webp"
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(kit / size / f"{s['id']}.webp", target)
            sizes[size] = {"width": got["width"], "height": got["height"], "bytes": len(data), "sha256": f["sha256"]}
            src[size] = public_src(target)
        with Image.open(FOLDER / "thumb" / f"{s['id']}.webp") as im:
            tint = "#%02x%02x%02x" % im.convert("RGB").resize((1, 1)).getpixel((0, 0))
        big = sizes["reading"]
        out.append({
            "id": s["id"], "kind": "photograph", "origin": "commons", "role": "scenic", "entityIds": [f"poi:{s['poiId']}"],
            "caption": s["caption"], "sourcePage": s["sourcePage"], "sourceImage": s["sourceImage"], "author": s["author"],
            "license": s["license"], "licenseUrl": s["licenseUrl"], "retrievedAt": now(), "sha256": s["originalSha256"],
            "width": big["width"], "height": big["height"], "bytes": big["bytes"],
            "originalFormat": info["mime"].split("/")[1].upper(), "original": {"width": info["width"], "height": info["height"], "bytes": info["size"]},
            "localSrc": src["reading"], "thumbnailSrc": src["thumb"], "cardSrc": src["card"], "readingSrc": src["reading"],
            "tint": tint, "status": "local",
            "attribution": f"{s['caption']['en']} · {s['author']} · Wikimedia Commons · {s['license']}",
            "transformation": "Resized to at most 1440, 800 and 480 px on the longest side, converted to sRGB WebP (quality 82); not cropped or retouched",
            "renditions": sizes,
        })
        print(f"{s['id']}: {info['width']}x{info['height']}, {name}, original confirmed")
        write_json(SCENIC, out)
        time.sleep(15)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
