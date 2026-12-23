# Contrato editorial
UTF-8. Campo localizado L = objeto obrigatório pt-BR, en, zh-CN. Guia G = pt-BR, en (chinês já é texto-alvo). Texto simples, não HTML. IDs estáveis. W1015…W1027, E0201…E0232. Respostas E0225…E0232 têm neverAutoShow=true: não em busca/recomendação automática nem cartões do viajante.

- dictionary-extension.json: words: Entry[], expressions: Entry[], sem novos caracteres/radicais; mesclar ID sem colisões. Guia por sílaba da tabela original; tom lexical, neutro 0 e pinyin interno com 5. Dicas 33 são pares candidatos, não algoritmo de sandhi de fala contínua.
- journey-extension.json: City {cityId, artId, intro:L, sceneIds[], cultureKeys[], highlights[]}. Highlight {id,title:L,body:L,observe:L,sourceIds[],entryIds[],mediaIds[]}. Juntar cityId a journey[].city. Preservar links/stamp/art/order.
- culture-extension.json: Article {topicKey,id,title:L,body:L,observe:L,sourceIds,entryIds,cityIds,mediaIds,calendarNote?}. CalendarNote date ISO, title/body L, sourceIds. Calendário 2027 não confirma programação. Manter introduções originais. Índice por topicKey.
- travel-extension.json: cena {sceneId,intro:L,recognise:L,practicalNote:L,entryIds,groups:[{id,title:L,expressionIds[]}],relatedSceneIds,cityIds}. entryIds correspondem exatamente aos anchors base. Seleção explícita; nunca abrir automaticamente modal. Sintomas/quantidades e fatos pessoais exigem confirmação. Lista funciona sem arte.
- dialogue-extension.json: {id,sceneId,title:L,turns:[{ref,role,voice,showCardAllowed:false}]}. role traveller/staff, áudio (ref,voice). Diálogo contextual simulado; originais intocados.
- sources.json: {id,title,url,publisher,accessed,purpose}; converter sourceIds em links. Citação não licencia imagem.
- media.json: 18 referências documentais, caption:L, url da página, autor, licença, licenseUrl, status. Baixar ou copiar após conferir página; crédito e indicação de cortes/modificações, CC BY-SA conforme licença. CC0 Met: crédito curatorial por boa prática. Sem binários incorporados.
- art-candidates.json: arquivos da conversa, paths esperados; não aprovados automaticamente. Conferir proporção, alpha, ausência de escrita, estilo V3. Flor antiga pode precisar regeneração.
- navigation.json: cinco macros, filhos, matches e flags. Abas como links com aria-current. ui-extension.json: novos termos L, não substituir os base.
- audio-extension.json: jobs planned. Mesmo hash legado; merge de refs somente com metadados iguais. Não declarar MP3 existente. Voz feminina depende de homologação.

## Pipeline
Verificar kit/manifest.json e manifesto da extensão. build_overlay.py emite staging fresco, nunca sobrescreve kit. Integrar staging depois de sync-content.mjs gerar base. Não trocar diretório inteiro. Incluir os bytes mesclados e extensão no digest de versão. Criar contratos Zod/loader por área e testes, reindexar glifos/entradas preservando IDs, atualizar exemplos de syllables no runtime sem modificar fonte base. Para alterações editoriais futuras, nova versão/manifesto.
