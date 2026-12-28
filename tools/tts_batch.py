"""Meihua · pipeline de pronúncias em lote (TTS batch).

Ferramenta de desenvolvimento. Lê o conteúdo real do kit (kit/data) e do complemento
(extension/data), inventaria tudo o que é chinês, planeja lotes deduplicados e gera MP3s
com o provedor já aprovado no projeto (edge-tts, o mesmo de kit/tools/audio.py).

Regras que este script segue:
- Não cria texto chinês, traduções nem leituras. Só usa o que está no conteúdo.
- A leitura interna (pinyin) é usada apenas aqui, para sinalizar riscos. Ela só aparece nos
  relatórios de tts-work/ (fora do bundle, ignorado pelo git) e nunca em public/.
- IDs e nomes de arquivo compatíveis com o kit: sha256(voz + "|" + texto)[:16] na velocidade
  normal. Variantes (lenta, outra geração) acrescentam esses campos à chave.
- Nada de geração em massa sem aprovação: acima de `unapprovedRunLimit` itens o comando
  generate exige massGenerationApproved=true em tools/tts_config.json e --approved.

Uso (de preferência com o ambiente isolado .venv-tts, que tem edge-tts, pypinyin e mutagen):
  .venv-tts/Scripts/python tools/tts_batch.py inventory
  .venv-tts/Scripts/python tools/tts_batch.py plan
  .venv-tts/Scripts/python tools/tts_batch.py sample
  .venv-tts/Scripts/python tools/tts_batch.py generate --batch 03 [--limit N] [--slow] [--approved]
  .venv-tts/Scripts/python tools/tts_batch.py generate --section travel
  .venv-tts/Scripts/python tools/tts_batch.py resume
  .venv-tts/Scripts/python tools/tts_batch.py validate
  .venv-tts/Scripts/python tools/tts_batch.py report
"""
from __future__ import annotations

import argparse
import asyncio
import csv
import hashlib
import html
import json
import os
import random
import re
import sys
import time
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
    sys.stderr.reconfigure(encoding="utf-8")  # type: ignore[attr-defined]
except Exception:
    pass

ROOT = Path(__file__).resolve().parents[1]
CFG = json.loads((ROOT / "tools" / "tts_config.json").read_text(encoding="utf-8"))


def load_env() -> dict[str, str]:
    """Lê .env.local e .env da raiz sem exportar nada nem imprimir valores (a chave nunca é registrada)."""
    env: dict[str, str] = {}
    for name in (".env", ".env.local"):
        f = ROOT / name
        if not f.exists():
            continue
        for line in f.read_text(encoding="utf-8-sig").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    for k in ("SPEECH_KEY", "SPEECH_REGION", "AZURE_TTS_VOICE", "AZURE_TTS_OUTPUT_FORMAT", "TTS_PROVIDER", "TTS_BATCH_CONCURRENCY", "TTS_OUTPUT_DIR"):
        if os.environ.get(k):
            env[k] = os.environ[k]
    return env


ENV = load_env()
PROVIDER = ENV.get("TTS_PROVIDER", CFG["engine"]).lower()
if PROVIDER == "azure":
    CFG["defaultVoice"] = ENV.get("AZURE_TTS_VOICE") or CFG["defaultVoice"]
    CFG["outputFormat"] = ENV.get("AZURE_TTS_OUTPUT_FORMAT") or "Audio24Khz48KBitRateMonoMp3"
    CFG["outDir"] = ENV.get("TTS_OUTPUT_DIR") or "public/audio/zh-CN"
    CFG["concurrency"] = int(ENV.get("TTS_BATCH_CONCURRENCY") or 3)
    CFG["engine"] = "azure"
WORK = ROOT / CFG["workDir"]
OUT = ROOT / CFG["outDir"]
PLACEHOLDER_KEY = "COLE_SUA_CHAVE_AQUI"


def rest_format(fmt: str) -> str:
    """Audio16Khz32KBitRateMonoMp3 (nome do SDK) → audio-16khz-32kbitrate-mono-mp3 (cabeçalho REST)."""
    if "-" in fmt:
        return fmt.lower()
    m = re.fullmatch(r"Audio(\d+)Khz(\d+)KBitRateMonoMp3", fmt)
    if not m:
        sys.exit(f"Formato não suportado: {fmt}. Use um formato MP3 mono, como Audio24Khz48KBitRateMonoMp3.")
    return f"audio-{m[1]}khz-{m[2]}kbitrate-mono-mp3"


def expected_rate() -> int:
    m = re.search(r"(\d+)khz", rest_format(CFG["outputFormat"]))
    return int(m[1]) * 1000 if m else 24000


# Pasta por categoria (só para organização; o ID do arquivo é o que identifica o áudio).
BATCH_FOLDER = {"01": "characters", "02": "words", "03": "travel", "04": "travel", "05": "travel",
                "06": "geography", "07": "culture", "08": "music", "09": "phrases", "10": "review"}
STATE = WORK / "state"
APPROVED_CSV = ROOT / "audio" / "approved.csv"
DECISIONS_CSV = ROOT / "audio" / "tts-decisions.csv"

CJK = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
REF = re.compile(r"^(?:[CWE]\d{4})$")
DEFAULT_VOICE = CFG["defaultVoice"]


def L(rel: str):
    return json.loads((ROOT / rel).read_text(encoding="utf-8"))


def job_id(source: str, voice: str, rate: str = "+0%", generation: int = 1, reading: str = "") -> str:
    """Compatível com o kit na velocidade normal; variantes entram na chave."""
    parts = [voice]
    if rate != CFG["normalRate"]:
        parts.append(f"rate={rate}")
    if generation != 1:
        parts.append(f"gen={generation}")
    if reading:
        parts.append(f"reading={reading}")
    key = "|".join(parts) + "|" + source
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]


# ---------------------------------------------------------------- pronúncia (só sinalização)
try:
    from pypinyin import Style, pinyin as _pinyin  # type: ignore

    def py_default(text: str) -> list[str]:
        return [x[0] for x in _pinyin(text, style=Style.TONE3, neutral_tone_with_five=True, errors="ignore")]

    def py_hetero(ch: str) -> list[str]:
        r = _pinyin(ch, style=Style.TONE3, heteronym=True, neutral_tone_with_five=True)
        return r[0] if r else []

    HAVE_PYPINYIN = True

    _PHRASE_IDX: dict | None = None

    def phrase_readings(ch: str) -> Counter:
        """Leituras de um caractere nas palavras do dicionário de frases do pypinyin (só para sinalizar)."""
        global _PHRASE_IDX
        if _PHRASE_IDX is None:
            from pypinyin.contrib.tone_convert import to_tone3  # type: ignore
            from pypinyin.phrases_dict import phrases_dict  # type: ignore

            _PHRASE_IDX = defaultdict(Counter)
            for ph, rs in phrases_dict.items():
                if len(ph) == len(rs):
                    for c, r in zip(ph, rs):
                        _PHRASE_IDX[c][norm(to_tone3(r[0], neutral_tone_with_five=True))] += 1
        return _PHRASE_IDX.get(ch, Counter())
except Exception:  # pragma: no cover
    HAVE_PYPINYIN = False

    def py_default(text: str) -> list[str]:
        return []

    def py_hetero(ch: str) -> list[str]:
        return []


def norm(s: str) -> str:
    return s.lower().replace("ü", "v").replace("u:", "v")


def tone_of(s: str) -> str:
    return s[-1] if s and s[-1].isdigit() else "5"


def base_of(s: str) -> str:
    return s[:-1] if s and s[-1].isdigit() else s


# ---------------------------------------------------------------- modelo
@dataclass
class Occ:
    section: str
    subsection: str
    ref: str  # ID do conteúdo, ou chave sintética para itens só de texto
    hanzi: str
    kind: str  # character | word | expression | phrase | dialogue-turn | radical | component | title | stamp | music-line | tone-drill | variant | prose
    context: str
    voice: str = DEFAULT_VOICE
    pinyin: str = ""
    pt: str = ""
    en: str = ""
    unit: str = ""  # id do áudio (job)
    status: str = ""
    note: str = ""


@dataclass
class Unit:
    id: str
    source: str
    voice: str
    rate: str
    refs: list[str]
    check: str
    origin: str  # kit | extension | proposed
    path: str
    occs: list[Occ] = field(default_factory=list)
    flags: list[str] = field(default_factory=list)
    hold: list[str] = field(default_factory=list)
    batch: str = ""
    status: str = "planned"
    pinyin: str = ""


SCENE_BATCH = {
    "scene-airport": "03", "scene-rail": "03", "scene-metro": "03", "scene-ride": "03", "scene-return": "03",
    "scene-hotel": "04", "scene-food": "04", "scene-market": "04", "scene-shopping": "04", "scene-pay": "04", "scene-tea": "04",
    "scene-care": "05", "scene-tour": "05", "scene-public": "05", "scene-spa": "05",
}
BATCHES = {
    "01": "Caracteres, radicais e treino de tons",
    "02": "Palavras do dicionário",
    "03": "Modo Viagem: imigração, trem, metrô, carro, despacho",
    "04": "Modo Viagem: hotel, restaurante, mercado, compras, pagamento, chá",
    "05": "Modo Viagem: saúde, atrações, sinalização, termas",
    "06": "Cidades e percurso",
    "07": "Cultura e monumentos",
    "08": "Vocabulário da música",
    "09": "Expressões, exemplos e diálogos",
    "10": "Pendências de revisão",
}
# Ordem de atribuição: o item vai para o lote mais específico que o usa (sem duplicar).
SECTION_PRIORITY = ["travel", "dialogues", "geography", "passport", "culture", "music", "pronunciation", "hanzi", "radicals", "dictionary"]
SECTION_LABEL = {
    "dictionary": "Dicionário", "hanzi": "Laboratório de caracteres", "radicals": "Radicais e componentes",
    "pronunciation": "Pronúncia", "travel": "Modo Viagem", "dialogues": "Diálogos", "geography": "Percurso e cidades",
    "passport": "Passaporte", "culture": "Cultura", "music": "Música", "routes": "Rotas", "prose": "Textos editoriais",
}


class Catalog:
    def __init__(self) -> None:
        d = L("kit/data/dictionary.json")
        dx = L("extension/data/dictionary-extension.json")
        self.entries: dict[str, dict] = {}
        self.kind_of: dict[str, str] = {}
        for k, kind in (("characters", "character"), ("words", "word"), ("expressions", "expression")):
            for e in d.get(k, []) + dx.get(k, []):
                self.entries[e["id"]] = e
                self.kind_of[e["id"]] = kind
        jobs = {**L("kit/data/audio.json")}
        self.origin = {k: "kit" for k in jobs}
        for k, j in L("extension/data/audio-extension.json").items():
            if k in jobs:
                jobs[k] = {**jobs[k], "refs": sorted(set(jobs[k]["refs"]) | set(j["refs"]))}
            else:
                jobs[k] = j
                self.origin[k] = "extension"
        self.jobs = jobs
        self.by_ref_voice: dict[tuple[str, str], str] = {}
        self.by_source_voice: dict[tuple[str, str], str] = {}
        for k, j in jobs.items():
            for r in j["refs"]:
                self.by_ref_voice.setdefault((r, j["voice"]), k)
            self.by_source_voice.setdefault((j["source"], j["voice"]), k)
        self.music = L("kit/data/music.json")
        self.tones = L("kit/data/tones.json")
        self.journey = L("kit/data/journey.json")
        self.cities = {c["city"] for c in self.journey}

    def text(self, ref: str) -> str:
        e = self.entries.get(ref)
        return e["text"]["zh-CN"] if e else ""

    def pinyin(self, ref: str) -> str:
        e = self.entries.get(ref)
        return " ".join(e.get("internal", {}).get("pinyin", [])) if e else ""


# ---------------------------------------------------------------- inventário
def collect(cat: Catalog) -> list[Occ]:
    occ: list[Occ] = []

    def add_ref(section, sub, ref, context, kind=None, voice=DEFAULT_VOICE):
        e = cat.entries.get(ref)
        if not e:
            occ.append(Occ(section, sub, ref, "", kind or "unknown", context, voice, note="ID sem entrada no dicionário"))
            return
        occ.append(Occ(section, sub, ref, e["text"]["zh-CN"], kind or cat.kind_of[ref], context, voice,
                       cat.pinyin(ref), e["text"].get("pt-BR", ""), e["text"].get("en", "")))

    def add_text(section, sub, key, text, kind, context, pt="", en=""):
        occ.append(Occ(section, sub, key, text, kind, context, DEFAULT_VOICE, "", pt, en))

    def harvest(obj, section, sub, context, skip=()):
        if isinstance(obj, dict):
            for k, v in obj.items():
                if k in skip:
                    continue
                harvest(v, section, sub, context, skip)
        elif isinstance(obj, list):
            for v in obj:
                harvest(v, section, sub, context, skip)
        elif isinstance(obj, str) and REF.match(obj):
            add_ref(section, sub, obj, context)

    # Dicionário (fonte de todos os C/W/E)
    for ref, e in cat.entries.items():
        kind = cat.kind_of[ref]
        sub = {"character": "caracteres", "word": "palavras", "expression": "expressões"}[kind]
        ctx = f"tópico {e.get('topic', '')}"
        if e.get("personalExample"):
            ctx += "; exemplo pessoal"
        if e.get("neverAutoShow"):
            ctx += "; fala da equipe (só em diálogo)"
        add_ref("dictionary", sub, ref, ctx)

    # Laboratório de caracteres: as lições (mesmos C, reaproveitados), notas, variantes, escrita
    for ref, kind in cat.kind_of.items():
        if kind == "character":
            add_ref("hanzi", "lições", ref, "lição do laboratório")
    for n in L("kit/data/notes.json"):
        add_text("hanzi", "notas", f"note:{n['anchor']}", n["anchor"], "character", "âncora de nota editorial")
    for v in L("kit/data/variants.json"):
        add_text("hanzi", "variantes", f"variant:{v['traditional']}", v["traditional"], "variant",
                 f"forma tradicional de {v['simple']} (mesma leitura)")
    for gch in L("kit/data/writing.json").get("glyphs", []):
        add_text("hanzi", "escrita (pausada)", f"writing:{gch}", gch, "character", "glifo do treino de escrita")

    # Radicais e componentes
    for r in L("kit/data/radicals.json"):
        add_text("radicals", "chaves Kangxi", r["id"], r["text"]["zh-CN"], "radical",
                 "leitura de referência do índice, não fala cotidiana", r["text"].get("pt-BR", ""), r["text"].get("en", ""))
        occ[-1].pinyin = " ".join(r.get("internal", {}).get("pinyin", []))
        for f in r.get("forms", []):
            add_text("radicals", "formas", f"{r['id']}:{f}", f, "component", f"forma de {r['text']['zh-CN']}")
    graph = L("kit/data/graph.json")
    for comp, chars in graph.get("components", {}).items():
        add_text("radicals", "componentes visíveis", f"component:{comp}", comp, "component", "parte visível")
    for i, p in enumerate(graph.get("paths", []), 1):
        harvest(p, "routes", f"rota {i}", "passo de rota")

    # Pronúncia
    for m in cat.tones.get("minimalSet", []):
        ch = m["text"]["zh-CN"]
        occ.append(Occ("pronunciation", "série 妈 麻 马 骂 吗", f"tone-{ch}", ch, "tone-drill", "contraste de tons isolado",
                       DEFAULT_VOICE, " ".join(m.get("internal", {}).get("pinyin", [])), m["text"].get("pt-BR", ""), m["text"].get("en", "")))
    for syl, s in L("kit/data/syllables.json").items():
        for ex in s.get("examples", []):
            if REF.match(ex):
                add_ref("pronunciation", "grupos de sílabas", ex, "exemplo de sílaba")
    for ln in cat.music.get("lines", []):
        occ.append(Occ("pronunciation", "frase de calibração", f"music-{ln['id']}", ln["text"]["zh-CN"], "music-line",
                       "frase de calibração (trecho falado)", DEFAULT_VOICE, " ".join(ln.get("internal", {}).get("pinyin", [])),
                       ln["text"].get("pt-BR", ""), ln["text"].get("en", "")))

    # Modo Viagem
    scenes = {s["id"]: s for s in L("kit/data/scenes.json")}
    for sid, s in scenes.items():
        add_text("travel", sid, f"title:{sid}", s["title"]["zh-CN"], "title", "título do cenário", s["title"].get("pt-BR", ""), s["title"].get("en", ""))
        for a in s.get("anchors", []):
            add_ref("travel", sid, a, "sinal a reconhecer")
        if s.get("showCard"):
            add_ref("travel", sid, s["showCard"], "cartão para mostrar ao atendente", "phrase")
    for t in L("extension/data/travel-extension.json"):
        sid = t["sceneId"]
        for a in t.get("entryIds", []):
            add_ref("travel", sid, a, "sinal a reconhecer")
        for g in t.get("groups", []):
            add_text("travel", sid, f"group:{g['id']}", g["title"]["zh-CN"], "title", "título de grupo de frases",
                     g["title"].get("pt-BR", ""), g["title"].get("en", ""))
            for e in g.get("expressionIds", []):
                add_ref("travel", sid, e, f"frase útil ({g['id']})", "phrase")
        for k in ("intro", "recognise", "practicalNote"):
            if t.get(k):
                add_text("prose", f"viagem/{sid}", f"{sid}:{k}", t[k]["zh-CN"], "prose", f"texto editorial ({k})")

    # Diálogos
    for i, pair in enumerate(L("kit/data/dialogues.json"), 1):
        for turn in pair:
            add_ref("dialogues", f"kit-{i}", turn["ref"], "fala de diálogo", "dialogue-turn", turn["voice"])
    for dlg in L("extension/data/dialogue-extension.json"):
        add_text("dialogues", dlg["id"], f"dialogue-title:{dlg['id']}", dlg["title"]["zh-CN"], "title", "título de diálogo",
                 dlg["title"].get("pt-BR", ""), dlg["title"].get("en", ""))
        for n, turn in enumerate(dlg["turns"], 1):
            role = "viajante" if turn["role"] == "traveller" else "equipe"
            add_ref("dialogues", dlg["id"], turn["ref"], f"fala {n} ({role}, cenário {dlg['sceneId']})", "dialogue-turn", turn["voice"])

    # Percurso, cidades e passaporte
    for c in cat.journey:
        add_ref("geography", f"parada {c['order']:02d}", c["city"], "cidade do percurso")
        for l in c.get("links", []):
            add_ref("geography", f"parada {c['order']:02d}", l, "palavra ligada à cidade")
        add_text("passport", "carimbos", f"stamp:{c['city']}", c["stamp"], "stamp", "carimbo do passaporte")
    for c in L("extension/data/journey-extension.json"):
        sub = f"cidade {cat.text(c['cityId'])}"
        for h in c.get("highlights", []):
            add_text("geography", sub, f"highlight:{h['id']}", h["title"]["zh-CN"], "title", "título de destaque (história e lugares)",
                     h["title"].get("pt-BR", ""), h["title"].get("en", ""))
            for e in h.get("entryIds", []):
                add_ref("geography", sub, e, f"palavra do destaque {h['id']}")
            for k in ("body", "observe"):
                if h.get(k):
                    add_text("prose", f"percurso/{h['id']}", f"highlight:{h['id']}:{k}", h[k]["zh-CN"], "prose", f"texto editorial ({k})")
        if c.get("intro"):
            add_text("prose", f"percurso/{c['cityId']}", f"intro:{c['cityId']}", c["intro"]["zh-CN"], "prose", "introdução da cidade")

    # Cultura
    for t in L("kit/data/culture.json"):
        add_text("culture", t["key"], f"culture:{t['key']}", t["title"]["zh-CN"], "title", "título de tema", t["title"].get("pt-BR", ""), t["title"].get("en", ""))
        for l in t.get("links", []):
            add_ref("culture", t["key"], l, "palavra do tema")
        add_text("prose", f"cultura/{t['key']}", f"culture:{t['key']}:body", t["body"]["zh-CN"], "prose", "texto editorial do tema")
    for a in L("extension/data/culture-extension.json"):
        sub = f"{a['topicKey']}/{a['id']}"
        add_text("culture", sub, f"article:{a['id']}", a["title"]["zh-CN"], "title", "título de artigo", a["title"].get("pt-BR", ""), a["title"].get("en", ""))
        for e in a.get("entryIds", []) + a.get("cityIds", []):
            add_ref("culture", sub, e, "palavra do artigo")
        for k in ("body", "observe"):
            if a.get(k):
                add_text("prose", f"cultura/{a['id']}", f"article:{a['id']}:{k}", a[k]["zh-CN"], "prose", f"texto editorial ({k})")
        if a.get("calendarNote"):
            add_text("prose", f"cultura/{a['id']}", f"article:{a['id']}:calendar", a["calendarNote"]["body"]["zh-CN"], "prose", "nota de calendário")

    # Música (apenas itens de estudo autorizados; a letra completa não existe no app e não é sintetizada)
    m = cat.music
    add_ref("music", "título", m["title"], "título da canção")
    for ln in m.get("lines", []):
        occ.append(Occ("music", "trecho de estudo", f"music-{ln['id']}", ln["text"]["zh-CN"], "music-line",
                       "linha do trecho de estudo, falada (não cantada)", DEFAULT_VOICE, " ".join(ln.get("internal", {}).get("pinyin", [])),
                       ln["text"].get("pt-BR", ""), ln["text"].get("en", "")))
        for v in ln.get("vocab", []):
            add_ref("music", "vocabulário das linhas", v, f"vocabulário da linha {ln['id']}")
    for i, theme in enumerate(m.get("themes", []), 1):
        for v in theme:
            add_ref("music", f"tema {i}", v, "vocabulário temático")
    return occ


def ui_string_count() -> int:
    n = 0
    for f in ("kit/data/ui.json", "extension/data/ui-extension.json"):
        n += sum(1 for v in L(f).values() if isinstance(v, dict) and CJK.search(v.get("zh-CN", "")))
    return n


# ---------------------------------------------------------------- sinalização linguística
def corpus_readings(cat: Catalog) -> dict[str, set[str]]:
    seen: dict[str, set[str]] = defaultdict(set)
    for ref, e in cat.entries.items():
        chars = CJK.findall(e["text"]["zh-CN"])
        py = [norm(x) for x in e.get("internal", {}).get("pinyin", [])]
        if len(chars) == len(py):
            for c, p in zip(chars, py):
                seen[c].add(p)
    return seen


def analyse(u: Unit, cat: Catalog, corpus: dict[str, set[str]], decisions: dict[str, str]) -> None:
    src = u.source
    chars = CJK.findall(src)
    py = [norm(x) for x in u.pinyin.split()] if u.pinyin else []
    flags, hold = u.flags, u.hold
    kinds = {o.kind for o in u.occs}
    refs = set(u.refs)

    if not py:
        if kinds & {"title", "stamp", "variant"} and not (refs & set(cat.entries)):
            hold.append("sem leitura no conteúdo: confirmar leitura antes de gerar")
    elif len(py) != len(chars):
        flags.append("alinhamento: nº de sílabas ≠ nº de caracteres (儿, números ou fusão)")

    tones = [tone_of(p) for p in py]
    if any(t == "5" for t in tones):
        flags.append("tom neutro")
    if any(a == "3" and b == "3" for a, b in zip(tones, tones[1:])):
        flags.append("sandi do 3º tom (3+3)")
    if len(chars) > 1 and "一" in chars:
        flags.append("alteração tonal de 一")
    if len(chars) > 1 and "不" in chars:
        flags.append("alteração tonal de 不")
    if refs & cat.cities or any(cat.entries.get(r, {}).get("topic") == "location" for r in refs):
        flags.append("nome próprio ou topônimo")
    if any(cat.entries.get(r, {}).get("personalExample") for r in refs):
        flags.append("exemplo pessoal (fica fora das listas automáticas)")

    # Caractere isolado: polifônico?
    if len(chars) == 1 and HAVE_PYPINYIN:
        c = chars[0]
        # Polifônico = o próprio conteúdo usa leituras diferentes para o caractere, ou a leitura
        # isolada mais comum (dicionário de referência) difere da leitura do conteúdo.
        corp = {p for p in corpus.get(c, set()) if tone_of(p) != "5"}
        default = norm(py_default(c)[0]) if py_default(c) else ""
        intended = py[0] if py else ""
        if intended and default and intended != default and tone_of(intended) != "5":
            hold.append("polifônico: a leitura isolada mais comum difere da leitura do conteúdo; o TTS pode ler a outra")
        elif len(corp) > 1:
            flags.append("polifônico no próprio conteúdo (" + str(len(corp)) + " leituras): conferir a leitura isolada")
        else:
            pr = phrase_readings(c)
            tot = sum(pr.values())
            alt = [r for r, n in pr.items() if n >= 3 and n >= 0.05 * tot and tone_of(r) != "5"
                   and r != intended and not (c in "一不" and base_of(r) == base_of(intended))]
            if intended and alt:
                flags.append(f"polifônico ({len(alt) + 1} leituras usuais): conferir a leitura isolada")
        if kinds <= {"radical", "component"} and not (refs & set(cat.entries)):
            hold.append("radical/componente: leitura de índice, não fala cotidiana")
    elif len(chars) > 1 and HAVE_PYPINYIN and py and len(py) == len(chars):
        dflt = [norm(x) for x in py_default("".join(chars))]
        if len(dflt) == len(py):
            for i, (a, b) in enumerate(zip(py, dflt)):
                if base_of(a) != base_of(b):
                    hold.append(f"leitura contextual: o dicionário de referência lê {chars[i]} de outro modo; conferir")
                    break
                ta, tb = tone_of(a), tone_of(b)
                if ta != tb and "5" not in (ta, tb) and chars[i] not in "一不":
                    hold.append(f"tom de {chars[i]} diverge do dicionário de referência; conferir")
                    break
                if ta != tb and "5" in (ta, tb):
                    if "tom neutro: diverge do dicionário de referência" not in flags:
                        flags.append("tom neutro: diverge do dicionário de referência")

    if u.check == "isolated" and kinds == {"tone-drill"} and tones == ["5"]:
        flags.append("sílaba neutra isolada (吗): conferir se soa natural")
    if "music-line" in kinds:
        flags.append("trecho da canção falado: confirmar que entra no acervo")
    if u.origin == "extension":
        flags.append("rascunho editorial do complemento (revisão nativa pendente)")

    d = decisions.get(u.id, "")
    if d == "release":
        u.flags.append("liberado por decisão humana: " + "; ".join(hold))
        u.hold = []
    elif d == "exclude":
        u.hold = ["excluído por decisão humana"]


_EXISTING: dict[str, Path] | None = None


def existing_files() -> dict[str, Path]:
    """Arquivos já gerados, por ID, em qualquer subpasta (um item que muda de categoria não é refeito)."""
    global _EXISTING
    if _EXISTING is None:
        _EXISTING = {}
        if OUT.exists():
            for f in OUT.rglob("*.mp3"):
                if not f.name.endswith(".part.mp3") and "slow" not in f.parent.parts[len(OUT.parts):]:
                    _EXISTING.setdefault(f.stem, f)
    return _EXISTING


def dest_for(u: "Unit") -> Path:
    if PROVIDER != "azure":
        return ROOT / u.path  # contrato do kit: public/audio/<id>.mp3
    hit = existing_files().get(u.id)
    if hit:
        return hit
    folder = BATCH_FOLDER.get(u.batch, "words")
    if folder == "phrases" and any(o.kind == "dialogue-turn" for o in u.occs):
        folder = "dialogues"
    return OUT / folder / f"{u.id}.mp3"


def billable_chars(text: str, rate: str) -> int:
    """Estimativa Azure: cada hanzi conta como 2; marcação que altera a fala (prosody) também conta."""
    n = sum(2 if CJK.match(c) else 1 for c in text)
    if rate != CFG["normalRate"]:
        n += len(f'<prosody rate="{rate}"></prosody>')
    return n


def read_csv_map(path: Path, key: str, val: str) -> dict[str, str]:
    if not path.exists():
        return {}
    with path.open(encoding="utf-8-sig", newline="") as f:
        return {r[key].strip(): (r.get(val) or "").strip().lower() for r in csv.DictReader(f) if r.get(key)}


APPROVED_WORDS = {"yes", "sim", "true", "x", "1", "approved"}


def mp3_info(path: Path) -> dict | None:
    try:
        from mutagen.mp3 import MP3  # type: ignore
    except Exception:
        if not path.is_file() or path.stat().st_size < 500:
            return None
        h = path.read_bytes()[:3]
        return {"length": None} if h == b"ID3" or (h[0] == 255 and h[1] & 224 == 224) else None
    try:
        a = MP3(str(path))
        tags = {}
        if a.tags:
            for k, v in a.tags.items():
                if k.startswith("TXXX:"):
                    tags[k[5:]] = str(v.text[0])
                elif k == "TIT2":
                    tags["title"] = str(v.text[0])
        return {"length": a.info.length, "sample_rate": a.info.sample_rate, "channels": a.info.channels,
                "bitrate": a.info.bitrate, "size": path.stat().st_size, "tags": tags}
    except Exception:
        return None


def build(with_files: bool = True):
    cat = Catalog()
    occs = collect(cat)
    decisions = read_csv_map(DECISIONS_CSV, "unit", "decision")
    approved = {k for k, v in read_csv_map(APPROVED_CSV, "file", "approved").items() if v in APPROVED_WORDS}
    units: dict[str, Unit] = {}

    def unit_for_job(k: str) -> Unit:
        if k not in units:
            j = cat.jobs[k]
            ref0 = next((r for r in j["refs"] if r in cat.entries), "")
            pin = cat.pinyin(ref0) if ref0 else ""
            if not pin:
                for o in occs:
                    if o.ref in j["refs"] and o.pinyin:
                        pin = o.pinyin
                        break
            units[k] = Unit(k, j["source"], j["voice"], j["rate"], list(j["refs"]), j["check"], cat.origin[k], j["path"], pinyin=pin)
        return units[k]

    for o in occs:
        if o.kind == "prose":
            o.status = "out-of-scope"
            o.note = "texto editorial longo: fora do acervo de estudo até decisão"
            continue
        k = cat.by_ref_voice.get((o.ref, o.voice))
        if not k and o.section in ("dictionary", "hanzi", "pronunciation"):
            # Falas planejadas só em outra voz (equipe, Yunxi) são reaproveitadas, sem criar outra versão.
            other = [v for (r, v) in cat.by_ref_voice if r == o.ref]
            if other:
                o.voice = other[0]
                o.note = "áudio planejado só na voz " + other[0]
                k = cat.by_ref_voice[(o.ref, other[0])]
        if not k and o.voice != DEFAULT_VOICE and (o.ref, DEFAULT_VOICE) in cat.by_ref_voice:
            o.note = "sem áudio na voz pedida"
        if not k and o.hanzi:
            k = cat.by_source_voice.get((o.hanzi, o.voice))
            if k:
                o.note = "mesmo texto de um item do dicionário: áudio reaproveitado"
        if k:
            u = unit_for_job(k)
            u.occs.append(o)
            o.unit = k
            if o.pinyin and not u.pinyin:
                u.pinyin = o.pinyin
            continue
        if o.kind == "component" or (o.kind == "radical" and not o.pinyin):
            o.status = "not-applicable"
            o.note = o.note or "forma gráfica sem pronúncia própria"
            continue
        if not o.hanzi:
            o.status = "gap"
            continue
        # Lacuna: texto real do conteúdo, sem job. Proposta determinística, gerada só após revisão.
        pid = job_id(o.hanzi, o.voice)
        if pid not in units:
            units[pid] = Unit(pid, o.hanzi, o.voice, CFG["normalRate"], [], "isolated" if len(CJK.findall(o.hanzi)) == 1 else "context",
                              "proposed", f"public/audio/{pid}.mp3", pinyin=o.pinyin)
        u = units[pid]
        u.refs.append(o.ref)
        u.occs.append(o)
        o.unit = pid
        if o.kind == "radical":
            u.hold.append("radical fora do curso: leitura de índice, não fala cotidiana")
        if o.voice != DEFAULT_VOICE:
            u.flags.append("voz de diálogo sem job no plano")

    # Itens planejados no kit que nenhuma tela usa (continua valendo gerar, por ID)
    for k in cat.jobs:
        unit_for_job(k)

    corpus = corpus_readings(cat)
    for u in units.values():
        u.hold = list(dict.fromkeys(u.hold))
        analyse(u, cat, corpus, decisions)
        u.flags = list(dict.fromkeys(u.flags))
        u.hold = list(dict.fromkeys(u.hold))
        secs = {o.section for o in u.occs}
        if u.hold or u.origin == "proposed":
            u.batch = "10"
        elif "travel" in secs:
            u.batch = min(SCENE_BATCH.get(o.subsection, "05") for o in u.occs if o.section == "travel")
        elif "dialogues" in secs:
            u.batch = "09"
        elif secs & {"geography", "passport"}:
            u.batch = "06"
        elif "culture" in secs:
            u.batch = "07"
        elif "music" in secs:
            u.batch = "08"
        elif u.check == "isolated" or secs & {"hanzi", "radicals", "pronunciation"} and len(CJK.findall(u.source)) == 1:
            u.batch = "01"
        elif any(o.kind == "expression" for o in u.occs) or any(r.startswith("E") for r in u.refs):
            u.batch = "09"
        else:
            u.batch = "02"
        if with_files:
            f = dest_for(u)
            info = mp3_info(f) if f.exists() else None
            if f.exists() and not info:
                u.status = "invalid"
            elif info:
                u.status = "approved" if f.name in approved else "generated"
            elif u.hold:
                u.status = "review-hold"
            elif u.origin == "proposed":
                u.status = "proposed"
            else:
                u.status = "planned"
    for o in occs:
        if o.unit:
            o.status = units[o.unit].status
    return cat, occs, units


# ---------------------------------------------------------------- saídas
def write_csv(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if not rows:
        path.write_text("", encoding="utf-8")
        return
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        w.writeheader()
        w.writerows(rows)


def occ_rows(occs: list[Occ], units: dict[str, Unit]) -> list[dict]:
    rows = []
    for i, o in enumerate(occs, 1):
        u = units.get(o.unit)
        rows.append({
            "ID": f"INV-{i:05d}", "seção": SECTION_LABEL.get(o.section, o.section), "subseção": o.subsection, "ref": o.ref,
            "hanzi": o.hanzi, "pinyin (dev)": o.pinyin, "tradução PT": o.pt, "tradução EN": o.en, "tipo": o.kind,
            "contexto": o.context, "voz": o.voice.replace("zh-CN-", "").replace("Neural", ""), "áudio": o.unit,
            "lote": u.batch if u else "", "status do áudio": o.status, "atenção": "; ".join(u.flags + u.hold) if u else o.note,
            "nota": o.note,
        })
    return rows


def unit_rows(units: dict[str, Unit]) -> list[dict]:
    rows = []
    for u in sorted(units.values(), key=lambda x: (x.batch, x.id)):
        rows.append({
            "áudio": u.id, "hanzi": u.source, "pinyin (dev)": u.pinyin, "voz": u.voice, "velocidade": u.rate, "origem": u.origin,
            "lote": u.batch, "status": u.status, "refs": " ".join(u.refs), "seções": " ".join(sorted({o.section for o in u.occs})),
            "usos": len(u.occs), "caracteres": len(u.source), "retenção": "; ".join(u.hold), "atenção": "; ".join(u.flags),
            "arquivo": u.path,
        })
    return rows


def cmd_inventory(args) -> None:
    cat, occs, units = build()
    WORK.mkdir(parents=True, exist_ok=True)
    rows = occ_rows(occs, units)
    write_csv(WORK / "inventory.csv", rows)
    write_csv(WORK / "units.csv", unit_rows(units))
    (WORK / "inventory.json").write_text(json.dumps({"generated": now(), "occurrences": rows, "units": unit_rows(units)}, ensure_ascii=False, indent=1), encoding="utf-8")
    attention = [r for r in unit_rows(units) if r["retenção"] or r["atenção"]]
    write_csv(WORK / "attention.csv", attention)
    by_sec = Counter(o.section for o in occs)
    print(f"Ocorrências de chinês: {len(occs)}  (strings de interface excluídas: {ui_string_count()})")
    for s, n in by_sec.most_common():
        print(f"  {SECTION_LABEL.get(s, s):28} {n}")
    print(f"Itens de áudio únicos: {len(units)}  · retidos para revisão: {sum(1 for u in units.values() if u.hold)}"
          f"  · propostos (sem job): {sum(1 for u in units.values() if u.origin == 'proposed')}")
    print(f"→ {rel(WORK / 'inventory.csv')}, {rel(WORK / 'units.csv')}, {rel(WORK / 'attention.csv')}")


def plan_data(units: dict[str, Unit]) -> dict:
    price = CFG["referencePaidPriceUsdPer1MChars"]
    out = {"generated": now(), "engine": CFG["engine"], "voice": DEFAULT_VOICE, "batches": {}}
    tot = Counter()
    for b, label in BATCHES.items():
        us = [u for u in units.values() if u.batch == b]
        pend = [u for u in us if u.status in ("planned", "invalid")]
        held = [u for u in us if u.status in ("review-hold", "proposed")]
        done = [u for u in us if u.status in ("generated", "approved")]
        chars = sum(len(u.source) for u in pend)
        slow_chars = sum(len(u.source) for u in pend if u.check != "isolated")
        out["batches"][b] = {"label": label, "units": len(us), "done": len(done), "pending": len(pend), "held": len(held),
                             "billableChars": chars, "slowVariantChars": slow_chars,
                             "estCostUsdEdge": 0.0, "refCostUsdPaid": round(chars * price / 1e6, 4),
                             "estMinutes": round(len(pend) * 1.3 / max(1, CFG["concurrency"]) / 60, 1)}
        tot.update({"units": len(us), "done": len(done), "pending": len(pend), "held": len(held), "chars": chars, "slow": slow_chars})
    held_chars = sum(len(u.source) for u in units.values() if u.status in ("review-hold", "proposed"))
    out["totals"] = {**tot, "heldChars": held_chars, "refCostUsdPaid": round(tot["chars"] * price / 1e6, 4),
                     "refCostUsdPaidWithSlow": round((tot["chars"] + tot["slow"]) * price / 1e6, 4),
                     "estMinutes": round(tot["pending"] * 1.3 / max(1, CFG["concurrency"]) / 60, 1)}
    return out


def cmd_plan(args) -> None:
    cat, occs, units = build()
    p = plan_data(units)
    p["occurrences"] = len([o for o in occs if o.kind != "prose"])
    prose = [o for o in occs if o.kind == "prose"]
    p["proseOutOfScope"] = {"items": len(prose), "chars": sum(len(o.hanzi) for o in prose)}
    existing = len(existing_files())
    p["filesOnDisk"] = existing
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "plan.json").write_text(json.dumps(p, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Motor: {CFG['engine']} · voz padrão {DEFAULT_VOICE} · formato {CFG['outputFormat']}")
    print(f"Usos de áudio no app: {p['occurrences']} · itens únicos: {p['totals']['units']} · MP3 em disco: {existing}")
    print(f"{'lote':4} {'itens':>6} {'feitos':>6} {'pend.':>6} {'retidos':>7} {'caract.':>8} {'min':>5}  descrição")
    for b, x in p["batches"].items():
        print(f"{b:4} {x['units']:6} {x['done']:6} {x['pending']:6} {x['held']:7} {x['billableChars']:8} {x['estMinutes']:5}  {x['label']}")
    t = p["totals"]
    print(f"Total pendente gerável: {t['pending']} itens, {t['chars']} caracteres · retidos: {t['held']} ({t['heldChars']} caract.)")
    bill = sum(billable_chars(u.source, u.rate) for u in units.values() if u.status in ("planned", "invalid"))
    slow = sum(billable_chars(u.source, CFG["slowRate"]) for u in units.values() if u.status in ("planned", "invalid") and u.check != "isolated")
    print(f"Azure (hanzi conta 2): ~{bill} caracteres faturáveis → ~US$ {bill * CFG['referencePaidPriceUsdPer1MChars'] / 1e6:.2f}"
          f"; com versões lentas: ~{bill + slow} → ~US$ {(bill + slow) * CFG['referencePaidPriceUsdPer1MChars'] / 1e6:.2f}")
    print(f"Custo com edge-tts: US$ 0 (sem cobrança por caractere; serviço sem garantia de cota).")
    print(f"Referência se fosse um TTS pago a US$ {CFG['referencePaidPriceUsdPer1MChars']}/1M: US$ {t['refCostUsdPaid']} "
          f"(com versões lentas das palavras/frases: US$ {t['refCostUsdPaidWithSlow']}).")
    print(f"Tempo estimado: ~{t['estMinutes']} min com concorrência {CFG['concurrency']}.")
    print(f"Textos editoriais longos fora do escopo: {p['proseOutOfScope']['items']} ({p['proseOutOfScope']['chars']} caract.)")


# ---------------------------------------------------------------- geração
def engine_version() -> str:
    if PROVIDER == "azure":
        return f"azure-speech REST {ENV.get('SPEECH_REGION', '?')} {rest_format(CFG['outputFormat'])}"
    try:
        from importlib.metadata import version
        return f"edge-tts {version('edge-tts')}"
    except Exception:
        return "edge-tts ?"


class FatalTTS(Exception):
    """Erro que não adianta repetir (chave inválida, região errada, cota da assinatura esgotada)."""


def azure_key() -> str:
    key = ENV.get("SPEECH_KEY", "")
    if not key or key == PLACEHOLDER_KEY:
        sys.exit("SPEECH_KEY ainda não foi preenchida em .env.local.")
    return key


def azure_request(text: str, voice: str, rate: str) -> tuple[bytes, float | None]:
    """Uma chamada à API REST oficial do Azure AI Speech. Devolve (mp3, retry_after)."""
    import urllib.error
    import urllib.request
    from xml.sax.saxutils import escape, quoteattr

    body = escape(text)
    if rate != CFG["normalRate"]:
        body = f"<prosody rate={quoteattr(rate)}>{body}</prosody>"
    ssml = (f"<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='zh-CN'>"
            f"<voice name={quoteattr(voice)}>{body}</voice></speak>")
    region = ENV.get("SPEECH_REGION", "eastus")
    req = urllib.request.Request(
        f"https://{region}.tts.speech.microsoft.com/cognitiveservices/v1", data=ssml.encode("utf-8"), method="POST",
        headers={"Ocp-Apim-Subscription-Key": azure_key(), "Content-Type": "application/ssml+xml",
                 "X-Microsoft-OutputFormat": rest_format(CFG["outputFormat"]), "User-Agent": "meihua-tts-batch"})
    try:
        with urllib.request.urlopen(req, timeout=CFG["requestTimeoutSeconds"]) as r:
            return r.read(), None
    except urllib.error.HTTPError as e:
        if e.code in (400, 401, 403, 404):
            # A mensagem do serviço nunca contém a chave; mesmo assim só o código é mostrado.
            raise FatalTTS(f"Azure respondeu HTTP {e.code}: confira chave, região, voz e formato") from None
        ra = e.headers.get("Retry-After") if e.headers else None
        raise RuntimeError(f"Azure HTTP {e.code}" + (f" (Retry-After {ra})" if ra else "")) from None


async def synth(text: str, voice: str, rate: str, dest: Path, meta: dict) -> dict:
    if PROVIDER == "azure":
        return await synth_azure(text, voice, rate, dest, meta)
    import edge_tts  # type: ignore

    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(dest.stem + ".part.mp3")
    last = None
    for n in range(CFG["maxRetries"]):
        try:
            comm = edge_tts.Communicate(text, voice, rate=rate)
            bounds: list[tuple[int, int]] = []

            async def pull() -> None:
                with tmp.open("wb") as fh:
                    async for chunk in comm.stream():
                        if chunk["type"] == "audio":
                            fh.write(chunk["data"])
                        elif "Boundary" in chunk["type"]:
                            bounds.append((chunk["offset"], chunk["offset"] + chunk["duration"]))

            await asyncio.wait_for(pull(), timeout=CFG["requestTimeoutSeconds"])
            # Início e fim da fala em ms (o serviço completa clipes curtos com silêncio até ~1,9 s).
            meta["speech_ms"] = f"{bounds[0][0] // 10000}-{bounds[-1][1] // 10000}" if bounds else ""
            info = mp3_info(tmp)
            if not info or (info.get("length") or 0) < 0.15:
                raise ValueError("MP3 inválido ou vazio")
            tag(tmp, meta)
            os.replace(tmp, dest)
            return mp3_info(dest) or {}
        except Exception as e:  # rede, cota, resposta vazia
            last = e
            tmp.unlink(missing_ok=True)
            wait = min(60, 2 ** (n + 1)) + random.uniform(0, 1)
            print(f"  tentativa {n + 1} falhou para {text[:12]}: {type(e).__name__} {str(e)[:80]} · nova tentativa em {wait:.0f}s")
            await asyncio.sleep(wait)
    raise RuntimeError(f"falhou após {CFG['maxRetries']} tentativas: {last}")


async def synth_azure(text: str, voice: str, rate: str, dest: Path, meta: dict) -> dict:
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_name(dest.stem + ".part.mp3")
    last = None
    for n in range(CFG["maxRetries"]):
        try:
            data, _ = await asyncio.to_thread(azure_request, text, voice, rate)
            meta["billable"] = billable_chars(text, rate)
            with (STATE / "azure-usage.jsonl").open("a", encoding="utf-8") as f:
                f.write(json.dumps({"job": meta["job"], "chars": len(text), "billable": meta["billable"], "at": now()}, ensure_ascii=False) + "\n")
            tmp.write_bytes(data)
            info = mp3_info(tmp)
            if not info or (info.get("length") or 0) < 0.15:
                raise ValueError("MP3 inválido ou vazio")
            tag(tmp, meta)
            os.replace(tmp, dest)
            existing_files()[dest.stem] = dest
            return mp3_info(dest) or {}
        except FatalTTS:
            tmp.unlink(missing_ok=True)
            raise
        except Exception as e:  # 429, 5xx, rede
            last = e
            tmp.unlink(missing_ok=True)
            m = re.search(r"Retry-After (\d+)", str(e))
            wait = float(m[1]) if m else min(60, 2 ** (n + 1)) + random.uniform(0, 1)
            print(f"  tentativa {n + 1} falhou para {text[:12]}: {str(e)[:80]} · nova tentativa em {wait:.0f}s")
            await asyncio.sleep(wait)
    raise RuntimeError(f"falhou após {CFG['maxRetries']} tentativas: {last}")


def tag(path: Path, meta: dict) -> None:
    try:
        from mutagen.id3 import ID3, TIT2, TXXX, TLAN, ID3NoHeaderError  # type: ignore
    except Exception:
        return
    try:
        t = ID3(str(path))
    except ID3NoHeaderError:
        t = ID3()
    t.add(TIT2(encoding=3, text=meta["source"]))
    t.add(TLAN(encoding=3, text="zho"))
    for k in ("job", "voice", "rate", "engine", "generation", "speech_ms"):
        if meta.get(k) not in (None, ""):
            t.add(TXXX(encoding=3, desc=f"meihua_{k}", text=str(meta[k])))
    t.save(str(path))


async def run_jobs(todo: list[tuple[str, str, str, str, Path]], label: str) -> tuple[int, int]:
    """todo: (id, source, voice, rate, dest)."""
    STATE.mkdir(parents=True, exist_ok=True)
    log = STATE / "generated.jsonl"
    sem = asyncio.Semaphore(CFG["concurrency"])
    ok = fail = 0
    consecutive = 0
    stop = asyncio.Event()
    eng = engine_version()

    async def one(i, item):
        nonlocal ok, fail, consecutive
        jid, src, voice, rate, dest = item
        if stop.is_set():
            return
        async with sem:
            if stop.is_set():
                return
            meta = {"job": jid, "source": src, "voice": voice, "rate": rate, "engine": eng, "generation": CFG["generation"]}
            try:
                info = await synth(src, voice, rate, dest, meta)
                ok += 1
                consecutive = 0
                with log.open("a", encoding="utf-8") as f:
                    f.write(json.dumps({**meta, "file": rel(dest), "at": now(), "length": info.get("length"), "chars": len(src), "run": label}, ensure_ascii=False) + "\n")
                print(f"[{i}/{len(todo)}] {src} → {dest.name} ({(info.get('length') or 0):.2f}s)")
            except FatalTTS as e:
                fail += 1
                print(f"[{i}/{len(todo)}] PARADA: {e}")
                stop.set()
            except Exception as e:
                fail += 1
                consecutive += 1
                with (STATE / "errors.jsonl").open("a", encoding="utf-8") as f:
                    f.write(json.dumps({"job": jid, "source": src, "error": str(e), "at": now(), "run": label}, ensure_ascii=False) + "\n")
                print(f"[{i}/{len(todo)}] ERRO {src}: {e}")
                if consecutive >= CFG["maxConsecutiveFailures"]:
                    print("Muitas falhas seguidas: parando para respeitar a cota. Rode `resume` mais tarde.")
                    stop.set()
            await asyncio.sleep(CFG["delaySeconds"])

    await asyncio.gather(*(one(i, it) for i, it in enumerate(todo, 1)))
    return ok, fail


def select(units: dict[str, Unit], batch: str | None, section: str | None, include_held: bool) -> list[Unit]:
    out = []
    for u in units.values():
        if batch and u.batch != batch.zfill(2):
            continue
        if section:
            secs = {o.section for o in u.occs}
            alias = {"dictionary": {"dictionary"}, "characters": {"hanzi"}, "hanzi": {"hanzi"}, "radicals": {"radicals"},
                     "travel": {"travel"}, "dialogues": {"dialogues"}, "geography": {"geography", "passport"},
                     "culture": {"culture"}, "music": {"music"}, "pronunciation": {"pronunciation"}}.get(section, {section})
            if not secs & alias:
                continue
        if u.hold and not include_held:
            continue
        if u.status in ("generated", "approved"):
            continue
        if u.origin == "proposed" and not include_held:
            continue
        out.append(u)
    return sorted(out, key=lambda x: (x.batch, x.id))


def guard(n: int, approved_flag: bool) -> None:
    if n <= CFG["unapprovedRunLimit"]:
        return
    if not (CFG.get("massGenerationApproved") and approved_flag):
        sys.exit(f"Bloqueado: {n} arquivos excedem o limite de {CFG['unapprovedRunLimit']} sem aprovação. "
                 "Depois da aprovação da Helen, defina massGenerationApproved=true em tools/tts_config.json e use --approved.")


def cmd_generate(args) -> None:
    if not args.batch and not args.section:
        sys.exit("Informe --batch NN ou --section NOME.")
    cat, occs, units = build()
    sel = select(units, args.batch, args.section, args.include_held)
    todo = []
    for u in sel:
        rate = CFG["slowRate"] if args.slow else u.rate
        if args.slow:
            if u.check == "isolated":
                continue
            jid = job_id(u.source, u.voice, rate, CFG["generation"])
            dest = OUT / "slow" / f"{jid}.mp3"
        else:
            jid, dest = u.id, dest_for(u)
        if mp3_info(dest):
            continue
        todo.append((jid, u.source, u.voice, rate, dest))
    if args.limit:
        todo = todo[: args.limit]
    print(f"{len(todo)} arquivos a gerar ({'lento' if args.slow else 'normal'}) · motor {CFG['engine']} · voz {DEFAULT_VOICE}.")
    if not todo:
        return
    est = sum(billable_chars(t[1], t[3]) for t in todo)
    price = CFG["referencePaidPriceUsdPer1MChars"]
    print(f"Estimativa: {sum(len(t[1]) for t in todo)} caracteres de texto · ~{est} caracteres faturáveis (hanzi conta 2)"
          f" · ~US$ {est * price / 1e6:.4f} a US$ {price}/1M" + ("" if PROVIDER == "azure" else " (edge-tts: US$ 0)"))
    if PROVIDER == "azure":
        azure_key()
    guard(len(todo), args.approved)
    STATE.mkdir(parents=True, exist_ok=True)
    (STATE / "last-run.json").write_text(json.dumps({"batch": args.batch, "section": args.section, "slow": args.slow,
                                                     "include_held": args.include_held, "at": now()}, ensure_ascii=False), encoding="utf-8")
    label = f"batch={args.batch or '-'} section={args.section or '-'} slow={args.slow}"
    ok, fail = asyncio.run(run_jobs(todo, label))
    print(f"Concluído: {ok} gerados, {fail} falhas. Rode `validate` e depois ouça antes de aprovar em audio/approved.csv.")


def cmd_resume(args) -> None:
    last = STATE / "last-run.json"
    if not last.exists():
        sys.exit("Nenhuma execução anterior registrada.")
    r = json.loads(last.read_text(encoding="utf-8"))
    print(f"Retomando: lote {r.get('batch')} · seção {r.get('section')} · lento {r.get('slow')}")
    args.batch, args.section, args.slow, args.include_held = r.get("batch"), r.get("section"), r.get("slow"), r.get("include_held")
    cmd_generate(args)


# ---------------------------------------------------------------- amostras
SAMPLES = [
    # (texto do conteúdo, voz, velocidade, por que ouvir)
    ("中", "x", "n", "caractere isolado, 1º tom"),
    ("北", "x", "n", "caractere isolado, 3º tom completo"),
    ("梅", "x", "n", "caractere isolado, 2º tom"),
    ("一", "x", "n", "一 isolado deve soar no 1º tom"),
    ("行", "x", "n", "polifônico: conferir qual leitura o TTS escolhe isolado"),
    ("长", "x", "n", "polifônico: conferir qual leitura o TTS escolhe isolado"),
    ("北京", "x", "n", "palavra: 3º tom seguido de 1º"),
    ("南京", "x", "n", "palavra: contraste com 北京"),
    ("梅花", "x", "n", "palavra da canção"),
    ("电梯", "x", "n", "palavra prática (hotel)"),
    ("你好！", "x", "n", "sandi 3+3 (o primeiro sobe)"),
    ("一起", "x", "n", "一 muda de tom antes de 3º tom"),
    ("不客气", "x", "n", "不 muda de tom antes de 4º tom"),
    ("东西", "x", "n", "tom neutro na segunda sílaba"),
    ("北京南站", "x", "n", "topônimo composto, rota do slice 1"),
    ("张家界", "x", "n", "nome próprio de cidade"),
    ("喀斯特", "x", "n", "transliteração (karst), rascunho do complemento"),
    ("我需要一间有窗户的房间。", "x", "n", "frase de viagem: pedido de quarto com janela"),
    ("雪花飘飘", "x", "n", "linha do trecho de estudo, falada"),
    ("是这趟车吗？", "x", "n", "diálogo trem, fala da viajante (pergunta)"),
    ("对，这趟车去南京。", "y", "n", "diálogo trem, resposta da equipe (voz masculina Yunxi)"),
    ("北京南站", "x", "s", "versão lenta pedagógica (-25%)"),
    ("你好！", "x", "s", "versão lenta pedagógica (-25%)"),
    ("梅花", "i", "n", "comparação de voz: Xiaoyi"),
    ("我需要一间有窗户的房间。", "i", "n", "comparação de voz: Xiaoyi"),
]


# Teste de voz do Azure (pedido da Helen em 20/12): itens reais do inventário.
AZURE_SAMPLES = [
    ("你好", "saudação, sandi 3+3"),
    ("北京", "3º tom seguido de 1º"),
    ("南京", "contraste com 北京"),
    ("中国", "palavra básica"),
    ("梅花", "palavra da canção"),
    ("电梯", "palavra prática (hotel)"),
    ("水果", "sandi 3+3"),
    ("洗手间", "três sílabas com 3+3"),
    ("一样", "一 muda de tom antes de 4º tom"),
    ("我听不懂。", "不 em frase"),
    ("谢谢", "tom neutro na segunda sílaba"),
    ("张家界", "topônimo"),
    ("阳朔", "topônimo"),
    ("我需要一间有窗户的房间。", "frase do Modo Viagem: hotel"),
    ("这个多少钱？", "frase do Modo Viagem: compras"),
    ("请问，出口在哪里？", "frase do Modo Viagem: pergunta com pausa"),
]
AZURE_COMPARE = ["北京", "你好", "我需要一间有窗户的房间。"]


def cmd_sample(args) -> None:
    cat, occs, units = build(with_files=False)
    vmap = {"x": DEFAULT_VOICE, "y": CFG["staffVoice"], "i": CFG["comparisonVoice"]}
    samples = SAMPLES
    if PROVIDER == "azure":
        azure_key()
        samples = [(t, "x", "n", why) for t, why in AZURE_SAMPLES]
        for k, v in enumerate(x.strip() for x in (args.voices or "").split(",") if x.strip()):
            vmap[f"c{k}"] = v
            samples += [(t, f"c{k}", "n", f"comparação de voz: {v.replace('zh-CN-', '').replace('Neural', '')}") for t in AZURE_COMPARE]
    by_src = {(u.source, u.voice): u for u in units.values()}
    by_src_any = {u.source: u for u in units.values()}
    dest_dir = WORK / ("samples-azure" if PROVIDER == "azure" else "samples")
    STATE.mkdir(parents=True, exist_ok=True)
    todo, sheet = [], []
    for n, (text, v, speed, why) in enumerate(samples, 1):
        u = by_src.get((text, vmap[v])) or by_src_any.get(text)
        if not u:
            print(f"  ignorado: {text} não está no conteúdo")
            continue
        voice = vmap[v]
        rate = CFG["slowRate"] if speed == "s" else CFG["normalRate"]
        jid = job_id(text, voice, rate, CFG["generation"])
        name = f"{n:02d}-{voice.replace('zh-CN-', '').replace('Neural', '')}{'-lento' if speed == 's' else ''}-{jid}.mp3"
        dest = dest_dir / name
        ref = next((r for r in u.refs if r in cat.entries), u.refs[0] if u.refs else "")
        e = cat.entries.get(ref, {})
        guide = e.get("guide", {}).get("pt-BR", "")
        if not guide:
            for ln in cat.music.get("lines", []):
                if f"music-{ln['id']}" in u.refs:
                    guide = ln.get("guide", {}).get("pt-BR", "")
            for m in cat.tones.get("minimalSet", []):
                if f"tone-{m['text']['zh-CN']}" in u.refs:
                    guide = m.get("guide", {}).get("pt-BR", "")
        pt = e.get("text", {}).get("pt-BR", "") or next((o.pt for o in u.occs if o.pt), "")
        sheet.append({"n": n, "file": name, "hanzi": text, "guia": guide, "pt": pt, "voz": voice, "velocidade": rate, "ouvir": why,
                      "ref": ref, "atenção": "; ".join(u.hold + u.flags)})
        if not mp3_info(dest):
            todo.append((jid, text, voice, rate, dest))
    print(f"{len(sheet)} amostras, {len(todo)} a gerar em {rel(dest_dir)} · ~{sum(billable_chars(t[1], t[3]) for t in todo)} caracteres faturáveis")
    if todo:
        ok, fail = asyncio.run(run_jobs(todo, "sample"))
        print(f"{ok} geradas, {fail} falhas")
    for s in sheet:
        info = mp3_info(dest_dir / s["file"]) or {}
        s["duração"] = round(info.get("length") or 0, 2)
        sp = info.get("tags", {}).get("meihua_speech_ms", "")
        s["fala (ms)"] = sp
        s["tamanho"] = info.get("size", 0)
    write_csv(dest_dir / "samples.csv", sheet)
    (dest_dir / "index.html").write_text(sample_html(sheet), encoding="utf-8")
    print(f"Folha de escuta: {rel(dest_dir / 'index.html')}")


def sample_html(sheet: list[dict]) -> str:
    e = html.escape
    rows = "".join(
        f"<tr><td>{s['n']}</td><td lang='zh-CN' class='zh'>{e(s['hanzi'])}</td><td>{e(s['guia'])}</td><td>{e(s['pt'])}</td>"
        f"<td>{e(s['voz'].replace('zh-CN-', '').replace('Neural', ''))}{' · lento' if s['velocidade'] != '+0%' else ''}</td>"
        f"<td><audio controls preload='none' src='{e(s['file'])}'></audio></td><td>{s['duração']} s<br><span class=small>fala {e(s.get('fala (ms)', ''))} ms</span></td><td>{e(s['ouvir'])}</td>"
        f"<td class='small'>{e(s['atenção'])}</td><td><select><option>—</option><option>aprovar</option><option>refazer</option><option>dúvida</option></select></td></tr>"
        for s in sheet)
    return f"""<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Meihua · amostras de pronúncia</title>
<style>body{{font:15px/1.5 system-ui,sans-serif;margin:24px;color:#222}}table{{border-collapse:collapse;width:100%}}td,th{{border-bottom:1px solid #ddd;padding:6px 8px;text-align:left;vertical-align:middle}}
.zh{{font-size:22px;font-family:'Noto Sans SC','Microsoft YaHei',sans-serif}}.small{{font-size:12px;color:#666;max-width:260px}}audio{{height:32px}}</style>
<h1>Amostras de pronúncia</h1>
<p>Ferramenta local de avaliação. Hanzi, guia de leitura e tradução vêm do conteúdo, sem alterações. Ouça cada item, de preferência em fone e no celular. A coluna de decisão é só para anotação local.</p>
<table><tr><th>#</th><th>Hanzi</th><th>Guia (PT)</th><th>Tradução</th><th>Voz</th><th>Áudio</th><th>Duração</th><th>O que ouvir</th><th>Atenção</th><th>Decisão</th></tr>{rows}</table></html>"""


# ---------------------------------------------------------------- validação e relatório
def cmd_validate(args) -> int:
    cat, occs, units = build()
    problems = []
    known = {Path(u.path).name: u for u in units.values()}
    for u in units.values():
        f = dest_for(u)
        if not f.exists():
            continue
        info = mp3_info(f)
        if not info:
            problems.append((u.id, "MP3 ilegível ou vazio"))
            continue
        n = max(1, len(CJK.findall(u.source)))
        ln = info.get("length") or 0
        if ln < 0.25:
            problems.append((u.id, f"curto demais ({ln:.2f}s)"))
        if ln > 1.2 * n + 3:
            problems.append((u.id, f"longo demais para {n} caracteres ({ln:.2f}s)"))
        if info.get("sample_rate") and info["sample_rate"] != expected_rate():
            problems.append((u.id, f"taxa de amostragem {info['sample_rate']}"))
        if info.get("channels") and info["channels"] != 1:
            problems.append((u.id, "não é mono"))
        tags = info.get("tags", {})
        if tags.get("meihua_job") and tags["meihua_job"] != u.id:
            problems.append((u.id, f"metadado aponta para outro item ({tags['meihua_job']})"))
        if tags.get("title") and tags["title"] != u.source:
            problems.append((u.id, "título do arquivo não confere com o texto"))
        if not tags:
            problems.append((u.id, "sem metadados (gerado fora deste pipeline?)"))
    if OUT.exists():
        for f in OUT.rglob("*.mp3"):
            if "slow" in f.parts or f.name.endswith(".part.mp3"):
                continue
            if f.name not in known:
                problems.append((f.name, "arquivo órfão: não está no manifesto"))
        for f in OUT.rglob("*.part.mp3"):
            problems.append((f.name, "arquivo parcial de execução interrompida"))
    for name, v in read_csv_map(APPROVED_CSV, "file", "approved").items():
        if v in APPROVED_WORDS and name not in known:
            problems.append((name, "aprovado em audio/approved.csv mas desconhecido"))
        elif v in APPROVED_WORDS and not dest_for(known[name]).exists():
            problems.append((name, "aprovado mas o arquivo não existe"))
    WORK.mkdir(parents=True, exist_ok=True)
    write_csv(WORK / "validation.csv", [{"item": a, "problema": b} for a, b in problems])
    files = sum(1 for u in units.values() if dest_for(u).exists())
    print(f"{files} arquivos verificados, {len(problems)} problemas → {rel(WORK / 'validation.csv')}")
    for a, b in problems[:20]:
        print(f"  {a}: {b}")
    print("Observação: volume percebido e silêncio inicial/final exigem decodificação (ffmpeg não instalado); a escuta humana continua obrigatória.")
    return 1 if problems else 0


def cmd_report(args) -> None:
    cat, occs, units = build()
    p = plan_data(units)
    sec_rows = []
    by_sec: dict[str, set[str]] = defaultdict(set)
    for o in occs:
        if o.unit:
            by_sec[o.section].add(o.unit)
    for s, ids in sorted(by_sec.items(), key=lambda x: SECTION_PRIORITY.index(x[0]) if x[0] in SECTION_PRIORITY else 99):
        st = Counter(units[i].status for i in ids)
        have = st["generated"] + st["approved"]
        sec_rows.append({"seção": SECTION_LABEL.get(s, s), "itens únicos": len(ids), "com áudio": have, "aprovados": st["approved"],
                         "sem áudio": len(ids) - have, "retidos": st["review-hold"] + st["proposed"], "inválidos": st["invalid"],
                         "cobertura %": round(100 * have / len(ids), 1) if ids else 0})
    gen_log = STATE / "generated.jsonl"
    effective_chars = 0
    if gen_log.exists():
        for line in gen_log.read_text(encoding="utf-8").splitlines():
            try:
                r = json.loads(line)
                if r.get("run") != "sample":
                    effective_chars += r.get("chars", 0)
            except Exception:
                pass
    usage = STATE / "azure-usage.jsonl"
    billed = 0
    if usage.exists():
        for line in usage.read_text(encoding="utf-8").splitlines():
            try:
                billed += json.loads(line).get("billable", 0)
            except Exception:
                pass
    st = Counter(u.status for u in units.values())
    summary = {
        "generated": now(), "occurrences": len(occs), "studyOccurrences": len([o for o in occs if o.kind != "prose"]),
        "uniqueUnits": len(units), "status": dict(st), "withAudio": st["generated"] + st["approved"],
        "withoutAudio": len(units) - st["generated"] - st["approved"], "invalid": st["invalid"],
        "needsReview": st["review-hold"] + st["proposed"],
        "batches": {b: {**x, "complete": x["units"] > 0 and x["pending"] == 0 and x["held"] == 0} for b, x in p["batches"].items()},
        "cost": {"estimatedRefPaidUsd": p["totals"]["refCostUsdPaid"], "effectiveUsd": round(billed * CFG["referencePaidPriceUsdPer1MChars"] / 1e6, 4), "effectiveChars": effective_chars,
                 "azureBillableChars": billed,
                 "note": "Azure: custo efetivo = caracteres faturáveis enviados (hanzi conta 2) × preço de referência; confira o valor real no portal. edge-tts: sem cobrança."},
        "sections": sec_rows,
        "notApplicable": len([o for o in occs if o.status == "not-applicable"]),
        "proseOutOfScope": len([o for o in occs if o.kind == "prose"]),
        "uiStringsExcluded": ui_string_count(),
    }
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "report.json").write_text(json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8")
    write_csv(WORK / "report-sections.csv", sec_rows)
    write_csv(WORK / "units.csv", unit_rows(units))
    write_csv(WORK / "inventory.csv", occ_rows(occs, units))
    review = [r for r in unit_rows(units) if r["retenção"]]
    write_csv(WORK / "review.csv", review)
    (WORK / "dashboard.html").write_text(dashboard_html(summary, review, unit_rows(units)), encoding="utf-8")
    print(f"Itens únicos {len(units)} · com áudio {summary['withAudio']} · sem áudio {summary['withoutAudio']} · revisão {summary['needsReview']} · inválidos {st['invalid']}")
    for r in sec_rows:
        print(f"  {r['seção']:28} {r['itens únicos']:5} itens · {r['cobertura %']:5}% com áudio · {r['retidos']} retidos")
    print(f"→ {rel(WORK / 'dashboard.html')} (abrir no navegador), report.json, report-sections.csv, review.csv")


def dashboard_html(s: dict, review: list[dict], units: list[dict]) -> str:
    e = html.escape
    sec = "".join(f"<tr><td>{e(r['seção'])}</td><td>{r['itens únicos']}</td><td>{r['com áudio']}</td><td>{r['aprovados']}</td><td>{r['sem áudio']}</td>"
                  f"<td>{r['retidos']}</td><td>{r['inválidos']}</td><td><div class=bar><i style='width:{r['cobertura %']}%'></i></div> {r['cobertura %']}%</td></tr>" for r in s["sections"])
    bat = "".join(f"<tr><td>{b}</td><td>{e(x['label'])}</td><td>{x['units']}</td><td>{x['done']}</td><td>{x['pending']}</td><td>{x['held']}</td><td>{x['billableChars']}</td><td>{'✓' if x['complete'] else ''}</td></tr>" for b, x in s["batches"].items())
    rev = "".join(f"<tr><td lang=zh-CN class=zh>{e(r['hanzi'])}</td><td>{e(r['refs'])}</td><td>{e(r['seções'])}</td><td>{e(r['retenção'])}</td><td><code>{r['áudio']}</code></td></tr>" for r in review)
    data = json.dumps([{k: v for k, v in u.items() if k != "pinyin (dev)"} for u in units], ensure_ascii=False).replace("</", "<\\/")
    return f"""<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Meihua · cobertura de pronúncias</title>
<style>body{{font:14px/1.5 system-ui,sans-serif;margin:24px;color:#222;max-width:1200px}}table{{border-collapse:collapse;width:100%;margin:8px 0 24px}}td,th{{border-bottom:1px solid #e3e3e3;padding:5px 8px;text-align:left}}
.k{{display:inline-block;margin:0 18px 12px 0}}.k b{{display:block;font-size:24px}}.bar{{display:inline-block;width:120px;height:8px;background:#eee;vertical-align:middle}}.bar i{{display:block;height:8px;background:#5a7d6a}}.zh{{font-size:18px}}</style>
<h1>Cobertura do acervo de pronúncias</h1><p>Ferramenta de desenvolvimento, fora do menu do Meihua. Gerado em {e(s['generated'])}.</p>
<div><span class=k><b>{s['studyOccurrences']}</b>usos de chinês</span><span class=k><b>{s['uniqueUnits']}</b>itens únicos</span><span class=k><b>{s['withAudio']}</b>com áudio</span>
<span class=k><b>{s['withoutAudio']}</b>sem áudio</span><span class=k><b>{s['needsReview']}</b>exigem revisão</span><span class=k><b>{s['invalid']}</b>inválidos</span>
<span class=k><b>US$ {s['cost']['effectiveUsd']:.2f}</b>custo efetivo</span><span class=k><b>US$ {s['cost']['estimatedRefPaidUsd']:.2f}</b>referência se pago</span></div>
<h2>Por seção</h2><table><tr><th>Seção</th><th>Itens</th><th>Com áudio</th><th>Aprovados</th><th>Sem áudio</th><th>Retidos</th><th>Inválidos</th><th>Cobertura</th></tr>{sec}</table>
<h2>Lotes</h2><table><tr><th>Lote</th><th>Descrição</th><th>Itens</th><th>Feitos</th><th>Pendentes</th><th>Retidos</th><th>Caracteres</th><th>Concluído</th></tr>{bat}</table>
<h2>Pronúncias que exigem revisão ({len(review)})</h2><table><tr><th>Hanzi</th><th>Refs</th><th>Seções</th><th>Motivo</th><th>Áudio</th></tr>{rev}</table>
<p>Exportações: units.csv, inventory.csv, review.csv, report.json (nesta pasta). Também é possível baixar os itens abaixo:</p>
<button id=j>Baixar JSON</button> <button id=c>Baixar CSV</button>
<script>const D={data};function dl(n,t,m){{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{{type:m}}));a.download=n;a.click()}}
j.onclick=()=>dl('meihua-audio-units.json',JSON.stringify(D,null,1),'application/json');
c.onclick=()=>{{const k=Object.keys(D[0]);dl('meihua-audio-units.csv','\\ufeff'+[k.join(','),...D.map(r=>k.map(x=>'"'+String(r[x]).replace(/"/g,'""')+'"').join(','))].join('\\n'),'text/csv')}}</script></html>"""


def cmd_env_check(args) -> int:
    """Confere a configuração sem chamar o Azure e sem mostrar a chave."""
    key = ENV.get("SPEECH_KEY", "")
    state = "ausente" if not key else ("ainda é o texto de exemplo" if key == PLACEHOLDER_KEY else "preenchida")
    print(f".env.local: {'encontrado' if (ROOT / '.env.local').exists() else 'NÃO encontrado'} em {ROOT / '.env.local'}")
    print(f"Provedor: {PROVIDER} · região: {ENV.get('SPEECH_REGION', '-')} · voz: {DEFAULT_VOICE}")
    print(f"Formato: {CFG['outputFormat']} → {rest_format(CFG['outputFormat'])} · concorrência: {CFG['concurrency']} · saída: {rel(OUT)}")
    print(f"SPEECH_KEY: {state}")
    import subprocess
    try:
        ign = subprocess.run(["git", "check-ignore", "-q", ".env.local"], cwd=ROOT).returncode == 0
        print(f"Git ignora .env.local: {'sim' if ign else 'NÃO'}")
    except Exception:
        ign = True
    return 0 if state == "preenchida" and ign else 1


def cmd_manifest(args) -> None:
    """Manifesto central. O público (src/data) não leva pinyin; a versão com pinyin fica em tts-work/."""
    cat, occs, units = build()
    pub, dev = {}, {}
    for u in sorted(units.values(), key=lambda x: x.id):
        f = dest_for(u)
        item = {"id": u.id, "text": u.source, "voice": u.voice, "rate": u.rate, "refs": sorted(set(u.refs)),
                "sections": sorted({o.section for o in u.occs}), "batch": u.batch, "status": u.status,
                "file": rel(f).replace("public/", "", 1) if f.exists() else None}
        pub[u.id] = item
        dev[u.id] = {**item, "pinyin": u.pinyin, "hold": u.hold, "flags": u.flags}
    out = ROOT / "src" / "data" / "audio-manifest.json"
    # Clips of other providers (scripts/import-voice.mjs) are not part of this batch: they stay as they are.
    old = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {"meta": {}, "items": {}}
    pub.update({k: v for k, v in old["items"].items() if v.get("provider") and k not in pub})
    meta = {"engine": engine_version(), "generated": now(), "count": len(pub),
            "withAudio": sum(1 for x in pub.values() if x["file"])}
    if old["meta"].get("others"):
        meta["others"] = old["meta"]["others"]
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"meta": meta, "items": pub}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    WORK.mkdir(parents=True, exist_ok=True)
    (WORK / "audio-manifest.dev.json").write_text(json.dumps({"meta": meta, "items": dev}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{rel(out)}: {meta['count']} itens, {meta['withAudio']} com arquivo (sem pinyin) · versão dev com pinyin em tts-work/")


# ---------------------------------------------------------------- util
def now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def rel(p: Path) -> str:
    try:
        return str(p.relative_to(ROOT)).replace("\\", "/")
    except ValueError:
        return str(p)


def main() -> None:
    ap = argparse.ArgumentParser(description="Meihua · pronúncias em lote")
    sp = ap.add_subparsers(dest="cmd", required=True)
    for n in ("inventory", "plan", "validate", "report", "env-check", "manifest"):
        sp.add_parser(n)
    smp = sp.add_parser("sample")
    smp.add_argument("--voices", help="vozes extras para comparar, separadas por vírgula (ex.: zh-CN-XiaoyiNeural)")
    for n in ("generate", "resume"):
        g = sp.add_parser(n)
        g.add_argument("--batch")
        g.add_argument("--section")
        g.add_argument("--limit", type=int)
        g.add_argument("--slow", action="store_true", help="versão pedagógica lenta (palavras e frases)")
        g.add_argument("--include-held", action="store_true", help="inclui itens retidos (só depois da revisão)")
        g.add_argument("--approved", action="store_true", help="confirma que o custo/plano foi aprovado")
    a = ap.parse_args()
    if not HAVE_PYPINYIN and a.cmd in ("inventory", "plan", "report", "generate"):
        print("Aviso: pypinyin ausente; a detecção de polifônicos fica limitada ao corpus. Use .venv-tts.")
    r = {"env-check": cmd_env_check, "manifest": cmd_manifest, "inventory": cmd_inventory, "plan": cmd_plan, "sample": cmd_sample, "generate": cmd_generate,
         "resume": cmd_resume, "validate": cmd_validate, "report": cmd_report}[a.cmd](a)
    sys.exit(r or 0)


if __name__ == "__main__":
    main()
