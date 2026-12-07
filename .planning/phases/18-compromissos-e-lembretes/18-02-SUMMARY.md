---
phase: 18
plan: 02
title: Fatia 2 — compromissos com banco
status: in-review
date: 2026-12-07
---

# 18-02 · Fatia 2 (com banco)

## Banco (`supabase/commitments.sql`; desfazer em analises/compromissos-lembretes/sql/02)
- Tabela `commitments` (despesa | reposicao | receita), FKs compostas `(conta, user_id)` com `on delete set null (coluna)`, `previous_id` para "Editar a partir de agora", RLS `for all` + `with check`, `revoke` de `anon`.
- `transactions.commitment_id` + `commitment_month` (índice não único). Trigger `commitment_link_guard`: só as RPCs gravam o vínculo.
- RPCs SECURITY DEFINER: `pay_commitment` (conta: data = vencimento, `recurrent=false`; reposição: `transfer_funds` com hoje em America/Sao_Paulo; `p_complemento` para completar parcial), `link_commitment_payment` ("Já fiz"), `unlink_commitment_payment`, `edit_commitment_from`.
- Testado num Postgres 16 local com réplica mínima do live (ver analises/compromissos-lembretes/sql/revisao-seguranca-banco.md).

## App
- Store: `normalizeTx` mapeia `commitment_id/month` e `transfer_group`; `commitments` carregado em bloco isolado (sem a tabela, segue a Fatia 1); ações `addCommitment`, `updateCommitment`, `deleteCommitment`, `payCommitment`, `undoCommitmentPayment`, `linkCommitmentPayment`, `unlinkCommitmentPayment`, `editCommitmentFrom`; `computeCompromissos` gera as ocorrências virtuais (`conta`/`reposicao`), totais por natureza (`totalSai`/`totalCofre`); `virtualRecurringRevenue` ignora linhas com compromisso.
- Tela: "Novo compromisso", Pagar/Repor/Completar com Desfazer, menu ⋯ (Já fiz, Editar a partir de agora, Encerrar, Excluir sem pagamento), lista "Seus compromissos" com progresso.
- Desvio do plano: o sheet de repor é próprio (`CmpPagarSheet`), sem mexer no `CofreModal`.

## Testes
- Playwright (modo demonstração, relógio 07/12/2026, 428×926): criar conta e reposição 5×, repor 50 (parcial) → completar 25, pagar + desfazer, editar valor, Já fiz, encerrar, sininho. Sem erros no console.

## Pendente
- Dono aplicar `01-compromissos-aplicar.sql`; conferir com SELECT; UAT no celular.
