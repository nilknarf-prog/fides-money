---
task: poupanca-reserva
title: Poupança ignorada + cofres (MP/99Pay) como reserva de emergência fora do saldo livre
date: 2026-11-29
status: in_progress
---

# Quick Plan: poupança/corrente e reserva de emergência

Plano completo (aprovado pelo manager 9,5 e pelo dono em 2026-11-28 23:10 Manaus): `PLAN-CONSOLIDADO.md` (cópia de `/mnt/project-files/analises/poupanca-reserva/plano-consolidado.md`). Equipe e pareceres: `/mnt/project-files/analises/poupanca-reserva/`.

## Causa
`accounts.type` é salvo certo, mas nenhum cálculo o lê, e `fides-contas.jsx:837` rotulava poupança como "Conta corrente". Mercado Pago e "Reserva 99Pay" misturam dinheiro livre e cofre numa conta só.

## Decisão
`type` = só rótulo do produto do banco. Finalidade nova `accounts.purpose` ('livre'|'reserva'|'investimento') decide os cálculos. Cofre = conta própria com `parent_account_id` (dentro da carteira), movida só por `transfer_funds`. Metas: fonte escolhida por meta (manual por padrão, ou ligada a cofres via `goal_accounts`).

**Revisa a decisão R3 da fase 00-03 (`ROADMAP.md:103`):** o saldo projetado passa a usar só o dinheiro livre.

## Fatias
| # | Fatia | Status |
|---|---|---|
| 0 | Rótulo por tipo + legenda "N correntes · N poupança"; insert grava 'corrente' (não 'checking') | ✅ |
| 1 | Regra única no store: `computeBalances` → `saldoLivre/saldoReserva/saldoInvestido/saldoTotal` (sem mudar números) | ✅ |
| 2 | Migração `purpose` + `parent_account_id` + recalc owner-guard; formulário Finalidade/Dentro de; `findAccountByName` exato → livre → reserva | ✅ migração aplicada pelo dono no SQL Editor (2026-11-29); testes SQL 13/13 ok (`analises/poupanca-reserva/sql/testes-fatia2.sql`) |
| 3 | Telas usam livre/reserva (Dashboard, Contas, Metas, seletores de conta) | ✅ PR #4 mergeado em 2026-11-29; números só mudam quando o dono marcar contas como reserva |
| 3b | Cofre dentro da carteira (Criar cofre, Guardar/Resgatar, Total no banco) | ✅ PR #5 mergeado (2026-11-29); fix de erro silencioso no PR #6 |
| 4 | Assistente lê livre/reserva | ✅ PR #7 mergeado (2026-11-29): contexto + consultar_saldo com finalidade/resumo; prompt responde com saldo livre e cita reserva à parte |
| 5 | Metas ligadas a cofres (`goal_accounts`) | ✅ PR #8 mergeado (2026-11-29); SQL aplicado pelo dono, testes 5/5 |
| 6 | Bot `consultar_saldo` (Phase 14) | ⏸ adiado pelo dono em 2026-11-29 (não mexer no robô do WhatsApp agora) |
