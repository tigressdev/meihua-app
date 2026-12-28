# Fichário

O Dicionário como uma caixa de fichas: abas por tema, fichas que abrem no lugar e seis frases separadas em blocos. O pacote `meihua-fichas` trouxe 42 verbetes (31 palavras e 11 frases) sobre nacionalidades e comida das cidades da viagem.

## Onde fica

| Arquivo | O que faz |
| --- | --- |
| `editorial/packs/meihua-fichas.json` | os 42 verbetes, instalados pelo importador, em português, inglês e chinês |
| `src/i18n/fichas-ru.json` | o russo deles, carregado junto com a camada russa |
| `src/content/topics.ts` | quem aparece também em Nacionalidades: 中国, 中国人, 巴西, 巴西人 e "我来自巴西。", que o acervo guarda em Lugares |
| `src/content/phraseParts.ts` | as seis frases em blocos, como vieram no pacote |
| `src/routes/Dictionary.tsx` | as abas (`Folders`), o filtro e a contagem |
| `src/components/InlineLexeme.tsx` | a ficha aberta e os blocos (`Parts`) |
| `src/styles/compact.css` | abas, blocos, linha de ações dos lugares e a letra dos botões |
| `scripts/fichas-audio.json` | o plano das 42 gravações. Só vale com o pacote instalado |

## Regras

- As abas aparecem em Palavras e em Expressões, somente com temas que têm fichas. Caracteres não têm tema, então não têm abas. O filtro de sempre continua no botão ao lado e acompanha a aba.
- O tema continua escolhido ao trocar entre Palavras e Expressões, quando existe nos dois lados. Tudo mora no endereço: `?kind=expression&topic=nationality`.
- Frases pessoais e respostas de atendente (E0012, E0150, E0197 e E0225 a E0232) não aparecem sozinhas em nenhuma lista. São achadas pela busca.
- As respostas de atendente usam a voz Yunxi quando não há gravação na voz principal. Elas podem ser ouvidas, mas nunca são oferecidas para mostrar ou guardar como fala de quem viaja.
- Um bloco nunca é calculado. Frase fora da lista aparece inteira.
- Ficha sem gravação mostra o alto-falante riscado, com o motivo para o leitor de tela. Isso é diferente de áudio que existe e ainda não foi baixado.

## Um lugar aberto

Mostrar, Ouvir, Mapa e Visitei dividem uma linha só. Quando falta espaço, Ouvir e Mapa viram ícones e o nome continua para o leitor de tela. Salvar existe em um lugar só, o marcador do alto. Autor e licença da foto ficam sempre à vista; página de origem e alterações abrem em um toque.

## Instalar as gravações

Só depois de ouvir. A pasta é a que o gerador do pacote cria, com `resultado.json`.

```powershell
node scripts/import-voice.mjs caminho\da\audicao --dry-run
```

```powershell
node scripts/import-voice.mjs caminho\da\audicao
```

```powershell
npm run content
```

Para instalar uma parte, use uma cópia da pasta com o `resultado.json` reduzido aos códigos aprovados.

## Conferir

```powershell
node scripts/e2e-all.mjs --suites=cards
```

No motor do Safari, que mostrou diferenças que o Chrome escondia. As partes `heard` e `offline` ficam de fora: esse motor, no Windows, não toca MP3 nem guarda o app.

```powershell
$env:ENGINE = "webkit"; node scripts/e2e-all.mjs --suites=cards --parts=folders,turning,blocks-pt-BR,blocks-en,blocks-ru,blocks-zh-CN,city,row-pt-BR,row-en,row-ru,row-zh-CN,sizes-pt-BR,sizes-en,sizes-ru,sizes-zh-CN,axe-phone,axe-other
```
