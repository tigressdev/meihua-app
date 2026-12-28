# Primeira visita com a Xiaomei

Quatro passos curtos sobre a página que já estava aberta: o convite, a flor de inverno, os caracteres 梅 e 花, e a parada em Nanjing. Nada é exigido, e dá para sair em qualquer passo.

## Quando aparece

O convite abre sozinho uma única vez, e só quando tudo isto é verdade:

- o app foi aberto pela porta da frente (`/` ou `/dictionary`, sem busca nem âncora), e não por link direto, recarga ou aba restaurada;
- não há nenhum uso anterior no aparelho: progresso, salvos, viagem, downloads ou preferências (`hasHistory`, em `src/tour/state.ts`);
- a pessoa ainda não tocou em nada.

Quem já usa o app não é interrompido. O passeio fica em **Preferências, Começar o passeio**. Se o app foi fechado no meio do passeio, o Dicionário mostra uma linha discreta com "Continuar o passeio".

## Onde fica

| Arquivo | O que faz |
| --- | --- |
| `src/tour/tour.json` | os textos entregues, nos quatro idiomas, sem alteração |
| `src/tour/copy.ts` | dá nome a cada texto; guarda os rótulos acessíveis e as duas dicas |
| `src/tour/state.ts` | estado no aparelho e regra de quem já usou o app |
| `src/tour/TourHost.tsx` | decide se convida e abre o passeio, que é carregado à parte |
| `src/tour/Tour.tsx` | os quatro passos, em um `<dialog>` nativo |
| `src/tour/places.ts` | a colina 梅花山 pelo código, ou pela cidade e pelo nome chinês |
| `src/styles/tour.css` | a aparência |
| `public/art/tour-xiaomei.webp` | a Xiaomei inteira; o ramo e Nanjing são as artes que o app já tinha |

## Regras que o código garante

- O estado é só `meihua.tour.xiaomei.v1`, com `status` (`offered`, `started`, `dismissed`, `completed`) e `step` de 0 a 3. Sem armazenamento, vale a memória da página. Nada é enviado.
- O passeio não muda progresso, roteiro, favoritos, datas, visitas nem carimbos.
- O som de 梅花 é o do próprio verbete e só toca depois de um toque. Sem gravação, o botão some e o passeio continua.
- O Voltar do navegador, Escape e "Encerrar passeio" fecham o passeio e devolvem a página e o foco de antes.
- Se a viagem salva não passa por Nanjing, o último título é neutro: "Uma parada em Nanjing".
- "Explorar a colina" abre a ficha da colina na Jornada, com duas dicas que se fecham. Nenhum mapa externo é aberto.
- As três artes entram no app guardado, então o passeio funciona sem internet.

## Conferir

```powershell
node scripts/e2e-all.mjs --suites=tour
```

Os testes das outras suítes se apresentam como alguém que já recusou o convite (`scripts/lib/visitor.mjs`).

Para ver o convite de novo no computador, abra o app em uma janela anônima.
