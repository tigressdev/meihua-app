"""Tests for the image pipeline, with a local server playing the bad days of a real one.

  python -m unittest discover -s tools/media -p "test_*.py"      (needs Pillow, no network)
"""
from __future__ import annotations

import io
import json
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).parent))
import common  # noqa: E402
import fetch_media  # noqa: E402
import optimize_media  # noqa: E402

from PIL import Image  # noqa: E402


def jpeg(w: int, h: int) -> bytes:
    im = Image.effect_noise((w, h), 60).convert("RGB")
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=85)
    return buf.getvalue()


GOOD = jpeg(900, 600)


class Handler(BaseHTTPRequestHandler):
    hits: dict[str, int] = {}
    ranges: list[str] = []

    def log_message(self, *args):  # keep the test output quiet
        pass

    def send(self, status: int, body: bytes, mime: str, headers: dict[str, str] | None = None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):  # noqa: N802
        n = self.hits[self.path] = self.hits.get(self.path, 0) + 1
        if self.path == "/good.jpg":
            rng = self.headers.get("Range")
            if rng:
                self.ranges.append(rng)
                start = int(rng.split("=")[1].split("-")[0])
                return self.send(206, GOOD[start:], "image/jpeg", {"Content-Range": f"bytes {start}-{len(GOOD) - 1}/{len(GOOD)}"})
            return self.send(200, GOOD, "image/jpeg")
        if self.path == "/html.jpg":
            return self.send(200, b"<!DOCTYPE html><html><body>Sign in</body></html>", "image/jpeg")
        if self.path == "/empty.jpg":
            return self.send(200, b"", "image/jpeg")
        if self.path == "/cut.jpg":
            return self.send(200, GOOD[: len(GOOD) // 2], "image/jpeg")
        if self.path == "/text":
            return self.send(200, GOOD, "text/plain")
        if self.path == "/busy.jpg":
            return self.send(200, GOOD, "image/jpeg") if n > 2 else self.send(429, b"slow down", "text/plain", {"Retry-After": "7"})
        return self.send(404, b"no", "text/plain")


class PipelineTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        Handler.hits.clear()
        Handler.ranges.clear()

    def tearDown(self):
        self.tmp.cleanup()

    def grab(self, name: str):
        return fetch_media.download(f"{self.base}/{name}", self.dir / "x.part", 5)

    def reason(self, name: str) -> str:
        data, mime = self.grab(name)
        with self.assertRaises(common.BadImage) as e:
            common.check_image(data, mime)
        return e.exception.reason

    def test_good_image(self):
        data, mime = self.grab("good.jpg")
        self.assertEqual(common.check_image(data, mime), {"format": "JPEG", "width": 900, "height": 600, "bytes": len(GOOD)})

    def test_html_answer_is_not_an_image(self):
        self.assertEqual(self.reason("html.jpg"), "html-instead-of-image")

    def test_empty_file(self):
        self.assertEqual(self.reason("empty.jpg"), "empty-file")

    def test_truncated_image(self):
        self.assertEqual(self.reason("cut.jpg"), "corrupt-image")

    def test_wrong_mime(self):
        self.assertEqual(self.reason("text"), "unexpected-mime")

    def test_icon_is_refused_but_a_narrow_rendition_is_fine(self):
        small = jpeg(120, 480)
        with self.assertRaises(common.BadImage):
            common.check_image(small)
        self.assertEqual(common.check_image(small, minimum=(1, 1))["height"], 480)

    def test_resume_asks_only_for_the_rest(self):
        (self.dir / "x.part").write_bytes(GOOD[:5000])
        data, _ = self.grab("good.jpg")
        self.assertEqual(data, GOOD)
        self.assertEqual(Handler.ranges, ["bytes=5000-"])

    def test_429_waits_as_long_as_the_server_asks(self):
        pauses: list[float] = []
        data, _ = fetch_media.with_retry(lambda: self.grab("busy.jpg"), sleep=pauses.append)
        self.assertEqual(data, GOOD)
        self.assertEqual(len(pauses), 2)
        self.assertTrue(all(7 <= p < 8 for p in pauses), pauses)

    def test_404_is_not_retried(self):
        with self.assertRaises(Exception):
            fetch_media.with_retry(lambda: self.grab("none.jpg"), sleep=lambda _: self.fail("must not wait"))
        self.assertEqual(Handler.hits["/none.jpg"], 1)

    def test_licences(self):
        for ok in ("CC0", "CC BY-SA 4.0", "CC BY 2.0", "Public domain"):
            self.assertTrue(common.is_free(ok), ok)
        for no in ("CC BY-NC 4.0", "CC BY-ND 2.0", "CC BY-NC-SA 3.0", "All rights reserved", ""):
            self.assertFalse(common.is_free(no), no)

    def test_never_enlarges(self):
        im = Image.new("RGB", (640, 400), "#922145")
        data, w, h = optimize_media.render(im, 1440, 80)
        self.assertEqual((w, h), (640, 400))
        data, w, h = optimize_media.render(im, 480, 80)
        self.assertEqual((w, h), (480, 300))
        self.assertEqual(Image.open(io.BytesIO(data)).format, "WEBP")

    def test_one_bad_record_does_not_stop_the_batch(self):
        class Args:
            force = dry_run = False
            timeout = 5

        old = fetch_media.resolve, fetch_media.ORIGINALS, common.ORIGINALS
        fetch_media.ORIGINALS = common.ORIGINALS = self.dir
        fetch_media.resolve = lambda r, t: {"image": f"{self.base}/{r['file']}", "original": "x", "license": "CC0", "licenseUrl": "l", "artist": "a", "note": ""}
        try:
            out = [fetch_media.fetch_one({"id": i, "url": "https://commons.wikimedia.org/wiki/x", "file": f}, {}, Args) for i, f in (("a", "html.jpg"), ("b", "good.jpg"))]
        finally:
            fetch_media.resolve, fetch_media.ORIGINALS, common.ORIGINALS = old
        self.assertEqual([o["status"] for o in out], ["blocked", "downloaded"])
        self.assertEqual(out[0]["reason"].split(":")[0], "html-instead-of-image")
        self.assertTrue((self.dir / "b.jpg").exists())
        self.assertFalse((self.dir / "a.part").exists())

    def test_manifest_has_every_field_of_the_contract(self):
        items = json.loads(common.MANIFEST.read_text(encoding="utf-8"))
        want = {"id", "entityIds", "sourcePage", "sourceImage", "author", "license", "licenseUrl", "retrievedAt", "sha256", "width", "height", "bytes", "originalFormat", "localSrc", "thumbnailSrc", "cardSrc", "readingSrc", "status", "attribution", "transformation"}
        for m in items:
            self.assertLessEqual(want, set(m), m["id"])
            self.assertNotIn("\ufffd", json.dumps(m, ensure_ascii=False))
            self.assertRegex(m["localSrc"], r"^/culture/[a-z0-9-]+\.webp$")

    def test_pictures_of_editorial_packs_join_the_records(self):
        def pack(**more):
            common.write_json(self.dir / "p.json", {"media": [{"id": "photo-beijing", "url": "x", "author": "pack"}, {"id": "new-picture", "url": "y"}], **more})

        with mock.patch.object(common, "PACKS", self.dir):
            before = [r["id"] for r in common.records()]
            pack(replaces=["media:photo-beijing"])
            after = {r["id"]: r for r in common.records()}
            self.assertEqual([*before, "new-picture"], list(after))
            self.assertEqual("pack", after["photo-beijing"]["author"])
            pack()
            with self.assertRaises(SystemExit):
                common.records()


if __name__ == "__main__":
    unittest.main()
