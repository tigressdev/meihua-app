# Importar conteúdo

Um **pacote editorial** é um arquivo JSON com artigos, temas, períodos históricos, fontes, imagens, verbetes ou textos de interface. O importador confere tudo antes de gravar e nunca toca em `kit/` ou `extension/`.

## O caminho mais curto

1. Copie `editorial/templates/article.json` e preencha. Apague as partes que não usar.
2. Simule:

```powershell
npm run import:editorial -- caminho\do\pacote.json --dry-run
```

3. Leia o relatório. Corrija os erros. Os avisos não impedem a instalação.
4. Instale e veja no app:

```powershell
npm run import:editorial -- caminho\do\pacote.json
```

```powershell
npm run dev
```

O relatório sai no terminal e em `reports/editorial/import-<pacote>-v<versão>.md` e `.json`.

`editorial/templates/example.json` é um pacote completo que passa na conferência. Todos os textos dele são cópias do acervo aprovado.

## Cabeçalho do pacote

| Campo | O que é |
| --- | --- |
| `format` | sempre `1` |
| `packId` | nome curto em minúsculas, com hífens. Identifica o pacote para sempre |
| `version` | número inteiro. Aumenta a cada mudança de conteúdo |
| `title`, `createdAt` | título para você e data `AAAA-MM-DD` |
| `mode` | `incremental` acrescenta e altera. `complete` diz que o arquivo é o pacote inteiro: o que não estiver nele sai |
| `replaces` | itens do acervo que este pacote substitui de propósito, por exemplo `["article:north-south"]` |

Seções possíveis: `topics`, `periods`, `sources`, `media`, `articles`, `characters`, `words`, `expressions` e `ui` (chinês aprovado para textos da interface).

## Artigo

Textos são trilíngues: `{ "pt-BR": "...", "en": "...", "zh-CN": "..." }`. Não use tradutor automático para o chinês.

| Campo | O que é |
| --- | --- |
| `id` | código permanente |
| `slug` | endereço, se for diferente do código |
| `title`, `subtitle`, `summary` | título, linha de apoio, resumo da lista |
| `body` | texto de abertura |
| `blocks` | corpo em blocos, descritos abaixo |
| `topicKeys` | temas em que aparece. O primeiro é o principal |
| `cityIds`, `landmarkIds`, `sceneIds` | lugares e cenas ligados |
| `historicalPeriodIds` | períodos da linha do tempo |
| `entryIds`, `characterIds` | palavras e caracteres para reconhecer |
| `mediaIds`, `sourceIds` | imagens e fontes |
| `relatedArticleIds` | outros artigos |
| `learningObjectives` | o que aprender, uma frase por objetivo |
| `observation` | o que observar no lugar. Obrigatório |
| `readingMinutes` | opcional. Sem ele, o app calcula |
| `editorialStatus` | `draft`, `review` ou `approved`. Só `approved` aparece no app |
| `sourceKind` | `sourced` (os fatos estão nas fontes), `adapted` (reescrito de uma fonte) ou `editorial` (observação da casa). Os dois primeiros exigem fonte |
| `version` | aumenta quando o texto muda |

### Blocos

| Tipo | Campos | Mostra |
| --- | --- | --- |
| `paragraph` | `text` | parágrafo |
| `heading` | `text`, `level` (2 ou 3) | intertítulo |
| `figure` | `mediaId`, `text` | imagem com legenda e crédito |
| `gallery` | `mediaIds` (2 a 12), `text` | várias imagens |
| `timeline` | `title`, `items` | linha do tempo, com períodos cadastrados ou momentos próprios com fonte |
| `quote` | `text`, `by`, `sourceId` | citação, sempre com fonte |
| `vocabulary` | `entryIds`, `text` | palavras com leitura e áudio |
| `characterBreakdown` | `entryId`, `text` | os caracteres de uma palavra |
| `contextualObservation` | `text` | o que observar no lugar |
| `linkedCity`, `linkedScene` | `cityId` ou `sceneId`, `text` | atalho para o destino ou a cena |
| `relatedArticles` | `articleIds` (até 6) | continuação de leitura |
| `practice` | nenhum obrigatório | exercícios com as palavras do artigo |

Em `figure`, `gallery`, `vocabulary`, `characterBreakdown`, `linkedCity`, `linkedScene` e `practice`, o `text` é opcional.

Os artigos antigos, sem blocos, continuam funcionando como estão.

## Períodos, fontes e imagens

| Seção | Campos |
| --- | --- |
| `periods` | `id`, `title`, `kind` (`dynasty`, `period` ou `event`), `from` e `to` em anos (negativos antes da nossa era, `to` pode ser `null`), `when` (as datas como devem ser lidas), `text`, `sourceIds` (pelo menos uma), `version` |
| `sources` | `id`, `title`, `url`, `publisher`, `accessed`, `purpose` |
| `media` | `id`, `caption`, `url` (página de origem), `author`, `license`, `licenseUrl`, `usage`, `status`, `creditRequired`; opcionais: `kind` (`photograph` ou `artwork`) e `apiUrl` |
| `topics` | `key`, `order`, `title`, `body`, `links` (palavras) |
| `ui` | nome do texto e o chinês aprovado: `{ "pocketTitle": { "zh-CN": "..." } }`. Só aceita textos que ainda esperam chinês |

## O que o importador recusa

| Situação | Por quê |
| --- | --- |
| Código que já existe no acervo ou em outro pacote | nada é sobrescrito sem `replaces` |
| Palavra que já é um verbete | não há dois verbetes para a mesma escrita |
| Referência a algo que não existe | link quebrado |
| Conteúdo novo com a mesma versão | o app não saberia que mudou |
| Item que sairia do app sem `--allow-removal` | evita perda por engano |
| Pinyin com acento de tom | não aparece na interface |
| HTML, texto vazio ou provisório | texto simples, completo |
| Campo em chinês sem caracteres chineses | provável troca de idioma |
| Fala reservada do atendente em um artigo | regra do acervo |
| Citação, período ou artigo com `sourceKind` diferente de `editorial` sem fonte | afirmação sem origem |
| Dois artigos com o mesmo endereço | um deles ficaria inacessível |
| Campo desconhecido | quase sempre um erro de digitação |

Avisos comuns: a imagem ainda não foi baixada (rode as ferramentas de [MEDIA_PIPELINE.md](MEDIA_PIPELINE.md)), português igual ao inglês, fonte que ninguém cita, texto alterado sem aumentar a versão do item.

## Verbetes

`characters`, `words` e `expressions` usam o formato de [CONTENT_MODEL.md](CONTENT_MODEL.md), com a fonética personalizada escrita por você em `guide`. O importador confere a forma, nunca a leitura. Um verbete novo aparece sem áudio, porque o app não gera voz.

## Situações de viagem

As situações (quatro palavras, duas duplas de fala, cidades) não são um pacote. Ficam em `editorial/complements/<kit>/`, com `viagem.json`, `ocorrencias.json`, `sinais.json` e `audio-plan.json` como foram entregues e um `index.json` com o hash de cada um. O build confere tudo em `scripts/lib/travel-modules.mjs`, para se algo não fecha e escreve `public/content/situations.json`, carregado só quando uma tela de viagem precisa.

- A fala da viajante entra em Frases úteis. A resposta só aparece em "O que posso ouvir?": sem cartão, sem bolso e fora das listas automáticas.
- `ocorrencias.json` liga uma palavra a uma frase só quando está escrita nela. `sinais.json` diz quais frases cada sinal de cena sugere, e em que ordem. Um sinal sem frases deixa todas à vista.

## Áudio de um kit

O áudio é gerado fora do app. `audio-plan.json` diz o que está planejado, e o build só oferece um MP3 que confere com o plano em texto, voz, velocidade, caminho e hash. Para trazer os arquivos:

```powershell
node scripts/import-voice.mjs <pasta-saida-do-kit> --dry-run
```

Sem `--dry-run`, copia os arquivos conferidos e registra a origem em `src/data/audio-manifest.json`. Nunca troca nem apaga um arquivo. Depois rode `npm run build`, que refaz os pacotes offline.

## Depois de instalar

| Quero | Comando |
| --- | --- |
| ver o que está instalado | `npm run import:editorial -- --list` |
| tirar um pacote | `npm run import:editorial -- --remove=<packId>` |
| voltar a uma versão anterior | tire o pacote e importe a cópia guardada em `editorial/archive` |

Cada versão instalada fica em `editorial/archive`. O arquivo em `editorial/packs` não deve ser editado à mão: o build compara o hash e para, com a instrução do que fazer.

Pacotes grandes são esperados. Um ensaio com 120 artigos longos passou em computador e celular, com e sem internet. Se entrarem caracteres novos, o build avisa que o subconjunto de fontes precisa ser refeito.
