---
phase: 19
plan: 02
title: "F0a-2 — cartão derivado das compras, fatura × limite comprometido, assistente com os mesmos nomes"
status: em PR (aguarda o ok do dono)
date: 2026-12-10
---

## Entregue
- Store (`fides-store.jsx`): o app deixa de somar no contador `cards.used` ao lançar no cartão (ele defasava). `cards[].used` agora é derivado: soma das compras não quitadas de todas as faturas (`faturaAbertaPorCartao`); o valor do banco fica em `usedDb`, sem uso. Faturas ignoram movimentações e estornos passam a subtrair.
- Contas (`fides-contas.jsx`/`.css`):
  - "Usado em crédito" vira "Limite comprometido" (fatura atual + parcelas futuras), com ⓘ.
  - O card mostra a fatura do mês; se já foi paga pelo valor real, o valor pago é o principal e aparece "Lançado no app" com a diferença.
  - O bloco "Outras faturas não pagas" mostra valor por mês, e a pílula troca só a lista do card.
  - A lista do card mostra "Ver todas as N compras" / "Mostrar menos" e uma linha de total.
  - Sai o "+N em aberto em outros meses".
- Dashboard (`fides-studio.jsx`): cada cartão mostra "Fatura de {mês}" (paga → valor pago), vencimento e "Comprometido X de L".
- Assistente (`fides-claude.jsx`, `api/assistant.js`):
  - `consultar_saldo` troca `usado`/`fatura_em_aberto` por `fatura_do_mes`, `situacao_fatura`, `falta_pagar_fatura_do_mes`, `vencimento`, `limite_comprometido` e `limite_disponivel`.
  - Os totais do mês ganham `resultado` e `saldo_previsto`.
  - "Pendentes" vira Em aberto (pendente + agendado).
  - O orçamento sai em % da renda e "X de L nas categorias com limite".
  - O prompt manda dizer os dois números do cartão com esses nomes.
- `index.html`: `?v=20261210c` em store, studio, contas (.jsx e .css) e claude.

## Revisão de segurança
security-reviewer: aprovado com ressalvas, nenhuma de segurança.
- Sem dado novo de outros usuários.
- Sem nova string do usuário no prompt.
- WRITE, auth e premium intactos.
- Corrigido: um recibo sem `paid_value` não vira "paga R$ 0".
- Fica registrado: no modo demo, os grupos do orçamento não têm `spentLimited`.

## Verificação
Testado no Playwright com dados locais fora do repositório e relógio fixo em 12/2026, em 428 e 1920 px, sem erros de console.
- Limite comprometido = fatura do mês + outras faturas, nos meses dez e jan.
- As pílulas listam os outros meses.
