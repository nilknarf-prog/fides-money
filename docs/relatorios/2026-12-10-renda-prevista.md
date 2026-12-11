# Renda prevista (salário e extras) — 10/12/2026

**Pedido:** um lugar dedicado para salários e receitas extras previstas, porque o salário só é lançado no dia em que cai e a projeção do mês fica negativa. Peculiaridade: o salário cai no fim do mês e paga sobretudo as contas que vencem no início do mês seguinte.
**Origem:** F2 do plano do relatório do Muse (07/12), reavaliada com essa peculiaridade.
**Processo:** padrão de equipe (`docs/processo/PADRAO-EQUIPE.md`). Valores dos exemplos são fictícios.

## Quem fez o quê
| Papel | Contribuição | Nota |
|---|---|---|
| Orquestrador | Fatos no código, consolidação em 4 rodadas, mockups R1–R4, implementação da F2-a | 9,5 |
| Especialista de Números e Produto | Mostrou que só cadastrar o salário troca o "vermelho" por um "livre" enganoso; fórmula do saldo previsto, do valor separado e do livre; critérios de aceite | 9,5 |
| Especialista de Banco | `commitments` já aceita receita; lacunas do `pay_commitment` e do `edit_commitment_from` com receita; SQL de aplicar e desfazer | 9,3 |
| Especialista de Frontend/UX | Formulário, textos, selos, sininho; achou o mês futuro sem lançamentos que esconde a projeção | 9,5 |
| Manager | r1 8,83 → r2 9,08 → r3 9,17 (um bloqueante: coluna obrigatória quebraria "Editar a partir de agora") → r4 **9,50, aprovado** | — |

## O modelo
- O salário conta no dia em que cai (caixa). O saldo previsto já é acumulado, então o salário de fim de mês aparece no mês em que cai e nos seguintes.
- Uma receita base pode "separar" as contas do mês seguinte que vencem até o dia N. A manchete mostra o que sobra depois disso ("livres"), e a linha de baixo mostra o valor cheio e o separado. O nome "Reserva" ficou de fora porque já é o nome dos cofres.
- Receita ligada a um lançamento conta no mês previsto (`commitment_month`), mesmo se o dinheiro cair no dia 1º seguinte.
- Contas fixas, reposições do cofre e receitas previstas entram no saldo previsto. Estimativas aparecem com "≈".

## Decisões do dono (10/12)
- D1 a D9: todas as sugestões aprovadas (caixa + separação; manchete com o que sobra; padrão até o dia 10, ajustado para o dele; compromissos no saldo; "último dia útil" adiado; renda antes dos limites; correção do "Recebi" no banco; previstos com "≈" no Resultado de meses futuros; salário atrasado com 5 dias de tolerância).
- Lugar da tela: **Perfil › Minha renda** (como em outros apps de finanças). Os dados ficam em `commitments`; Compromissos mostra "A receber".

## Fases
| Fatia | O que | Banco |
|---|---|---|
| F2-a (18-04a) | Perfil › Minha renda, A receber, Recebi / Já recebi, SQL `supabase/renda-prevista.sql` | Sim, o dono roda no SQL Editor (com desfazer) |
| F2-b (18-04b) | Projeção: saldo previsto com compromissos, contas separadas, manchete, mês futuro, "Ligar?", salário atrasado | Não |
| F2-c (18-04c) | Planejamento e assistente | Não |

## F2-b entregue (11/12)
- O Dashboard passa a ler a renda cadastrada: a manchete mostra o que sobra depois de separar as contas do começo do mês seguinte, e o mês futuro mostra a previsão.
- Testes: os 13 critérios do plano com a fixture fictícia, mais fatura de cartão e duas regressões vindas da revisão; navegador sem erros.
- Revisão de código (typescript-reviewer): aprovado com ressalvas; corrigidas antes do PR (match "Ligar?" antes do aviso de atraso, salário adiantado ainda separa, data do mock no Separado, renda pausada não desliga a receita virtual, dia 31 em fevereiro, mês vazio pela competência, dia nulo).
- Simplificação: o aviso de salário atrasado leva a Compromissos, em vez dos botões "mudar a data / não veio".

## F2-c entregue (10/12, noite)
- % 50/30/20 (Dashboard, Planejamento, assistente) pela renda base de Minha renda, sem extras (D14).
- Assistente ganha separado, livre previsto e renda base.
- Ajustes pedidos pelo dono após conferir o Dashboard no celular: "≈" no card Receitas e extra de parcela única sem "todo dia N".
- Revisão: código aprovado com ressalvas (corrigidas: base do % no assistente, extra "sempre", renda base zero); segurança aprovado.
- Pedidos do dono registrados: thread para a equipe estudar como o usuário acha "Minha renda" (18-04d) e tour interativo (backlog).
