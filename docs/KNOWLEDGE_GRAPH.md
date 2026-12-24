# Grafo de conhecimento

`src/knowledge` responde a perguntas do tipo "onde mais aparece esta palavra?" e "como se vai de 北 a 南?". É um índice calculado a partir do conteúdo que já existe, não uma segunda base. Nada nele acrescenta um fato: cada relação diz de que arquivo veio ou que regra a produziu.

## Nós

| Tipo | Quantidade | Tipo | Quantidade |
| --- | --- | --- | --- |
| palavra (`word`) | 1.016 | tema de cultura (`cultureTopic`) | 12 |
| cidade (`city`) | 11 | artigo (`cultureArticle`) | 25 |
| caractere estudado (`character`) | 350 | foto ou obra (`media`) | 18 |
| caractere sem lição (`glyph`) | 626 | música, verso (`song`, `songLine`) | 1 e 14 |
| expressão (`expression`) | 221 | áudio (`audio`) | 1.589 |
| radical (`radical`) | 214 | sílaba, tom (`syllable`, `tone`) | 325 e 5 |
| componente (`component`) | 12 | cena, diálogo (`scene`, `dialogue`) | 15 e 4 |
| variante (`variant`) | 6 | ponto turístico (`landmark`) | 24 |

Tipos aceitos pelo esquema e ainda sem dados: `historicalPeriod` (chega com um pacote editorial), `festival`, `artwork`, `learningItem`.

Os 11 itens com restrição (exemplos pessoais, alergia e falas de atendente) não são nós visíveis: nenhuma relação os sugere.

## Relações

Cada relação tem a mesma forma:

```json
{
  "id": "W0053|locatedIn|W0001",
  "source": "W0053",
  "target": "W0001",
  "type": "locatedIn",
  "origin": "source",
  "sourceReference": "relations.json#inCity",
  "status": "approved"
}
```

| `origin` | Significado | `status` |
| --- | --- | --- |
| `source` | escrita em um arquivo do acervo | `approved` |
| `editorial` | um percurso ou uma nota aprovada liga os dois | `approved` |
| `derived` | segue de uma regra determinística; `ruleId` diz qual | `derived` |
| qualquer | palpite que espera uma decisão | `pending`: nunca é mostrado nem usado em exercício |

### Regras de derivação

| Regra | O que afirma |
| --- | --- |
| `text-contains-character` | a forma escrita contém o caractere. Não diz nada sobre origem ou sentido |
| `radical-lists-form` | `radicals.json` dá esta forma como o próprio radical ou uma de suas formas |
| `same-glyph` | componente, radical e caractere estudado têm o mesmo desenho |
| `clip-is-playable` | há um áudio aprovado para o verbete |
| `tone-list` | o campo de tons do verbete, um por caractere |
| `note-names-entry` | uma nota de estudo aprovada escreve o verbete por extenso |
| `verse-of-song` | o verso pertence à única música do acervo |

### O que não é derivado

- Nenhuma relação nasce de um pedaço de texto parecido. "A expressão contém a palavra" só existe quando o acervo a registra. Um separador automático encontrou outras 236 prováveis: elas esperam decisão em `pending-relations.csv` e não aparecem no app.
- Compartilhar um caractere ou um radical é respondido por consulta, com um índice invertido, e não guardado par a par. São `sharesCharacter` e `sharesRadical`. A tela apresenta isso como observação de escrita.
- Um componente visível que não é um dos 214 radicais (每) aparece como parte, nunca como radical.

## Consultas

Uma instância por conteúdo: `const k = knowledgeOf(content)`.

| Consulta | Devolve |
| --- | --- |
| `getNode(id)` | o nó, com nome e endereço no app |
| `getRelations(id, tipo?)`, `getIncomingRelations(id, tipo?)` | relações que saem e que chegam |
| `getRelatedWords(caractere)` | palavras escritas com ele, as mais úteis primeiro |
| `getWordsByRadical(radical)` | caracteres estudados do radical e suas palavras |
| `getOccurrences(verbete)` | música, cidades, cenas, artigos, percursos |
| `getSongOccurrences(verbete)` | versos em que é cantado, inclusive dentro de outra palavra |
| `getRelatedCities`, `getRelatedScenes`, `getRelatedArticles` | lugares, cenas e textos |
| `getLearningConnections(verbete, n)` | o que vale conhecer em seguida, com o motivo de cada sugestão |
| `findContextPath(a, b)` | caminho mais curto por relações aprovadas, em até 6 passos |

As sugestões seguem esta ordem: associações de notas aprovadas, percursos e placas, expressões registradas, caracteres da palavra, palavras com o mesmo caractere, palavras do mesmo verso, caracteres do mesmo radical.

As famílias de relações são montadas quando uma consulta precisa delas. O índice inteiro (4.499 nós, 10.387 relações) leva cerca de 150 ms em Node; o celular nunca monta tudo de uma vez para abrir uma ficha.

## Na tela

- **Consulta rápida**: ao tocar em uma palavra, só o som e a tradução aparecem, no lugar. As relações ficam na página completa da palavra.
- **Conexões** (`/routes`): percursos aprovados e a vizinhança imediata de um item, como lista navegável por teclado. Não há um desenho com centenas de pontos.

## Percursos pedidos

| Percurso | Resultado |
| --- | --- |
| 北 → 北风 → 北京 → 南京 → 南 | completo |
| 梅 → 梅花 → verso da música | completo |
| 故宫 → 北京 → 入口 → 出口 | falta uma ligação aprovada de 北京 para 入口. O app vai por 北京 → 故宫 → 入口. A lacuna está na fila editorial |
| 河 e 海 → radical da água | completo |
| 爱 ↔ 愛 | completo |

## Conferir

```powershell
node scripts/graph-report.mjs
```

Escreve, em `reports/wave-5/06-knowledge`: `stats.json`, `issues.csv`, `cases.json` (os percursos acima, passo a passo), `pending-relations.csv` e `gaps.csv`. Sai com erro se alguma relação aponta para um item que não existe. Última execução: 0 erros, 0 avisos.
