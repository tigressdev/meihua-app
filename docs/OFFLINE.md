# Uso offline

## Antes da viagem, no iPhone

1. Abra o endereço do Meihua no **Safari**, com internet. Precisa ser `https`.
2. Toque em Compartilhar e em **Adicionar à Tela de Início**. Se aparecer a opção de abrir como app web, deixe ligada.
3. Abra o Meihua **pelo ícone**, não pelo Safari. O app instalado tem um espaço próprio: o que foi baixado no Safari não aparece nele.
4. Se você já usava o app no Safari, salve uma cópia lá (Preferências, Cópia de segurança) e abra essa cópia no app instalado.
5. Em **Preferências e downloads**, abra **Disponível offline** e baixe os pacotes. "Tudo disponível" ocupa cerca de 109 MB sem a gravação da música.
6. Toque em **Começar o ensaio**. Ele abre cada arquivo guardado sem usar a rede.
7. Ative o modo avião, feche o app, abra pelo ícone e confira a busca, um áudio, um cartão de viagem e uma foto.
8. Salve uma cópia de segurança fora do aparelho.
9. Em **Minha jornada, Preparar para a China**, siga a lista até o fim. Ela junta os passos acima e confere calendário, hospedagens, mapas e localização.

O calendário e as hospedagens entram por **Minha viagem, Importar plano**, no app instalado. Eles não passam do computador para o iPhone sozinhos: leve o arquivo em um pendrive (exFAT ou FAT32) aberto pelo [app Arquivos](https://support.apple.com/guide/iphone/external-storage-devices-iph95baac91f/ios), ou pelo iCloud Drive, sabendo que aí uma cópia passa pela Apple. Apague a cópia que sobrar no caminho. Depois salve a **cópia privada**, que é separada da cópia de segurança.

Repita o ensaio na véspera. Nenhum navegador promete guardar arquivos para sempre: com pouco espaço, o iPhone pode apagar os pacotes. O passo 7 ainda não foi feito em um iPhone real durante o desenvolvimento.

## O que fica guardado

| Cache | Conteúdo | Quem apaga |
| --- | --- | --- |
| `meihua-app-<versão>` | o app, os textos, a busca, os exercícios e o guia da jornada, os carimbos e os desenhos de Cultura (cerca de 5 MB) | a versão seguinte, depois de instalada por completo |
| `meihua-packs-v1` | arquivos dos pacotes baixados | o botão Remover |
| `meihua-seen-v1` | até 300 áudios e fotos vistos com internet | os mais antigos saem sozinhos |
| `meihua-personal-v1` | a gravação que a pessoa trouxe do aparelho | o botão Apagar a gravação daqui |

Progresso, favoritos, bolso, calendário, hospedagens e pontos de retorno ficam no IndexedDB, nunca nos caches acima. Remover um pacote nunca os apaga.

Os mapas do Amap e da Apple não fazem parte do app e não funcionam só porque o Meihua foi baixado. Baixe os mapas da região dentro do aplicativo de mapas.

## Pacotes

`scripts/pwa-packs.mjs` calcula o que cada pacote precisa a partir do próprio conteúdo (o de uma cidade leva também o som das palavras sugeridas para os lugares dela, em `src/meihuaJourney/places.json`), e `scripts/build-pwa.mjs` grava `dist/pwa/packs.json` com tamanho e hash de cada arquivo. Um arquivo usado por vários pacotes é guardado uma vez. Mudar um artigo muda só os arquivos dele.

O download retoma de onde parou, tenta de novo o que falhou, para quando falta espaço sem perder o que chegou e confere o hash antes de guardar. "Conferir" relê tudo; "Reparar" busca só o que falta ou está danificado.

## Atualizações

A versão nova é baixada inteira ao lado da atual. Só entra quando a pessoa toca em Atualizar. Se o download falha, a versão anterior continua funcionando.

## Regras do service worker (`src/sw`)

- Endereço de página: devolve o app guardado, também em rotas internas.
- Áudio, imagem ou JSON que não existe: continua sendo um erro. Nunca recebe uma página HTML no lugar.
- Pedidos `Range` são respondidos a partir do cache, para o áudio poder pular sem internet.
- "Sem conexão" é decidido por um pedido real ao site (`src/offline/online.ts`), porque o aparelho pode dizer que há rede em um Wi-Fi que não leva a lugar nenhum.

## Testar

```powershell
npm run build
```

```powershell
node scripts/e2e-all.mjs --suites=offline
```

```powershell
node scripts/e2e-all.mjs --suites=journey --parts=offline
```

A segunda baixa duas cidades, desliga o servidor e abre as fichas, os áudios, o plano e o cartão do motorista. A primeira desliga o servidor de verdade e confere recarga, rota interna, reabertura, busca, áudio, salto no áudio, fotos, favoritos, exercícios, retomada de download, atualização, atualização com falha e falta de espaço.

`npm run serve -- --host` mostra o app a um celular na mesma rede, mas por `http` o navegador não instala nem guarda nada: serve só para ver as telas. Para testar offline no iPhone é preciso `https`, com uma publicação de teste ou `node scripts/serve.mjs --host --https=certificado.pem,chave.pem` e um certificado que o iPhone aceite.

## Sobre o armazenamento no iPhone

Fora de um app instalado, o Safari apaga dados de sites sem uso por sete dias. Apps na Tela de Início são exceção a essa regra. Fontes: [limite de sete dias](https://openpwa.net/reference/storage/safari-seven-day-cap/), [PWA no iOS](https://progressivewebapps.com/platforms/ios-safari/), [mudanças do iOS 26](https://synthetixis.com/writing/pwa-ios-2026).
