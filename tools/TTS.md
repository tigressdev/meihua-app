# Pipeline de pronúncias (TTS em lote)

Ferramenta de desenvolvimento para gerar, organizar e validar os áudios de pronúncia do Meihua. Fica fora do bundle público e não altera o player musical nem a sincronização LRC/SRT.

## Instalação (uma vez)

```sh
python -m venv .venv-tts
.venv-tts/Scripts/python -m pip install edge-tts pypinyin mutagen
```

- **edge-tts**: o mesmo provedor já previsto em `kit/tools/audio.py` e `kit/docs/MEDIA.md`. Não há outro TTS.
- **pypinyin**: usado só para *sinalizar* riscos (polifônicos, leituras divergentes). Nunca escreve leituras no conteúdo.
- **mutagen**: lê duração e grava metadados ID3 nos MP3.

## Comandos

```sh
.venv-tts/Scripts/python tools/tts_batch.py inventory   # tts-work/inventory.csv, units.csv, attention.csv
.venv-tts/Scripts/python tools/tts_batch.py plan        # tts-work/plan.json: lotes, pendências, caracteres, custo
.venv-tts/Scripts/python tools/tts_batch.py sample      # tts-work/samples/ (25 amostras + index.html para ouvir)
.venv-tts/Scripts/python tools/tts_batch.py generate --batch 03
.venv-tts/Scripts/python tools/tts_batch.py generate --section travel
.venv-tts/Scripts/python tools/tts_batch.py generate --batch 03 --slow   # versão pedagógica lenta (-25%)
.venv-tts/Scripts/python tools/tts_batch.py resume      # retoma a última execução sem refazer arquivos válidos
.venv-tts/Scripts/python tools/tts_batch.py validate    # integridade, duração, formato, metadados, órfãos
.venv-tts/Scripts/python tools/tts_batch.py report      # tts-work/dashboard.html + report.json + CSVs
```

Seções aceitas em `--section`: dictionary, hanzi, radicals, pronunciation, travel, dialogues, geography, culture, music.

## Trava de aprovação

Acima de 25 arquivos por execução (`unapprovedRunLimit`), `generate` só roda com `massGenerationApproved: true` em `tools/tts_config.json` **e** a opção `--approved`. Itens retidos para revisão nunca entram sem `--include-held`.

## Identidade e deduplicação

- Nome do arquivo = primeiros 16 hex de `sha256(voz | texto)`, o mesmo esquema do kit. Os 1.617 jobs já planejados mantêm seus nomes.
- Variantes entram na chave: velocidade (`rate=-25%`), `generation` (quando a configuração muda de propósito) e leitura (`reading=…`, reservado para quando a Helen definir uma leitura alternativa). Assim, o mesmo texto em contextos diferentes pode ter arquivos diferentes, e trocar de voz gera arquivos identificáveis.
- Um item usado em várias telas aponta para o mesmo arquivo (ex.: 北京 no dicionário, no percurso, no passaporte e na cultura).
- A versão do motor (`edge-tts 7.4.2`) e o início/fim da fala ficam nos metadados de cada MP3 e no log `tts-work/state/generated.jsonl`.

## Onde ficam os arquivos

| Caminho | O quê | Público? |
| --- | --- | --- |
| `public/audio/<id>.mp3` | áudios normais (contrato atual do app) | só os aprovados são oferecidos |
| `public/audio/slow/<id>.mp3` | versões lentas | ainda não integradas |
| `audio/approved.csv` | aprovação por escuta (`file,approved,notes`) | não |
| `audio/tts-decisions.csv` | decisões sobre itens retidos (`unit,decision,notes`; decision = `release` ou `exclude`) | não |
| `tts-work/` | inventário, plano, relatórios, amostras, checkpoints | não (git-ignored; contém pinyin interno) |

## Formato

MP3 MPEG-2 Layer III, 24 kHz, mono, 48 kbps CBR (formato padrão do serviço). O serviço inicia a fala em 100 ms e completa clipes curtos com silêncio até cerca de 1,9 s. Volume e silêncio não são alterados: sem ffmpeg não há decodificação, e nenhuma normalização agressiva é aplicada.

## Azure AI Speech (provedor atual, 20/12/2026)

- Configuração em `.env.local` (ignorado pelo git; modelo em `.env.example`). `TTS_PROVIDER=azure` troca o motor; o resto do pipeline é o mesmo.
- Chamada: API REST oficial `https://<região>.tts.speech.microsoft.com/cognitiveservices/v1` com SSML. Só o script lê a chave; ela não é impressa nem gravada em log, e o app não a recebe (o Vite só expõe variáveis `VITE_`).
- Saída: `public/audio/zh-CN/<categoria>/<id>.mp3` (characters, words, travel, geography, culture, music, phrases, dialogues). O ID é o mesmo esquema `sha256(voz | texto)`; se um item já tem arquivo em outra pasta, ele é reaproveitado.
- `env-check` confere a configuração sem chamar o Azure. HTTP 401/403/400/404 param a execução na hora; 429 e 5xx são repetidos com backoff (respeitando `Retry-After`).
- Custo: cada hanzi conta como 2 caracteres faturáveis, e `<prosody>` (versão lenta) também é cobrado. Cada chamada bem-sucedida fica em `tts-work/state/azure-usage.jsonl`; o `report` soma o efetivo.
- `manifest` grava `src/data/audio-manifest.json` (ID, texto, voz, refs, seções, lote, status, arquivo; **sem pinyin**) e a versão com pinyin em `tts-work/audio-manifest.dev.json`.
- Atalho: `scripts/azure-tts-batch.py` (mesmos comandos).
