# Arquitetura da experiência
## Cinco macros
Início, Dicionário, Música, Minha jornada, Cultura. Pesquisa e idioma na topbar. No celular, menu compacto com acesso direto ao Modo viagem. Não criar mega-menu de 13 itens disfarçado: os filhos aparecem no portal ativo, como abas locais. Leia navigation.json e ui-extension.json; visual opala e vinho já definidos. Sem badges decorativos, fundos amarelados, mascotes fofos ou nova tipografia.

Dicionário: palavras/expressões, caracteres, radicais e pronúncia. Busca consulta todos os modos; caractere dentro da palavra abre sua ficha; ficha do radical mostra palavras e cenas; Voltar respeita contexto. Revisão pedagógica aparecerá aqui após implementação; não misturar com /review, que é auditoria editorial. Links /e/:id podem vir de música, cidade, cultura ou cena: manter return token.

Música: Canção + Conexões (antigo Percurso). Mostrar origem, família semântica, palavras em contexto e destino em que aparecem. Volta retorna à linha exata. Não reescrever letras nem distribuir gravação sem licença. Sem mídia: leitura e links continuam.

Minha jornada: Roteiro, Passaporte, Modo viagem. Roteiro com 11 paradas na ordem original/reordenada. Cada destino usa arte existente, história/lugares, o que observar, palavras clicáveis, cenas relacionadas e selo. Passaporte é o álbum-resumo. Modo viagem é uma área operacional acessível pela topbar, sem depender do itinerário.

Cultura: índice de 12 temas aberto e pesquisável; tema lista artigos. Mobile com resumo curto e expansão; desktop página de leitura, fotos/obras documentais discretas, fonte e link à cidade. Sugerir conteúdos iniciais sem bloquear catálogo.

## Passaporte como identidade
- Tela Roteiro: selo de contorno cinza enquanto não marcado, vinho #922145 quando marcado. Nome chinês em glifo tipográfico real + nome localizado, texto acessível de estado.
- Página da cidade: composição em papel Xuan quase imperceptível, selo e botão Carimbar visita. Metáfora de viagem, não carimbo de imigração; CSS, sem logotipo oficial ou dados de passaporte.
- Clique explícito, nunca por abrir página, acertar exercício ou obter geolocalização. Estado Visita registrada e Desfazer. Feedback discreto; respeitar prefers-reduced-motion.
- Passaporte: grade 2 colunas desktop, 1–2 celular. Cada página é uma cidade, pintura, nome, selo, link revisitar. Contador somente de visitas marcadas. Próxima parada segundo ordem efetiva.
- Persistir exclusivamente meihua.progress v1, stamps por W####, ordem por ID. Reordenar não muda o selo. /passport e /journey/:id mostram mesmo estado. Nenhum dado pessoal, de reserva ou proficiência.
- Jornada editável; o usuário viaja no seu ritmo.

## Modo viagem
Index por tarefa + pesquisa + filtro contextual opcional da cidade (não esconder demais cenas). Dentro da cena: imagem existente/placeholder, anchors atuais e grupos de frases do JSON. Linha mostra Hanzi bold, tradução, guia adaptado e áudio apenas se aprovado. Tap Mostrar abre cartão em tela cheia com Hanzi grande, tradução menor. Copiar por ação explícita; prosa editorial chinês não é item de pronúncia. UI chinesa preserva ajuda PT/EN. Fala do atendente é escuta, nunca cartão do viajante. Modelos em primeira pessoa devem ser escolhidos explicitamente (origem, mala, sintomas etc.). Sem arte, lista funciona com palavras; sem gerar substituto. Rótulos só posicionados por humano em coordenadas percentuais relativas à imagem real, fallback acessível em lista. Diálogos são simulações: plataforma 2 e duração uma hora são exemplos, não informações operacionais.

## Áudio e offline
Voz feminina normal, comparar Xiaoxiao vs Xiaoyi. Yunxi atende diálogos. Edge-tts não é garantia de API oficial, ilimitada ou gratuita. Hash legado sha256(voice + "|" + source), 16 hex: se variar velocidade versionar algoritmo. Trocar voz exige rebuild, não renomear MP3. Testes: MP3 decodificável, sem cortes, texto certo, tons e naturalidade por escuta humana, estados loading/error, tocar um por vez. LRC local, autorização para mídia, offset, tempos crescentes. Escolher mídia local sem envio.
Offline fase 5: service worker HTTPS, cache com versão da extensão, Modo viagem e dados essenciais, download opcional cidade/áudio com tamanho informado, migração testada, modo avião em aparelho real. Não declarar offline sem verificação. Não fazer cache indiscriminado de imagens externas.
