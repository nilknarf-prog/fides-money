---
phase: 18-compromissos-e-lembretes
plan: 18-04c
status: em PR (aguarda o ok do dono)
---

# 18-04c — F2-c: Planejamento, assistente e ajustes

Sem banco.

## O que mudou
- `rendaBaseMes` (`assets/fides-store.jsx`): renda base do mês = salários e rendas fixas de Minha renda (recebido → o valor que caiu; senão o previsto; extras fora). Exposta como `rendaBase` / `rendaBaseDoMes`.
- O % 50/30/20 do Dashboard, do Planejamento e do assistente usa a renda base quando existe (D14); sem renda cadastrada, segue com as receitas lançadas.
- Assistente: `totais_do_mes` ganha `separado_contas_mes_seguinte`, `livre_previsto` e `renda_base_mes`; o prompt explica quando usar cada um.
- Card Receitas do Dashboard mostra "≈" quando há previsto.
- Minha renda: extra de parcela única deixa de mostrar "todo dia N".

## Verificação
- Testes Node: renda base (6 casos) + os 13 critérios da F2-b, tudo ok.
- Navegador (modo demo): Perfil, Dashboard e Planejamento sem erros.
- Revisão: código aprovado com ressalvas (3, corrigidas); segurança aprovado (só números novos no contexto do assistente, nenhum texto do usuário).

## Registrado para depois (pedido do dono, 10/12)
- 18-04d: onde o usuário acha "Minha renda" (thread própria, análise em equipe).
- Backlog: tour interativo para usuários novos.
