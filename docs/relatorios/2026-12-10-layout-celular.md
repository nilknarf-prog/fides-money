# Layout no celular — relatório do Muse de 10/12/2026

**Pedido:** 5 problemas de layout no celular (≈428 px) apontados pelo Muse depois do PR #24.
**Processo:** padrão de equipe (`docs/processo/PADRAO-EQUIPE.md`).

## Quem fez o quê
| Papel | Contribuição |
|---|---|
| Orquestrador | Reproduziu os itens em navegador de teste, de 320 a 428 px e com a fonte real; consolidou o plano; fez os mockups; implementou |
| Especialista Frontend/UX | Causas no CSS/JS e hipóteses do iOS (zoom em campo com letra pequena, duplo toque, foco que rola a página) |
| Especialista de Produto | Prioridades, encaixe na Phase 19, comportamento do botão do assistente, critérios de aceite |
| Manager | r1: 8,83, reprovado (conta da barra inferior, folga já existente, modal de aporte, escopo dos campos de 16 px). r2: 9,53, aprovado |

## Resultado da análise
1. **Cabeçalho semitransparente: reproduzido.** Corrigido com fundo opaco no celular.
2. **Página deslocada ao fechar o diálogo: não reproduzido no Chromium.** A hipótese principal é o zoom automático do iPhone ao tocar num campo com letra menor que 16 px. Entraram correções defensivas.
3. **Botão do assistente cobrindo conteúdo: reproduzido.** Agora ele fica acima da barra, recolhe ao rolar e some com diálogos e teclado. Também foi corrigida a altura da barra inferior no app instalado na Tela de Início.
4. **Textos cortados no Dashboard: não reproduzido.** Corrigido de forma defensiva: a linha quebra em vez de cortar.
5. **Botão "Ajustar plano" cortado: não reproduzido.** Mesma correção defensiva do item 4.

## Decisões do dono (10/12)
- **D-L1:** fazer agora, antes do resto da F0b.
- **D-L2:** o botão do assistente recolhe ao rolar.
- **D-L3:** correção defensiva nos itens 2, 4 e 5.

O aceite final dos itens 2, 4 e 5 é no iPhone do dono.

## Entrega
Phase 19-03a, em PR, sem banco e sem `api/`.
