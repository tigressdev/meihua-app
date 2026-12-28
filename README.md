# Meihua 梅花

Aprendizagem contextual de mandarim para quem lê português brasileiro ou inglês. O ponto de partida é uma viagem pela China continental: palavras, placas, cenas de hotel, restaurante e transporte, onze cidades, artigos de cultura e a música 一剪梅, tudo ligado entre si.

O app é um site estático. Depois de instalado e baixado, funciona sem internet: dicionário, busca, áudios, fotos, cartões para mostrar ao atendente, favoritos, exercícios e revisão. Não há conta, servidor próprio, telemetria nem inteligência artificial em uso.

## Rodar no computador

Precisa de [Node.js](https://nodejs.org) 24 e, para os validadores, de Python 3.11 ou mais novo.

```powershell
npm ci
```

```powershell
npm run dev
```

O endereço aparece no terminal (normalmente `http://localhost:5173`). Em desenvolvimento não há service worker, portanto não há modo offline.

Para ver o app como ele será publicado, com instalação e modo offline:

```powershell
npm run build
```

```powershell
npm run serve
```

Abra `http://localhost:4173`.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Confere os pacotes de conteúdo, gera `public/content` e abre o modo de desenvolvimento |
| `npm run build` | Conteúdo, tipos, compilação, pacotes offline e service worker, em `dist/` |
| `npm run serve` | Serve `dist/` como a Vercel serve, com as regras de `vercel.json`. Com `-- --host`, aparece também para o celular na mesma rede |
| `npm test` | Testes unitários e de componentes |
| `npm run e2e` | Todas as verificações no navegador (`dist/` precisa estar pronto) |
| `npm run e2e:public` | As mesmas, menos as que dependem da gravação pessoal da música |
| `npm run typecheck`, `npm run lint` | Tipos e regras de código |
| `npm run validate:kit`, `npm run validate:extension` | Integridade dos pacotes linguísticos entregues |
| `npm run validate:guide` | O guia da jornada e tudo o que ele cita |
| `npm run validate:media` | Fotos, créditos e arquivos de imagem (precisa de Pillow) |
| `npm run song:check` | Letra, tempos e camadas da música |
| `npm run import:editorial -- <pacote.json> --dry-run` | Confere um pacote editorial sem instalar |

## Como o projeto está organizado

```text
kit/, extension/     Acervo linguístico entregue. Fechado por checksum: nunca se edita aqui
editorial/           Pacotes editoriais instalados e modelos para escrever novos
public/              Áudios, ilustrações, fotos, ícones e sincronização da música
src/content          Leitura do acervo por domínio
src/knowledge        Relações entre palavras, lugares, cenas, artigos e música
src/learning         Exercícios, evidências e revisão espaçada (sem React)
src/practice         Telas de prática
src/journeyGuide     Guia dos 61 lugares, plano da viagem, hospedagens e ponto de retorno
src/offline, src/sw  Downloads, estado da conexão e service worker
src/persistence      Progresso, favoritos e preferências no aparelho, com backup
src/routes           Uma página por arquivo
scripts/, tools/     Geração de conteúdo, auditorias, testes no navegador e ferramentas de mídia
```

## Regras do conteúdo

- O acervo não é corrigido, completado nem traduzido pelo código. O que falta vai para a fila editorial (`node scripts/editorial-backlog.mjs`).
- A leitura mostrada é a fonética personalizada para brasileiros. O pinyin interno não chega aos arquivos públicos nem à tela. A única exceção é a página da música, aprovada pela autora do projeto.
- Os áudios são arquivos locais já gerados. O app nunca chama um serviço de voz.
- Compartilhar um caractere é uma observação de escrita, nunca uma afirmação de origem.

## Guias

| Guia | Para quê |
| --- | --- |
| [Arquitetura](docs/ARCHITECTURE.md) | Como as partes se encaixam e por quê |
| [Modelo de conteúdo](docs/CONTENT_MODEL.md) | Arquivos, identificadores e regras do acervo |
| [Grafo de conhecimento](docs/KNOWLEDGE_GRAPH.md) | Tipos de relação, origem e regras |
| [Motor de aprendizagem](docs/LEARNING_ENGINE.md) | Exercícios, evidências e calendário de revisão |
| [Fichário](docs/CARDS.md) | Abas do Dicionário, frases em blocos, linha de ações e gravações novas |
| [Ícones, carimbos e palavras de cada lugar](docs/IDENTITY.md) | A identidade visual da versão 7 e a ida e volta entre a jornada e o Dicionário |
| [Guia da jornada](docs/JOURNEY.md) | Lugares, arquivo da viagem, posição, mapas e como desligar |
| [Uso offline](docs/OFFLINE.md) | Instalar no iPhone, baixar pacotes e preparar a viagem |
| [Imagens, áudios e fontes](docs/MEDIA_PIPELINE.md) | Trazer e conferir mídia |
| [Testes em celular](docs/MOBILE_QA.md) | O que foi conferido e o roteiro para o aparelho real |
| [Publicação na Vercel](docs/VERCEL.md) | Configuração, gravação pessoal e conferência depois de publicar |
| [Importar conteúdo](docs/EDITORIAL_IMPORT.md) | Escrever e instalar pacotes editoriais |
| [Testes](docs/TESTING.md) | Suítes, comandos e integração contínua |
| [Limitações conhecidas](docs/KNOWN_LIMITATIONS.md) | O que ainda não foi provado ou falta decidir |

## Licenças de terceiros

As fotografias e obras de museu mantêm autor, licença e página de origem, visíveis no app e em `src/data/media-manifest.json`. As fontes são SIL Open Font License 1.1 (textos em `public/licenses`). Os traços de escrita, hoje desligados, vêm de Make Me a Hanzi, com a Arphic Public License. A gravação da música é comercial, serve apenas ao uso pessoal da autora do projeto e fica fora de qualquer publicação (veja [Publicação na Vercel](docs/VERCEL.md)).
