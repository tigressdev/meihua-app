# Guia da jornada

A Jornada tem 61 lugares em onze cidades, um calendário pessoal, hospedagens, um ponto de retorno marcado à mão e uma lista de preparação. Tudo funciona sem internet depois de baixado. Este guia diz onde cada parte fica, quais regras ela segue e como desligá-la.

## Onde fica

| Parte | Onde |
| --- | --- |
| Lugares, moods e fontes | `src/journeyGuide/data/guide.json`, cópia idêntica do kit da jornada |
| Paisagem de 28 lugares | `src/journeyGuide/data/scenic.json`, `sceneOf` e `gatesOf` em `photos.ts` |
| Textos em inglês e russo | `src/journeyGuide/data/places.i18n.json`, `words.ts`. O `guide.json` continua em português e intocado |
| Voz dos nomes | palavra do dicionário idêntica ao nome, ou o clipe `poi:<id>` (`placesPlan` em `scripts/lib/voice.mjs`, `tools/places_voice.py`) |
| Foto de cada lugar | `src/journeyGuide/data/photos.json`, `photos.ts`, `ui/PortalThumb.tsx` (pórtico), `ui/PlaceFigure.tsx` (foto grande com crédito) |
| Regras, sem tela e sem armazenamento | `src/journeyGuide/core`: guia, plano, horário da China, posição, mapas, arquivo privado |
| O que fica no aparelho | `src/journeyGuide/store/journal.ts`, em três tabelas do IndexedDB |
| Telas | `src/journeyGuide/ui`, `src/routes/City.tsx`, `src/routes/Trip.tsx` |
| Textos | `src/journeyGuide/strings.ts`, que chega junto com as páginas e não com a abertura do app |
| Estilo | `src/styles/journey.css`, só com classes `jg-`, e `src/journeyGuide/ui/portal.css`, com `mh-` |

| Endereço | Página |
| --- | --- |
| `/journey` | roteiro, próxima parada, entrada para o plano |
| `/journey/W0003` | cidade, com `?poi=W0003-poi-01` para uma ficha aberta |
| `/journey/plan` | calendário, hospedagens, cópia privada |
| `/journey/prepare` | preparar para a China |

O endereço nunca leva data, hotel ou posição.

## Regras que o código garante

| Regra | Onde |
| --- | --- |
| Todo lugar, palavra, foto e mood citado existe | `npm run validate:guide`, que roda antes de cada build |
| O pórtico recebe foto do próprio lugar ou uma paisagem escolhida em `scenic.json`. Toda foto da região diz o que não mostra | `photos.json`, `validate:guide` |
| Uma paisagem que não abre dá lugar à foto do lugar. Sem as duas, volta o ícone, e ninguém é creditado por uma imagem que não aparece | `PortalThumb.tsx`, `PlaceFigure.tsx`, `Place.tsx` |
| Um botão Ouvir só aparece quando o nome exato foi gravado (6 dos 61) | `names.ts`, `Place.tsx` |
| Hospedagem só vira base depois de confirmada, com nome e endereço em chinês | `isBase`, em `core/trip.ts` |
| Um opcional nunca vira compromisso sozinho | `core/trip.ts` |
| O dia é o da China, mesmo com o celular em outro fuso | `core/chinaTime.ts` |
| "Visitei" não carimba a cidade nem muda a ordem do roteiro | `store/journal.ts` |
| A posição é lida uma vez, só depois de um toque | `core/geo.ts` |
| Distância só até um ponto marcado à mão ou conferido, em linha reta e com a margem | `core/geo.ts` |
| Leitura com mais de 60 segundos ou mais de 80 metros de erro não é usada | `core/geo.ts` |
| Um mapa recebe só o nome e a cidade, e só pelo toque no link | `core/maps.ts` |
| O backup geral não leva calendário, hospedagens, visitas nem pontos | `src/persistence/backup.ts` |

As coordenadas do aparelho são WGS‑84. Os mapas chineses usam GCJ‑02. O app não converte de um para o outro: mede apenas entre duas leituras do próprio aparelho.

## O arquivo da viagem

Um calendário pronto entra por **Minha viagem, Importar plano**. O arquivo é lido no aparelho, conferido campo a campo, mostrado em uma prévia e só então gravado, tudo de uma vez. Um valor errado recusa o arquivo inteiro. O que não está na lista abaixo é ignorado.

```json
{
  "schema": "meihua.trip/1",
  "timeZone": "Asia/Shanghai",
  "days": [{ "date": "2031-05-02", "ids": ["W0004-poi-03"], "note": "opcional" }],
  "stays": [
    {
      "cityId": "W0004",
      "start": "2031-05-02",
      "end": "2031-05-05",
      "title": "Hotel Exemplo",
      "zh": "示例酒店",
      "address": "示例路1号",
      "status": "review"
    }
  ]
}
```

- Até 300 kB, 366 dias e 150 hospedagens. Datas em ordem e sem repetição.
- `end` é o dia da saída.
- `status`: `review` (falta conferir com a reserva), `tentative` (ainda pode mudar) ou `confirmed`.
- `address` pode ser `null`. Não há campo para código de reserva, documento, telefone ou senha.

**Salvar cópia privada** gera `private-meihua-AAAA-MM-DD.json`, com calendário, hospedagens, visitas e pontos. Ele tem endereços: não o envie por e-mail nem o coloque no repositório. O `.gitignore` recusa `private*.json`.

## O que fica guardado

| Tabela | Conteúdo |
| --- | --- |
| `journeyPlans` | um plano: dias, notas e hospedagens |
| `journeyVisits` | lugares marcados como visitados |
| `journeyPins` | no máximo um ponto por base |

**Apagar a viagem** esvazia as três. Favoritos e carimbos ficam. A lista de preparação guarda só marcas de "feito" neste aparelho.

O banco passou da versão 1 para a 2 com a adição dessas tabelas. Nada do que existia mudou.

## Desligar

```powershell
$env:VITE_JOURNEY_GUIDE = "off"; npm run build
```

O app volta às páginas anteriores de roteiro e cidade. O que está no aparelho continua lá e reaparece quando um build sem a variável for publicado.

Prefira este caminho a publicar de novo um build antigo. Um build de antes da Jornada pede o banco na versão 1, não consegue abrir a 2 e funciona sem guardar nada até a versão nova voltar.

## Android

`src/journeyGuide/core` não usa React, tela nem armazenamento, e pode servir a outro app. No Android, a Jornada já mostra só o Amap entre os links de mapa e exporta o ponto em GPX, que o Organic Maps e outros mapas abrem. Nada depende dos serviços do Google.

## Conferir

```powershell
npm run validate:guide
```

```powershell
node scripts/e2e-all.mjs --suites=journey
```

A suíte usa uma viagem inventada, em 2031 (`src/journeyGuide/test/trip.json`). Nunca coloque uma viagem real ali.
