# Modelo de conteúdo

## De onde vem cada coisa

| Origem | O que traz | Pode ser editada aqui? |
| --- | --- | --- |
| `kit/` | dicionário, radicais, cenas, música, percursos | Não. Os hashes de `kit/manifest.json` são conferidos a cada build |
| `extension/` | cidades, artigos, diálogos, cartões e verbetes acrescentados | Não. Mesma conferência |
| `src/meihuaUX/` | relações entre lugares, palavras e fotos; textos curtos do glossário | Só com novo material aprovado |
| `editorial/packs/` | pacotes editoriais instalados pelo importador | Só pelo importador |
| `src/data/audio-manifest.json` | áudios existentes, voz e estado | Pelo processo de áudio (`tools/TTS.md`) |
| `src/data/media-manifest.json` | fotos, autoria, licença, arquivos | Gerado por `tools/media/build_credits.py` |
| `art/approved.csv` | ilustrações aprovadas | Pela autora do projeto |
| `public/content/` | cópia pública usada pelo app | Não. É gerada |

O arquivo `.gitattributes` impede que o git troque as quebras de linha de `kit/` e `extension/`. Sem isso, a conferência de integridade falha em um computador Linux, como o da Vercel.

## Identificadores

| Forma | O que é | Quantidade |
| --- | --- | --- |
| `C0001` | caractere | 350 |
| `W0001` | palavra (as cidades também são palavras) | 1.027 |
| `E0001` | expressão | 232 |
| `R001` | radical | 214 |
| `scene-hotel` | cena de viagem | 15 |
| `forbidden` | ponto turístico | 24 |
| `v01` a `v14` | verso único da música | 14, em 20 ocorrências cantadas |
| `v05-t02` | palavra dentro de um verso | |
| `north-south` | artigo | 25, em 12 temas |
| `photo-beijing`, `met-robe` | registro de imagem | 18 |

Um identificador publicado nunca muda de significado. Favoritos, progresso e backups dependem disso.

## Verbete

```json
{
  "id": "W0053",
  "topic": "heritage",
  "text": { "pt-BR": "Cidade Proibida", "en": "Forbidden City", "zh-CN": "故宫" },
  "guide": { "pt-BR": "gu gong", "en": "goo goong" },
  "tone": [4, 1]
}
```

- `guide.pt-BR` e `guide.en` são a fonética personalizada. São mostrados como foram escritos, inclusive a acentuação.
- `tone` alimenta o desenho dos contornos. Um número por caractere.
- `internal` (pinyin, chaves de sílaba, sandhi técnico) existe no acervo e é retirado na cópia pública.
- `contextCheck: true` marca os 11 caracteres cuja leitura depende do contexto. Eles não entram em exercícios de leitura ou escuta.

## Itens com restrição

| Marca | Itens | Efeito |
| --- | --- | --- |
| `neverAutoShow` | `E0150` | só abre por endereço direto ou busca exata |
| `personalExample` | `E0012`, `E0197` | idem, e nunca vira cartão ou exercício |
| `core.staffOnly` | `E0225` a `E0232` | falas do atendente: aparecem só dentro do diálogo aberto, nunca na busca, em cartão ou exercício |

## Arquivos públicos

`npm run content` gera `public/content`. Os principais:

| Arquivo | Conteúdo |
| --- | --- |
| `core.json` | versão, navegação, textos da interface, cidades, ilustrações aprovadas |
| `dictionary.json` | caracteres, palavras e expressões |
| `audio-index.json` | quais áudios existem, por verbete e voz |
| `radicals.json`, `graph.json`, `variants.json`, `notes.json` | escrita, componentes, variantes, percursos, notas |
| `scenes.json`, `travel-extension.json`, `dialogue-extension.json` | viagem |
| `journey-extension.json` | pontos turísticos |
| `culture.json`, `culture-extension.json`, `periods.json`, `sources.json` | cultura |
| `media.json`, `media-local.json` | créditos e arquivos das fotos |
| `music.json`, `song-index.json` | música, sem duplicar os tempos do player |
| `tones.json`, `syllables.json`, `phonetics.json` | pronúncia |

Os esquemas estão em `src/content/schemas.ts` (Zod). Um arquivo fora do esquema gera erro localizado, com o caminho do campo.

## Conferir o acervo

```powershell
node scripts/audit-content.mjs
```

Gera inventário por tipo, uma linha por entidade e uma lista de problemas em `reports/content-audit`: identificadores repetidos, referências que não levam a nada, traduções ou fonéticas ausentes, imagens e áudios que faltam, campos que ninguém usa. Sai com erro se houver problema de severidade `error`.

Na última auditoria: 0 erros. As observações que restam estão em [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Fila editorial

```powershell
node scripts/editorial-backlog.mjs
```

Escreve `reports/editorial/linguistic-backlog.csv` com tudo o que depende de uma decisão linguística: leituras a confirmar, palavras da música sem verbete, pares de caracteres a aprovar e textos da interface sem chinês. O script nunca preenche a resposta. Se você mudar a coluna `status`, a sua anotação é mantida na próxima execução.
