# Auditoria técnica — Meihua, fase 3
20/12/2026 · inspeção estática do ZIP fornecido. Não altera nem publica o app. Os resultados de teste de fase 3 abaixo são transcritos do STATUS.md de Claude, não reexecutados por mim. A extensão usa os IDs e checksums reais do pacote.

| Evidência no código | Problema | Decisão recomendada |
|---|---|---|
| src/components/Layout.tsx: 13 itens (12 além de Início) | Muitas seções iguais em hierarquia | 5 macros; abas locais |
| src/routes/Review.tsx | Conferência editorial, não revisão do aluno | Retirar do menu; rota interna. Revisão pedagógica futura dentro do Dicionário |
| src/routes/Travel.tsx | Uma frase de exibição por cena; 15 cenas | Grupos com 175 frases distintas selecionáveis, mais diálogos e texto contextual |
| src/routes/Culture.tsx | 12 introduções, primeira visível inicialmente | 25 artigos adicionais em 12 temas; índice completo |
| src/routes/Journey.tsx e PassportStamp.tsx | Roteiro e passaporte separados, apesar de partilharem progresso | Mesma área, selo integrado em cada destino e passaporte como resumo |
| src/routes/Song.tsx e RoutesPage.tsx | Conteúdo sem áudio, percurso semântico separado | Música/Conexões, retorno à linha, player local com LRC autorizado |
| src/content/store.ts / ContentProvider.tsx | carrega todos os contratos antes de renderizar | Shell inicial; dados por domínio e fallback por rota |
| src/routes/EntryPage.tsx e /writing | prática de traços aparece como CTA | Feature flag off em todas as rotas e CTAs. Preservar código |
| kit/data/audio.json | 1.572 jobs planejados, nenhum MP3 no ZIP | escolha da voz pendente; validar mídia antes de play; não prometer TTS ilimitado |
| public/art/ | 14 de 36 imagens presentes (11 cidades, comida, hotel, chá) | 22 não integradas; 7 candidatas já geradas na conversa, incluindo a flor anterior |
| src/state/progress.ts | localStorage v1, IDs estáveis | manter carimbos/reordenação; IndexedDB/PWA depois sem perder progresso |

STATUS.md relata 27 testes unitários e 114 e2e aprovados (larguras 390 e 1440), JS 421 kB (129 kB gzip), CSS 346 kB incluindo faixas de fontes. Nenhum teste em celular físico e nenhum teste de áudio completo. Baseline declarado, não metas comprovadas pela extensão.

## Ordem proposta
1. Navegação + fluxo viagem/passaporte, remoção de traços; conteúdo editorial na mesma release. Nada depende de áudio.
2. Áudio: amostras, cobertura priorizada em modo viagem, confirmação de licenciamento e uso. Depois sincronização do arquivo local da música.
3. Offline: obrigatório para viagem real, testar em aparelho físico. Cache de cards/áudio selecionado.
4. Revisão pedagógica leve: reconhecimento, ligação radical→palavra→contexto. Não implementar gramática ou exercícios extensos sem aprovação.

## Desempenho
- Medir antes/depois: tamanho JS inicial gzip, bytes de conteúdo no primeiro acesso, requests antes de Home, LCP/INP em perfil mobile limitado, tempo de busca e tempo até primeiro card no /travel.
- Renderizar shell sem depender de dictionary.json + audio.json + strokes.json; separar índices leves das entradas e lazy-load dos módulos. Busca global por índice compacto, carregar registros do resultado por demanda.
- Imagens responsivas WebP, lazy-loading fora do hero, width/height, sem carregar galeria toda. Preservar proporção/alpha.
- Strokes e dependências de escrita fora do caminho crítico com flag off. Fontes CJK por subset; não trocar famílias aprovadas.
- Falha em conteúdo cultural não bloqueia cards; falha de áudio não bloqueia leitura. Objetivo de 2–3 taps até categorias comuns do Modo viagem.
