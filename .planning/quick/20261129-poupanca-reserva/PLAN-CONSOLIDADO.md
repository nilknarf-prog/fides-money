# PLANO CONSOLIDADO — Poupança/corrente e reserva de emergência · rodada 2

> **Substitui `r1/plano-consolidado.md`.** Incorpora as correções 1–5 do manager (`r1/manager.md`), marcadas com **[M1]…[M5]**.
> Só planejamento. Nada foi editado no repo, sem branch, sem commit. Repo lido em 2026-11-29 (`a78c13f`). Banco consultado **só leitura** (MCP): tipos e saldos das contas, colunas de `accounts`/`goals`, Postgres 17.
> Fontes: `00-fatos-diagnostico.md` + pareceres `r1/especialista-banco.md`, `r1/especialista-produto.md`, `r1/especialista-frontend.md`.

## 0. Premissas

- P1. Um usuário real (o dono). Contas live: Mercado Pago (corrente, ~R$ 7,8k, mistura livre + cofre), Reserva 99Pay (poupança, ~R$ 3k, **usada no dia a dia**), Infinite Pay, Bradesco, Nubank. **[Correção 2026-11-29: a conta "Teste" pertence ao outro usuário do banco, não ao dono. Não entra nos totais dele e NÃO deve ser excluída.]**
- P2. "Reserva de emergência" = dinheiro que **não** deve aparecer como livre para gastar, mas **continua** sendo patrimônio.
- P3. Receitas e despesas do mês **já** ignoram transferências (`isTransfer`, `fides-studio.jsx:960`). O problema real está nos **saldos** (hero, Contas, Metas, IA), não no fluxo do mês.
- P4. Deploy = push na `main` → Vercel. Cada fatia precisa ser segura sozinha.

## 1. Diagnóstico (questão 1: "o app ignora poupança")

**Causa:** o tipo é salvo corretamente (live: "Reserva 99Pay" = `poupança`), mas:
1. **Nenhum cálculo lê `accounts.type`.** Todos os saldos fazem `accounts.reduce(a.balance)` sem filtro (`fides-studio.jsx:972`, `fides-contas.jsx:520`, `fides-metas.jsx:1120`, `fides-claude.jsx:148`).
2. **O rótulo mente:** `fides-contas.jsx:837` mostra `Conta {digital ? 'digital' : 'corrente'}` → poupança aparece como "Conta corrente". A legenda `:793` diz fixo "contas correntes e digitais".
3. Detalhe: insert grava fallback `'checking'` (`fides-store.jsx:620`) e o schema tem default `'checking'`, mas o app usa `'corrente'`. Hoje não há linha com `'checking'`; alinhar.

**Por que não basta "poupança = reserva"** (consenso dos 3 especialistas): `type` descreve o produto do banco, não a finalidade. Com os dados de hoje, excluir `type='poupança'` tiraria do livre os R$ 3k da 99Pay que pagam combustível e delivery, e não separaria nada do Mercado Pago. Logo: **`type` vira só rótulo; a finalidade ganha campo próprio.**

## 2. Debate e consenso

| Ponto | Banco | Produto | Frontend | **Consolidado** |
|---|---|---|---|---|
| Regra de exclusão | `purpose` novo | atributo "Reserva" | `purpose` novo | **`accounts.purpose` = 'livre' \| 'reserva' \| 'investimento'** (default 'livre' → zero regressão) |
| Cofre | sub-conta com `parent_account_id` | conta separada, agrupada sob o banco; sub-conta "depois" | sub-conta | **Cofre = conta própria com saldo próprio** (todos concordam) **+ `parent_account_id` opcional** só para agrupar sob a carteira. Custa 1 coluna + FK; evita retrabalho. |
| "Valor reservado" dentro da conta (C) | descarta | descarta | — | **Descartado**: número digitado sem histórico, pode passar do saldo |
| Guardar / resgatar | `transfer_funds` | transferência | transferência | **Sempre `transfer_funds`** (não vira despesa; já existe; sem RPC nova) |
| Metas | tabela `goal_accounts` + view | fonte "contas vinculadas" ou "manual" | `goals.account_id` | **`goal_accounts`** (a reserva vive em 2 cofres: MP e 99Pay). Meta sem vínculo segue manual |
| Conta "Teste" | excluir | excluir | flag `include_in_totals` | ~~Excluir a conta~~ **Não se aplica**: a conta é de outro usuário. Sem flag nova |
| Patrimônio líquido | soma tudo | soma tudo | soma tudo | **Soma tudo**, mostrando faixas livre/reserva |

## 3. Regra dos números (o que inclui reserva)

| Tela / número | Local | Inclui reserva? | Texto proposto |
|---|---|---|---|
| Hero "Você terminará <mês> com R$ X livre" | `fides-studio.jsx:972-975`, `:1058-1067` | **Não** | acrescentar: "Sua reserva de R$ Z fica fora desta conta." |
| Receitas / despesas / em aberto | `fides-studio.jsx:960-967` | já não depende de conta | sem mudança |
| Contas: "Saldo em contas" | `fides-contas.jsx:761` | dividir | **"Disponível R$ X · Reserva R$ Z"** |
| Contas: Patrimônio líquido | `fides-contas.jsx:783` | **Sim** | "disponível + reserva − cartões" |
| Metas: "dinheiro parado → Tesouro" | `fides-metas.jsx:867`, `:1120`, `:1450-1455` | **Não** | usar disponível; nunca sugerir mexer na reserva |
| Dashboard "Meta poupança" | `fides-studio.jsx:990`, `:1114` | via metas | não somar reserva 2× (teste T16) |
| Assistente IA (contexto) | `fides-claude.jsx:148` | separado | "Livre: … Reserva: …" com rótulo por conta |
| **Assistente IA (escrita) [M1]** | `findAccountByName` `fides-claude.jsx:155-158` (primeiro nome que *contém* o texto); `lancar_transacao` em `api/assistant.js:114-182` | — | O assistente **escreve** desde a Phase 12 (o CLAUDE.md está desatualizado). "gastei 30 no mercado pago" poderia cair no "Cofre Mercado Pago". Nova ordem: nome **exato** → conta **livre** que contém o texto → reserva; lançamento que tira dinheiro de reserva mostra aviso na confirmação |
| Despesa **pendente** em conta reserva [M5] | `fides-studio.jsx:973-975` | — | Sai do `saldoProjetado` (não vai sair do dinheiro livre). Aparece na linha da reserva |
| Bot WhatsApp `consultar_saldo` | Phase 14, handler ainda não existe | separado | nasce respondendo livre e reserva separados |
| Seletores padrão (`accounts[0]`) | pagar fatura, nova transação, import | — | preferir conta livre, nunca o cofre por padrão |

**Regra única no store** (frontend §2): funções puras em `fides-store.jsx` (`isReserva`, `acctTypeLabel`, `computeBalances`) e um `useMemo` **no provider** expondo `saldoLivre`, `saldoReserva`, `saldoTotal`. Nenhum hook novo dentro de `DashboardStudio` (retorno antecipado em `fides-studio.jsx:943`) nem do `AportarModal` (Rules of Hooks, bug da Phase 07).

## 4. Modelo de dados (SQL completo em `r1/especialista-banco.md` §4)

- **Fase Reserva:** `accounts.purpose` (CHECK) + `accounts.parent_account_id` com **FK composta `(id, user_id)`** (FK ignora RLS; a composta impede apontar para conta de outro usuário) + trigger de profundidade 1 (cofre não tem cofre). PG 17 confirmado → a FK com `on delete set null (parent_account_id)` funciona; o fallback da §4.3 não é necessário. RLS de `accounts` não muda.
- **Fase Metas:** tabela `goal_accounts (goal_id, account_id, user_id)` com FKs compostas, RLS na mesma migração, `revoke` de `anon`; view `goal_progress` **com `security_invoker = true`** (sem isso vaza dados de todos). Meta vinculada: valor atual = soma dos saldos vinculados; sem vínculo: `goals.current` como hoje. "Aportar" numa meta vinculada abre a transferência para o cofre.
- **Decisão do dono (2026-11-28): a fonte do valor é escolhida por meta.** Toda meta nova começa **manual** (como hoje). "Ligar a cofres" é opcional, por meta, e pode ser desfeito.
- **[M2] Sem dupla contagem:** `goal_accounts` ganha `unique (account_id)` (um cofre alimenta **uma** meta só). Leitura do valor efetivo: **no store**, calculado a partir de `accounts` + `goal_accounts` já carregados (mesma regra da view); a view `goal_progress` fica para o bot/consultas SQL. Assim o modo mock continua funcionando sem a view.
- **[M2] Conclusão automática:** `patchComAutoConclusao` (`fides-metas.jsx:78-85`) só olha `current`. Meta vinculada não grava `current`; o status vem do valor efetivo: **"Coberta"** (≥ alvo), **"Abaixo do alvo"** (caiu depois de coberta, após saque). Meta de reserva não vira "Concluída" de forma definitiva, porque é permanente.
- **[M2] Meta de reserva já existente com `current` manual:** ao vincular contas, o `current` antigo fica guardado e deixa de ser exibido (aviso: "o valor passa a vir dos cofres"). Desvincular volta ao manual com esse valor. É decisão sua (§9.8).
- Alvo sugerido da reserva: **6 × média das despesas essenciais pagas nos últimos 3 meses** (grupo `essencial`), com a conta à mostra e editável. Indicador principal: "cobre N meses". Saque → "Abaixo do alvo" + plano de recomposição, sem tom de fracasso.

## 5. Migração dos seus dados (na UI, depois da Fatia 2)

> Valores informados pelo dono em 2026-11-28: **Cofre Mercado Pago R$ 5.000**, **Cofre 99Pay R$ 3.000**. Com os saldos do app hoje (MP ~R$ 7.789, 99Pay ~R$ 3.000), o livre fica MP ~R$ 2.789 e 99Pay ~R$ 0. O hero cai R$ 8.000. Se a 99Pay tiver saldo livre de verdade, o saldo dela no app está desatualizado: conferir antes de transferir.

1. Renomear "Reserva 99Pay" → **"99Pay"**, tipo Digital, finalidade Livre (as 84 transações ficam onde estão).
2. Criar **"Cofre 99Pay"** (finalidade Reserva, dentro de 99Pay) com saldo 0.
3. Criar **"Cofre Mercado Pago"** (finalidade Reserva, dentro de Mercado Pago) com saldo 0.
4. Transferir de cada carteira para o seu cofre **o valor que o app do banco mostra no cofre hoje** (`transfer_funds`). **[M5]** O front passa `p_date` com a data de São Paulo, porque sem isso a RPC usa a data UTC (`derived-balance.sql:74`) e uma transferência feita depois das 21h cairia no dia seguinte.
5. Conferir: patrimônio igual ao de antes (T12); hero cai exatamente o valor dos cofres (T11).
6. ~~Excluir a conta "Teste".~~ Não se aplica: ela é de outro usuário.
7. (Fase Metas) Criar a meta "Reserva de emergência" vinculada aos dois cofres.
Não mexer em `opening_balance` nem reclassificar o passado.

## 6. Fatias de entrega (cada uma vai sozinha para a `main`)

| # | Fatia | Toca | Esforço | Depende de |
|---|---|---|---|---|
| 0 | Rótulo "Conta poupança" + legenda por tipo; alinhar `'checking'`→`'corrente'` no insert | `fides-contas.jsx:837,793`, `fides-store.jsx:620` | ~0,5 h | — |
| 1 | Regra única no store (sem mudar números enquanto `purpose` não existir) | `fides-store.jsx` | 1–1,5 h | 0 |
| 2 | Migração `purpose` + `parent_account_id` + campo "Finalidade" e "Dentro de" no formulário. **[M1]** No mesmo deploy: `findAccountByName` com nome exato → livre → reserva, e aviso ao lançar saída de conta reserva | `supabase/`, `fides-contas.jsx`, store, `fides-claude.jsx:155-158` | 3–4 h + reviews | 1, sua aprovação |
| 3 | Telas usam livre/reserva (tabela §3), pendentes de reserva fora do projetado, seletores padrão com livres primeiro, barra com largura mínima 0 | studio, contas, metas, transações | **4–5 h** [M3] | 2 **e** sua migração (§5) |
| 3b | **[M3] Agrupamento na tela Contas:** cofres aparecem recuados sob a carteira, com subtotal "Carteira R$ X · Cofre R$ Z". Excluir a conta-mãe: o cofre **não** é apagado, vira conta solta (`on delete set null`), e o diálogo de exclusão avisa isso. Inclui "Criar cofre" no menu ⋯ da carteira (cria a conta reserva + `transfer_funds` do valor inicial) e os botões Guardar/Resgatar (transferência pré-preenchida). Card mostra disponível, cofre e "Total no banco" | `fides-contas.jsx` | 3–4 h | 3 |
| 4 | Assistente lê livre/reserva no contexto | `fides-claude.jsx:148`, `api/assistant.js` | 1–1,5 h + security review | 3 |
| 5 | Metas vinculadas (`goal_accounts` com `unique(account_id)`, valor efetivo no store, status Coberta/Abaixo do alvo, alvo sugerido, "Guardar na reserva" abre transferência) | `supabase/`, `fides-metas.jsx`, store | 5–7 h + reviews | 3 |
| 6 | Bot `consultar_saldo` livre/reserva; nome resolve para conta livre | Phase 14 | dentro da 14 | 2 |
| 7 | **Opcional, sua decisão (§9.7):** correção de acesso do `recalc_account_balance` | `supabase/derived-balance.sql` | 1–2 h + reviews | — |

**[M5]** Esta análise revisa a decisão R3 da fase 00-03 (`.planning/ROADMAP.md:103`), que somou "correntes + Reserva 99Pay" no saldo projetado. Ao executar, registrar em `.planning/` que o projetado passa a usar só o dinheiro livre.

Regras do projeto: tudo em `supabase/` e `api/` passa por `security-reviewer` + `database-reviewer` antes do commit (CLAUDE.md). Registrar como fase/quick no `.planning/` (GSD). Fatia 3 só depois de você fazer a §5, senão o hero não muda (nenhuma conta marcada) ou cai de forma errada.

## 7. Riscos

- Hero cai de uma vez pelo valor dos cofres → a frase "sua reserva de R$ Z fica fora" sai no mesmo deploy.
- Guardar no cofre lançado como **despesa** em vez de transferência conta 2× → o formulário de cofre só oferece transferência; o assistente pede confirmação para gasto em conta reserva.
- Barra de distribuição em Contas já quebra com saldo negativo (`fides-contas.jsx:1057-1068`) → largura mínima 0.
- `accounts[0]` como padrão pode cair no cofre → ordenar livres primeiro.
- **Achado pré-existente, fora do escopo mas recomendado:** `recalc_account_balance` é SECURITY DEFINER sem checar dono e executável por `authenticated` (e provavelmente `anon`): quem souber o id de uma conta alheia lê o saldo dela (`supabase/derived-balance.sql:13-25`). Correção: função interna + pública com guarda de dono. Conferir grants live antes.

## 8. Testes de aceite
**Banco e dados:** T1–T16 em `r1/especialista-banco.md` §8 (CHECK, FK entre usuários, profundidade, transferência e exclusão em par, idempotência, `get_advisors`, hero, patrimônio inalterado, fluxo do mês inalterado, rótulo, bot, meta sem dupla contagem). Mais:
- T17 [M2] vincular o mesmo cofre a uma 2ª meta → falha `unique(account_id)`.

**Front [M4]** (rodar em mock **e** live):
- F0 Fatia 0: "Conta poupança" aparece na Reserva 99Pay; legenda "5 correntes · 1 poupança"; nenhum número muda.
- F1 Fatia 1: todos os totais (hero, Contas, Metas, contexto da IA) **idênticos** antes e depois, em mock e live, já que nenhuma conta tem `purpose`.
- F2 Hooks: abrir o Dashboard num mês vazio e num mês com dados, alternando; abrir e fechar o `AportarModal`; zero erro "Rendered more/fewer hooks" no console.
- F3 Saldo negativo numa conta: barra de distribuição não quebra (largura ≥ 0).
- F4 Seletores (nova transação, pagar fatura, import, transferência): a primeira opção é sempre conta livre, nunca o cofre.
- F5 [M1] Assistente: "gastei 30 no mercado pago" → conta Mercado Pago (livre); "tirei 200 do cofre do mercado pago" → Cofre, com aviso de que sai da reserva.
- F6 `saldoProjetado < 0` depois de tirar a reserva: o hero diz "no vermelho" e mostra a frase da reserva, sem sumir.
- F7 Despesa pendente lançada no cofre não reduz o hero.
- F8 [M3] Excluir a conta-mãe: o cofre continua, sem pai, com o saldo intacto.

## 9. Decisões para você (Deyglison)

> **Respostas do dono (2026-11-28):** 9.1 dentro da carteira (pediu para ver como fica na prática antes do veredito final); 9.2 (a) receita "Rendimentos"; 9.3 6 meses; 9.4 dois números; 9.5 MP R$ 5.000 e 99Pay R$ 3.000; 9.7 corrigir junto; 9.8 recomendação (valor vem dos cofres, o manual fica guardado). Metas: fonte escolhida por meta, começando manual.


1. **Modelo:** cofre como conta própria agrupada sob a carteira (`purpose` + `parent_account_id`). ← recomendado. Alternativa: cofre como conta solta, sem vínculo com a carteira (um pouco mais simples, mas a tela não agrupa).
2. **Rendimento do cofre:** (a) receita "Rendimentos", lançada 1×/mês ← recomendado (é dinheiro novo); (b) só ajuste de saldo, sem aparecer em receitas.
3. **Alvo da reserva:** 6 meses de despesas essenciais ← recomendado (renda com plantão/freela); ou 3, ou valor fixo seu.
4. **Tela Contas:** dois números "Disponível · Reserva" ← recomendado; ou um total com legenda.
5. **Dado que só você tem:** quanto está hoje no cofre do Mercado Pago e no da 99Pay (necessário para a §5).
6. **Fatia 0** (rótulo, ~30 min, sem risco) pode ir antes do resto, se você quiser.
7. **[M5] Falha de acesso do `recalc_account_balance`:** corrigir junto (Fatia 7) ← recomendado, porque a Fatia 2 já mexe em `supabase/` e passa pelos mesmos reviews; ou deixar para outra thread.
8. **[M2] Se já existir meta de reserva com valor manual:** ao vincular, o valor passa a vir dos cofres e o manual fica guardado ← recomendado; ou somar o manual aos cofres (não recomendo: conta dinheiro que não está em conta nenhuma).
