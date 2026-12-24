"""Downloads the documentary images once, with the licence confirmed at the source.

  python tools/media/fetch_media.py --dry-run          # only says what it would do
  python tools/media/fetch_media.py                    # downloads what is missing
  python tools/media/fetch_media.py --only photo-beijing --force

Interrupted downloads continue from the .part file. One bad image never stops the others:
its reason is written to media-work/state.json and to the audit report.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from common import IMAGE_MIMES, ORIGINALS, STATE, USER_AGENT, BadImage, check_image, is_free, now, origin_of, original_for, read_json, records, sha256, write_json

COMMONS_API = "https://commons.wikimedia.org/w/api.php"
#: Wikimedia asks automated clients for its standard thumbnail widths instead of full originals.
#: 1920 px is the smallest one that still covers the 1440 px reading rendition.
COMMONS_WIDTH = 1920
#: Quiet time between two files from the same host.
PAUSE_SECONDS = {"commons": 4.0, "met": 0.5}
RETRY_STATUS = {408, 425, 429, 500, 502, 503, 504}


class Blocked(RuntimeError):
    """This record cannot be imported; the reason goes to the report."""


def request(url: str, timeout: float, headers: dict[str, str] | None = None):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*", **(headers or {})}), timeout=timeout)


def with_retry(fn, tries: int = 4, base: float = 1.5, sleep=time.sleep):
    """Retries network trouble with growing pauses; honours Retry-After (capped at 60 s)."""
    for attempt in range(1, tries + 1):
        try:
            return fn()
        except urllib.error.HTTPError as e:
            if e.code not in RETRY_STATUS or attempt == tries:
                raise
            wait = e.headers.get("Retry-After") if e.headers else None
            pause = min(60.0, float(wait)) if wait and wait.isdigit() else base * 2 ** (attempt - 1)
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if attempt == tries:
                raise
            pause = base * 2 ** (attempt - 1)
        sleep(pause + random.uniform(0, 0.4))
    raise AssertionError("unreachable")


def get_json(url: str, timeout: float):
    def go():
        with request(url, timeout, {"Accept": "application/json"}) as r:
            return json.loads(r.read().decode("utf-8"))

    return with_retry(go)


def strip_html(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", s or "")).strip()


def resolve_commons(record: dict, timeout: float) -> dict:
    title = urllib.parse.unquote(record["url"].split("/wiki/", 1)[1]).replace("_", " ")
    q = urllib.parse.urlencode({"action": "query", "format": "json", "formatversion": "2", "titles": title, "prop": "imageinfo", "iiurlwidth": str(COMMONS_WIDTH), "iiprop": "url|size|mime|sha1|extmetadata", "iiextmetadatafilter": "LicenseShortName|LicenseUrl|Artist|AttributionRequired|UsageTerms|Copyrighted"})
    page = get_json(f"{COMMONS_API}?{q}", timeout)["query"]["pages"][0]
    if page.get("missing") or not page.get("imageinfo"):
        raise Blocked("source-page-missing")
    info = page["imageinfo"][0]
    meta = {k: v.get("value", "") for k, v in (info.get("extmetadata") or {}).items()}
    found = strip_html(meta.get("LicenseShortName", ""))
    if not is_free(found):
        raise Blocked(f"license-not-redistributable: {found or 'unknown'}")
    if found.replace(" ", "").lower() != record["license"].replace(" ", "").lower():
        # Multi-licensed files list one name here; accept it when it is free, but say so in the report.
        note = f"record says {record['license']}, source says {found}"
    else:
        note = ""
    original = info["url"].split("?")[0]
    # The API answers with the original itself when it is narrower than the requested width.
    scaled = (info.get("thumburl") or original).split("?")[0]
    return {"image": scaled, "original": original, "mime": info["mime"], "bytes": info["size"] if scaled == original else 0, "license": found, "licenseUrl": meta.get("LicenseUrl", ""), "artist": strip_html(meta.get("Artist", "")), "sourceSha1": info.get("sha1", ""), "note": note}


def resolve_met(record: dict, timeout: float) -> dict:
    object_id = int(re.search(r"(\d+)/?$", record.get("apiUrl") or record["url"]).group(1))
    api = record.get("apiUrl") or f"https://collectionapi.metmuseum.org/public/collection/v1/objects/{object_id}"
    data = get_json(api, timeout)
    if not data.get("isPublicDomain"):
        raise Blocked("met-object-not-open-access")
    if not data.get("primaryImage"):
        raise Blocked("met-object-without-image")
    return {"image": data["primaryImage"], "mime": "", "bytes": 0, "license": "CC0", "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/", "artist": data.get("artistDisplayName", ""), "objectId": object_id, "objectTitle": data.get("title", ""), "objectDate": data.get("objectDate", ""), "creditLine": data.get("creditLine", ""), "note": ""}


def resolve(record: dict, timeout: float) -> dict:
    return resolve_met(record, timeout) if origin_of(record) == "met" else resolve_commons(record, timeout)


def download(url: str, part: Path, timeout: float) -> tuple[bytes, str]:
    """Continues a partial file when the server allows it; returns all bytes and the MIME type."""
    done = part.stat().st_size if part.exists() else 0
    headers = {"Range": f"bytes={done}-"} if done else {}
    try:
        r = request(url, timeout, headers)
    except urllib.error.HTTPError as e:
        if e.code == 416 and done:  # the partial file is already complete or stale: start again
            part.unlink()
            r = request(url, timeout)
            done = 0
        else:
            raise
    with r:
        mime = r.headers.get("Content-Type", "")
        mode = "ab" if done and r.status == 206 else "wb"
        with part.open(mode) as f:
            while chunk := r.read(1 << 16):
                f.write(chunk)
        expected = r.headers.get("Content-Length")
    size = part.stat().st_size
    if expected and mode == "wb" and size != int(expected):
        raise ConnectionError(f"incomplete download: {size} of {expected} bytes")
    return part.read_bytes(), mime


def fetch_one(record: dict, state: dict, args) -> dict:
    media_id = record["id"]
    have = original_for(media_id)
    prev = state.get(media_id, {})
    if have and not args.force and prev.get("sha256") == sha256(have.read_bytes()):
        return {**prev, "status": "present"}
    try:
        found = resolve(record, args.timeout)
        plan = {"id": media_id, "origin": origin_of(record), "sourceImage": found.get("original") or found["image"], "downloadedFrom": found["image"], "license": found["license"], "licenseUrl": found["licenseUrl"], "sourceArtist": found["artist"], "note": found["note"], **{k: found[k] for k in ("objectId", "objectTitle", "objectDate", "creditLine", "sourceSha1") if found.get(k)}}
        if args.dry_run:
            return {**plan, "status": "would-download", "expectedBytes": found["bytes"]}
        part = ORIGINALS / f"{media_id}.part"
        part.parent.mkdir(parents=True, exist_ok=True)
        data, mime = with_retry(lambda: download(found["image"], part, args.timeout))
        info = check_image(data, mime)
        if found.get("sourceSha1") and found["image"] == found["original"]:
            if hashlib.sha1(data).hexdigest() != found["sourceSha1"]:
                raise BadImage("hash-differs-from-source")
        ext = {"JPEG": "jpg", "MPO": "jpg", "PNG": "png", "WEBP": "webp", "TIFF": "tif"}.get(info["format"], IMAGE_MIMES.get(mime.split(";")[0], "jpg"))
        target = ORIGINALS / f"{media_id}.{ext}"
        if have and have != target:
            have.unlink()
        part.replace(target)
        return {**plan, "status": "downloaded", "retrievedAt": now(), "sha256": sha256(data), "originalFormat": info["format"], "originalWidth": info["width"], "originalHeight": info["height"], "originalBytes": info["bytes"], "mime": mime.split(";")[0]}
    except (Blocked, BadImage) as e:
        (ORIGINALS / f"{media_id}.part").unlink(missing_ok=True)
        return {"id": media_id, "status": "blocked", "reason": str(e), "checkedAt": now()}
    except Exception as e:  # noqa: BLE001 - the batch goes on; the reason is recorded
        return {"id": media_id, "status": "failed", "reason": f"{type(e).__name__}: {e}"[:200], "checkedAt": now()}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="confirm licences and list downloads without saving images")
    ap.add_argument("--only", action="append", default=[], help="media id (repeatable)")
    ap.add_argument("--force", action="store_true", help="download again even if the original is present")
    ap.add_argument("--timeout", type=float, default=45)
    args = ap.parse_args()
    state = read_json(STATE, {}) or {}
    todo = [r for r in records() if not args.only or r["id"] in args.only]
    t0 = time.time()

    def queue(origin: str) -> list[dict]:
        """One host at a time, with a pause after every file that really went over the network."""
        out = []
        for r in (x for x in todo if origin_of(x) == origin):
            res = fetch_one(r, state, args)
            out.append(res)
            if res["status"] != "present" and not args.dry_run:
                time.sleep(PAUSE_SECONDS[origin])
        return out

    # The two sources are independent, so they run side by side; each host sees a single connection.
    with ThreadPoolExecutor(max_workers=2) as pool:
        got = {res["id"]: res for group in pool.map(queue, ("commons", "met")) for res in group}
    results = [got[r["id"]] for r in todo]
    seen: dict[str, str] = {}
    for res in results:
        digest = res.get("sha256")
        if digest and digest in seen:
            res["duplicateOf"] = seen[digest]
        elif digest:
            seen[digest] = res["id"]
        if not args.dry_run:
            old = state.get(res["id"], {})
            # A failed refresh must not erase the record of a good earlier download.
            state[res["id"]] = {**old, "lastAttempt": res} if res["status"] in ("failed", "blocked") and old.get("sha256") else {k: v for k, v in res.items()}
        size = res.get("originalBytes") or res.get("expectedBytes") or 0
        print(f"{res['status']:<15} {res['id']:<18} {size / 1e6:6.2f} MB  {res.get('reason') or res.get('note') or res.get('license', '')}")
    if not args.dry_run:
        write_json(STATE, state)
    bad = [r for r in results if r["status"] in ("failed", "blocked")]
    print(f"{len(results) - len(bad)} of {len(results)} usable in {time.time() - t0:.0f}s")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
