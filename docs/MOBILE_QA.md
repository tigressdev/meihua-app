# Testes em celular

## O que já foi conferido em navegador

26 páginas em cada tamanho, com o build de produção, no Chrome:

| Tamanho | Representa |
| --- | --- |
| 320×568 | iPhone SE de primeira geração |
| 360×800, 375×812, 390×844, 393×852, 430×932 | celulares atuais |
| 667×375, 844×390 | celular deitado |
| 768×1024, 1024×768 | tablet |
| 1366×768, 1440×900 | computador |
| 683×384 | computador com zoom de 200% |
| 195×422, 220×478 | celular com a página a 200%: um item embaixo do outro, e nada some |

Em todos eles:

- nenhuma rolagem lateral, nada para fora da tela e nenhum texto cortado;
- alvos de toque com pelo menos 44×44 px;
- caracteres chineses nunca diminuídos para caber;
- campos de texto com letra de 16 px ou mais, para o iPhone não ampliar a tela ao tocar neles;
- a barra inferior não cobre conteúdo, com a área segura do aparelho respeitada;
- quatro destinos na navegação, busca, idioma e Modo viagem sempre ao alcance;
- cinco abas inteiras no Dicionário, de 320 a 440 px;
- nenhum movimento quando o aparelho pede redução de animações.

Também foram conferidos o cartão para mostrar com cada uma das frases de viagem (menor letra: 40 px), o campo de busca com o teclado aberto, o foco visível em toda a navegação por teclado e a volta do foco ao fechar menus e cartões.

Simulação não substitui aparelho. **Nenhum teste foi feito em um iPhone real.**

## Roteiro para o iPhone

Precisa de um endereço `https` (uma prévia da Vercel, por exemplo). Reserve 20 minutos em um Wi-Fi bom.

### Instalar

- [ ] Abrir no Safari, Compartilhar, Adicionar à Tela de Início, com a opção de app web ligada.
- [ ] O ícone é o selo 梅 em vinho, sem borda branca.
- [ ] Aberto pelo ícone, não aparece a barra do Safari. A barra de cima não fica sob o relógio e a de baixo não encosta na linha do iPhone.

### Usar

- [ ] Tocar em uma palavra abre a resposta logo abaixo, sem a página pular. Outro toque fecha.
- [ ] A barra de baixo fica logo acima da linha do iPhone, sem texto aparecendo por baixo dela.
- [ ] Ao buscar, o teclado não cobre o campo, e a barra de baixo some.

- [ ] Buscar por português, inglês e chinês. O campo continua visível com o teclado aberto e a tela não dá zoom ao tocar nele.
- [ ] Ouvir um áudio com o iPhone no modo silencioso. Se não tocar, desligue o modo silencioso: anote o que aconteceu.
- [ ] Abrir Modo viagem, Hotel, um cartão. Ir ao próximo e ao anterior, mudar a velocidade, fechar.
- [ ] Girar o aparelho com o cartão aberto. A frase continua inteira.
- [ ] Salvar uma frase no bolso e encontrá-la em Meu bolso de viagem.
- [ ] Fazer uma prática de 5 itens. Fechar o app no meio e voltar: ela continua de onde parou.
- [ ] Na música, tocar, trocar de idioma e voltar de uma palavra ao mesmo verso.
- [ ] Aumentar o texto do iPhone em Ajustes, Tela e Brilho, e rever a ficha de uma palavra.

### Primeira visita

Use uma aba privada do Safari ou apague os dados do site antes: o convite só aparece para quem nunca usou o app.

- [ ] O convite da Xiaomei aparece sozinho sobre o Dicionário, inteiro, sem cortar o cabelo nem a flor.
- [ ] Passar pelos quatro passos, ouvir 梅花 e trocar o idioma no meio: o passo não muda.
- [ ] Fechar o app no meio do passeio e abrir de novo: o Dicionário oferece Continuar o passeio.
- [ ] Em Explorar a colina, a ficha 梅花山 abre com as duas dicas. O gesto de voltar do iPhone não deixa a tela presa.
- [ ] Com VoiceOver, o título de cada passo é lido ao avançar.

### Jornada

Use a viagem de exemplo `src/journeyGuide/test/trip.json` se for fotografar a tela.

- [ ] Em Minha viagem, importar o arquivo pelo app Arquivos. A prévia aparece antes de gravar.
- [ ] Abrir Xangai. O nome 上海, o seletor de cidade e os três atalhos aparecem sem rolar.
- [ ] Abrir uma ficha, tocar em Ouvir no Bund (外滩), trocar de mood e salvar. A tela não pula.
- [ ] Confirmar uma hospedagem e mostrar o cartão do motorista. Só nome e endereço, legíveis a um braço de distância.
- [ ] Tocar em Localizar. Nenhum aviso de permissão aparece antes de tocar em Marcar onde estou.
- [ ] Negar a permissão uma vez: aparece "Mostrar endereço". Depois liberar em Ajustes e tentar de novo.
- [ ] Marcar o ponto na porta, andar cerca de 200 metros e medir. Anotar a distância mostrada e a margem.
- [ ] Mandar o app para o fundo e voltar. A distância antiga sumiu.
- [ ] Abrir Amap e Apple Maps pelos links de uma ficha. Anotar se o lugar certo aparece.
- [ ] Exportar o ponto em GPX e abrir no Organic Maps.
- [ ] Em modo avião, com o app fechado e aberto de novo: cidade, ficha, áudio, plano, cartão do motorista e Preparar para a China.

### Palavras de um lugar e carimbos

- [ ] Em Nanjing, abrir 梅花山 e tocar em Palavras deste lugar. O nome toca pelo botão da onda, e cada ficha toca onde quer que se encoste nela.
- [ ] Voltar à colina, e depois o gesto de voltar do iPhone: a mesma ficha, na mesma altura.
- [ ] No fim da página, o desenho termina na barra de baixo, sem faixa vazia.
- [ ] Carimbar uma cidade: o carimbo bate uma vez. Fechar e abrir o Passaporte: ele está lá, com a data, sem bater de novo.
- [ ] Em modo avião, os doze carimbos aparecem no Passaporte.

### Cenas de viagem

- [ ] Em Aeroporto, o passaporte e a mala aparecem, e Ouvir e Mostrar estão na tela sem rolar.
- [ ] Deslizar a frase para os lados troca a frase; deslizar para cima rola a página.
- [ ] Tocar em um sinal abre o painel; fechar volta ao mesmo lugar.
- [ ] A barra inferior não encosta na faixa de gestos do iPhone.
- [ ] Com Reduzir Transparência ligado, os painéis ficam opacos.

### Sem internet

- [ ] Baixar os pacotes em Disponível offline e fazer o ensaio.
- [ ] Bloquear a tela durante um download e voltar: ele retoma.
- [ ] Ativar o modo avião, fechar o app por completo e abrir de novo.
- [ ] Busca, áudio, foto, cartão, prática e passaporte funcionam.
- [ ] Na música, tocar e pular para o refrão.
- [ ] Desativar o modo avião. O progresso feito sem internet continua lá.

### Com VoiceOver, se possível

- [ ] Os quatro destinos são lidos com nome e estado.
- [ ] Um exercício é lido com pergunta, alternativas e resultado.
- [ ] O caractere chinês é lido em mandarim quando a voz está instalada.

Para cada falha, anote modelo, versão do iOS, tela e o que aconteceu. Uma captura de tela ajuda muito.

## Repetir a conferência automática

```powershell
npm run build
```

```powershell
node scripts/e2e-all.mjs --suites=mobile
```

As imagens ficam em `e2e-shots/`.
