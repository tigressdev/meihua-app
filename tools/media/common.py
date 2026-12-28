"""Shared pieces of the documentary-image pipeline (tools/media).

Flow: src/meihuaUX/media.json + src/data/media-extra.json (records: page, author, licence)
      + the "media" of every installed editorial pack (editorial/packs/*.json)
      → fetch_media.py     originals in media-work/originals/ (git-ignored), licence confirmed at the source
      → optimize_media.py  WebP renditions in public/culture/{thumb,card,}/
      → build_credits.py   src/data/media-manifest.json + public/culture/credits.json
      → validate_media.py  files, hashes, sizes and credits agree

Needs Python 3.11+ and Pillow. No key, no paid service. The User-Agent is generic on purpose:
nothing about the project or its owner is sent to Wikimedia or the Met.
"""
from __future__ import annotations

import hashlib
import io
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

for stream in (sys.stdout, sys.stderr):
    try:
        stream.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    except Exception:
        pass

ROOT = Path(__file__).resolve().parents[2]
RECORDS = ROOT / "src" / "meihuaUX" / "media.json"
EXTRA_RECORDS = ROOT / "src" / "data" / "media-extra.json"
PACKS = ROOT / "editorial" / "packs"
PLACE_PHOTOS = ROOT / "src" / "journeyGuide" / "data" / "photos.json"
RELATIONS = ROOT / "src" / "meihuaUX" / "relations.json"
MANIFEST = ROOT / "src" / "data" / "media-manifest.json"
#: Landscapes of the region, kept apart from the pictures that document a place (import_scenic.py).
SCENIC = ROOT / "src" / "data" / "media-scenic.json"
CREDITS = ROOT / "public" / "culture" / "credits.json"
PUBLIC = ROOT / "public"
WORK = ROOT / "media-work"
ORIGINALS = WORK / "originals"
STATE = WORK / "state.json"

USER_AGENT = "media-fetch/1.0"
#: Longest side of each rendition. Smaller originals are never enlarged.
RENDITIONS = {"thumb": 480, "card": 800, "reading": 1440}
IMAGE_MIMES = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/tiff": "tif"}
#: Licences this project may redistribute with attribution. Anything else needs a human decision.
FREE_LICENSES = ("CC0", "CC BY ", "CC BY-SA ", "PUBLIC DOMAIN")


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def read_json(path: Path, default=None):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path: Path, data, compact: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":")) if compact else json.dumps(data, ensure_ascii=False, indent=2)
    tmp.write_text(text + "\n", encoding="utf-8", newline="\n")
    tmp.replace(path)


def records() -> list[dict]:
    """The UX kit's records first, then app-side additions, then editorial packs.

    IDs must be unique. Only a pack may put a picture in the place of another, and it has to say so
    ("replaces": ["media:<id>"]), which the importer has already checked.
    """
    out: dict[str, dict] = {}
    for r in list(read_json(RECORDS, [])) + list(read_json(EXTRA_RECORDS, [])):
        if r["id"] in out:
            raise SystemExit(f"Duplicate media id: {r['id']}")
        out[r["id"]] = r
    for path in sorted(PACKS.glob("*.json")):
        pack = read_json(path)
        for r in pack.get("media", []):
            if r["id"] in out and f"media:{r['id']}" not in pack.get("replaces", []):
                raise SystemExit(f"Duplicate media id: {r['id']} ({path.name})")
            out[r["id"]] = r
    return list(out.values())


def origin_of(record: dict) -> str:
    return "met" if record.get("apiUrl") or "metmuseum" in record["url"] else "commons"


def kind_of(record: dict) -> str:
    """Photograph of a place, or reproduction of a museum object. Meihua's own art is neither."""
    return record.get("kind") or ("artwork" if origin_of(record) == "met" else "photograph")


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def is_free(license_name: str) -> bool:
    name = (license_name or "").upper().strip()
    return any(name.startswith(x.strip()) for x in FREE_LICENSES) and not re.search(r"\b(NC|ND)\b", name)


class BadImage(ValueError):
    """The bytes are not a usable image. `reason` is a short machine-readable word."""

    def __init__(self, reason: str, detail: str = ""):
        super().__init__(f"{reason}: {detail}" if detail else reason)
        self.reason = reason


def check_image(data: bytes, content_type: str = "", minimum: tuple[int, int] = (200, 150)) -> dict:
    """Validates image bytes and returns format, size and dimensions. Raises BadImage.

    `minimum` guards downloads against icons and error pictures; renditions pass (1, 1), because a
    hanging scroll or a panorama legitimately has one short side.
    """
    from PIL import Image, UnidentifiedImageError

    if not data:
        raise BadImage("empty-file")
    head = data[:512].lstrip().lower()
    if head.startswith((b"<!doctype", b"<html", b"<?xml", b"{")) or b"<html" in head:
        raise BadImage("html-instead-of-image", content_type)
    mime = content_type.split(";")[0].strip().lower()
    if mime and mime not in IMAGE_MIMES:
        raise BadImage("unexpected-mime", mime)
    try:
        with Image.open(io.BytesIO(data)) as probe:
            probe.verify()
        # verify() only checks the structure; load() decodes every pixel and finds truncated files.
        with Image.open(io.BytesIO(data)) as full:
            full.load()
            info = {"format": full.format, "width": full.width, "height": full.height, "bytes": len(data)}
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as e:
        raise BadImage("corrupt-image", str(e)[:120]) from e
    if info["width"] < minimum[0] or info["height"] < minimum[1]:
        raise BadImage("too-small", f"{info['width']}x{info['height']}")
    return info


def original_for(media_id: str) -> Path | None:
    hits = sorted(ORIGINALS.glob(f"{media_id}.*"))
    hits = [h for h in hits if h.suffix.lower().lstrip(".") in set(IMAGE_MIMES.values())]
    return hits[0] if hits else None


def rendition_paths(media_id: str) -> dict[str, Path]:
    return {
        "thumb": PUBLIC / "culture" / "thumb" / f"{media_id}.webp",
        "card": PUBLIC / "culture" / "card" / f"{media_id}.webp",
        "reading": PUBLIC / "culture" / f"{media_id}.webp",
    }


def public_src(path: Path) -> str:
    return "/" + path.relative_to(PUBLIC).as_posix()
