# Limitações conhecidas

O que ainda não foi provado, o que depende de uma decisão e o que foi deixado como está de propósito.

## Ainda não provado

| O quê | Situação | Como provar |
| --- | --- | --- |
| iPhone real | Nenhum teste em aparelho. O código evita recursos que o Safari não tem e responde a pedidos `Range`, de que ele precisa para tocar áudio | Roteiro de [MOBILE_QA.md](MOBILE_QA.md) |
| Safari e outros navegadores | Todas as verificações automáticas rodam no Chrome | O mesmo roteiro |
| Integração contínua | O fluxo foi ensaiado em uma cópia limpa, nunca no GitHub | Primeiro push autorizado |
| Publicação | Configuração pronta, nada publicado | [VERCEL.md](VERCEL.md) |
| Acesso na China continental | Endereços `.vercel.app` podem ser bloqueados. O app instalado e baixado não depende do site | Instalar e ensaiar antes de embarcar |

## Limites do aparelho

- Nenhum navegador garante guardar arquivos para sempre. Com pouco espaço, o iPhone pode apagar os pacotes. O progresso também fica no navegador: salve uma cópia de segurança fora do aparelho.
- O app instalado pelo ícone e o Safari têm espaços separados. O que foi baixado em um não aparece no outro.
- Em janela privada, o app funciona, mas o progresso some ao fechar.

## Depende de decisão editorial

| Item | Quantidade | Onde decidir |
| --- | --- | --- |
| Áudios em espera por dúvida de leitura | 268, mais 1 proposto | `audio/tts-decisions.csv` |
| Entre eles, os prioritários | E0148 (肚), E0064 e E0217 (长), E0170 (谁) | idem |
| Textos novos da interface sem chinês aprovado | 314 | pacote editorial, seção `ui` |
| Relações prováveis entre caracteres | 255 | `reports/editorial/linguistic-backlog.csv` |
| Palavras da música sem verbete | 7 | idem |
| Traduções da música em português e russo | marcadas como rascunho | `public/media/song/mapping.json` |
| Diferenças de pinyin entre a letra e o acervo | 10 | pergunta 27 do `STATUS.md` |
| Ilustrações planejadas sem arte aprovada | 18 de 36 | `art/approved.csv` |

Enquanto a decisão não chega: item sem leitura decidida não tem botão de áudio, texto sem chinês aparece em português ou inglês, relação provável não aparece como fato.

O conteúdo entregue em `extension/` está marcado como rascunho editorial e ainda pede revisão de uma pessoa fluente em mandarim.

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
