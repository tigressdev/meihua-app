# Leituras de Cultura

Cultura tem leituras que abrem na própria página, uma por linha, como as palavras. Elas vêm com o app e funcionam sem internet desde a primeira abertura.

| Página | Leituras |
| --- | --- |
| `/culture` | o álbum **Símbolos**, um cartão fechado acima dos temas, com nove símbolos: 红绳, 梅花, 莲花, 牡丹, 菊花, 兰花, 竹, 鹤, 松柏 |
| `/culture/poetry` | quatro poemas, verso a verso: 梅花, 静夜思, 登鹳雀楼, 春望 |
| `/culture/food` | doze cozinhas e pratos |
| `/culture/history` e `/culture/history/north-south` | sete passagens do percurso imperial |

## Onde fica

| Parte | Onde |
| --- | --- |
| Textos nos quatro idiomas, com a fonte de cada um | `src/routes/album/atlas.json` |
| Tela, álbum e texto da busca | `src/routes/album/Atlas.tsx` |
| Desenhos | `src/routes/album/ink/`, pelo nome em `art` de cada leitura (`art.ts`) |
| Títulos e rótulos | chaves `atlas…` em `src/i18n/newStrings.ts` |
| Estilo | `src/styles/atlas.css` |

Cada leitura tem `topic`, `zh`, `author`, `title`, `body`, `lines` (o verso e a leitura dele), `symbols` e `sources`. As que têm desenho têm também `art`. Nos símbolos, `author` é a leitura em pinyin.

## Regras

- O verso fica como o poeta escreveu. A linha de baixo é uma versão de leitura, não uma tradução palavra por palavra. Em chinês, é uma paráfrase moderna. Nenhuma das duas é gerada de novo.
- As leituras não criam verbetes nem áudio.
- Toda leitura mostra a sua fonte. Dois endereços ficam em `http` porque o certificado do site não vale para o nome dele, e o navegador mostraria um aviso: `njtb.gov.cn` e `english.scio.gov.cn`.
- Nos símbolos, o texto de cima conta o que diz o conto, o poema ou a pintura. A pergunta para quem lê agora fica à parte, em **Para pensar hoje**. As duas coisas não se misturam: a mais clara é a do fio vermelho, um conto da época Tang.
- Elas vêm depois da abertura do tema. No artigo de história, que abre direto, a foto continua logo abaixo do título.
- A busca do índice de Cultura lê tudo, em qualquer idioma. Quando ela acha um símbolo, o álbum se abre só com os que achou.
- Quem sai da página e volta encontra abertas as mesmas leituras, na mesma altura.
- O verso usa a LXGW WenKai. Texto novo em chinês pede refazer o recorte das fontes: `node scripts/font-coverage.mjs --write` e `tools/fonts/subset_fonts.py`.

## Os desenhos

São 25 interpretações originais, geradas por IA para o Meihua, sem pretensão documental: um para cada símbolo, poema e prato. O nome ao lado diz o que é, então o desenho não tem texto alternativo, e a linha da fonte diz **Ilustração Meihua**. As sete passagens da história não têm desenho.

- Cada desenho é um arquivo do app, guardado com ele (`scripts/build-pwa.mjs`). Dentro do código (`?inline`) eles também funcionariam, mas a parte de Cultura passaria de 0,07 para 1,36 MB, e tudo teria de chegar antes da primeira linha.
- Só são pedidos os que aparecem na tela. O álbum fechado pede um.
- O papel em volta continua a cor do papel do desenho (`.mh-ink`): `#f7f6f2` nos símbolos, `#f5f2ec` nos poemas e `#f8f4f0` nos pratos.
- 佛跳墙 e 菊花 vieram com um pedaço do desenho vizinho na borda direita. O arquivo está como veio; `TRIM`, em `art.ts`, esconde essa beira. Se forem recortados de novo, a linha deles sai dali.

## Testes

`src/routes/album/atlas.test.tsx` confere os quatro idiomas, os versos, os desenhos e a busca. A suíte `culture` (`scripts/e2e-culture.mjs`) abre as quatro páginas em doze telas e quatro idiomas, dobradas e abertas, por toque, por teclado, com Axe, na ida e na volta e em modo avião.
