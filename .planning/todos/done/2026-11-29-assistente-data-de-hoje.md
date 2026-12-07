---
created: 2026-11-29T00:00:00.000Z
title: "Assistente: injetar data de hoje no contexto + 'hoje' comparando DD/MM sem ano (E3)"
area: assistant
priority: P1
files:
  - api/assistant.js  # system prompt / contexto — não recebe a data de hoje
  - assets/fides-claude.jsx  # ~L143 contexto só manda "Mês em foco"; ~L233 período "hoje" compara t.d === 'DD/MM' sem ano
related:
  - "quick/20261129-virada-ano-faturas"
  - "parser-schema.js:56 já injeta a data de hoje (padrão a reutilizar)"
schedule: "Data de hoje: antes de 01/01/2027. 'Hoje' sem ano: antes de 19/05/2027 (primeira colisão de DD/MM entre anos nos dados live)."
---

## Problem

1. O contexto do assistente in-app não informa a data de hoje; `lancar_transacao.data` (YYYY-MM-DD) e expressões como "ontem"/"dia 30" ficam por conta do LLM → risco de **ano errado** em janeiro/2027.
2. `fides-claude.jsx:233`: extrato "hoje" filtra `t.d === 'DD/MM'` sobre todas as transações → a partir de 19/05/2027 mistura lançamentos do mesmo dia de 2026.

## Solution

1. Injetar `Hoje é AAAA-MM-DD (fuso America/Sao_Paulo)` no contexto, como `parser-schema.js:56`.
2. Comparar `t.date === hojeISO`.

**Caminho sensível (`api/`)** → security review obrigatório antes do commit (CLAUDE.md). Verificação: com relógio em 02/01/2027 (ou data mockada), "lancei 50 no mercado ontem" → `data=2027-01-01`.

## Feito (2026-12-07)

Branch `claude/project-thread-2bob8b` (PR aguardando aval do dono). Ver a descrição do PR para as regras de ano adotadas.
