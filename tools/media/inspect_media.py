"""Shows what is on this computer for each record, without network or changes.

  python tools/media/inspect_media.py
"""
from __future__ import annotations

from common import STATE, BadImage, check_image, original_for, origin_of, read_json, records, rendition_paths


def main() -> int:
    state = read_json(STATE, {}) or {}
    ready = 0
    for r in records():
        src = original_for(r["id"])
        note = ""
        if src:
            try:
                info = check_image(src.read_bytes())
                note = f"{info['format']} {info['width']}x{info['height']} {info['bytes'] / 1e6:.1f} MB"
            except BadImage as e:
                note = f"BROKEN original: {e}"
        have = [k for k, p in rendition_paths(r["id"]).items() if p.exists()]
        ready += len(have) == 3
        last = state.get(r["id"], {})
        print(f"{r['id']:<18} {origin_of(r):<8} original: {note or 'none':<28} renditions: {','.join(have) or 'none':<20} {last.get('reason', '')}")
    print(f"{ready} of {len(records())} ready for the app")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
