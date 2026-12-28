"""Writes the consolidated media manifest and the credits file the app reads.

  python tools/media/build_credits.py

src/data/media-manifest.json  every record with files, sizes, hashes, licence and attribution
public/culture/credits.json   the same facts in the older, smaller shape (kept for compatibility)
"""
from __future__ import annotations

import json

from common import CREDITS, MANIFEST, PLACE_PHOTOS, RELATIONS, ROOT, STATE, kind_of, origin_of, public_src, read_json, records, rendition_paths, write_json


def entity_index() -> dict[str, list[str]]:
    """Which landmarks, cities, articles and entries each image illustrates, from the approved IDs only."""
    out: dict[str, list[str]] = {}

    def add(media_id: str, node: str) -> None:
        out.setdefault(media_id, [])
        if node not in out[media_id]:
            out[media_id].append(node)

    ext = ROOT / "extension" / "data"
    highlights, articles = set(), set()
    for city in read_json(ext / "journey-extension.json", []):
        for h in city["highlights"]:
            highlights.add(h["id"])
            for m in h["mediaIds"]:
                add(m, f"landmark:{h['id']}")
                add(m, f"city:{city['cityId']}")
    for a in read_json(ext / "culture-extension.json", []):
        articles.add(a["id"])
        for m in a["mediaIds"]:
            add(m, f"cultureArticle:{a['id']}")
    for place, link in read_json(PLACE_PHOTOS, {}).items():
        add(link["media"], f"poi:{place}")
    for source, relation, target in read_json(RELATIONS, []):
        if relation != "illustratedBy":
            continue
        if source in highlights:
            add(target, f"landmark:{source}")
        elif source in articles:
            add(target, f"cultureArticle:{source}")
        else:
            add(target, source)
    return out


def attribution(record: dict, st: dict) -> str:
    title = record.get("title") or record["caption"]["en"]
    if origin_of(record) == "met":
        parts = [title, record["author"], st.get("creditLine"), "Open Access, CC0"]
    else:
        parts = [title, record["author"], "Wikimedia Commons", record["license"]]
    return " · ".join(p for p in parts if p)


def build() -> list[dict]:
    state = read_json(STATE, {}) or {}
    previous = {m["id"]: m for m in read_json(MANIFEST, []) or []}
    used = entity_index()
    out = []
    for r in records():
        paths = rendition_paths(r["id"])
        ready = all(p.exists() for p in paths.values())
        st = state.get(r["id"], {})
        old = previous.get(r["id"], {})
        if ready and not st.get("renditions") and old.get("status") == "local":
            # A fresh clone has the renditions but not media-work/: keep the facts already recorded.
            out.append({**old, "entityIds": used.get(r["id"], [])})
            continue
        item = {
            "id": r["id"],
            "kind": kind_of(r),
            "origin": origin_of(r),
            "entityIds": used.get(r["id"], []),
            "caption": r["caption"],
            "sourcePage": r["url"],
            "sourceImage": st.get("sourceImage") or r.get("imageUrl") or "",
            "author": r["author"],
            "license": r["license"],
            "licenseUrl": r["licenseUrl"],
            "retrievedAt": st.get("retrievedAt"),
            "sha256": st.get("sha256"),
            "width": None,
            "height": None,
            "bytes": None,
            "originalFormat": st.get("originalFormat"),
            "original": {"width": st.get("originalWidth"), "height": st.get("originalHeight"), "bytes": st.get("originalBytes")} if st.get("originalBytes") else None,
            "localSrc": None,
            "thumbnailSrc": None,
            "cardSrc": None,
            "readingSrc": None,
            "tint": st.get("tint"),
            "status": "missing",
            "attribution": attribution(r, st),
            "transformation": None,
        }
        if st.get("objectId"):
            item["objectId"] = st["objectId"]
            item["creditLine"] = st.get("creditLine")
        if ready and st.get("renditions"):
            size = st["renditions"]
            item.update(
                width=size["reading"]["width"],
                height=size["reading"]["height"],
                bytes=size["reading"]["bytes"],
                localSrc=public_src(paths["reading"]),
                thumbnailSrc=public_src(paths["thumb"]),
                cardSrc=public_src(paths["card"]),
                readingSrc=public_src(paths["reading"]),
                renditions={k: {"width": v["width"], "height": v["height"], "bytes": v["bytes"], "sha256": v["sha256"]} for k, v in size.items()},
                status="local",
                transformation=f"Resized to at most 1440, 800 and 480 px on the longest side, converted to sRGB WebP (quality {st.get('quality', 80)}); not cropped or retouched",
            )
        elif st.get("status") in ("failed", "blocked"):
            item["status"] = st["status"]
            item["reason"] = st.get("reason")
        out.append(item)
    return out


def main() -> int:
    items = build()
    write_json(MANIFEST, items)
    write_json(
        CREDITS,
        [
            {
                "id": m["id"],
                "kind": m["kind"],
                "caption": m["caption"],
                "author": m["author"],
                "license": m["license"],
                "licenseUrl": m["licenseUrl"],
                "page": m["sourcePage"],
                "origin": m["origin"],
                "localSrc": m["localSrc"] or f"/culture/{m['id']}.webp",
                "local": m["status"] == "local",
                "resized": m["transformation"],
            }
            for m in items
        ],
    )
    local = [m for m in items if m["status"] == "local"]
    print(json.dumps({"records": len(items), "local": len(local), "commons": sum(m["origin"] == "commons" for m in local), "met": sum(m["origin"] == "met" for m in local)}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
