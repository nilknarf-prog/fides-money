---
phase: 18
plan: 04a
title: "F2-a — Perfil › Minha renda e A receber"
status: mergeado (PR #27, squash 2ac5931; SQL aplicado pelo dono em 10/12)
date: 2026-12-10
---

## Entregue
1. **Perfil › Minha renda** (`MinhaRendaCard`, `fides-compromissos.jsx`): salários e rendas fixas (base) e extras previstos, com "+ Salário ou renda fixa" e "+ Extra previsto"; ⋯ com Editar a partir de agora / Encerrar / Excluir.
2. **Formulário de receita** (`CmpFormSheet` com `kind='receita'`): dia previsto (padrão 28), "O valor varia (≈)", Todo mês / Por N meses / Só uma vez (= extra), Cai na conta, "Esse dinheiro paga contas do mês seguinte, até o dia N" (padrão 15). Sem campo Lembrar.
2b. **Extras** (botão "+ Extra previsto"): "Só uma vez" ou "Em parcelas" (ex.: venda de terreno parcelada), mês previsto até 24 meses à frente; a classe vem do botão, não do "Repetir".
3. **Compromissos › A receber** (`computeCompromissos().aReceber`): fora do sininho e dos totais a pagar; selo âmbar "Ainda não caiu"; "Recebi" (lança a receita) e "Já recebi" (liga uma receita lançada à mão). Receitas não aparecem em "Seus compromissos".
4. **Store**: `normalizeCommitment` lê `is_estimate`, `income_class`, `reserve_until_day`; insert/edição de receita gravam as colunas novas (na edição, `update` logo depois da RPC, com aviso se falhar).
5. **SQL** `supabase/renda-prevista.sql`: colunas opcionais com checks; `pay_commitment` com 3 ajustes só para receita (categoria `salario`, sem receber mês futuro, data = menor entre o previsto e hoje). Testado em Postgres 16 local.

## Fica para a 18-04b
Saldo previsto com compromissos virtuais, valor separado e manchete "livres", mês futuro sem lançamentos, "Ligar?", salário atrasado.
