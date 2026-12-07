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

## Decisões pendentes do dono (D1–D17, resumo)
Saldo previsto cumulativo; mês em que a fatura sai do saldo; base do % do grupo; conferência da fatura de 01/01; correção única do contador do cartão; glossário de nomes; Família; Relatórios na navegação e no plano premium; onde e como sugerir limites; marcar limite sugerido no banco; renda base; projeção; ordem das fases; escopo mínimo dos Relatórios; destino do PR #21.

## Status
Plano aprovado pelo manager (9,55). Aguardando a palavra final do dono.
