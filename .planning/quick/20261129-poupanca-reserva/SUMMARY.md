---
task: poupanca-reserva
title: Poupança ignorada + cofres como reserva — fatias 0 e 1
date: 2026-11-29
status: partial
---

# Summary (fatias 0 e 1)

## O que foi feito
- `assets/fides-store.jsx`: `normalizeAccount` passa a ler `purpose` (fallback 'livre') e `parent_account_id`; helpers globais `acctTypeLabel`, `acctTypeSummary`, `acctPurpose`, `isReserva`, `isLivre`, `computeBalances`; o provider expõe `saldoLivre/saldoReserva/saldoInvestido/saldoTotal` via `useMemo` incondicional (o fallback mock usa `computeBalances(ACCOUNTS)`); `addAccount` grava `'corrente'` em vez de `'checking'`.
- `assets/fides-contas.jsx`: card mostra "Conta poupança/digital/corrente"; caption do capítulo vira "5 correntes · 1 poupança".

## Verificação
- `@babel/standalone@7.29.0` (mesma versão do `index.html`) transpila `fides-store.jsx` e `fides-contas.jsx` sem erro.
- Helpers testados em node: poupança→"Conta poupança", checking→"Conta corrente", resumo "5 correntes · 1 poupança", `computeBalances` separa livre/reserva/investido.
- Nenhum número muda: a coluna `purpose` ainda não existe, então tudo é 'livre'.
- UAT pendente (dono): tela Contas mostra "Conta poupança" na Reserva 99Pay.
