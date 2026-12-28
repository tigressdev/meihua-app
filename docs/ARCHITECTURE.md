# Arquitetura

O Meihua é um site estático em React 19, TypeScript e Vite 8. Tudo o que ele precisa em uso está em arquivos: conteúdo em JSON, áudio em MP3, imagens em WebP. Não há servidor de aplicação. O que pertence à leitora (progresso, favoritos, preferências) fica no aparelho dela.

## Do acervo à tela

```text
kit/ + extension/ + editorial/packs/        acervo entregue, conferido por hash
        │  scripts/sync-content.mjs          confere, junta, retira campos internos
        ▼
public/content/*.json                       cópia pública, gerada, fora do git
        │  src/content (ContentStore)        baixa por domínio, valida com Zod
        ▼
páginas em src/routes
        ├─ src/knowledge   relações calculadas a partir do conteúdo
        ├─ src/learning    exercícios e revisão, sem React
        └─ src/persistence progresso e favoritos em IndexedDB
        │
        ▼
dist/ (vite build)  →  scripts/build-pwa.mjs  →  dist/sw.js + dist/pwa/packs.json
```

## Carregamento por domínio

O acervo tem 22 arquivos JSON usados pelo app. Antes, todos eram pedidos na abertura e a falha de um impedia o uso de todos. Agora `src/content/domains.ts` os agrupa:

| Domínio | Conteúdo | Quando chega |
| --- | --- | --- |
| `CORE` | navegação, textos da interface, ordem das cidades | sempre |
| `DICTIONARY` | caracteres, palavras, expressões, guias de leitura | sempre que há busca ou ficha |
| `AUDIO` | lista dos áudios existentes | junto, sem bloquear a página |
| `KNOWLEDGE` | radicais, componentes, variantes, percursos, notas | fichas, radicais, música, prática |
| `TRAVEL` | cenas, cartões, diálogos | Modo viagem |
| `JOURNEY` | pontos turísticos e créditos | páginas de cidade |
| `CULTURE` | temas, artigos, períodos, fontes, fotos | Cultura |
| `MUSIC` | versos e palavras da música | Música |
| `PRONUNCIATION` | tons, sílabas, sons | Pronúncia |
| `WRITING` | traços | nunca, enquanto `writingEnabled` estiver desligado |

`ContentStore` guarda a promessa de cada arquivo (um arquivo é pedido uma vez, mesmo com dois domínios esperando), tenta de novo com pausa, valida cada arquivo com o seu esquema e mostra o erro só onde ele aconteceu. A página declara do que precisa em `src/App.tsx`, com `needs(<Página />, 'TRAVEL', 'DICTIONARY')`. Ler um campo cujo domínio não chegou inicia o carregamento em vez de devolver um vazio enganoso.

Os corpos de artigos longos ficam em arquivos próprios (`public/content/articles/<id>.<hash>.json`) e só são pedidos ao abrir o artigo.

## Fontes chinesas

As famílias completas somam mais de quinhentos arquivos. O app carrega três subconjuntos (`src/assets/fonts`) com os caracteres que o acervo usa: 1.672 em cada peso da Noto Sans SC e 1.191 na LXGW WenKai. As famílias completas continuam em `dist/assets` e só são pedidas, em fatias, quando aparece um caractere fora do subconjunto, por exemplo algo digitado na busca. `scripts/font-coverage.mjs` roda antes de cada build e avisa se um conteúdo novo pede atualizar os subconjuntos.

## Dados da leitora

`src/persistence` usa IndexedDB (banco `meihua`, versão 2), com uma tabela por assunto: `settings`, `progress`, `learningEvents`, `learningState`, `sessions`, `favorites`, `travelPocket`, `recentEntries`, `bookmarks`, `downloadPackages`, `assetMetadata`, `contentVersions`, `backups` e, desde a versão 2, `journeyPlans`, `journeyVisits` e `journeyPins`.

- Na primeira abertura, o progresso antigo do `localStorage` é validado, copiado e guardado também como estava. Repetir a migração não muda nada.
- Preferências pequenas (idioma, velocidade, menu) continuam também no `localStorage`, porque precisam existir antes do primeiro quadro da tela.
- Sem IndexedDB (algumas janelas privadas) o app funciona em memória e avisa que nada ficará guardado.
- Backup e restauração ficam em Preferências: arquivo `meihua-backup-AAAA-MM-DD.json`, com prévia, escolha entre juntar e substituir, e opção de desfazer.
- Calendário, hospedagens, visitas e pontos de retorno ficam fora desse backup. Eles têm uma cópia própria, pedida em Minha viagem ([JOURNEY.md](JOURNEY.md)).
- Se outra janela ainda segura o banco da versão anterior, a página da viagem avisa e continua sozinha quando ela fecha.

## Offline

Service worker próprio (`src/sw`), sem Workbox: precisávamos responder a pedidos `Range` a partir do cache, conferir cada arquivo por hash e nunca entregar HTML no lugar de um áudio ou imagem que falta. Os detalhes estão em [OFFLINE.md](OFFLINE.md).

## Guia da jornada

Os 61 lugares, o plano da viagem e o ponto de retorno ficam em `src/journeyGuide`: regras puras em `core`, armazenamento em `store`, telas em `ui`. O guia só é pedido ao abrir uma página da Jornada, e o dicionário não o carrega. `VITE_JOURNEY_GUIDE=off` gera um app sem essa parte. Formato do arquivo, regras e volta atrás estão em [JOURNEY.md](JOURNEY.md).

## Primeira visita

O passeio com a Xiaomei fica em `src/tour`, é carregado à parte e abre sobre a página atual. Quem o recebe, o que ele guarda e o que ele nunca muda estão em [TOUR.md](TOUR.md).

## Navegação

Quatro destinos principais: Dicionário, Música, Minha jornada e Cultura. O Modo viagem é um atalho destacado. Prática é uma aba do Dicionário. Bolso, downloads, preferências, histórico e Conexões ficam em lugares secundários.

Toda ida a uma ficha leva um bilhete de volta em `?ret=` (por exemplo `ret=song:v05`, `ret=city:W0001`, `ret=scene:scene-hotel`, `ret=culture:north-south`, `ret=practice:<sessão>`). `ReturnBar` o lê para voltar ao mesmo trecho.

## Regras que o código garante

| Regra | Onde |
| --- | --- |
| Os pacotes entregues não mudam | hashes conferidos em `scripts/sync-content.mjs`; o build para se houver diferença |
| Pinyin interno não é publicado | `sync-content.mjs` retira os campos; o build para se achar uma sílaba com número de tom; os testes procuram na tela |
| Respostas de atendente não viram cartão, busca ou exercício | `core.staffOnly`, `src/components/cardLines.ts`, `src/learning/eligibility.ts` |
| Exemplos pessoais não aparecem em listas | `personalExample` e `neverAutoShow`, em `src/content/store.ts` |
| Um áudio de cada vez | `src/audio/clips.ts` |
| Nenhum download grande sem um toque | só `src/offline/packManager.ts` baixa pacotes |
| Nenhuma posição lida sem um toque, nenhum hotel fora do aparelho | `src/journeyGuide/core`, regras em [JOURNEY.md](JOURNEY.md) |

## Dependências

Em uso: React, React Router, Zod, Lucide (só para o que o conjunto próprio de [ícones](IDENTITY.md) não desenha), `idb` (acesso ao IndexedDB, cerca de 1 kB compactado) e as fontes. Entraram nesta fase apenas `idb` e, para testes, `fake-indexeddb`.

## Pontos de extensão

- Conteúdo novo: pacotes editoriais ([EDITORIAL_IMPORT.md](EDITORIAL_IMPORT.md)).
- Novo tipo de exercício: um gerador em `src/learning/generators` e uma linha em `eligibility.ts`.
- Nova relação: uma regra em `src/knowledge/provenance.ts` e uma família em `edges.ts`.
- Novo pacote offline: uma lista em `scripts/pwa-packs.mjs`.
- Novo lugar no guia: uma ficha em `src/journeyGuide/data/guide.json`, conferida por `npm run validate:guide`.
- Funções desligadas por opção: `flags` em `navigation.json` do acervo, como `writingEnabled`.
