# Resultado de Transações × Dashboard — 11/12/2026

**Pedido do dono:** Transações mostrava um "Resultado de dezembro" negativo, enquanto o Dashboard dizia que ele terminaria o mês com dinheiro livre. As duas contas estavam certas, mas usavam o mesmo nome "Resultado" para números diferentes. A de Transações soma só o que foi lançado. A do Dashboard inclui o previsto do mês: salários e extras de Minha renda, receitas recorrentes e contas fixas.

**Processo:** padrão de equipe.

| Papel | Contribuição |
|---|---|
| Orquestrador | Diagnóstico no código, plano consolidado, mockups, implementação e testes |
| Especialista de Números | Fórmulas, casos em que as contas divergem (competência, centavos, receita recorrente) e fonte única para a 2ª linha |
| Especialista Frontend/UX | Duas linhas no cabeçalho da lista em 360–428 px, uma ⓘ só, sem hook novo |
| Manager | r1 9,08 (reprovado), r2 9,45 (reprovado), r3 9,52 (aprovado) |

**Decisões do dono:**
- Mostrar as duas linhas, lançado e previsto.
- D1: nome da 2ª linha. A sugestão é "Com o previsto do mês", porque o número também desconta contas fixas.

**Entrega:** Phase 19-05, sem banco e sem `api/`.
