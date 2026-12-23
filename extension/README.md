# Meihua — complemento editorial e UX da fase 4
20/12/2026. Preparado a partir de meihua-app-phase3.zip e definições de Helen (PT-BR/EN/中文, simplificado, guias adaptados, arte tradicional chinesa). NÃO é app modificado: é a camada adicional para Claude Code integrar.

## Comece por aqui
- CLAUDE.md — ordem e regras.
- docs/AUDITORIA.md — achados de fase 3 e prioridades.
- docs/UX.md — 5 macros, passaporte, modo viagem, cultura, áudio e offline.
- docs/CONTRATO.md — integração sem romper kit imutável.
- data/ — conteúdo trilingue, referências, configurações e jobs planejados.
- tools/ — validar, emitir overlay, verificar MP3.

## Conteúdo
11 cidades, 24 miniguias de monumentos/experiências, 25 artigos em todos os 12 temas, 15 cenários com grupos e 175 expressões distintas ligadas a eles, 4 diálogos novos, 13 palavras novas e 32 expressões novas (24 viajante + 8 atendente), 33 fontes e 18 referências visuais licenciadas. 45 entradas adicionais deixam o dicionário com 1.609 registros (350 caracteres, 1.027 palavras, 232 expressões), sem alterar 214 radicais. 45 jobs adicionais de áudio, total 1.617 planejados. 7 candidatas de arte já geradas na conversa, a aprovar/integrar.

## Uso (na pasta do app extraído)

    python caminho/meihua-complemento-fase4/tools/validate_extension.py --base .
    python caminho/meihua-complemento-fase4/tools/build_overlay.py --base . --out /tmp/meihua-stage
    # Após integrar o manifesto e as mídias:
    python caminho/meihua-complemento-fase4/tools/verify_audio.py --manifest /tmp/meihua-stage/audio.json --app .

O terceiro comando retorna erro enquanto MP3s faltarem. Imagens terceiras são links, não downloads. Traduções e respellings foram preparados editorialmente e validados estruturalmente; necessitam revisão humana de mandarim e de escuta. Nenhum TTS ilimitado garantido, teste PWA, deploy ou atualização automática do app. Programação de Qinhuai em 2027 não confirmada; calendário lunar indica 20/02/2027.

Decisões: não alterar kit base, não gerar novas frases no Claude, não mostrar pinyin, não ativar escrita agora, não simular revisão pedagógica, não inventar dados de viagem, não auto-carimbar. Catálogo cultural aberto.

As tabelas docs/ui-review.csv e docs/language-review.csv (UTF-8 com BOM) permitem revisão manual. A primeira contém as strings reais do app fase 3 e as novas strings; a segunda, as 45 entradas adicionais. Não são aprovação automática. O roteiro de verificação pode ser executado sem dependências Python externas.
