---
created: 2026-11-29T00:00:00.000Z
title: "DB: CHECK de formato YYYY-MM em transactions.month e category_limits.month (E5)"
area: database
priority: P2
files:
  - supabase/  # nova migration (o banco live é a verdade — ROADMAP B10)
related:
  - "quick/20261129-virada-ano-faturas (Auditor de dados: month é text NOT NULL sem default/CHECK/trigger; aceita '')"
schedule: "Backlog."
---

## Problem

`transactions.month` é `text NOT NULL` sem CHECK de formato nem default — aceita `''` ou texto livre. Um `''` faria o front cair no fallback de `txMonth`. `category_limits.month` é `text NULL` (NULL = limite padrão) também sem CHECK. Hoje: 0 linhas inválidas (auditoria 2026-11-29).

## Solution

Migration: `CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$')` em `transactions`; em `category_limits`, `CHECK (month IS NULL OR month ~ ...)`. Opcional: trigger `BEFORE INSERT` preenchendo `month` vazio a partir de `date`. **`database-reviewer` + security review obrigatórios** (caminho `supabase/`). Verificação: rodar as 4 RPCs de insert após a migration.
