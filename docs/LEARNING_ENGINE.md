# Motor de aprendizagem

`src/learning` decide o que perguntar, corrige, registra e agenda. Não depende de React, de rede nem de modelo de linguagem: as mesmas respostas, na mesma ordem, dão sempre o mesmo resultado.

## Exposição e evidência

| Acontecimento | Registro | Efeito no domínio |
| --- | --- | --- |
| Abrir uma ficha, ouvir um áudio | exposição | nenhum: o item passa de `UNSEEN` a `EXPOSED` |
| Visitar uma cidade, carimbar o passaporte | nem evento de aprendizagem é | nenhum |
| Responder a um exercício | evidência, sobre uma habilidade de um verbete | muda o estado daquela habilidade |

Uma evidência guarda verbete, habilidade, tipo de exercício, hora (UTC), se acertou, a tentativa, uso de dica, se a resposta foi revelada e de onde a pessoa veio. O tempo de resposta também é guardado, mas o cálculo o ignora.

**Acerto independente** é acertar na primeira tentativa, sem dica e sem ter visto a resposta. Só ele avança o calendário.

## Habilidades e estados

Cada verbete tem um estado por habilidade: `visualRecognition`, `meaningRecognition`, `listeningRecognition`, `toneRecognition`, `characterComposition`, `contextualUsage`, `readingRecognition`. Não existe habilidade de fala, porque o app não ouve a pessoa.

| Estado | Quando |
| --- | --- |
| `UNSEEN` | nunca apareceu |
| `EXPOSED` | aberto ou ouvido, sem resposta |
| `LEARNING` | respondido, mas sem acerto independente desde o último erro |
| `REINFORCING` | há acertos independentes; a próxima revisão ainda não chegou |
| `REVIEW_DUE` | chegou a hora de rever |
| `STABLE` | quatro ou mais acertos independentes, cada um no seu tempo |

## Calendário de revisão

Está em um único objeto, `SCHEDULE`, em `src/learning/scheduler.ts`:

| Parâmetro | Valor | Efeito |
| --- | --- | --- |
| `intervalsDays` | 1, 3, 7, 14, 30, 60 | dias até a próxima revisão depois do 1º, 2º, 3º… acerto independente; o último se repete |
| `helpedDays` | 1 | acerto com ajuda: volta amanhã, sem subir de degrau |
| `minGapHours` | 8 | duas respostas mais próximas que isso contam como um só momento de estudo |
| `retryAfterItems` | 3 | depois de um erro, a pergunta volta três itens adiante |
| `stableStreak` | 4 | acertos independentes para o item ser considerado estável |

Outras regras:

- Um erro zera a sequência, e o item fica pronto para rever na hora.
- Praticar antes do prazo é permitido e fica registrado, mas não adianta o calendário.
- O que vence hoje fica disponível desde a manhã. "Hoje" é o dia no fuso em que o aparelho está; as horas são guardadas em UTC, portanto viajar não altera nada.
- Nada é bloqueado. Toda ficha oferece "Praticar", vencida ou não.

São valores iniciais, escolhidos para serem fáceis de explicar. Não são um modelo calibrado da memória. Para ajustar, mude `SCHEDULE`: os estados podem ser recalculados a partir dos eventos com `rebuild`.

## Exercícios

Todos são montados com o acervo no momento de mostrar. Números da última execução de `node scripts/learning-report.mjs`, em 1.609 verbetes:

| Tipo | Pede | Verbetes |
| --- | --- | --- |
| `recognition` | ver o chinês, escolher o sentido | 1.598 |
| `reverse` | ler o sentido, escolher o chinês | 1.598 |
| `listening` | ouvir o áudio local, escolher a palavra | 1.577 |
| `reading` | ver o chinês, escolher a fonética personalizada | 1.365 |
| `assembly` | montar a palavra com os seus caracteres, inclusive repetidos | 1.227 |
| `tones` | ligar o caractere ao desenho dos tons | 1.090 |
| `radical` | escolher o radical registrado | 283 |
| `signs` | ligar uma situação de viagem à frase ou placa | 180 (220 perguntas) |
| `commonCharacter` | achar o único caractere que três palavras têm em comum | 170 |
| `song` | palavras do acervo cantadas na música, com volta ao trecho | 37 (66 perguntas) |

Os 11 verbetes sem exercício são os que têm restrição. Quando um exercício não é possível, há um motivo registrado (`no-clip`, `reading-in-context`, `few-alternatives`, `tone-in-context`…). `eligibility()` monta a pergunta de verdade para responder, então relatório, planejador e tela nunca discordam.

### Alternativas

Uma pergunta tem uma resposta certa e de duas a três erradas. Uma alternativa é descartada quando:

- a tradução é igual ou próxima demais em português ou em inglês (`tooClose`);
- soa igual na fonética personalizada, nos exercícios de ouvir e de ler;
- é a mesma palavra em outra forma gráfica;
- está entre os itens com restrição;
- contém a resposta, ou o enunciado a entrega.

Entre as que sobram, têm preferência as que ensinam algo: um caractere em comum (入口 e 人口), o mesmo tema, um tamanho parecido. Se faltarem alternativas confiáveis, há menos opções; com menos de duas, o exercício não existe. A posição da resposta varia com a semente da sessão.

O exercício de tons é visual. Entram só caracteres e palavras cuja leitura não muda com o contexto. Nenhum campo de pinyin chega a uma pergunta, e um teste percorre todas para garantir isso.

## Sessões

| Modo | De onde vêm os itens |
| --- | --- |
| Revisão de hoje | vencidos, erros recentes e alguns itens novos |
| Cinco minutos | o mesmo, com tempo em vez de quantidade |
| Esta palavra, este radical, este destino, esta cena, este artigo | o que o acervo liga ao assunto |
| Favoritos, palavras da música, erros recentes | listas da própria pessoa ou da música |

Sessões têm 5, 10 ou 20 itens. O planejador põe os vencidos antes, depois os erros recentes, depois itens novos, e evita o mesmo verbete ou o mesmo tipo em seguida. A sessão é gravada a cada resposta: fechar o app no meio não perde nada, e a tela Praticar oferece continuar. Ela pode ser encerrada a qualquer momento.

O resumo final diz quantos itens foram praticados, quantos acertos foram independentes, o que rever, palavras descobertas e quando é a próxima revisão. Não há pontos, sequência diária nem comparação.

## Onde fica guardado

`learningEvents` (cada resposta e exposição), `learningState` (estado atual por habilidade) e `sessions`, no IndexedDB do aparelho. O backup leva tudo. Apagar áudios ou fotos baixados não toca no progresso.

## Conferir

```powershell
npx vitest run src/learning src/practice
```

```powershell
node scripts/learning-report.mjs
```
