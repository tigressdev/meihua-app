# Imagens, áudios e fontes

Nenhuma etapa deste guia usa serviço pago ou chave. O app publicado só lê arquivos que já estão no projeto.

## Fotografias e obras de museu

O fluxo tem quatro passos. Cada um pode ser repetido sem refazer o que já está pronto.

```text
src/meihuaUX/media.json            registro: página de origem, autor, licença, legenda
   + src/data/media-extra.json  fotos dos lugares da jornada, com legenda em português
   + "media" dos pacotes editoriais instalados
        ↓ fetch_media.py            original em media-work/originals (fora do git)
        ↓ optimize_media.py         WebP em public/culture/{thumb,card,} (480, 800 e 1440 px)
        ↓ build_credits.py          src/data/media-manifest.json e public/culture/credits.json
        ↓ validate_media.py         arquivos, hashes, tamanhos e créditos conferem
```

Prepare o ambiente uma vez:

```powershell
python -m venv .venv-media
```

```powershell
.venv-media\Scripts\python -m pip install pillow fonttools brotli
```

Depois:

```powershell
.venv-media\Scripts\python tools\media\inspect_media.py
```

```powershell
.venv-media\Scripts\python tools\media\fetch_media.py --dry-run
```

```powershell
.venv-media\Scripts\python tools\media\fetch_media.py
```

```powershell
.venv-media\Scripts\python tools\media\optimize_media.py
```

```powershell
.venv-media\Scripts\python tools\media\build_credits.py
```

```powershell
npm run validate:media
```

O que cada passo garante:

- **Licença na fonte.** `fetch_media.py` pergunta à API do Wikimedia Commons ou do Metropolitan Museum antes de baixar. Entram domínio público, CC0, CC BY e CC BY-SA. Licenças NC (sem uso comercial) e ND (sem obras derivadas) são recusadas.
- **Arquivo de verdade.** Página HTML no lugar da imagem, arquivo vazio, tipo errado ou imagem corrompida são rejeitados. O motivo fica em `media-work/state.json` e uma falha não interrompe as outras.
- **Retomada.** Um download interrompido continua do ponto em que parou, com espera progressiva entre tentativas e uma requisição por vez para cada site.
- **Sem ampliar.** Um original pequeno fica no tamanho dele. A orientação da câmera é aplicada e os metadados, inclusive localização, são removidos. A autoria fica no manifesto.
- **Privacidade.** O User-Agent é genérico. Nada identifica o projeto ou a autora.

O app mostra um crédito compacto que abre com autor, licença, página de origem e o que foi alterado, e diz se a imagem é fotografia documental, reprodução de obra ou ilustração Meihua. Sem arquivo local, aparece a arte da Meihua; nunca um link no lugar da imagem.

### Trazer uma foto nova

Use um pacote editorial com a seção `media` ([EDITORIAL_IMPORT.md](EDITORIAL_IMPORT.md)). Depois de instalar o pacote, rode os quatro passos. Se o registro aponta para uma imagem recusada, escolha outra página de origem com licença livre: a ferramenta não troca a foto sozinha.

### Fotos dos lugares da jornada

`src/journeyGuide/data/photos.json` liga o `id` do lugar a uma foto registrada. Um lugar tem uma foto, e a mesma foto pode servir a dois.

| Campo | O que diz |
| --- | --- |
| `media` | `id` da foto no manifesto |
| `use` | `subject`: mostra o próprio lugar e entra no pórtico. `context`: mostra a região, aparece só na ficha aberta |
| `focus` | parte da foto que fica visível no pórtico, como `50% 20%` |
| `caption` | legenda para este lugar, quando a da foto fala de outra coisa |
| `note` | o que a foto não mostra. Obrigatória em `context` |

Para trazer uma foto: registre em `media-extra.json` (página de origem, autor, licença, legenda), rode os quatro passos, **olhe a foto**, ligue em `photos.json` e rode `npm run validate:guide`. O build para se a foto não existir, se a nota faltar ou se a mesma miniatura aparecer duas vezes seguidas. Sem foto, o lugar fica com o ícone.

### Paisagens, uma camada à parte

Uma paisagem é escolhida pela luz e mostra a região, não o ponto. Por isso não entra em `media-manifest.json`.

| Arquivo | O que tem |
| --- | --- |
| `src/data/media-scenic.json` | autor, licença, página, SHA-256 do original e das três versões, legenda em quatro idiomas |
| `src/journeyGuide/data/scenic.json` | que lugar usa qual paisagem, se ela ocupa o pórtico (`gate`), se a foto do lugar fica dobrada em “Outra referência visual” (`fold`), `focus` e a nota do que ela não mostra, em português, inglês, russo e, quando existe, chinês |
| `public/culture/scenic/{thumb,card,reading}/` | os arquivos |

`tools/media/import_scenic.py <kit>/media` importa: confere os hashes do kit, a licença e o original na página de origem, com pausa entre os pedidos. `validate:media` e `validate:guide` conferem as duas camadas. Quando a paisagem ocupa o pórtico, a foto do lugar aparece na ficha aberta, junto do que fazer lá.

As 23 paisagens `atlas-…` da v8 vieram prontas, com o registro de procedência conferido na Wikimedia. Em 20 delas o SHA-256 e a versão grande são de uma redução de 960 px do Commons, não do original: ampliadas, ficam menos nítidas que as de 1440 px. `atlas-205` e `atlas-905` já não têm o mesmo hash na origem, porque a Wikimedia recodificou a redução; a imagem é a mesma.

Sem foto livre, a ficha aberta mostra a arte da cidade com a legenda "Ilustração Meihua", e o cartão fechado fica com o ícone.

Tocar numa foto abre `src/components/PhotoViewer.tsx`. Só ali a versão de 1440 px é pedida.

As fotos CC BY-SA continuam sob a licença delas, também nas versões redimensionadas. A licença do código não se aplica a elas.

## Ilustrações Meihua

As 36 ilustrações planejadas estão em `kit/art/IMAGE_PROMPT_BOOK.md`. A autora do projeto gera e aprova; o código só mostra o que foi aprovado.

1. Salve em `public/art/<id>.webp`, com o `id` do livro (por exemplo `scene-airport`).
2. Acrescente uma linha em `art/approved.csv`: `scene-airport,yes,<arquivo original>,<observação>`.
3. Rode `npm run content`. Em desenvolvimento, a página recarrega sozinha.

Sem a linha `yes`, a tela continua com o fundo Opal e o texto alternativo.

## Áudios

Os MP3s em `public/audio/zh-CN` já foram gerados e não são refeitos. O processo que os criou está em `tools/TTS.md` e só roda quando a autora do projeto decide.

`src/data/audio-manifest.json` guarda, para cada item, o texto, a voz, o hash e o estado. Existir no manifesto não basta para tocar: o build confere se o arquivo está no disco.

```powershell
node scripts/audit-audio.mjs --decode --out=reports/audio-audit
```

A auditoria cruza manifesto, arquivos, plano original e todas as referências do conteúdo, e classifica cada item: `READY_FOR_PLAYBACK`, `GENERATED_AND_PRESENT`, `GENERATED_BUT_MISSING`, `INVALID_AUDIO`, `REVIEW_HOLD`, `PROPOSED`, `REJECTED`, `ORPHAN` ou `DUPLICATE`. Com `--decode`, abre cada MP3 no Chrome e mede duração, pico e silêncio. Sem essa opção, lê os quadros do MP3 em Node, o que basta para a integração contínua.

Um item em `REVIEW_HOLD` espera uma decisão sobre a leitura. A decisão vai em `audio/tts-decisions.csv`. Enquanto isso, o app não mostra botão de áudio para ele.

A gravação da música é outra coisa: veja [VERCEL.md](VERCEL.md).

## Fontes

O app carrega primeiro um subconjunto das famílias aprovadas, só com os caracteres do acervo. As famílias completas continuam no build e são pedidas apenas quando aparece um caractere de fora, por exemplo em uma busca digitada.

`npm run build` avisa quando o conteúdo ganhou caracteres que o subconjunto não tem. O app continua funcionando, mas vale refazer:

```powershell
node scripts/font-coverage.mjs --write
```

```powershell
.venv-media\Scripts\python tools\fonts\subset_fonts.py
```

Noto Sans SC e LXGW WenKai são distribuídas sob a SIL Open Font License 1.1. Os textos das licenças estão em `public/licenses`.

## Ícones do app

```powershell
.venv-media\Scripts\python tools\pwa\make_icons.py
```

Gera os ícones de instalação a partir do selo 梅 aprovado: o mesmo contorno da fonte, sobre o vinho da identidade. Nada é redesenhado.

## Testes das ferramentas

```powershell
.venv-media\Scripts\python -m unittest discover -s tools/media -p "test_*.py"
```

Rodam sem rede e cobrem licença recusada, HTML no lugar de imagem, arquivo cortado, retomada, limite de tentativas e tamanho das versões.
