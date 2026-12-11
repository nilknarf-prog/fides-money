---
phase: 19
plan: 05
title: "Resultado de Transações × Dashboard — um nome, um número"
status: em PR (aguarda o ok do dono)
date: 2026-12-11
---

## Problema
Transações chamava de "Resultado" a soma do que já foi lançado. O Dashboard, desde a F2-b, chama de "Resultado" um número que inclui o previsto do mês: Minha renda, receitas recorrentes e contas fixas. Eram dois números diferentes com o mesmo nome.

## Entregue
- **`fides-data.jsx`:** o `resumoMes` passa a devolver `receitaVirtual` e a flag única `temPrevisto` (mês não passado e com algum previsto). Também entra `FidesCalc.fmtSinal`, para o sinal sair igual nas duas telas. Nenhum número muda.
- **Transações:** a linha 1 vira "Resultado dos lançamentos de {mês}". A linha 2 é "Com o previsto do mês: ≈ ±R$ Y", que é o `resumoMes.resultado`, o mesmo número do Dashboard. Ela só aparece sem filtro, sem período, em mês não passado, quando há previsto e quando o valor difere da linha 1. Uma ⓘ só explica as duas linhas.
- **Dashboard:**
  - o Resultado ganha "≈" quando `temPrevisto`;
  - "Chegam" e o card Receitas mostram "≈" também quando há receita recorrente ainda não lançada;
  - `temPrevistoNoMes` passa a usar a flag única. Com isso, um mês futuro só com receita recorrente mostra a projeção em vez do convite para cadastrar renda;
  - o `temPrevisto` local foi renomeado para `temPrevistoSaldo`.
- **`index.html`:** `?v=20261211r`.

## Verificação
Playwright com fixture local fora do repositório e uma receita prevista fictícia:
- **A1:** a linha 2 é igual, texto por texto, ao Resultado do Dashboard.
- **A3:** com filtro aparece só "Soma do filtro"; em mês passado, só a linha 1.
- **A6:** em 360 px, com o mês de janeiro, não há rolagem lateral e o valor fica à direita.
- Sem erros de console.
