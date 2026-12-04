---
task: essenciais-assistente
title: Uma informação só de "despesas essenciais por mês" (Metas + assistente)
date: 2026-12-02
status: in_progress
---

# Quick Plan: essenciais unificados

Plano completo (manager 9,42 + correções C1–C3 aplicadas; aprovado pelo dono em 2026-12-02 06:28 Manaus): `PLAN-CONSOLIDADO.md` (cópia de `/mnt/project-files/analises/essenciais-assistente/plano-consolidado.md`). Equipe e pareceres: `/mnt/project-files/analises/essenciais-assistente/`.

## Causa
Metas calculava R$ 1.619,61/mês (certo para os dados, mas agosto quase vazio puxava para baixo). O assistente não tinha ferramenta de grupos, o extrato só alcançava 2 meses e cortava em 50 itens, e ele inventou R$ 7,9–8,2 mil.

## Decisões do dono
- Essenciais = todas as categorias do grupo `essencial` (sem dívidas).
- D1: mês com despesas < 50% da mediana dos 6 fechados fica fora; também meses antes do primeiro mês completo.
- D2: valor manual em `profiles.essenciais_mes` (substitui o localStorage do PR #10).
- D5: pendentes entram (mesmo critério do 50·30·20).
- D3: média (mediana só como referência).

## Fatias
| # | Fatia | Status |
|---|---|---|
| F1 | `window.FidesCalc` (fides-data.jsx) + Metas usando a regra única | 🔄 PR #15 |
| F2 | Assistente: `consultar_gastos_por_grupo`, extrato por mês/truncado, prompt "NÚMEROS AGREGADOS", `fatura_em_aberto` | 🔄 PR #15 |
| F3 | `profiles.essenciais_mes` (SQL do dono: `supabase/profiles-essenciais-mes.sql`) + store + modal | 🔄 PR #15 |
| F4 | `category_limits` sem duplicatas (`supabase/category-limits-nulls-not-distinct.sql`) + upsert | 🔄 PR #15 |

## Pendências registradas
- R8: o store busca `transactions` sem paginação (corte de 1.000 linhas do PostgREST). O dono tem ~550.
