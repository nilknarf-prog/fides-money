# Relatório de trabalho — Correções do relatório do Muse (07/12/2026)

> Segue o [padrão de equipe](../processo/PADRAO-EQUIPE.md). Sem valores financeiros do dono (o repositório é público). O plano completo, os pareceres e os mockups ficam na pasta privada do projeto (`analises/relatorio-muse-0712/`).

## Pedido
O Muse analisou o app (somente leitura) e listou, a pedido do dono:
- **P0:** 7 números que não fecham (mês fixo em "Para onde foi", dois saldos com o mesmo nome, fatura com dois valores, "Sobra" num estouro, percentuais sem rótulo, gráfico sem valores, contagens que não fecham).
- **P1:** seção de Relatórios, limites automáticos, salário base com receitas variáveis, Configurações.
- **P2:** menu recolhido, Família em construção, ícone duplicado, chip do assistente, texto do sininho.

## Histórico
1. Uma primeira correção direta foi feita e aberta como PR #21. O dono pediu para **refazer no padrão de equipe**. O PR #21 virou **rascunho** e serve só de insumo; não será mergeado como está.
2. Análise em equipe (abaixo), aprovada pelo manager na rodada 2.
3. Aguardando as decisões do dono. Nenhum código novo antes disso.

## Equipe e contribuições

| Função | O que fez | Conclusões principais |
|---|---|---|
| Orquestrador | Fatos de partida no código e no banco (só leitura); distribuição; conferências que fecharam "não sei"; ajustes pós-aprovação; mockups publicados | Os 7 bugs P0 são reais; um contador de cartão no banco está defasado; limites gravados por mês somem no mês seguinte; repositório é público |
| Especialista de Números | P0 item a item, glossário único, casos de teste | Saldo previsto errado para meses futuros; o "estouro" vinha das categorias sem limite; uma função única de cálculo; 8 bugs extras |
| Especialista de Frontend/UX | Textos de tela, acessibilidade, especificação dos mockups | Explicações em `title` não aparecem no iPhone (novo componente ⓘ); gráfico ilegível no celular; contraste de cinza abaixo do AA |
| Especialista de Produto | P1 e ordem das fases | Sugestão de limites já existe mas está escondida e grava só o mês; renda base via compromisso "Receber"; Relatórios MVP; Família fora do menu |
| Especialista de Banco | Contador do cartão, schema da renda, limites, relatórios | Derivar o "usado" das compras + SQL único de correção; coluna `income_class`; risco do corte de 1.000 linhas por consulta no futuro |
| Redator do orquestrador | Plano consolidado (r1) e correções (r2) | 17 divergências resolvidas, 17 decisões para o dono, fases F0a-1 a F5 |
| Manager | Conferiu citações no código e as contas; notas por especialista e por critério | r1 reprovado; r2 aprovado (abaixo) |
| Designer | 11 telas (celular e desktop) | P0, P2 e propostas P1 |

## Notas do manager

| Critério | r1 | r2 |
|---|---|---|
| C1 Encaixe no pedido | 8,8 | 9,6 |
| C2 Correção técnica | 8,9 | 9,4 |
| C3 Completude | 8,9 | 9,5 |
| C4 Segurança e privacidade | 8,4 | 9,7 |
| C5 Custo × retorno | 8,9 | 9,5 |
| C6 Honestidade e decisões | 9,1 | 9,6 |
| **Média** | **8,83** (reprovado, 14 correções) | **9,55 APROVADO** |

Principais correções da r1: privacidade (repositório público), assistente IA incluído no escopo com revisão de segurança, componente ⓘ antes dos textos que o usam, corte dos Relatórios como decisão do dono, regras para depois de pagar a fatura, testes de não-regressão do que já funciona bem.

## Fases propostas (cada uma vai sozinha para a `main`)
- **F0a-1** componente ⓘ + função única de cálculo + P0 de números · **F0a-2** cartão, pós-pagamento e assistente (com security-reviewer) · **F0b** legível no iPhone · **F0c** P2 rápido · **F0d** SQL opcional do dono.
- **F1** limites automáticos · **F2** renda base e extras · **F3** Relatórios · **F4** Configurações · **F5** Relatórios v2.
- Registro no GSD proposto: F0 = Phase 19; F1 = Phase 20; F2 = plano 18-04; F3 = Phase 21; F4 = Phase 22; F5 = Phase 23.

## Decisões do dono (D1–D17)
- 08/12: D1, D2 e D6–D17 aprovadas conforme as recomendações da equipe. D4: o dono conferiu em qual fatura cai a parcela que estava em dúvida.
- 09/12: D3 = o % do limite do grupo usa só as categorias com limite, e o gasto "sem limite" aparece ao lado. D5 = rodar uma vez o SQL que alinha o contador do cartão com as compras não pagas; o dono rodou no SQL Editor e o resultado foi conferido.

## Execução
| Fase | GSD | PR | Status |
|---|---|---|---|
| F0a-1 (ⓘ + resumo do mês + P0 de números) | 19-01 | #23 | mergeado em 10/12 |
| F0e (recheck do Muse de 10/12) | 19-01b | aberto em 10/12 | aguarda o ok do dono |
| F0a-2 (cartão, pós-pagamento, assistente) | 19-02 | — | próxima |
| F0b (iPhone) | 19-03 | — | — |
| F0c (P2) | 19-04 | — | — |
| F0d (SQL do contador) | tarefa do dono | — | feito em 09/12 |

### F0a-1 — o que entrou
- Componente `Dica` (ⓘ) em `fides-ui.jsx`: folha embaixo no celular, balão no desktop, fecha com Esc, toque fora ou "Entendi"; alvo de 44 px; hooks só no topo.
- `FidesCalc.resumoMes` (`fides-data.jsx`), exposto pelo store como `resumoMes`/`resumoDoMes`: receitas, despesas, despesas pagas, em aberto (pendente + agendado, só despesas), a receber, resultado, contagens e saldo previsto cumulativo (só mês atual ou futuro).
- Dashboard: manchete pelo saldo previsto (mês passado mostra o resultado), frase narrativa mantida, equação visível + ⓘ, resultado do mês + ⓘ, comparação com o mês anterior com cor pelo sinal, "Despesas pagas … de X no mês", "Em aberto" com contagem de compras na fatura, legenda do gráfico com despesas pagas + em aberto, sem legenda "Projeção", "distribuídos em {mês}" com o ano só quando é outro ano, grupos em % da renda com meta e o limite em segunda linha.
- Transações: chip "Em aberto" (só despesas, pendente + agendado), chip "Movimentações" + ⓘ, linha "N lançamentos = receitas + despesas + movimentações", "Resultado de {mês}" sem filtro e "Soma da seleção" com filtro.
- Planejamento: "Acima do planejado" quando passa do limite, legenda "limites de N de M categorias", decomposição visível com botão "Sugerir limites", total do grupo com todas as categorias e o % do limite só sobre as categorias com limite (D3), metas do grupo vindas do perfil, card "Limite do grupo" (antes dizia "da meta"), acentos.
- Teste: Playwright com dados locais (fora do repositório), relógio fixo em dezembro/2026; conferidos dezembro, janeiro e fevereiro (futuros), novembro (passado), 428 px e 1920 px, sem erros de console. Os números de aceite do plano bateram.

## Status
Plano aprovado pelo manager (9,55) e decisões do dono registradas. Execução fase a fase, cada uma num PR, merge só com o ok do dono.
