---
phase: 18
plan: 01
title: "Fatia 1 — sininho que olha para a frente + aba Compromissos (sem banco)"
status: merged (PR #19, 07/12); UAT do dono pendente
date: 2026-12-07
---

## Entregue
- **H5:** `updateTransaction` devolve `true`/`false` (`fides-store.jsx`). `bulkMarkPaid` aguarda e só anuncia o que salvou; o assistente (`recategorizar_transacao`, `editar_transacao`) devolve erro em vez de falso sucesso.
- **Seletor `compromissos`** (`computeCompromissos`, puro, em `fides-store.jsx`): despesas `pendente`/`agendado` fora do cartão + faturas em aberto (`faturasDoCartao`, sem recibo), de qualquer mês, até hoje+30; prazo em dias pelo fuso do aparelho; `diaHoje` atualiza a cada minuto e ao voltar para a aba. Também no stub do modo demo.
- **`AvisosBell`** (`assets/fides-compromissos.jsx`): número = atrasados + itens a ≤ 7 dias (D5); receitas não contam; sem bolinha com zero; grupos Atrasados/Hoje/Próximos 7 dias + "Mais N até DD/MM"; itens clicáveis; `aria-expanded`, `role=dialog`, Esc fecha; 44px no celular. Substitui o sino antigo (só mês selecionado, ponto vermelho fixo, sem ação).
- **Aba "Compromissos"** no lugar do stub "Dívidas" (`NAV` em `fides-shell.jsx`; `#dividas` → `#compromissos`): totais (atrasado, 7 dias, até +30), grupos por prazo, "Mais adiante" recolhido, atrasados > 1 ano agrupados; **Pagar** marca a pendente como paga mantendo a data (decisão 10) com toast **Desfazer**; **Pagar fatura** leva a Contas (fluxo existente). Badge da aba = nº de avisos.
- Toast com ação opcional (`FidesUI.toast.*(msg, dur, {label, onClick})`).
- Correção de passagem: `useState(y)` antes de declarar `y` no masthead.
- Cache: versões dos scripts/estilos alterados no `index.html` (PR #16).

## Verificação
- Playwright (modo demonstração, data fixa 12/05/2026 e 20/05/2026; libs locais): sininho, aba, pagar + desfazer, atrasados, 400px e 1280px. Sem erros de console.
- UAT do dono: pendente (abrir o sininho e a aba no celular com os dados reais).

## Fora desta fatia
Criação de compromissos, repor cofre, Dashboard e card no cofre (18-02, 18-03).
