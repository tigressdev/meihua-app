# Leituras de Cultura

Três temas de Cultura têm leituras que abrem na própria página, uma por linha, como as palavras. Elas vêm com o app e funcionam sem internet desde a primeira abertura.

| Página | Leituras |
| --- | --- |
| `/culture/poetry` | quatro poemas, verso a verso: 梅花, 静夜思, 登鹳雀楼, 春望 |
| `/culture/food` | doze cozinhas e pratos |
| `/culture/history` e `/culture/history/north-south` | sete passagens do percurso imperial |

## Onde fica

| Parte | Onde |
| --- | --- |
| Textos nos quatro idiomas, com a fonte de cada um | `src/routes/album/atlas.json` |
| Tela e texto da busca | `src/routes/album/Atlas.tsx` |
| Títulos e rótulos | chaves `atlas…` em `src/i18n/newStrings.ts` |
| Estilo | `src/styles/atlas.css` |

Cada leitura tem `topic`, `zh`, `author`, `title`, `body`, `lines` (o verso e a leitura dele), `symbols` e `sources`.

## Regras

- O verso fica como o poeta escreveu. A linha de baixo é uma versão de leitura, não uma tradução palavra por palavra. Em chinês, é uma paráfrase moderna. Nenhuma das duas é gerada de novo.
- As leituras não criam verbetes nem áudio.
- Toda leitura mostra a sua fonte. Dois endereços ficam em `http` porque o certificado do site não vale para o nome dele, e o navegador mostraria um aviso: `njtb.gov.cn` e `english.scio.gov.cn`.
- Elas vêm depois da abertura do tema. No artigo de história, que abre direto, a foto continua logo abaixo do título.
- A busca do índice de Cultura lê tudo, em qualquer idioma.
- O verso usa a LXGW WenKai. Texto novo em chinês pede refazer o recorte das fontes: `node scripts/font-coverage.mjs --write` e `tools/fonts/subset_fonts.py`.

## Testes

`src/routes/album/atlas.test.tsx` confere os quatro idiomas, os versos e a busca. A suíte `culture` (`scripts/e2e-culture.mjs`) abre as três páginas em doze telas e quatro idiomas, dobradas e abertas, por toque, por teclado, com Axe e em modo avião.
