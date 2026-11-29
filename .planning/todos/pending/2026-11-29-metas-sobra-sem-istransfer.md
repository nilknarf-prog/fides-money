---
created: 2026-11-29T00:00:00.000Z
title: "Metas 'Como acelerar': Sobra e maior categoria incluem transferências e pagamentos de fatura (E2)"
area: metas
priority: P1
files:
  - assets/fides-metas.jsx  # ~L1121-1125: receitas/despesas/gastosCat sobre monthTransactions sem !isTransfer
related:
  - "quick/20261129-virada-ano-faturas (análise de equipe 2026-11-29)"
  - "CLAUDE.md §Convenções: pagamento de fatura = movimentação (is_transfer)"
schedule: "Antes de 19/12/2026 (bug já ativo; números errados hoje)."
---

## Problem

`fides-metas.jsx:1121-1125` soma **todo** `monthTransactions` para `receitas`, `despesas`, `sobra` e `gastosCat` (topCat = "Sua maior categoria este mês"), sem excluir `isTransfer`.

- **Pagamento de fatura conta em dobro como despesa:** a compra no cartão já entra como despesa no mês da fatura; o pagamento da fatura pela conta (is_transfer, valor negativo) entra de novo → **Sobra fica menor que a real** pelo valor da fatura.
- **Transferências entre contas próprias** inflam receitas e despesas igualmente (Sobra líquida não muda) e somam na categoria `transferencia` → pode aparecer como **maior categoria de gasto**.

Viola a convenção do projeto (movimentação ≠ receita/despesa).

## Solution

Filtrar `!t.isTransfer` em `receitas`, `despesas` e `gastosCat` (mesmo critério dos KPIs do `DashboardStudio`). Verificação: num mês com pagamento de fatura, Sobra = receitas − despesas da tela Transações (sem transferências) − aportes; "transferencia" nunca aparece como maior categoria. Risco baixo, 1 arquivo.
