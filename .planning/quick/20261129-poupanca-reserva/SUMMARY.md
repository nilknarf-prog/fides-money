---
task: poupanca-reserva
title: Poupança ignorada + cofres como reserva — fatias 0 e 1
date: 2026-11-29
status: partial
---

# Summary (fatias 0 e 1)

## O que foi feito
- `assets/fides-store.jsx`: `normalizeAccount` passa a ler `purpose` (fallback 'livre') e `parent_account_id`; helpers globais `acctTypeLabel`, `acctTypeSummary`, `acctPurpose`, `isReserva`, `isLivre`, `computeBalances`; o provider expõe `saldoLivre/saldoReserva/saldoInvestido/saldoTotal` via `useMemo` incondicional (o fallback mock usa `computeBalances(ACCOUNTS)`); `addAccount` grava `'corrente'` em vez de `'checking'`.
- `assets/fides-contas.jsx`: card mostra "Conta poupança/digital/corrente"; caption do capítulo vira "5 correntes · 1 poupança".

## Verificação
- `@babel/standalone@7.29.0` (mesma versão do `index.html`) transpila `fides-store.jsx` e `fides-contas.jsx` sem erro.
- Helpers testados em node: poupança→"Conta poupança", checking→"Conta corrente", resumo "5 correntes · 1 poupança", `computeBalances` separa livre/reserva/investido.
- Nenhum número muda: a coluna `purpose` ainda não existe, então tudo é 'livre'.
- UAT pendente (dono): tela Contas mostra "Conta poupança" na Reserva 99Pay.

# Summary (fatia 3) — 2026-11-29

## O que foi feito
- `fides-store.jsx`: helper `sortLivresPrimeiro`; provider expõe `accountsPicker` (livres primeiro, reserva/investimento no fim) via `useMemo` incondicional.
- `fides-studio.jsx` (Dashboard): "terminará com R$ X livre" usa `saldoLivre` e ignora pendentes lançados em contas fora do livre; lede ganha "Sua reserva de R$ X fica fora desta conta" quando há reserva/investimento.
- `fides-contas.jsx`: métrica "Disponível" = saldo livre; métrica "Reserva" (só aparece se houver conta fora do livre); patrimônio "disponível + reserva − cartões"; rótulo "· 🔒 Reserva"; barra de distribuição ignora saldo negativo; faixa de métricas com 5 colunas (`.ctn-strip-5` em `fides-contas.css`).
- `fides-metas.jsx`: "dinheiro parado" passa a usar só o saldo livre.
- `fides-transacoes.jsx` e pagamento de fatura: seletores usam `accountsPicker` e marcam "(reserva)".

## Verificação
- Babel 7.29.0 transpila todos os arquivos tocados.
- Harness Playwright (mock + cofre de R$ 5.000 com pendente de −R$ 999 + conta negativa): Dashboard "terminará com R$ 14.184,15 livre" exclui cofre e pendente; Contas Disponível R$ 6.660,86, Reserva R$ 5.000, Patrimônio R$ 7.168,75; layout ok em 1280px e 390px.
- Sem reserva marcada, nenhum número muda (todas as contas 'livre').

## Achado fora do escopo
- `DashboardStudio` (`fides-studio.jsx`): `if (isEmpty) return` (~l.943) vem antes de `useState`/`useRef`/`useEffect` (~l.1016–1021) — violação de Rules of Hooks pré-existente; quando um usuário novo sai do estado vazio (primeira conta/lançamento) o React pode lançar "Rendered more hooks than during the previous render". Não corrigido aqui.

# Summary (fatia 3b) — 2026-11-29

## O que foi feito
- `fides-store.jsx`: `addAccount` devolve o id da conta criada (live: `insert().select('id').single()`; mock: id local).
- `fides-contas.jsx`: cofre (`parentId` de uma conta existente) aparece dentro do card da carteira, com saldo, botões Guardar/Resgatar e menu (editar/excluir); a carteira mostra "Disponível" e "Total no banco". Menu ⋯ de conta livre principal ganha "Criar cofre" (cria conta `poupança`/`reserva` filha + `transfer_funds` do valor inicial). `CofreModal`: Guardar/Resgatar via `transferFunds` com data de São Paulo; resgate acima do saldo do cofre é bloqueado; guardar acima do disponível só avisa. Excluir carteira com cofre avisa que o cofre vira conta solta (FK `on delete set null`).
- `fides-contas.css`: estilos `.ctn-cofres`/`.ctn-cofre`.

## Verificação
- Babel 7.29.0 transpila store e contas.
- Harness Playwright (mock): Guardar 1.000,50 → toast "R$ 1.000,50 guardados"; Resgatar 6.000 com cofre de 5.000 → botão desabilitado e aviso; menu do Bradesco mostra "Criar cofre" e cria "Cofre Bradesco"; excluir Nubank mostra o aviso do cofre. Layout ok em 1280px e 390px.
- UAT live pendente (dono): criar os cofres MP R$ 5.000 e 99Pay R$ 3.000.

# Summary (fatias 4 e 5) — 2026-11-29

- Fatia 4 (PR #7, mergeado): contexto do assistente e `consultar_saldo` com finalidade da conta e `resumo {saldo_livre, reserva, investido}`; prompt responde "quanto tenho" com o saldo livre.
- Fix (PR #6, mergeado): rename de conta falhava calado — PostgREST com cache de schema velho (PGRST204) após a migração pelo SQL Editor; `notify pgrst, 'reload schema'` resolveu; `updateAccount` agora devolve erro e o modal avisa.
- Fatia 5: `supabase/goal-accounts.sql` (FKs compostas, `unique(account_id)`, RLS, revoke anon, reload do PostgREST) + testes em `analises/poupanca-reserva/sql/testes-fatia5.sql`. Store: `goalLinks`, `setGoalAccounts`, `computeGoalsEff` (meta ligada → atual = Σ saldos; manual fica em `atualManual`). Metas: "Ligar a cofres" no menu, `VincularCofresModal` (cofre só numa meta, alvo sugerido 6× média essencial de 3 meses), card mostra "Cobre N meses"/"Vem de", pill "🔒 Coberta"/"🔒 Cofres", "Guardar" abre o `CofreModal`. "Abaixo do alvo" após saque ficou de fora (exige histórico).
- Verificação: Babel ok; harness mock ligou "Cofre Nubank" à meta Reserva → R$ 5.000 de 15.000, "Cobre 5,5 meses", Guardar abre transferência.
