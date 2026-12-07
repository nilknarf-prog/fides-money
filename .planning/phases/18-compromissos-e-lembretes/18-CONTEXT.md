# Phase 18 — Compromissos e lembretes · CONTEXT

**Origem:** análise em equipe aprovada pelo manager (r4, 9,53) em 2026-12-07, documentos em
`/mnt/project-files/analises/compromissos-lembretes/` (plano-consolidado.md, parecer-manager-final.md,
mockups/). Decisões D1–D16 respondidas pelo dono em 2026-12-06 (22h49 Manaus): todas como recomendado,
com ajuste na D5 (lembrete de contas/faturas 7 dias antes; cofre 3 dias antes; editável 0–15).

**Objetivo:** uma lista única de "Compromissos" (contas a pagar e reposições ao cofre, fixas ou por N
meses, mais faturas e pendentes que já existem), com avisos dentro do app (sininho, Dashboard, cofre/meta).

**Absorve a trilha "A pagar" da análise do casal:** A1 → Fatia 1; A3 (`bill_templates`) → Fatia 2 como
`commitments` generalizada (decisão 11 do casal reaberta; decisão 10 mantida).

## Fatias
| Plano | Fatia | Banco | Revisão |
|---|---|---|---|
| 18-01 | **Fatia 1** — H5, seletor `compromissos` (pendentes + faturas, qualquer mês), sininho `AvisosBell`, aba "Compromissos" no lugar de "Dívidas", toast com Desfazer | não | typescript-reviewer |
| 18-02 | **Fatia 2** — `commitments` + `pay_commitment` + `link_commitment_payment` + `edit_commitment_from`; criação; Repor/Pagar, Já fiz, Editar, Encerrar | **sim** | database-reviewer + security-reviewer; conferir live (B10) antes |
| 18-03 | **Fatia 3** — bloco no Dashboard, linha "sai R$ X · vai R$ Y" sob o hero, card no cofre/meta | não | typescript-reviewer |

## Decisões fixas
- Nome "Compromissos"; sem 8ª aba (`dividas` vira `compromissos`; `#dividas` redireciona).
- Compras/parcelas de cartão nunca entram sozinhas (estão na fatura). Receitas não entram (C2).
- Horizonte 30 dias + atrasados de qualquer mês (atrasados > 1 ano agrupados, nunca somem).
- Fora do app (push/e-mail/WhatsApp): fora até gatilho L2. Robô do WhatsApp: não mexer.
- Ordem (D12): E3 + E4 (virada de ano, prazo 01/01/2027) têm prioridade; estão em thread própria.
