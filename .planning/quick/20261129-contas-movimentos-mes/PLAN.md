---
task: contas-movimentos-mes
title: Card de conta — "Movimentos no mês" contava o histórico inteiro
date: 2026-11-29
status: complete
---

# Quick Plan: Movimentos do card de conta por mês selecionado

## 1. Contexto & Problema

Tela Contas (`ContasStudio`), Nov/2026: o card do Bradesco exibia **85** em "Movimentos no mês" (e Entradas/Saídas correspondentes). O dono suspeitou que era o total histórico.

## 2. Investigação (equipe: Investigador, Auditor de dados, Estrategista, Revisor UX, Manager)

- `assets/fides-contas.jsx:528` — `txByAcct = id => transactions.filter(t => t.acct === id)` usava o **histórico completo** (`transactions` é carregado sem filtro de mês, `fides-store.jsx:249`).
- `monthTransactions` (`fides-store.jsx:1125`) já existia no contexto e é usado por Studio/Transações/Metas/Orçamento — Contas não o desestruturava.
- **Auditoria Supabase (SELECT-only):** números exibidos batiam centavo a centavo com o histórico; nov/2026 real = Bradesco **9**, Infinite Pay **64**, Reserva 99Pay **15**, Nubank **0**, Mercado Pago **4**.

## 3. Estratégias avaliadas (notas do Manager)

| Estratégia | Nota |
|---|---|
| A — só trocar para `monthTransactions` | 6 |
| B — A + toggle Mês/Total | 8 |
| C — helper no store | 4 |
| Revisor — só mês, só 'pago', sem toggle | 5 |
| **B' — B + `useMemo` O(n) + remover `txByCard`** | **10** |

Dono escolheu **B' sem o indicador de pendentes** (recomendação do orquestrador: não inflar escopo).

## 4. Decisões

- Transferências e pagamentos de fatura **contam** no card da conta (é fluxo de caixa da conta; a regra "is_transfer não é receita/despesa" vale para KPIs de resultado).
- Recorrências virtuais (`virtualRecurringRevenue`) **não contam** (projeção, não movimento).
- Não filtrar por status (manter consistência com a tela Transações do mesmo mês).
- `lastByAcct` mantido global (backlog: ver `todos/pending/2026-11-29-ux-virada-de-ano.md`).

## 5. Mudanças

`assets/fides-contas.jsx` apenas: `monthTransactions` no destructuring; `useState('mes')` junto aos demais estados (Rules of Hooks); `statsByAcct` em `React.useMemo`; toggle `fds-tabs` Mês|Total no `action` do ChapterMark I; rótulo `Movimentos em {lbl.short}` / `Movimentos (total)`; remoção de `txByCard` (código morto).
