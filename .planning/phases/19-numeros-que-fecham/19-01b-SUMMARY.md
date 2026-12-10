---
phase: 19
plan: 01b
title: "F0e — recheck do Muse (10/12): soma da seleção, maior despesa, Em aberto no topo de Transações, aporte planejado nas Metas"
status: em PR (aguarda o ok do dono)
date: 2026-12-10
---

## Entregue
- Transações (`fides-transacoes.jsx`): a barra das linhas marcadas mostra "Soma da seleção (N)" (sem movimentações) + ⓘ; o total com filtro/busca passa a se chamar "Soma do filtro" (D-C); sem filtro segue "Resultado de {mês}".
- Topo de Transações (`fides-studio.jsx`, hero): "A maior despesa do mês foi {descrição} ({categoria})"; contagem e soma de "em aberto" vêm de `resumoMes` (só despesas, pendente + agendado), com "todas na fatura do cartão" quando for o caso, e "a receber" à parte.
- Metas (`fides-metas.jsx`): "em curso" conta só metas não concluídas (plural certo); "Aporte mensal planejado" (sem "automático"), somando só metas em curso com valor mensal; texto próprio para meta ligada a cofres; a frase "Você reserva R$ X por mês" só aparece com valor > 0; ⓘ explica que o app não faz aporte sozinho.
- `index.html`: `?v=20261210b` nos 3 arquivos.

## Verificação
Playwright com dados locais fora do repositório (relógio fixo em 12/2026), 428 e 1920 px: 2 linhas marcadas mostram a soma; com chip Despesas o cabeçalho mostra "Soma do filtro"; Metas sem "automático" e com a contagem certa. Sem erros de console.
