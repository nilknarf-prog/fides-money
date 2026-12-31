# Lançar gastos pelo WhatsApp (pedido de 30/12/2026)

**Pedido:** lançar gastos no Fides por conversa no WhatsApp, com conexão simples como a do concorrente. Retoma a Phase 14, pausada em 29/11.

**Situação:** plano aprovado pelo manager (9,52) e decisões D1 a D7 aprovadas pelo dono em 30/12. Fatia 2 (leitor) em PR. O robô ainda não lança nada.

## Equipe
| Quem | Função | O que fez |
|---|---|---|
| Ana | Produto | Conversa, estados do card, escopo |
| Bruno | Servidor | Falhas do código atual, reenvio, testes, passos da Meta |
| Carla | Banco e segurança | SQL com desfazer, ameaças, LGPD |
| Téo | Custos | Preços, rotas, chip |
| Orquestrador | Consolidação e execução | Fatos, divergências, plano, mockups, código |
| Manager | Notas | r1 9,07 reprovado; r2 9,52 aprovado |
| Revisor do leitor | Teste adversário | Cerca de 900 frases em 2 rodadas; achou valor cortado em "1.500reais" e outros casos, corrigidos e viraram teste |
| Revisor de banco | Banco e segurança | 2 rodadas no SQL da fatia 1; achou lançamento em dobro ao trocar e saldo errado em lançamento simultâneo, corrigidos |

## Decisões
D1 serviço oficial da Meta, sem cartão no teste · D2 conectar sem digitar o número · D3 confirmar sempre nas 2 primeiras semanas · D4 perguntar a conta uma vez e guardar · D5 começar com texto curto, sem IA · D6 número de teste e chip só depois · D7 só o dono no teste, WhatsApp fora do vitalício.

## Fatias
0 prova do caminho com o número de teste e o código atual · 1 banco · 2 leitor sem IA · 3 conectar · 4 lançar · 5 frase livre e áudio · 6 número definitivo e convidados. Substitui os planos 14-06 e 14-07.

**Risco em aberto:** fornecedores relatam que número estrangeiro, inclusive o de teste da Meta, pode ser barrado ao escrever para o Brasil (erro 130497). A fatia 0 verifica isso primeiro; se falhar, o chip brasileiro é antecipado.

## Fatia 2: leitor sem IA
`api/_lib/whatsapp/regra.js` lê "45 mercado", "120 farmácia cartão nubank", "uber 30 ontem", "recebi 500 freelance". Na dúvida pergunta ou recusa; nunca escolhe calado. `api/_lib/whatsapp/fatura.js` repete a regra de fatura do app, e um teste compara as duas em todos os dias de 2 anos com fechamento de 1 a 31. Rodar: `npm test`.

Nada no ar usa esses arquivos ainda. O SQL da fatia 1 fica fora do repositório até a fatia 0 passar.
