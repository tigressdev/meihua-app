# 梅花 · Meihua | Kit de conteúdo 1.0

Comece em **Consulta.html** no navegador. Funciona sem rede. Pesquise 北, janela, shanghai, shiüê, R061 ou hotel. O guia expansível traz instruções nos três idiomas. O seletor prioriza uma leitura e mantém as traduções para conferência. A prévia usa fontes do dispositivo. A identidade definitiva está em docs/DESIGN.md.

Para o Claude Code, extraia a pasta, abra a raiz que contém CLAUDE.md e envie o pedido abaixo.

> Leia CLAUDE.md e README.md. Verifique o pacote com python tools/validate.py e inicie a etapa 1. Use o conteúdo fornecido sem reescrever leituras ou traduções. Mostre o resultado no celular e no desktop. Continue as etapas locais até o último teste viável. Guarde o andamento em STATUS.md.

## Conteúdo

- data/dictionary.json concentra as 350 fichas, 1.014 termos ou unidades de vocabulário e 200 falas. Os 350 caracteres são o núcleo didático. Há outros ideogramas nas palavras e frases. As traduções são contextuais. Entradas incluem nomes, expressões fixas e fragmentos musicais.
- data/radicals.json reúne as 214 chaves clássicas Kangxi. Não se exige decorar as 214. Os significados são rótulos mnemônicos concisos. Os nomes dos traços e dos radicais na fala corrente podem diferir da leitura de referência.
- data/tones.json, phonetics.json e syllables.json trazem as convenções e os exercícios de escuta. docs/PRONUNCIATION_GUIDE.md registra as limitações.
- data/graph.json, journey.json, scenes.json, music.json, writing.json, notes.json, culture.json, variants.json e dialogues.json fornecem ligações e material editorial. O percurso cobre 11 paradas, com Guilin e Yangshuo separadas. O retorno está nos cenários.
- data/audio.json planeja a síntese. Os MP3 ainda precisam ser produzidos. art/ contém 36 pedidos individuais para geração por Helen, lista de controle e destinos.
- refs/review.csv é uma cópia plana de leitura para revisão humana. A fonte canônica é JSON. Evite editar as duas versões em paralelo.
- manifest.json contém decisões e hashes da entrega. O verificador compara a versão original. Após correções, registre o diff e gere outro manifesto de versão, preservando o anterior.

## Limites e revisão

Material editorial inicial com traduções autorais e leitura assistida por pypinyin, revisões pontuais e aproximações próprias. Não passou por revisão integral de falante nativo nem por audição dos lotes. Antes de publicação, revisar nomes próprios, sílabas neutras, caracteres polifônicos, pronúncia em frases, acessibilidade e expressões sensíveis. Para estudar, começar em data/graph.json → paths. Na apresentação pública, personalizar o nome e aniversário e nunca presumir que a usuária tem a alergia do exemplo.

Não inclui repositório de aplicação, deploy, imagens finais, música, licenças de gravações, áudio sintetizado ou um sistema final de exercícios. O conjunto de escrita manual e os exemplos de tons são a exceção introdutória solicitada. Usar os arquivos extraídos localmente. Não subir dados pessoais ou gravações.
