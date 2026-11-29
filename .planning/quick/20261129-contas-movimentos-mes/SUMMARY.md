---
task: contas-movimentos-mes
title: Card de conta — "Movimentos no mês" contava o histórico inteiro
date: 2026-11-29
status: complete
commit: 338cc1e
---

# Quick Task Summary: Movimentos do card de conta por mês

## O que foi feito
- `assets/fides-contas.jsx`: estatísticas do card (Movimentos/Entradas/Saídas) agora vêm de `monthTransactions` (modo **Mês**, padrão) ou do histórico (modo **Total**), via toggle no cabeçalho do capítulo "Contas".
- Agregação por conta em um único `React.useMemo` (antes: 3 `filter` por card a cada render).
- Rótulo dinâmico: "Movimentos em Nov · 2026" / "Movimentos (total)".
- Removido `txByCard` (sem uso).

## Verificação
- ✅ Transpile com `@babel/standalone@7.29.0` (mesma versão do `index.html`) sem erro.
- ✅ `/code-review` (low): 1 achado (`lbl` indefinido) — **falso positivo**, `lbl` existe em `fides-contas.jsx:431`.
- ✅ Sem early return antes dos hooks no `ContasStudio`.
- ⏳ **UAT no site pendente (dono):** Nov/2026 modo Mês → Bradesco 9 / Infinite Pay 64 / Reserva 99Pay 15 / Nubank 0 / Mercado Pago 4; modo Total → Bradesco 85; troca de mês atualiza; cabeçalho quebra linha em 375px sem overflow.
- ⚠️ Teste em navegador headless não executado (bloqueado pelo controle de permissões da sessão).

## Rollback
`git revert 338cc1e` (1 arquivo, sem schema).
