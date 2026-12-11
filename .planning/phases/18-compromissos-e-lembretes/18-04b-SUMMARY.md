---
phase: 18-compromissos-e-lembretes
plan: 18-04b
status: mergeado (PR #28, squash 78bc5b9, 10/12)
---

# 18-04b — F2-b: projeção com a renda prevista

Plano: `docs/relatorios/2026-12-10-renda-prevista.md` (§3 da análise, aprovada 9,50). Sem banco.

## O que mudou
- `FidesCalc.resumoMes` (`assets/fides-data.jsx`) recebe `previstos`, `rendasComSeparacao` e `cardsInfo`:
  - Saldo previsto soma as ocorrências abertas de Compromissos (receitas, contas fixas, repor cofre) até o mês.
  - `separado`: contas em aberto do mês seguinte até o dia N (lançadas, contas fixas, faturas pela data de vencimento), quando um salário base com separação entra até o fim do mês. Nada entra duas vezes: só o que não está no saldo do mês.
  - `livrePrevisto` = saldo previsto − separado. Previstos do mês entram no Resultado (D8, com "≈").
  - `mesCompetencia(t)`: receita ligada conta no mês previsto (`commitment_month`).
- `ocorrenciasPrevistas` (`assets/fides-store.jsx`): gerador sem o teto de 30 dias; salário atrasado mais de 5 dias sai da soma (aviso); "Ligar?" (mesma conta, ±5 dias, ±15%) tira a prevista da soma e sugere ligar, nunca liga sozinho.
- A receita virtual antiga ("Repetir mensalmente") desliga quando há renda cadastrada e ativa.
- Dashboard: manchetes "Você fechará … com ≈ R$ X livres", "Faltam ≈ R$ X para as contas de 1 a DD/MM", "≈ R$ X no vermelho"; linhas de composição e de Separado com Dica; avisos "Ligar" e salário que não caiu; mês futuro mostra a previsão ou "Sem renda prevista para …"; gráfico de 7 meses por competência e com previstos.

## Verificação
- 13 critérios do plano + fatura do cartão + 2 regressões da revisão: script Node com a fixture fictícia (hoje = 10/12/2026), tudo ok.
- Navegador (Playwright, modo demo, relógio fixo): cadastro de salário e conta fixa, Dashboard de dez/jan/mar, sem erros de página.
- Revisão de código (typescript-reviewer): aprovado com ressalvas; 7 de 8 corrigidas, a 8ª (data de "hoje" só recalcula quando os dados mudam) anotada abaixo.

## Pendências
- Com a aba aberta na virada do dia, atrasos e "Ligar?" só se atualizam quando os dados mudam.
- O aviso de salário atrasado leva a Compromissos (as ações "mudar a data / não veio" ficaram para depois).
- F2-c: Planejamento (% pela renda base) e assistente (`separado_contas_mes_seguinte`, `livre_previsto`).
