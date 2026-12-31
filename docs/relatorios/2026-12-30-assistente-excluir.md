# Assistente exclui lançamento (pedido de 21/12, aprovado em 30/12/2026)

**Pedido:** o dono pediu ao assistente para desfazer uma transferência. Ele não conseguia (não havia ação de excluir) e pediu o ID da transação. O texto foi corrigido logo (PR #60: dizer o que não consegue, nunca pedir ID). Este trabalho dá a ele a ação de excluir.

## Equipe
| Agente | Função | O que fez |
|---|---|---|
| Ana | Produto e Assistente | Escopo da v1, texto do prompt e da ferramenta, custo (1 chamada ao modelo), decisões D1–D8 com sugestão |
| Bruno | Frontend e UX | Fluxo no cliente, causa provável no extrato (entrada da transferência vista como "receita"), card por caso, mockups M1–M9 |
| Carla | Banco e Segurança | `delete_transaction` por tipo (transferência apaga os dois lados; linhas da fatura bloqueadas), riscos e travas, sem SQL na v1 |
| Manager | Avaliação | r1 8,83 (reprovado: "o último" sem limite, estado defasado, lote misto, pontos de integração) → r2 9,50 APROVADO, com 3 condições aplicadas no código |
| security-reviewer | Revisão do PR | Aprovado; pediu versão nova no `?v=` do store e casamento inverso só com 3+ letras (feitos) |
| Orquestrador (Claude) | Consolidação e código | Plano, implementação, testes |

## Decisões do dono (30/12): todas as sugestões
D1 fazer agora · D2 o app procura (sem ID) · D3 transferência inteira · D4 pagamento de fatura e "todas as parcelas" fora · D5 sem "Desfazer" depois de excluir · D6 sem lote · D7 só premium · D8 extrato melhor.

## O que mudou
- `api/assistant.js`: ferramenta `excluir_lancamento` (critérios: `ultimo`, `tipo`, `descricao`, `valor`, `data`, `conta_ou_cartao`; sem ID), entra só para premium (`WRITE_FUNCTIONS`); prompt com quando usar e o que ainda não faz; "apaguei/excluí/desfiz" proibidos sem ferramenta.
- `assets/fides-claude.jsx`:
  - busca no cliente depois de reler os dados (`refreshData` devolve `{ok, transactions}`); transferência vira um candidato só;
  - "o último" = o que o assistente lançou nesta aba, senão o criado nas últimas 24 h, sem linhas automáticas; empate vira lista;
  - 0 candidatos ou mais de 5: o modelo pergunta um detalhe; 2 a 5: lista para tocar;
  - card montado só com as linhas do banco ("Lançado em", efeito no saldo/limite, parcela, recorrente, fatura paga, aviso "não dá para desfazer pelo chat");
  - pagamento de fatura e "Restante do cartão" (ids de `card_invoices`, ou movimentação sem `transfer_group`): card de bloqueio com o caminho em Contas;
  - exclusão sozinha (nunca no mesmo lote de outra escrita, 1 por resposta), resultado local sem IDs, sem "Desfazer";
  - extrato: tipo `transferencia` com de/para, data DD/MM/AAAA, mais novo primeiro; filtro de cartão também por `acct`.
- `assets/fides-store.jsx`: `createdAtDb` (sem data falsa) e retorno de `refreshData`.
- `assets/fides-claude.css`: estilos do card de exclusão.

## Banco
Sem SQL. Conferido no banco (só leitura, 30/12): `delete_transaction(uuid)` é SECURITY DEFINER, confere o dono, trata `transfer_group`, bloqueia a linha automática da fatura; anon sem execução.

## Testes (Supabase e IA falsos, valores fictícios)
15 cenários ok: transferência por tipo e por "a última", lista com 2, cancelar não apaga, fatura bloqueada, parcela, nada encontrado, lote misto, duas exclusões, parcelas criadas juntas, linha automática mais nova ignorada, nada em 24 h, erro do banco, usuário free, "apaguei" falso, extrato.

## Fora da v1 (fase 2, plano próprio)
Lixeira com restauração, apagar todas as parcelas (sem vínculo no banco hoje), lote, pagamento de fatura pelo chat.
