"""Checks that manifest, files and credits agree. Reads only; no network.

  python tools/media/validate_media.py [--report-dir reports/media]

Exit code 1 when a record marked local is missing, altered, enlarged or lacks credit.
"""
from __future__ import annotations

import argparse
import csv
from pathlib import Path

from common import MANIFEST, PUBLIC, RENDITIONS, ROOT, SCENIC, BadImage, check_image, is_free, read_json, records, sha256, write_json


def problems(m: dict) -> list[str]:
    out = []
    for f in ("author", "license", "licenseUrl", "sourcePage", "attribution"):
        if not m.get(f):
            out.append(f"no {f}")
    if not is_free(m.get("license", "")):
        out.append(f"licence needs a decision: {m.get('license')}")
    if m["status"] != "local":
        return out
    if m.get("originalFormat") is None or not m.get("sha256") or not m.get("retrievedAt"):
        out.append("origin of the file not recorded")
    for name, src in (("thumb", m["thumbnailSrc"]), ("card", m["cardSrc"]), ("reading", m["readingSrc"])):
        path = PUBLIC / src.lstrip("/")
        if not path.exists():
            out.append(f"{name} missing")
            continue
        data = path.read_bytes()
        try:
            info = check_image(data, minimum=(1, 1))
        except BadImage as e:
            out.append(f"{name} {e.reason}")
            continue
        want = m["renditions"][name]
        if sha256(data) != want["sha256"]:
            out.append(f"{name} altered after the build")
        if info["format"] != "WEBP":
            out.append(f"{name} is {info['format']}, not WebP")
        if max(info["width"], info["height"]) > RENDITIONS[name]:
            out.append(f"{name} larger than {RENDITIONS[name]} px")
        orig = m.get("original")
        if orig and orig.get("width") and max(info["width"], info["height"]) > max(orig["width"], orig["height"]):
            out.append(f"{name} was enlarged")
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--report-dir", default="")
    args = ap.parse_args()
    scenic = read_json(SCENIC, []) or []
    items = (read_json(MANIFEST, []) or []) + scenic
    known = {m["id"] for m in items}
    rows, bad = [], 0
    hashes: dict[str, str] = {}
    for m in items:
        issues = problems(m)
        if m in scenic and (m.get("role") != "scenic" or m["id"] in {x["id"] for x in items if x is not m}):
            issues.append("landscapes need a role and an id of their own")
        if m.get("sha256") in hashes:
            issues.append(f"same picture as {hashes[m['sha256']]}")
        elif m.get("sha256"):
            hashes[m["sha256"]] = m["id"]
        bad += bool(issues)
        rows.append({"id": m["id"], "kind": m["kind"], "origin": m["origin"], "status": m["status"], "license": m["license"], "author": m["author"], "original": f"{m['original']['width']}x{m['original']['height']}" if m.get("original") else "", "reading": f"{m['width']}x{m['height']}" if m.get("width") else "", "readingBytes": m.get("bytes") or "", "entities": " ".join(m["entityIds"]), "sourcePage": m["sourcePage"], "sha256": m.get("sha256") or "", "problems": "; ".join(issues) or m.get("reason", "")})
    for r in records():
        if r["id"] not in known:
            bad += 1
            rows.append({"id": r["id"], "status": "not-in-manifest", "problems": "run build_credits.py"})
    local = [m for m in items if m["status"] == "local"]
    summary = {
        "records": len(items),
        "local": len(local),
        "missing": [m["id"] for m in items if m["status"] != "local"],
        "byOrigin": {o: sum(m["origin"] == o for m in local) for o in ("commons", "met")},
        "byKind": {k: sum(m["kind"] == k for m in local) for k in ("photograph", "artwork")},
        "byLicense": {k: sum(m["license"] == k for m in local) for k in sorted({m["license"] for m in local})},
        "scenic": len(scenic),
        "bytes": {n: sum(m["renditions"][n]["bytes"] for m in local) for n in RENDITIONS},
        "originalBytes": sum((m.get("original") or {}).get("bytes") or 0 for m in local),
        "recordsWithProblems": bad,
    }
    if args.report_dir:
        d = Path(args.report_dir) if Path(args.report_dir).is_absolute() else ROOT / args.report_dir
        d.mkdir(parents=True, exist_ok=True)
        with (d / "images-audit.csv").open("w", encoding="utf-8-sig", newline="") as f:
            w = csv.DictWriter(f, fieldnames=["id", "kind", "origin", "status", "license", "author", "original", "reading", "readingBytes", "entities", "sourcePage", "sha256", "problems"])
            w.writeheader()
            w.writerows(rows)
        write_json(d / "images-coverage.json", summary)
    for r in rows:
        if r["problems"]:
            print(f"{r['id']}: {r['problems']}")
    print(f"{len(local)} of {len(items)} images local, {bad} record(s) with problems")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
