---
created: 2026-11-29T00:00:00.000Z
title: "UX de virada de ano: ordenação, navegação de ano, import CSV, Orçamento, último lançamento (E4)"
area: transacoes/orcamento/contas
priority: P2
files:
  - assets/fides-transacoes.jsx  # L30, L626 txDateToNum (mes*100+dia, sem ano); L974-988 ano do cabeçalho não clicável; L217-221, L2012, L2063 import/form/transferência DD/MM assumem ano corrente
  - assets/fides-orcamento.jsx  # L1336, L1590 "meses específicos"/"copiar de mês" presos ao ano de selectedMonth
  - assets/fides-contas.jsx  # ~L524 lastByAcct: pode exibir agendado futuro; t.d sem ano
  - assets/fides-studio.jsx  # L1122 legenda "últimos 7 meses · 2027" quando o período cobre 2026 (cosmético)
related:
  - "quick/20261129-virada-ano-faturas"
  - "quick/20261129-contas-movimentos-mes"
schedule: "Antes de 01/01/2027 (ordenação, navegação, import, Orçamento). lastByAcct e legenda Studio: backlog / se houver folga."
---

## Problem

- **Ordenação** por `txDateToNum` ignora o ano → na fatura 2027-01, compras de 28/12 aparecem acima de 05/01.
- **Navegação**: em Transações o ano do cabeçalho é `<span>` sem ação; os botões de mês mantêm o ano → em jan/2027 não se chega a dez/2026 por essa tela.
- **Import CSV** com datas "DD/MM": extrato de dezembro importado em janeiro vai para 2027.
- **Orçamento**: "meses específicos" e "copiar de mês X" limitados ao ano do mês selecionado.
- **Último lançamento** (Contas): `find` no histórico ordenado desc pode pegar agendado futuro; data DD/MM sem ano confunde entre anos.
- **Legenda Studio**: mostra só o ano final.

## Solution

Ordenar por `t.date`; tornar o ano clicável (como o picker do Studio); no import, inferir ano anterior quando mês > mês atual (ou avisar); seletor de ano no Orçamento; `lastByAcct` limitado a `t.date <= hoje` e exibir ano quando ≠ ano corrente; legenda com intervalo de anos. Verificação: fatura 2027-01 lista 05/01 acima de 28/12; em jan/2027 navega até dez/2026; CSV de dezembro importado em janeiro grava 2026.

## Feito (2026-12-07)

Branch `claude/project-thread-2bob8b` (PR aguardando aval do dono). Ver a descrição do PR para as regras de ano adotadas.
