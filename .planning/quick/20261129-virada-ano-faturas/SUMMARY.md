---
task: virada-ano-faturas
title: Virada de ano 2026→2027 — agrupamento de faturas e suposições de ano (E1) + Metas isTransfer (E2)
date: 2026-11-29
status: complete
---

# Quick Task Summary: Virada de ano crítica (E1) + Metas (E2)

## Pré-checagem (Supabase, SELECT-only, antes do fix)
118 transações de cartão; **0** com `month` ≠ mês de fatura recalculado (incl. quitadas); **0** com ano(month) ≠ ano(date) → a correção **não move nenhuma fatura existente**.

## O que foi feito
- `assets/fides-store.jsx`
  - Novo `faturaKeyOf(t, card)`: em **live** usa `t.mes` (= `transactions.month`, mês da fatura); fallback `mesFaturaFor(t.d, card, ano(t.date))`; **mock** mantém o cálculo antigo. Usado em `faturasPorCartao` e `faturasPorCartaoCompleto` (P0).
  - `updateTransaction`: para cartão, sem `month` explícito, recalcula `month` = `mesFaturaFor(dia/mês, card, ano da data)` quando a data muda **ou** quando a tx é movida para um cartão (usa a data atual da tx).
  - `ensureMes`: fallback usa `tx.date` antes do ano corrente.
- `assets/fides-data.jsx`: `txMonth` fallback via `t.date` (sem `2026` fixo); `mesFaturaFor` default = ano corrente.
- `assets/fides-claude.jsx`: extrato "semana" compara dias de calendário de `t.date` (sem data futura; inclui compras de hoje a qualquer hora).
- `assets/fides-metas.jsx` (**E2**): receitas/despesas/gastosCat excluem `isTransfer` (Sobra e "maior categoria" corretas).
- `assets/fides-contas.jsx` (nit do review): rótulos "Entradas (total)"/"Saídas (total)" no modo Total.

## Verificação
- ✅ Simulação Node com as funções reais de `fides-data.jsx`: compra 20/12/2026 (fecha 19) → gravada `2027-01`; agrupamento **antes 2028-01 ❌ / depois 2027-01 ✅**; fallback sem `month` → 2027-01; edição de data 25/12 em cartão → 2027-01; compra 08/12 → 2026-12.
- ✅ Transpile `@babel/standalone@7.29.0` dos 5 arquivos.
- ✅ `/code-review` (medium): 1 bug introduzido (filtro "semana" excluía compras de hoje antes do meio-dia) — **corrigido**; nit de rótulos — **corrigido**; mover tx para cartão sem mudar data — **corrigido**. Demais achados pré-existentes → `todos/pending/2026-11-29-achados-review-datas.md`.
- ⏳ **UAT (dono):** após 19/12, ou com tx de teste R$ 1 datada 20/12/2026 no cartão → fatura 2027-01 em Contas e Transações, sem card 2028-01. Metas: num mês com pagamento de fatura, "transferencia" não aparece como maior categoria.
- ⚠️ Teste em navegador não executado (bloqueado pelo controle de permissões da sessão).

## Requisito para a Phase 14 (WhatsApp WRITE)
Com o agrupamento confiando em `transactions.month`, **todo insert de compra de cartão precisa gravar `month` = mês da fatura**. O assistente in-app já faz (`fides-claude.jsx:456`). O fluxo `wa_log_transaction_service` (14-06) deve passar `p_month = mesFaturaFor(...)` para cartão — o fallback da RPC (`to_char(p_date)`) gravaria o mês civil. Reforço opcional no banco: E5.
