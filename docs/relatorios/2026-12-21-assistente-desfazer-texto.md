# Assistente: dizer o que não consegue e nunca pedir ID (21/12/2026)

**O que aconteceu:** o dono pediu ao assistente para desfazer uma transferência. O assistente não tem ação de excluir nem de transferir (só lançar, recategorizar, editar e criar categoria), não disse isso e pediu ao usuário o ID da transação, que é um código interno.

**O que mudou (só texto do prompt em `api/assistant.js`):**
- Lista do que ele NÃO faz pelo chat: excluir/desfazer lançamentos, transferir, guardar/resgatar do cofre, pagar fatura, trocar conta/cartão. Nesses pedidos ele diz isso numa frase e aponta onde fazer no app (Transações › lançamento › Excluir; Contas).
- IDs são internos: ele acha o lançamento com `consultar_extrato` e confirma pela descrição, valor e data. Nunca pede ID.

**Revisão de segurança:** mudança de texto estático do prompt; nenhuma ferramenta, dado do usuário ou permissão nova. Não muda a superfície do assistente. A frase sobre transferência confere com `delete_transaction` (apaga o `transfer_group` inteiro).

**Processo:** o dono escolheu, por card de decisão, publicar este ajuste já e levar a ação "excluir lançamento" pelo processo completo da equipe (análise à parte).
