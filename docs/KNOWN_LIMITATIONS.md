# Limitações conhecidas

O que ainda não foi provado, o que depende de uma decisão e o que foi deixado como está de propósito.

## Ainda não provado

| O quê | Situação | Como provar |
| --- | --- | --- |
| iPhone real | Nenhum teste em aparelho. O código evita recursos que o Safari não tem e responde a pedidos `Range`, de que ele precisa para tocar áudio | Roteiro de [MOBILE_QA.md](MOBILE_QA.md) |
| Safari e outros navegadores | As verificações automáticas rodam no Chrome. O passeio da primeira visita, o Fichário e a ida e volta entre a jornada e o Dicionário foram conferidos também no motor do Safari, no computador | O mesmo roteiro |
| Publicação | Configuração pronta, nada publicado | [VERCEL.md](VERCEL.md) |
| Acesso na China continental | Endereços `.vercel.app` podem ser bloqueados. O app instalado e baixado não depende do site | Instalar e ensaiar antes de embarcar |

## Limites do aparelho

- Nenhum navegador garante guardar arquivos para sempre. Com pouco espaço, o iPhone pode apagar os pacotes. O progresso também fica no navegador: salve uma cópia de segurança fora do aparelho.
- O app instalado pelo ícone e o Safari têm espaços separados. O que foi baixado em um não aparece no outro.
- Em janela privada, o app funciona, mas o progresso some ao fechar.
- Num aparelho lento, o armazenamento abre um instante depois de a página aparecer. Um toque em Salvar nesse instante se perde se a página for fechada na mesma hora.

## Depende de decisão editorial

| Item | Quantidade | Onde decidir |
| --- | --- | --- |
| Áudios em espera por dúvida de leitura | 268, mais 1 proposto | `audio/tts-decisions.csv` |
| Entre eles, os prioritários | E0148 (肚), E0064 e E0217 (长), E0170 (谁) | idem |
| Textos novos da interface sem chinês aprovado | 606 | pacote editorial, seção `ui` |
| Textos do guia da jornada à espera de tradução | 72 | `reports/editorial/linguistic-backlog.csv`, domínio `journey` |
| Relações prováveis entre caracteres | 255 | `reports/editorial/linguistic-backlog.csv` |
| Palavras da música sem verbete | 7 | idem |
| Traduções da música em português e russo | marcadas como rascunho | `public/media/song/mapping.json` |
| Diferenças de pinyin entre a letra e o acervo | 10 | pergunta 27 do `STATUS.md` |
| Ilustrações planejadas sem arte aprovada | 18 de 36 | `art/approved.csv` |

Enquanto a decisão não chega: item sem leitura decidida não tem botão de áudio, texto sem chinês aparece em português ou inglês, relação provável não aparece como fato.

O conteúdo entregue em `extension/` está marcado como rascunho editorial e ainda pede revisão de uma pessoa fluente em mandarim.

## Guia da jornada

- **Posição no iPhone:** testada só com posições simuladas no Chrome. O pedido de permissão no app instalado, a precisão na rua e o tempo de resposta precisam do aparelho.
- **Só linha reta:** o app não mostra rota, direção, tempo a pé nem chegada. A distância existe só até um ponto que a pessoa marcou.
- **Sem conversão de mapas:** o aparelho usa WGS‑84 e os mapas chineses usam GCJ‑02. Por isso os links levam nome e cidade, nunca coordenadas.
- **Mapas de fora:** o Amap e o Apple Maps precisam dos próprios downloads e, em geral, de rede. O link do Apple Maps usa a forma `?q=`, que a Apple mantém na documentação antiga; confira no aparelho.
- **Áudio:** 52 dos 61 nomes têm gravação. Os outros nove esperam a escuta da autora do projeto e dizem que ainda não há áudio.
- **Idioma:** as notas dos 61 lugares existem em português, inglês e russo. Na interface em chinês aparecem em inglês, marcadas como inglês.
- **Palavras de cada lugar:** são sugestões de vocabulário escolhidas à mão. O app não sabe se há uma bilheteria, uma saída ou permissão para fotografar.
- **Fotos:** 49 lugares têm foto própria no pórtico, 9 mostram só a região e 3 ficam com o ícone (o espetáculo Impression Liu Sanjie, o centro de robôs no Li Ning Center e a loja 6S). Procedência em `docs/MEDIA_PIPELINE.md`.
- **Data das fotos:** várias têm mais de dez anos. Elas ajudam a reconhecer o lugar, não provam como a entrada está hoje.
- **Legendas das fotos:** só em português. Em inglês o app as marca como português; em chinês usa o nome do lugar.
- **Horários, preços e reservas** dos lugares não são verificados pelo app. As fontes ficam em cada ficha.

## Primeira visita

- **iPhone e VoiceOver:** o passeio foi conferido no Chrome e no motor do Safari no computador, não em aparelho.
- **Rótulos à espera de revisão:** os nomes para leitor de tela e as duas dicas em chinês e em russo (`src/tour/copy.ts`) não vieram no pacote.

## Sem fotografia

- **Pontos turísticos:** heaven, great-wall, ming-wall, furong-lanes, morning-tea, lychee.
- **Artigos:** court-ritual, dim-sum, six-teas, spring-festival, dragon-boat, song-motifs, dragon-water, qr-reading, five-scripts.

Aparece a arte da Meihua, identificada como ilustração.

## Relações

- 北京 e 入口 não têm ligação direta aprovada. O caminho passa por 故宫.
- Não há dados para contraste de sentido, pontos turísticos relacionados entre si ou associação histórica. Os tipos existem no esquema e ficam vazios.
- 故 não está entre os 350 caracteres de lição e aparece sem leitura própria.
- Oito formas gráficas não existem nas fontes aprovadas (⺗ ⺮ ⺶ ⻊ 彑 耂 飠 黽) e usam a fonte do aparelho.

## Aprendizagem

- Os intervalos de revisão são uma escolha simples e explicável. Não foram calibrados cientificamente.
- O app não avalia pronúncia falada e não usa o microfone.
- Exercícios de tom são visuais. Não há áudio aprovado que isole um tom com segurança.
- 1.598 dos 1.609 verbetes podem ser praticados. Os outros são reservados ou exemplos pessoais.

## Código

- As famílias completas de fontes continuam no build (516 arquivos). São pedidas só quando aparece um caractere fora do acervo.
- `src/routes/Home.tsx`, a antiga página inicial, não é usada por nenhuma rota.
- Os validadores entregues em `kit/` e `extension/` leem arquivos sem informar a codificação. Os atalhos do `npm` já corrigem isso no Windows.
- O build mostra um aviso sobre `src/offline/worker.ts`, importado de duas formas. Não muda o resultado.
- A gravação da música está no repositório público por escolha da autora do projeto. A publicação a deixa de fora.
