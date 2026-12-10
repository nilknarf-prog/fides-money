# Relatório — recheck do Muse (10/12/2026)

Segundo relatório do Muse, feito depois do PR #23 (F0a-1). Processo: [padrão de equipe](../processo/PADRAO-EQUIPE.md). Sem valores financeiros nem dados pessoais (repositório público).

## Equipe e notas
| Papel | O que fez |
|---|---|
| Orquestrador | Separou o que já estava no plano de 07/12 do que era novo, conferiu código e banco (só leitura), consolidou o plano e desenhou os mockups |
| Números | Causas e regras de cada item novo, com aceite por invariante |
| Frontend/UX | Telas para 428 px e 1920 px, acessibilidade, Rules of Hooks |
| Produto | Prioridade, ordem das fases, decisões para o dono, resposta ao Muse |
| Manager | r1 9,18 (reprovado: privacidade do aceite, Metas ligadas a cofres, correção de dado) · r2 9,28 (reprovado: o caminho de correção proposto não existia no banco) · **r3 9,52 aprovado** |

## Resposta aos itens do Muse
| Item | Situação | Fase |
|---|---|---|
| 1 Gráfico sem eixo/tooltip | já planejado (gráfico legível no iPhone) | F0b (19-03) |
| 2 Soma ao marcar linhas | **novo**: o PR #23 fez a soma do filtro, não das linhas marcadas | F0e (19-01b) |
| 3 Cartão: usado × fatura, "+N mais" que não abre | já planejado (fatura × limite comprometido); acrescentados: valor de cada outra fatura, botão "Ver todas as compras", sai o "+N em aberto" | F0a-2 (19-02) |
| 4 "Maior lançamento" | diagnóstico corrigido: o app já deixa movimentações fora; o lançamento era uma despesa real. O texto passa a "maior despesa", com a categoria | F0e |
| 5 Metas "aporte regular/automático" | **novo**: o app não faz aporte sozinho; vira "aporte mensal planejado" e conta só metas em curso | F0e |
| 6 Sugestão de limites | já planejado; acrescentados critério visível, média por categoria e sugestão dentro de "Definir limite" | F1 (Phase 20) |
| Estrutural (Relatórios, renda base, Configurações, Família, menu) | já planejado | F3, F2, F4, F0c |

## Decisões do dono (10/12)
- O lançamento investigado no item 4 é despesa real (cartão fora do app); não há valor em dobro. Uma categoria lançada por engano será corrigida pelo próprio dono.
- Ordem: F0e → F0a-2 (antes do vencimento da fatura) → F0b → F0c → F1 → F2 → F3 → F4.
- Nomes: "Soma da seleção (N)" para linhas marcadas; "Soma do filtro" para filtro/busca.
- Metas: textos de "aporte planejado" agora; "guardado no mês × planejado" numa fase futura.
- Pagamento de cartão lançado como despesa: aviso ao lançar e conferência dos lançamentos antigos (F1).

## Pedido ao Muse
Refazer o recheck depois de cada merge, olhando os itens daquela fase, também no celular (~428 px). Entre duas fases, "nada mudou" nos itens das próximas fases é o esperado.
