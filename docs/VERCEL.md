# Publicação na Vercel

Nada foi publicado durante esta etapa do projeto. Este guia descreve o que já está preparado.

## Antes da primeira publicação

1. **Commit de `.gitattributes` junto com `kit/` e `extension/`.** Sem ele, o build falha em Linux: quatro arquivos CSV têm quebras de linha diferentes no git e no Windows, e a conferência de integridade recusa a diferença. A versão que está hoje no GitHub tem esse problema.

```powershell
git add .gitattributes; git add --renormalize kit extension
```

2. Rode a verificação completa ([TESTING.md](TESTING.md)).
3. Leia a seção sobre a gravação da música, abaixo.

## Configuração do projeto

| Campo | Valor |
| --- | --- |
| Framework | Vite |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | padrão (`npm ci`, pelo lockfile) |
| Node.js | `24.x`, definido em `engines` no `package.json` |
| Variáveis de ambiente | nenhuma. `VITE_JOURNEY_GUIDE=off` desliga o guia da jornada, se for preciso |

Projetos novos usam o Node 26 por padrão. O campo `engines` tem prioridade e mantém a versão testada ([documentação](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)).

A chave do Azure usada na geração dos áudios fica só no `.env.local` do computador e não é necessária para publicar. Não a cadastre na Vercel.

Prefira a integração com o GitHub. No plano gratuito, o envio pela linha de comando aceita até 100 MB de arquivos de origem, e só os áudios somam 77 MB ([limites](https://vercel.com/docs/limits)).

## A gravação da música

`public/media/song/song.mp3` é uma gravação comercial, de uso pessoal. O build a trata assim:

| Situação | Resultado |
| --- | --- |
| `npm run build` no computador | a gravação entra em `dist/` |
| build na Vercel (`VERCEL=1`) ou com `MEIHUA_PUBLIC=1` | a gravação sai de `dist/` e a página da música mostra **Sua gravação**, com o botão para escolher o arquivo |
| com `MEIHUA_INCLUDE_SONG=1` | a gravação permanece. Só para um endereço que ninguém mais abre |

Na versão publicada, quem tem o arquivo abre a página da música, toca em **Escolher a gravação** e aponta o MP3 no próprio aparelho. Ele fica guardado ali, não é enviado a lugar nenhum e funciona sem internet. No iPhone, o arquivo precisa estar no app Arquivos.

O repositório no GitHub é público e contém o MP3. Isso é uma escolha da autora do projeto; tirar a gravação da publicação não a tira do repositório.

## Quem consegue abrir

Em projetos novos, as **prévias** pedem login da Vercel e o endereço de **produção** é público ([ambientes](https://vercel.com/docs/deployments/environments)). Uma prévia com login não serve para instalar no iPhone de forma prática. Para a viagem, use o endereço de produção.

O app não tem conta. Progresso, favoritos e bolso ficam no aparelho de cada pessoa.

## Dentro da China continental

A Vercel avisa que endereços `.vercel.app` podem ser bloqueados ou ficar lentos na China continental e que não garante o acesso ([orientação oficial](https://vercel.com/kb/guide/accessing-vercel-hosted-sites-from-mainland-china)). Por isso:

- Instale o app, baixe os pacotes e faça o ensaio **antes de embarcar**. Depois disso ele não precisa do site para nada.
- Não conte com atualizações durante a viagem. Se o site não responder, o app continua na versão instalada e mostra "sem conexão".
- Um domínio próprio costuma sofrer menos bloqueios, mas também não é garantia.

O app não carrega nada de outros endereços: fontes, imagens e áudios vêm do próprio site.

## O que `vercel.json` faz

- Rotas do app, como `/journey/W0001`, devolvem `index.html`.
- `Permissions-Policy: geolocation=(self)` deixa só o próprio app pedir a posição. O Safari do iPhone não aplica esse cabeçalho; ali a proteção é o próprio código, que só pede depois de um toque.
- Um arquivo que não existe em `content`, `assets`, `art`, `audio`, `media`, `culture`, `icons`, `licenses` ou `pwa` devolve **404**, nunca uma página HTML.
- `sw.js` nunca fica em cache do navegador, para que as atualizações cheguem.
- Arquivos com hash no nome ficam em cache por um ano; áudios e imagens, por um dia, com renovação em segundo plano.

`npm run serve` aplica as mesmas regras no computador.

## Conferir depois de publicar

- [ ] A página inicial abre no Dicionário.
- [ ] `/journey/W0001` abre direto e continua abrindo depois de recarregar.
- [ ] `/journey/W0003?poi=W0003-poi-01` abre com a ficha do lugar.
- [ ] Em Minha viagem não há calendário nenhum antes de importar um.
- [ ] `/audio/nao-existe.mp3` responde 404.
- [ ] `/media/song/song.mp3` responde 404.
- [ ] Um áudio toca e uma foto de Cultura aparece com crédito.
- [ ] Em Disponível offline, o pacote Essencial aparece como guardado.
- [ ] O roteiro para o iPhone, em [MOBILE_QA.md](MOBILE_QA.md).

## Atualizar durante a viagem

Uma publicação nova não interrompe quem está usando o app: a versão nova é baixada ao lado e entra quando a pessoa toca em **Atualizar**. Evite publicar em dias de deslocamento. Se algo sair errado, o painel da Vercel volta à publicação de produção imediatamente anterior ([Instant Rollback](https://vercel.com/docs/instant-rollback)). No plano gratuito, só a uma versão atrás. Para tirar apenas o guia da jornada, publique com `VITE_JOURNEY_GUIDE=off` em vez de voltar a um build antigo: o antigo não abre o banco novo ([JOURNEY.md](JOURNEY.md#desligar)).
