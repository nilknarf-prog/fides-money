---
phase: 19
plan: 01
title: "F0a-1 — componente ⓘ, resumo do mês e P0 de números"
status: em PR (aguarda o ok do dono)
date: 2026-12-10
---

## Entregue
- `FidesUI.Dica` (`fides-ui.jsx` + `fides-ui.css`): ⓘ com folha no celular e balão no desktop; Esc, toque fora e "Entendi" fecham; 44 px; hooks no topo.
- `FidesCalc.resumoMes` + `nomeMesLongo` (`fides-data.jsx`); store expõe `resumoMes` (mês selecionado) e `resumoDoMes(ym)`; `budgetGroups` ganha `spentLimited`, `spentUnlimited`, `catsWithLimit`, e `pct` passa a usar só as categorias com limite (D3).
- Dashboard (`fides-studio.jsx`): P0-1, P0-2 (bug C), P0-5, P0-6 (legenda, sem "Projeção", título), P0-7 (contagem do Em aberto), bugs A, B, D.
- Transações (`fides-transacoes.jsx`): P0-2 (Resultado × Soma da seleção), P0-7 (chips Em aberto e Movimentações, linha de composição), acento do toast.
- Planejamento (`fides-orcamento.jsx`): P0-4 (Acima do planejado + decomposição + Sugerir limites), total do grupo com todas as categorias, metas do perfil, bug H, bug L.
- `index.html`: versões `?v=20261210a`.

## Verificação
- Playwright com dados locais fora do repositório (relógio fixo em 12/2026): dezembro, janeiro e fevereiro (saldo previsto cumulativo), novembro (passado, sem saldo previsto), 428 e 1920 px, ⓘ aberto no celular, filtro Despesas → "Soma da seleção". Sem erros de console. Números de aceite do plano conferidos.

## Fora deste plano
Cartão derivado, pós-pagamento e assistente (19-02); gráfico no celular, contraste e FAB (19-03); P2 (19-04). Teste com fixture sintética no repositório fica para quando houver suíte de testes (hoje não há).
