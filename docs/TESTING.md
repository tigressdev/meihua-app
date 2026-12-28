# Testes

## Todos os dias

```powershell
npm run typecheck; npm run lint; npm test
```

```powershell
npm run build
```

```powershell
npm run e2e
```

`npm run e2e` usa o `dist/` que já existe: rode o build antes. A verificação serve a pasta sozinha, com as mesmas regras da Vercel, e fecha o servidor no fim.

## O que cada camada prova

| Camada | Onde | O que cobre |
| --- | --- | --- |
| Integridade do acervo | `npm run validate:kit`, `npm run validate:extension` | nenhum arquivo entregue mudou um byte |
| Guia da jornada | `npm run validate:guide` | o guia é o entregue, e tudo o que ele cita existe no conteúdo |
| Conteúdo | `scripts/audit-content.mjs` | códigos repetidos, referências quebradas, leituras e traduções ausentes |
| Mídia | `scripts/audit-audio.mjs`, `npm run validate:media`, `tools/media/test_media.py` | arquivos existem, tocam, têm crédito e licença |
| Relações | `scripts/graph-report.mjs` | nenhum nó ou relação sem referência; os cinco percursos pedidos |
| Exercícios | `scripts/learning-report.mjs` | quais verbetes servem para cada tipo e por que os outros não |
| Unidade e componentes | `npm test` (Vitest) | esquemas, busca, migração, backup, revisão espaçada, distratores, grafo, pacotes, importador, música |
| Navegador | `scripts/e2e-*.mjs` (Chrome de verdade) | o app publicado, em telas e condições reais |

## Suítes no navegador

| Suíte | Prova |
| --- | --- |
| `regression` | o que já existia continua igual: dicionário, busca, retorno à leitura, consulta de palavras, jornada, passaporte, cultura, diálogos, falhas localizadas, Axe |
| `mobile` | 26 páginas em 13 tamanhos: sem rolagem lateral, texto cortado, alvo pequeno, chinês minúsculo ou campo que faça o iPhone ampliar a página; teclado, foco e cartão em tela cheia |
| `offline` | servidor desligado de verdade: recarga, rota interna, reabertura, busca, áudio e salto, fotos, exercícios, retomada, atualização, falha de atualização, falta de espaço |
| `flows` | Conexões, prática completa por toque e por teclado, os quatro percursos do pedido e um artigo longo em blocos |
| `scenes` | cenas no celular: seis tamanhos, sinais, frase por vez, toque e setas, retorno com foco, as 15 cenas em 320 e 390, contraste sobre a arte, texto a 200%, transparência reduzida, modo avião; situações: filtro por sinal, treino de escuta, retorno, os 47 sinais nas duas telas, resposta em áudio, as três línguas e a busca |
| `lexeme` | a consulta de palavras no lugar, em 12 telas: endereço, som, uma por grupo, idioma, fonética, offline, rolagem, dados salvos, links antigos, cinco larguras com uma palavra aberta e texto a 200%; grade de caracteres e radicais; três velocidades |
| `journey` | o guia da jornada: as 11 cidades e as 61 fichas, arquivos bons e ruins, calendário, meia-noite na China, hospedagens, ponto de retorno, toque e foco, sete tamanhos e zoom, letras em dobro, três idiomas, Axe, o que sai do aparelho, modo avião, banco da versão anterior e o app com o guia desligado |
| `cards` | o fichário: abas nos quatro idiomas, tema mantido na troca, frases reservadas, blocos inteiros até com letras em dobro, voz das respostas de atendente, cidade sem plano, com plano e em pausa, a linha de ações de 320 a 440 px, dez tamanhos, Axe e modo avião |
| `tour` | a primeira visita com a Xiaomei: quem recebe o convite e quem não recebe, os quatro passos nos quatro idiomas, oito tamanhos e letras em dobro, sair, retomar e rever, chegada à colina e ao verbete, viagem sem Nanjing, som, armazenamento bloqueado, conexão lenta e modo avião |
| `learn` | do lugar às palavras dele e de volta à mesma ficha (filtro, dia, altura e foco), os 61 lugares, endereço direto e inventado, o que cada toque faz soar, os carimbos com 0, 10 e 11 cidades, cópia em outro aparelho, ícones, seis páginas em doze telas e quatro idiomas, duas delas um celular com a página a 200%, nada que se mexe sozinho depois de abrir, teclado, leitor de tela e modo avião |
| `culture` | as leituras de Cultura: 32 textos e 25 desenhos nos quatro idiomas, quatro páginas em doze telas, dobradas e com tudo aberto, a busca, o endereço direto, o álbum de símbolos na ida e na volta, as fontes que vêm com o app, teclado, Axe e modo avião |
| `song` | a música com a gravação: duração, estrofes, refrão, solo, última linha, salto para trás e para frente, troca de idioma e de fonética, retorno ao trecho |

Rodar só uma parte:

```powershell
node scripts/e2e-all.mjs --suites=mobile --parts=card-phone
```

Guardar o resultado:

```powershell
node scripts/e2e-all.mjs --jobs=10 --out=reports/e2e.json
```

`--jobs` diz quantos navegadores rodam lado a lado. Cinco é o padrão; dez termina em cerca de 50 segundos em um computador com 20 núcleos. Imagens das telas vão para `e2e-shots/`.

O Chrome dos testes abre sem a placa de vídeo (`--disable-gpu`). Com seis navegadores ao mesmo tempo ela atrasava as telas em alguns segundos, e um toque ou uma página passava do limite por acaso. Em 84 aberturas medidas, a pior espera por vinte quadros caiu de 3,7 para 0,5 segundo. Se uma página ainda demorar, o relatório diz o que ela esperava.

O navegador é o Chrome instalado no computador. Para usar outro, informe `CHROME_PATH`.

## O que depende de arquivos pessoais

A gravação da música é pessoal. Sem ela, a suíte `song` e o teste `song:check` se declaram **ignorados**, com o motivo, e não contam como aprovados.

| Comando | Precisa da gravação |
| --- | --- |
| `npm run e2e:public` | não |
| `npm run e2e:personal` | sim |
| `npm run song:check` | sim, e do arquivo de tempos |

`npm run song:check` confere 20 ocorrências, 146 caracteres, sobreposições, lacunas e a fonética palavra a palavra. Leia o resumo: "1 passed" prova a conferência, "skipped" não prova nada.

Para usar uma gravação guardada em outra pasta:

```powershell
$env:SONG_FILE = "D:\musica\song.mp3"; node scripts/e2e-all.mjs --suites=song
```

## Integração contínua

`.github/workflows/quality.yml` roda a cada push em `main` e em cada pull request:

1. **checks**: instalação pelo lockfile, integridade, auditorias, manifestos de áudio e imagem, tipos, lint, testes, build.
2. **browser**: as suítes `regression`, `offline`, `mobile`, `flows`, `scenes`, `lexeme`, `journey`, `cards`, `tour`, `learn` e `culture`, cada uma em sua máquina.

Não usa credencial, não gera mídia, não chama serviço pago e compila como versão pública, sem a gravação. Os mesmos passos foram ensaiados em uma cópia limpa do projeto, com as quebras de linha do Linux. Roda no GitHub desde a Jornada v4.

## Desempenho

```powershell
node scripts/measure-performance.mjs --dir=dist --label=after --out=reports/performance.json
```

Mede tempo até a página ficar utilizável, pedidos, bytes, memória e deslocamento de layout, sempre em uma tela de celular e em duas condições: sem limite, e com processador 4 vezes mais lento e rede de 1,6 Mbit/s com 150 ms de espera. Compare só medições feitas na mesma máquina e no mesmo dia.

## Quando um teste falha

- "No Chrome found": informe `CHROME_PATH`.
- Conferência do kit falha em outro computador: veja se `.gitattributes` está presente e refaça o checkout.
- `UnicodeDecodeError` ao rodar um script Python de `kit/` direto: use `npm run validate:kit`, que já define a codificação.
- Uma verificação falha só no GitHub: lá a máquina é mais lenta. No Windows, `cmd /c start /b /wait /affinity 3 node scripts/e2e-all.mjs --suites=journey --jobs=3` repete a suíte com dois processadores.
- Uma verificação falha só às vezes: rode a parte sozinha com `--parts`. Se passar sempre, é disputa de tempo na verificação, e ela precisa esperar por um estado da tela, não por um intervalo.

## Fotografar as telas

`node scripts/screens.mjs --out=<pasta>` usa o app como uma pessoa usaria e fotografa 19 telas em 390×844 e 1366×768, inclusive a tela sem conexão, com o servidor desligado. Precisa de um build em `dist/`.
