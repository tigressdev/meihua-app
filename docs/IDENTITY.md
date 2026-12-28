# Ícones, carimbos e palavras de cada lugar

A identidade visual da versão 7: um conjunto próprio de ícones, os carimbos ilustrados das onze cidades e a ligação entre cada lugar da jornada e o Dicionário. As três pranchas do pacote `meihua-v7` são a referência; o texto e as fotos desenhados nelas não entram no app.

## Onde fica

| Arquivo | O que faz |
| --- | --- |
| `art/icons/*.svg` | os 24 desenhos entregues, como vieram |
| `src/components/Icon.tsx` | os mesmos traços dentro do app (`INK`) e, no mesmo traço, o que o conjunto não tem (`MORE`) |
| `art/stamps/*.png` | os 12 carimbos entregues, como vieram |
| `tools/media/ink_stamps.py` | grava `public/meihua/stamps/*.webp`, ponto a ponto iguais aos PNG |
| `src/meihuaJourney/stamps.json`, `passport.ts`, `InkStamp.tsx` | que carimbo é de que cidade, a conta das onze e o desenho na tela |
| `src/meihuaJourney/places.json`, `words.ts` | as palavras dos 61 lugares |
| `src/meihuaJourney/PlaceFile.tsx` | o Fichário aberto em um lugar |
| `src/meihuaJourney/visit.ts` | como estava a ficha do lugar quando as palavras foram abertas |
| `src/meihuaJourney/waves.json`, `tools/media/voice_waves.mjs` | o desenho do som de cada nome gravado |
| `src/styles/boards.css` | tudo o que as pranchas mudam. É a última folha, por cima das outras |

## Regras

**Ícones**

- São sempre decorativos e tomam a cor do texto em volta. Quem tem nome é o botão ou o link.
- `gate` é o portão de embarque; `portal` é o pórtico da atração. O guia de lugares, que é protegido, usa os nomes dele, e `moodIcon.ts` faz a troca.
- Um desenho novo entra em `INK` só com o SVG em `art/icons`; `icons.test.ts` compara os dois.

**Carimbos**

- A cidade é achada pelo código, nunca pela posição: `W0003` é Xangai, que é a última parada.
- A data e o estado são texto ao lado, fora do desenho.
- O carimbo especial 梅花 sai da conta das onze cidades. Não é uma parada, não entra na contagem e não é guardado: some ao desfazer qualquer um e volta sozinho ao restaurar uma cópia.
- A batida só acontece quando alguém carimba. Abrir a página ou restaurar uma cópia não anima nada.
- Se o arquivo não puder ser lido, volta o carimbo antigo, escrito.

**Palavras de um lugar**

- O endereço é `/dictionary?fromPoi=W0002-poi-05`. O código só vale se o guia tiver aquele lugar; qualquer outra coisa abre o Dicionário comum.
- A lista começa com tudo, inclusive caracteres e frases, na ordem do pacote. Tipo, tema e busca só estreitam essa lista. "Ver todo o dicionário" tira o lugar e mantém a pergunta.
- São sugestões de vocabulário. Não dizem nada sobre horário, preço ou permissão.
- O nome toca a gravação dele. Nome sem gravação diz isso, sem botão.
- O pacote da cidade leva o som de todas as palavras dos lugares dela: com só a cidade baixada, a página inteira toca sem internet. `src/offline/offline.test.ts` confere os 61.
- **Voltar** usa o histórico do navegador só quando o passo anterior é a ficha daquele mesmo lugar. Senão, abre a ficha no lugar desta página, sem formar um círculo. Filtro, dia, altura e foco ficam na sessão do navegador, lidos uma vez, e nunca são um endereço.

## Quando algo mudar

Aprovou nomes novos? O desenho do som sai do MP3, lido pelo Chrome deste computador:

```powershell
node tools/media/voice_waves.mjs
```

Trocou o desenho de um carimbo em `art/stamps`?

```powershell
python tools/media/ink_stamps.py
```

Texto novo em chinês pode pedir caracteres que as fontes recortadas não têm. O teste avisa, e estas linhas refazem o recorte (a segunda precisa de `fonttools` e `brotli`):

```powershell
node scripts/font-coverage.mjs --write
```

```powershell
python tools/fonts/subset_fonts.py
```

## Conferir

```powershell
node scripts/e2e-all.mjs --suites=learn
```
