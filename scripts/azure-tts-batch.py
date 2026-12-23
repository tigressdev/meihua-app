"""Atalho para o pipeline de pronúncias com o Azure AI Speech.

Mesmo código de tools/tts_batch.py; o provedor vem de TTS_PROVIDER em .env.local.
Exemplos:
  .venv-tts/Scripts/python scripts/azure-tts-batch.py env-check
  .venv-tts/Scripts/python scripts/azure-tts-batch.py sample --voices zh-CN-XiaoyiNeural
  .venv-tts/Scripts/python scripts/azure-tts-batch.py generate --batch 01
"""
import os
import runpy
import sys
from pathlib import Path

os.environ.setdefault("TTS_PROVIDER", "azure")
sys.argv[0] = "tools/tts_batch.py"
runpy.run_path(str(Path(__file__).resolve().parents[1] / "tools" / "tts_batch.py"), run_name="__main__")
