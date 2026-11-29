---
task: virada-ano-faturas
title: Virada de ano 2026→2027 — agrupamento de faturas e suposições de ano (Entrega E1)
date: 2026-11-29
status: complete
deadline: 2026-12-19
priority: P0
---

# Quick Plan: Virada de ano crítica (E1)

> **Prazo duro: 19/12/2026** — fechamento do cartão live (dia 19). A primeira compra no cartão a partir dessa data dispara o bug P0.

## 1. Contexto & Problema

Varredura de suposições de ano pedida pelo dono (equipe: Investigador de código, Auditor de dados, Manager — 2026-11-29).

### P0 — compras de fim de ano caem na fatura do ano seguinte+1
- `assets/fides-store.jsx:1279-1280` (`faturasPorCartao`) e `:1343-1344` (`faturasPorCartaoCompleto`):
  ```js
  const yr  = parseInt((t.mes || `${new Date().getFullYear()}-01`).split('-')[0], 10);
  const fat = mesFaturaFor(t.d, card, yr);
  ```
- Em live, `t.mes` de cartão **já é o mês da fatura** (gravado por `txToRow`, `store:222-228`, usando o ano de `tx.date` — correto).
- Compra em 20/12/2026 (fecha 19) → grava `month=2027-01` ✅ → agrupamento usa `yr=2027` e recalcula `mesFaturaFor('20/12', card, 2027)` = **2028-01** ❌.
- Impacto: fatura jan/2027 incompleta em Contas; fatura fantasma jan/2028 "aberta"; `faturasPagaveis`/pagamento não quita essas compras; diverge da tela Transações (que usa `t.mes`).
- Validado manualmente pelo orquestrador lendo `mesFaturaFor` (`fides-data.jsx:52`: `mm+1` com rollover a partir do `year` recebido).

### Incluídos nesta entrega (mesma raiz / triviais)
- **P1** `assets/fides-claude.jsx:239-241` — extrato "semana" do assistente monta data com ano de `t.mes` + `t.d` → compra de cartão 19–31/12 vira data futura (2027-12-xx) e entra em "últimos 7 dias" o ano todo. Fix: `new Date(t.date)`.
- **P2→puxado** `assets/fides-store.jsx:494-497` — `updateTransaction` com `patch.date` reescreve `month = date.slice(0,7)` também para cartão (tira a compra da fatura certa). Pré-requisito da decisão B abaixo. Fix: para cartão, `mesFaturaFor(d, card, ano(date))`.
- **P2** `assets/fides-data.jsx:47` — `txMonth` fallback `'2026-'` fixo. Latente (0/539 linhas sem `month`). Fix: `t.date ? t.date.slice(0,7) : <ano corrente>-mm`.
- **P2** `assets/fides-data.jsx:52` — `mesFaturaFor(..., year = 2026)`. Fix: default = ano corrente (todos os chamadores já passam o ano).
- **P2** `assets/fides-store.jsx:193-196` — `ensureMes` usa ano corrente + mês de `t.d`; derivar de `tx.date` quando houver.

## 2. Dados (Auditor — SELECT-only, 2026-11-29)
- `transactions.month`: `text NOT NULL`, sem default/CHECK/trigger. 0 vazias, 0 mal formatadas (539 linhas).
- 4 RPCs de insert (`transfer_funds`, `pay_card_invoice`, `wa_log_transaction`, `wa_log_transaction_service`) preenchem `month`.
- 32 linhas com `month ≠ mês(date)`: 100% cartão, dia ≥ 19, +1 mês — regra consistente.
- 6 linhas já em 2027 (parcelas de cartão, ano(date)=ano(month)) → **não afetadas** pelo P0.
- Dez/2026 cartão: 4 tx (dias 1/7/8), `month=2026-12` ✅. Nenhuma ainda com dia ≥ 19.

## 3. Decisão de correção do P0 (Manager)

| Opção | Nota | Motivo |
|---|---|---|
| **B — live: `fat = t.mes`** (fallback `mesFaturaFor(t.d, card, ano(t.date))` se vazio); mock inalterado | **10** | Fonte única de verdade = `transactions.month` (mesma de Transações e do pagamento por `p_tx_ids`); imune a mudança futura de `diaFechamento`; respeita correção manual de `month`. Exige corrigir `updateTransaction` junto. |
| A — `yr` = ano de `t.date` | 7 | Corrige o P0 mas mantém duas fontes de verdade; mock não tem `t.date` (precisa fallback). |

Mock (`TRANSACTIONS`): **não** tem `t.date` e `t.mes` = mês da compra → manter o caminho atual (`mesFaturaFor` com ano de `t.mes`) quando `mode !== 'live'`.

## 4. Pré-checagem obrigatória (antes do push)
SELECT de divergência entre `month` gravado e mês de fatura recalculado, por cartão, **incluindo quitadas**. Esperado: **0 linhas**. Se houver linhas, revisar com o dono antes do deploy (B as moveria para onde Transações já as mostra).

## 5. Verificação (UAT)
1. Criar tx de teste R$ 1,00 em 20/12/2026 no cartão que fecha dia 19 → aparece na fatura **2027-01** em Contas **e** Transações; **nenhum** card de 2028-01; não entra em "últimos 7 dias" do assistente. Apagar a tx depois.
2. Editar data de uma compra de cartão para dia ≥ 19 → `month` vira o mês seguinte.
3. Faturas atuais (nov/dez 2026) com os mesmos totais de antes.
4. Modo mock: compra 12/05 no cartão `nu` continua na fatura 2026-06.
5. Console sem erros; transpile Babel 7.29.0 OK.

## 6. Revisão
`/code-review` no diff (papel do `typescript-reviewer` do ECC). Não toca `api/` nem `supabase/` → security review não obrigatório.

## 7. Fora desta entrega (ver todos)
E2 Metas isTransfer · E3 data de hoje no assistente (+ "hoje" sem ano) · E4 UX de ano · E5 CHECK de formato — ver `todos/pending/2026-11-29-*.md`.
