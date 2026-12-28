"""Speaks the names of the places of the journey guide. Free voice (edge-tts, Xiaoxiao), public names only.

  .venv-tts/Scripts/python tools/places_voice.py <work folder> [--limit N]

Resumable: a name already spoken is not asked for again. Nothing goes into the app from here: the result is a folder
with resultado.json, read by scripts/import-voice.mjs, which checks every file again. Names a voice may read in more
than one way (HOLD) are made for listening only and marked "review-hold", which the importer refuses.
"""
from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VOICE, RATE, FOLDER = "zh-CN-XiaoxiaoNeural", "+0%", "audio/zh-CN/places"
#: Letters and digits inside a Chinese name, and the long compounds the editor asked to hear first.
HOLD = {
    "W0001-poi-05": "a comparação com homófonos não decidiu o 刹 (chà) de 什刹海",
    "W0011-poi-07": "WORLD e 6S no meio do nome",
    "W0003-poi-14": "SKY632 pode sair como número ou dígito a dígito",
    "W0011-poi-06": "dois nomes juntos, separados por espaço",
    "W0003-poi-13": "dois nomes juntos, separados por espaço",
    "W0001-poi-04": "composto longo marcado no pacote",
    "W0008-poi-05": "composto longo marcado no pacote",
    "W0010-poi-02": "composto longo marcado no pacote",
    "W0003-poi-06": "composto longo marcado no pacote",
}


def jobs() -> list[dict]:
    guide = json.loads((ROOT / "src/journeyGuide/data/guide.json").read_text("utf8"))
    spoken = {e["text"]["zh-CN"] for e in json.loads((ROOT / "public/content/dictionary.json").read_text("utf8"))["words"]}
    by_text: dict[str, dict] = {}
    for city in guide["cities"]:
        for p in city["places"]:
            text = p["name"]["zh-CN"]
            if text in spoken:
                continue
            key = hashlib.sha256(f"{VOICE}|{RATE}|{text}".encode()).hexdigest()[:16]
            job = by_text.setdefault(text, {"id": key, "text": text, "voice": VOICE, "rate": RATE, "refs": [], "sections": ["journey"], "batch": f"places-{city['cityId']}", "file": f"{FOLDER}/{key}.mp3", "provider": "edge-tts"})
            job["refs"].append(f"poi:{p['id']}")
            if p["id"] in HOLD:
                job["hold"] = HOLD[p["id"]]
    return list(by_text.values())


def whole(data: bytes) -> bool:
    return len(data) > 3000 and (data[:3] == b"ID3" or (data[0] == 0xFF and data[1] & 0xE0 == 0xE0))


async def speak(text: str) -> bytes:
    import edge_tts

    for attempt in range(3):
        try:
            data = b"".join([c["data"] async for c in edge_tts.Communicate(text, VOICE, rate=RATE).stream() if c["type"] == "audio"])
            if whole(data):
                return data
        except Exception as e:  # the service closes a connection now and then
            print("  ", text, type(e).__name__)
        await asyncio.sleep(4 * (attempt + 1))
    return b""


async def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("out", type=Path)
    ap.add_argument("--limit", type=int, default=999)
    args = ap.parse_args()
    todo, gate = jobs(), asyncio.Semaphore(2)

    async def one(job: dict) -> None:
        path = args.out / "public" / job["file"]
        if not (path.exists() and whole(path.read_bytes())):
            async with gate:
                data = await speak(job["text"])
                await asyncio.sleep(0.6)
            if not data:
                return
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)

    await asyncio.gather(*(one(j) for j in todo[: args.limit]))
    items, pending = {}, []
    for job in todo:
        path = args.out / "public" / job["file"]
        if not path.exists():
            pending.append(job["refs"][0])
            continue
        items[job["id"]] = {**job, "status": "review-hold" if "hold" in job else "generated", "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
    (args.out / "resultado.json").write_text(json.dumps({"items": items, "pending": pending}, ensure_ascii=False, indent=2), "utf8")
    print(len(todo), "names,", len(items), "spoken,", len(pending), "pending,", sum("hold" in i for i in items.values()), "held for listening")


if __name__ == "__main__":
    asyncio.run(main())
