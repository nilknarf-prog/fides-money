---
created: 2026-11-29T00:00:00.000Z
title: "Achados pré-existentes do code-review de datas (txToRow, editar_transacao, mock)"
area: store/assistant
priority: P2
files:
  - assets/fides-store.jsx  # ~L205 txToRow: sem tx.date, monta date com o ano de tx.mes (para cartão = ano da FATURA)
  - assets/fides-claude.jsx  # ~L490 editar_transacao envia a data como patch.d; updateTransaction live só lê patch.date → edição de data não persiste, mas o assistente responde "atualizada"
  - assets/fides-store.jsx  # ~L532 updateTransaction no mock não recalcula mes quando a data muda
related:
  - "quick/20261129-virada-ano-faturas (code-review medium, 2026-11-29)"
schedule: "Backlog — editar_transacao (falso sucesso) é o mais relevante; candidato a junto da E3."
---

## Problem / Solution
1. `txToRow` sem `tx.date`: usar ano corrente/resolvido, nunca o ano de `tx.mes` (fatura).
2. `editar_transacao` do assistente: converter a data para `patch.date` (YYYY-MM-DD com ano) antes de `updateTransaction`; hoje a edição de data é silenciosamente perdida.
3. Mock: recalcular `mes` ao mudar a data (paridade com live).
4. Mover tx de cartão → conta não volta `month` ao mês civil (complemento do fix de 2026-11-29).

## Andamento

- 2026-12-07: item 2 (editar_transacao grava `patch.date`) feito junto da E3, branch `claude/project-thread-2bob8b`.
