# Comparativo PlannerFin × Fides Money (11/12/2026)

Valores de exemplo fictícios. Análises completas na pasta privada do projeto.

**Pedido do dono:** a equipe analisa o relatório do Muse (16 páginas, 22 capturas do PlannerFin), cada especialista na sua área, com plano em partes e revisão das 11 decisões. Meta: simples na superfície, detalhado a um toque.

**Equipe:** orquestrador (Claude); especialistas UX/Frontend, Produto/Números, Banco, IA/Alertas e Monetização; manager em 3 rodadas (8,88 → 9,28 → 9,52, aprovado).

**Onde o código divergia do relatório:** logos de bancos já existiam em parte (9, pintados de branco; "Itaú" com acento não casava); a barra inferior já existia (7 ícones sem nome); o SQL da renda prevista já tinha sido rodado; o pagamento vitalício já tinha sido descartado em julho.

**Achados novos:** datas de "hoje" com fusos diferentes no app e no banco (UTC, São Paulo e Manaus); sugestão de limites pela média sem os meses zerados; grupo de categoria padrão não salvo; botão do assistente piscando sem parar; leitura de transações sem paginação (só afetaria histórico antigo; saldo vem do servidor).

**Plano (1 fatia = 1 PR):** recheck da renda prevista · A0/A0b fuso · A1 gráfico · A2 navegação · A3 Visão geral limpa · A4 Transações e Planejamento · B1 logos reais · C1 limites pela mediana · C2 relatórios · C3 vazamentos · B2 ícones e cores · C4 por dia até o salário · C5 assistente · D1 configurações · D2 instalar app. WhatsApp, cobrança, Família, MCP e Open Finance só quando o dono liberar.

**Decisões do dono (11/12):** D1–D15 aprovadas com dois ajustes: o destaque da Visão geral vira frase ("Previsão: você termina o mês com R$ X livres") em vez do "≈" sozinho, e sem tema escuro por ora. Logos reais: 20 bancos do diretório público do Open Finance Brasil, uso só para identificar a conta (uso nominativo).

## Fatia A0 — fuso no app (PR desta data)

- `hojeSP()` (São Paulo fixo) trocado pelo relógio do aparelho nas transferências e cofres (`fides-contas.jsx`).
- Data mínima do prazo das metas e mês padrão sem UTC (`fides-metas.jsx`, `fides-store.jsx`).
- `transfer_funds` e `pay_card_invoice_real` nunca recebem data nula (no servidor, nulo vira UTC: depois das 20h em Manaus seria o dia seguinte).
- Teste: 21h30 de Manaus → antes UTC dava o dia seguinte; agora dá hoje. 23h30 de Manaus → antes São Paulo dava o dia seguinte; agora dá hoje.
- Fica para a A0b (SQL): `pay_card_invoice` não recebe data e usa UTC no servidor.

## Fatia A1 — gráfico legível no celular (19-03b)

- Gráficos de linha desenhados em pixels reais (texto de 12 px no celular, antes encolhia), 180 px de altura no celular.
- Eixo com valores redondos em R$ e linha do zero destacada; tocar ou passar o mouse num mês mostra, embaixo, receitas, despesas e resultado daquele mês.
- "Resultado acumulado (7 meses)": escala correta mesmo com todos os meses negativos (bug G).
- Tabela escondida para leitor de tela; token `--muted-strong` para texto pequeno com contraste AA.
- Transações no celular: a barra de seleção fica presa embaixo e o botão do assistente some enquanto ela está aberta.
- Teste com dados fictícios (mês de 18.500, meses negativos) a 360, 428 e 1280 px, sem erros no console.

## Fatia A0b — data de "hoje" única no banco

- Lidas as 5 funções no banco (só leitura): três fusos diferentes (UTC em `pay_card_invoice` e `transfer_funds`, Manaus em `pay_card_invoice_real`, São Paulo em `pay_commitment` e `edit_commitment_from`).
- `supabase/fides-today.sql`: cria `fides_today()` e troca a data das 5 funções; confere o texto antes de mudar e para se estiver diferente. Desfazer em `supabase/fides-today-desfazer.sql`. Testados em Postgres local; aplicado pelo dono no SQL Editor em 11/12, conferência com as 5 funções usando `fides_today()`.
- `pay_card_invoice` ganhou `p_date` opcional (até 1 dia à frente, até 120 dias atrás) e deixou de ser executável por `anon`. O app passa a mandar a data do aparelho ao pagar fatura.
- Revisão de segurança: sem novos parâmetros livres além da data limitada; todas as consultas seguem presas ao `auth.uid()`.

## Fatia A3 (parte 1) — Visão geral limpa

- Pedido do dono (11/12): a página inicial ainda mostrava toda a conta e o "≈". Ele antecipou a A3 para antes da A2.
- Destaque em palavras (decisão D1): "Previsão: você termina <mês> com R$ X livres." com um ⓘ que explica como o Fides prevê. Quando faltam valores para as contas do começo do mês seguinte: "Previsão: faltam R$ X para as contas de 1 a dd/mm."
- A conta completa (receitas e despesas, saldo previsto, Separado, resultado do mês, comparação com o mês anterior, reserva) fica recolhida no botão "Ver a conta". Nenhum ⓘ foi removido; todos estão dentro dele.
- O "≈" saiu da Visão geral. Onde há valor previsto, o texto diz "(com as previstas)".
- Faixa de números: Receitas · Despesas (total do mês, com "% já pagas") · Em aberto. A meta de poupança saiu do topo (continua em Metas).
- Títulos das seções sem os números romanos.
- Celular: as abas do gráfico (Fluxo, Resultado acumulado, Por categoria) ficam numa linha acima da legenda; antes viravam uma caixa estreita que espremia a legenda.
- Densidade a 428×926 (dados fictícios): 1 destaque + 3 valores em R$ acima da dobra.
- Verificação: Babel sem erro; tela montada com dados fictícios a 360, 428 e 1280 px, sem estouro de largura; a conta aberta fecha com o valor do destaque.
- Parte 1 mergeada no PR #35 (ok do dono em 11/12).

## Fatia A3 (parte 2) — fatura e próximo compromisso

- Abaixo do topo, duas linhas: a próxima fatura em aberto ("Fatura <cartão> · vence dd/mm") e o próximo compromisso ("<conta> · vence amanhã"). Atrasado aparece em vermelho como "venceu dd/mm".
- Vêm da mesma lista do sininho e de Compromissos (`computeCompromissos`), então os valores batem com essas telas. Tocar abre Compromissos.
- Mês passado não mostra as linhas. Sem fatura nem compromisso nos próximos 30 dias, elas somem.
- Densidade a 428×926 (dados fictícios): 1 destaque + 3 números + 2 linhas = 6 valores em R$ acima da dobra, dentro da regra.
- Parte 2 mergeada no PR #36 (ok do dono em 11/12).

## Fatia A2 (19-04) — navegação e ruído

- Celular: barra de baixo própria com 5 itens e o nome de cada um: Início · Transações · + (lançar) · Compromissos (com o número de avisos) · Mais. "Mais" abre uma folha com Planejamento, Contas & cartões, Metas, Perfil, Minha renda e Sair da conta.
- Computador (a partir de 1024 px): a lateral mostra o nome de cada tela. Entre 769 e 1023 px continua só com ícones e o nome ao passar o mouse.
- Família saiu da navegação (a tela ainda não existe). Ordem: Visão geral, Transações, Compromissos, Planejamento, Contas & cartões, Metas.
- Topo do celular: só o mês e o sininho. O atalho do assistente fica só no botão flutuante, o "Lançar" virou o + da barra, "Sair" e Perfil foram para "Mais". O selo "Edição de … · semana · №" saiu de todas as telas.
- Botão do assistente: pulsa 2 vezes e para (antes pulsava sem parar); some quando a folha "Mais" está aberta.
- Texto do Premium: "IA ilimitada" virou "uso amplo da IA, com limite justo de uso", porque existe teto de uso.
- Verificação: Babel sem erro; telas com dados fictícios a 360, 428, 900 e 1280 px; nenhum nome cortado na barra a 360 e 428 px; sem estouro de largura.
- Mergeada no PR #37 (ok do dono em 11/12).

## Fatia A4a — Transações limpas

- Um seletor de mês só: o do topo do app. A fileira de meses e o ano dentro de Transações saíram.
- Chips: Todas · Receitas · Despesas · Em aberto · **Pagas** (Pagas + Em aberto = Despesas).
- Atalhos com soma: Contas fixas (despesas de Compromissos ou recorrentes, com o total e o % da renda fixa de Minha renda), Maiores despesas (ordena por valor) e Sem categoria (com a contagem). A soma aparece na linha "Soma do filtro".
- "Organizar por", "Itens por página", "Escopo" (mês único ou período) e Importar/Exportar ficaram recolhidos no botão ⋯.
- Topo compacto: "N lançamentos em <mês>." O título "Todos os lançamentos" e o texto longo saíram (a maior despesa está no atalho, o em aberto no chip).
- O "≈" saiu de "Com o previsto do mês" (o texto já diz que é previsto).
- Verificação: Babel sem erro; dados fictícios a 360, 428 e 1280 px; a 428×926 a lista aparece na 1ª dobra com 3 linhas inteiras; Pagas (4) + Em aberto (1) = Despesas (5); sem estouro de largura.
- Mergeada no PR #38 (ok do dono em 11/12).

## Fatia A4b — Planejamento enxuto

- O seletor de mês dentro do Planejamento saiu (fica o do topo do app).
- O resumo do mês mostra só Realizado · Planejado · Sobra (ou "Acima do planejado") e o alerta de categoria acima do limite. A explicação (gasto nas categorias com limite e sem limite) e o "Sugerir limites" ficam em "Ver a conta".
- O card "Sobre a regra 50·30·20" começa recolhido; abre com um toque e lembra a escolha.
- Verificação: Babel sem erro; dados fictícios a 360, 428 e 1280 px; Realizado, Planejado e Sobra fecham com as categorias; sem estouro de largura.
- Mergeada no PR #39 (ok do dono em 11/12).

## Fatia B1 — logos reais dos bancos

- 20 logos oficiais (diretório público do Open Finance Brasil, via o acervo `rzmt/logos-bancos-br`) em `assets/banks/`, com o aviso de marcas em `assets/banks/LEIA-ME.md`. Uso só para identificar a instituição.
- Catálogo único em `assets/fides-bancos.jsx`: chave, nome e apelidos. O casamento é por palavra inteira e sem acento: "Itaú", "itau" e "Banco Itaú" mostram o Itaú; "Internacional" não vira Inter; banco fora do catálogo vira iniciais, sem bloquear nada.
- O logo aparece original sobre fundo branco neutro (antes era pintado de branco sobre a cor do banco). Nada é recolorido nem esticado.
- Segurança: o endereço da imagem sai só do catálogo (chave fixa para arquivo fixo); nada do que o usuário digita entra no `src`. Os SVGs não têm script nem link externo e são carregados como imagem.
- Seletor em grade com busca ao criar ou editar conta e cartão; os bancos que você já usa aparecem primeiro; "Outro banco" para o que não estiver na lista. Escolher um banco preenche o nome se estiver vazio. A chave vai na coluna `bank`, que já existe (sem mudança no banco).
- Onde aparece: Contas & cartões, Visão geral (faixa de contas), Transações (ao lado do nome da conta) e Compromissos (fatura do cartão).
- Correções junto: "••" sem número nas contas e "•••• 0000" nos cartões sem final cadastrado saíram; a barra de baixo do celular (A2) ficava por cima do botão Salvar das janelas de adicionar/editar, agora fica atrás delas.
- Verificação: Babel sem erro; 16 casos de nome conferidos (inclusive "Internacional", "Next" e texto com HTML, que viram iniciais); dados fictícios a 360, 428 e 1280 px; sem estouro de largura; o botão Salvar fica visível e clicável a 428 px.
- Mergeada no PR #40 (ok do dono em 11/12).

## Fatia C1a (Phase 20) — limites pelo gasto típico (mediana)

- "Sugerir limites" passou a usar a **mediana** dos últimos 6 meses, contando mês sem gasto como zero e só a partir do primeiro mês com lançamento. Antes era a média só dos meses com gasto, e um gasto anual (IPVA, seguro) virava limite mensal cheio.
- Cada categoria mostra "mediana · média · meses usados" e tem −10% / Manter / +10% em um toque.
- **Piso:** o limite nunca fica abaixo do que já está assumido no mês selecionado (lançamentos e parcelas do cartão da categoria, mais compromissos ativos ainda não lançados; compromisso já lançado não conta em dobro).
- **Gasto esporádico** (mediana zero, sem nada assumido no mês) não ganha limite mensal; a tela sugere cadastrar como compromisso anual.
- **Limite manual nunca é trocado sem aviso:** categoria que já tem limite vem desmarcada, com "Substitui seu limite de R$ X".
- Explicação do cálculo atrás de "Como calculamos ⓘ".
- Verificação: fixtures do plano conferidas (800/900/850 → 850; 0/0/900 → esporádica, sem limite); piso por compromisso (350 sobre mediana 200) e sem contar em dobro quando o compromisso já foi lançado; transferência nunca entra; limite existente aparece como "atual"; telas com dados fictícios a 360 e 428 px, sem estouro de largura.
- Fica para as próximas fatias: grupos Essencial / Estilo de vida / Futuro com o conserto do grupo não salvo (C1b) e alertas no sininho de 80%, 100% e estouro projetado (C1c).
- Mergeada no PR #41 (ok do dono em 11/12).

## Fatia C1b (Phase 20) — grupo Futuro e grupo que não salvava

- O terceiro grupo da regra 50·30·20 passou a se chamar **Futuro** ("guardar, investir e quitar dívidas"). Dentro dele, duas partes: **Guardar e investir** (Investimento e categorias de reserva, poupança, previdência) e **Quitar dívidas** (o resto). O id interno continua `divida`, então não houve migração de dados nem de `group_targets`.
- "Guardar e investir" mostra **quanto foi para os cofres no mês** (transferência de uma conta livre para uma conta de reserva ou investimento). Isso é progresso, nunca despesa: não entra no total do grupo, no resumo do mês nem na soma das categorias. Transferência entre cofres ou de conta sem finalidade conhecida não conta.
- **Bug corrigido:** mudar o grupo de uma categoria padrão não salvava (só as personalizadas gravavam). Agora grava uma linha em `user_categories` com `custom = false` (a coluna já existia; sem mudança no banco, RLS do próprio usuário). Essa linha guarda só o grupo; nome, cor e emoji continuam os do app, e a categoria continua sem poder ser excluída.
- **Correção junto:** com a lateral de 208 px (A2), o topo do computador estourava entre 1024 e ~1400 px e o botão Sair ficava fora da tela. A busca agora encolhe primeiro.
- Verificação: Babel sem erro; mescla de categorias conferida (padrão muda só o grupo, personalizada continua personalizada, chave desconhecida é ignorada); grupo Futuro com dados fictícios (gasto do grupo 700 sem os 200 guardados no cofre); largura do documento igual à da tela em 800, 900, 1024, 1100, 1280 e 1440 px.
- Mergeada no PR #42 (ok do dono em 12/12).

## Fatia C1c (Phase 20) — avisos de limite no sininho

- O sininho do topo ganhou o grupo **Limites do mês**, com três níveis por categoria que tem limite: **Passou** (≥ 100%), **Quase** (≥ 80%) e **Vai passar** (abaixo de 80%, mas o ritmo do mês leva o gasto acima do limite). O número do sininho soma compromissos e limites.
- Sempre sobre o **mês de hoje**, não o mês aberto na tela, com a mesma regra de limite (do mês → padrão) e a mesma soma de despesas do Planejamento (sem transferências).
- "Vai passar" só a partir do dia 7, para não alarmar no começo do mês. A projeção usa só o gasto variável: o que está ligado a um compromisso (conta fixa, como aluguel) entra uma vez só, sem ser multiplicado pelo ritmo.
- Tocar num aviso abre o Planejamento já no mês de hoje. Nenhuma notificação fora do sininho, nada no banco.
- Verificação: Babel sem erro; função testada com dados fictícios (≥ 100%, ≥ 80%, ritmo, conta fixa a 73% sem aviso, mês anterior e transferência ignorados, dia 5 sem "vai passar"); painel a 360, 428 e 1280 px sem estouro de largura; texto das linhas quebra em vez de cortar no celular.
- Mergeada no PR #43 (ok do dono em 13/12).

## Fatia C2a (Phase 21) — tela Relatórios

- Nova tela **Relatórios** (lateral do computador e folha "Mais" do celular), com dois cartões e um ⓘ em cada.
- **Onde foi em <mês>:** as 5 maiores categorias e uma linha "Outras", com barra, % da renda do mês e "▲ R$ X acima do típico" quando passa da mediana dos meses anteriores (até 6, mesma regra dos limites da C1a; folga de 10% ou R$ 20). "Abaixo do típico" só aparece em mês fechado, porque o mês corrente ainda vai crescer. A soma das linhas é igual às despesas lançadas do resumo do mês; os previstos aparecem à parte.
- **O que vem aí:** os próximos 30 dias de Compromissos (mesmos números da tela) e as parcelas do cartão já lançadas nas faturas dos próximos 3 meses. Nada estimado.
- Os números saem de duas funções puras (`relatorioOndeFoi`, `relatorioOQueVem`) para o assistente reusar na C2c com o mesmo resultado.
- Sem mudança no banco nem em `api/`.
- Verificação: Babel sem erro; dados fictícios conferidos à mão (mediana 810 → ▲ 390; soma das linhas = despesas lançadas; transferência e mês seguinte fora); largura do documento igual à da tela em 360, 428 e 1280 px; no celular as parcelas viram lista para não cortar valores.
- Mergeada no PR #44 (ok do dono em 13/12).

## Fatia C2c (Phase 21) — "onde foi?" no assistente

- Nova ferramenta de leitura `consultar_onde_foi({mes?})`. Ela roda no navegador, com as mesmas funções da tela Relatórios, então o assistente e a tela dão o mesmo número.
- Devolve as 5 maiores categorias e "outras", % da renda, típico e diferença, e "o que vem aí" (30 dias de Compromissos e parcelas do cartão dos próximos 3 meses).
- Segurança: só usa dados já carregados do próprio usuário (sem consulta nova ao banco). O único parâmetro é o mês, validado (formato AAAA-MM, de 12 meses atrás até o mês que vem). Os textos escritos pelo usuário vão cortados, como nas outras ferramentas. É leitura, disponível também no plano gratuito, fora das ferramentas que pedem confirmação.
- Revisão de segurança (security-reviewer): **APROVADO**, só com observações baixas. A do texto do plano gratuito foi corrigida neste PR.
- Verificação: `node --check` no `api/assistant.js`; Babel sem erro; executor testado com dados fictícios (mês padrão, mês fora do alcance e mês inválido).
- Mergeada no PR #45 (ok do dono em 13/12).

## Fatia C3 — maiores vazamentos

- Novo cartão **Maiores vazamentos** em Relatórios, com ⓘ. Mostra os 3 maiores por R$/ano (valor do mês × 12, "se continuar assim") e "Ver todos".
- Regras, nesta ordem, com cada lançamento contando uma vez só: assinaturas (marcadas como assinatura ou na categoria Assinaturas); juros e tarifas (descrição com juros, tarifa, IOF, anuidade, multa, encargos, mora, rotativo); pequenas recorrências (mesma descrição, até R$ 60 cada, 4 vezes ou mais no mês). Depois, por categoria: acima do típico (o excesso sobre a mediana, descontando o que já entrou nas regras anteriores) e "Outros" com mais de 10% das despesas.
- Transferências e pagamento de fatura nunca entram. Nenhuma notificação nova. Sem banco e sem `api/`.
- Verificação: Babel sem erro; regras testadas com dados fictícios (transferência com "juros" na descrição fica fora; 3 cafés não viram recorrência; restaurante de R$ 70 não é "pequeno"; categoria dentro da folga não aparece; nada contado duas vezes); largura do documento igual à da tela em 360, 428 e 1280 px.
- Mergeada no PR #46 (ok do dono em 14/12).

## Fatia B2a — ícones das categorias (descartada)

- O PR #47 trocava o emoji das 26 categorias padrão por ícones desenhados num círculo suave. O dono viu os prints e preferiu os emojis ("a tela de relatórios com os emojis me parece bem mais agradável"). PR fechado sem merge; nada mudou no site. Regra daqui para frente: categorias com emoji.

## Fatia C4 — por dia até o salário

- Linha nova sob o herói da Visão geral, só no mês de hoje: "Dá para gastar R$ X por dia até o salário de DD/MM", com ⓘ que mostra a conta.
- Conta pelo caixa, não pelo salário futuro: dinheiro livre de hoje (sem cofres), menos tudo o que vence antes do salário (contas em aberto e atrasadas, faturas, contas fixas e cofres a repor), dividido pelos dias de hoje até a véspera do salário, arredondado para baixo. Extras a receber não entram.
- Salário = próxima renda base de Minha renda ainda não recebida, a partir de amanhã. Sem renda cadastrada, a linha some. Se as contas passam do caixa, a linha vira aviso com o valor que falta. Sem "≈".
- Função pura `porDiaAteSalario` em `fides-store.jsx` (reaproveita `ocorrenciasPrevistas` e `computeCompromissos`). Sem banco e sem `api/`.
- Verificação: Babel sem erro; fixture do plano (300 livres, salário dia 28, hoje dia 10) dá R$ 16/dia; conta no dia 20 sai e a do dia 29 (depois do salário) não; salário já recebido pula para o mês seguinte; renda extra sozinha não gera linha; sem renda a linha some; largura do documento igual à da tela em 360, 428 e 1280 px.
- Mergeada no PR #48 (ok do dono em 14/12).

## Fatia C5a — assistente: trocar categoria e desfazer

- No card de confirmação de "lançar" e "mudar categoria", o botão **Trocar categoria** abre a lista das categorias da pessoa (com emoji) antes de confirmar. Assim dá para corrigir sem pedir de novo à IA.
- Depois do "Pronto!", aparece **Desfazer** por 1 hora: um lançamento feito pelo assistente é apagado (pelo id que o banco devolveu); uma edição ou troca de categoria volta como estava, só se o lançamento ainda estiver como o assistente deixou (senão avisa e não mexe). Uma categoria nova criada junto com o lançamento continua existindo.
- Custo de IA: zero. Nada disso chama o Gemini, não há ferramenta nova e o histórico enviado não cresce. O registro do desfazer fica só na memória da aba (some ao recarregar) e o id nunca vai para a IA.
- Revisão de segurança (agente security-reviewer): APROVADO, só achados baixos. Corrigidos: duplo clique no Desfazer (o registro sai antes do primeiro passo) e apagar só conta como feito com confirmação do banco.
- Verificação: Babel sem erro; harness com dados fictícios: lançar com categoria trocada grava a categoria escolhida; desfazer apaga; troca de categoria alterada depois não é desfeita; edição de valor e data volta ao original; nenhuma chamada à IA leva o id; largura igual à da tela em 360 e 428 px.
- Pedido do dono (14/12): avaliar a capacidade do assistente (cota do Gemini gratuito) e o WhatsApp numa análise própria antes de dar mais funções à IA. A "categoria sugerida pelo histórico" espera essa análise.
- Mergeada no PR #49 (ok do dono em 14/12). O dono decidiu que o "Desfazer" fica só na conversa onde a ação foi feita (sem sincronizar entre aparelhos).

## Fatia D2 — instalar como app

- `manifest.webmanifest` (nome Fides Money, ícone F verde, abre em tela cheia, cor do tema), ícones PNG em `assets/app/` (192, 512, maskable para Android e apple-touch para iPhone) e metatags no `index.html`.
- `sw.js`, service worker só da casca: guarda em cache uma única página, `offline.html`. Com internet, abrir o app vai sempre à rede (nada muda). Sem internet, mostra "Sem conexão" com "Tentar de novo" e recarrega sozinho quando a conexão volta. Nunca guarda dados nem telas com saldo, então nunca mostra saldo velho.
- `vercel.json`: `sw.js` sem cache (atualiza na hora) e tipo correto para o manifest.
- Verificação: no Chromium, o manifest não tem erros, a instalação não tem pendências (`getInstallabilityErrors` vazio), o service worker fica ativo com escopo `/`, o cache tem só `offline.html`, sem rede aparece "Sem conexão" e, com a rede de volta, o app abre normal. Instalação em iPhone e Android de verdade fica para o dono conferir (sem aparelho aqui).
- Mergeada no PR #50 (ok do dono em 14/12).

## Fatia D1a (Phase 22) — Perfil em seções

- O Perfil ganha três seções: **Conta** (nome e plano, como antes), **App** e **Dados**. Minha renda continua em primeiro.
- App: "Instalar o Fides". Quando o navegador oferece a instalação (Chrome/Android), aparece "Instalar agora"; no iPhone, a instrução do Safari; aberto já como app, "Pronto: você está usando o Fides instalado". E o fuso horário deste aparelho, só para conferir (ex.: "Hora de Manaus").
- Dados: "Exportar lançamentos" leva a Transações, onde a exportação já existe; "Sair da conta".
- Sem banco e sem `api/`. Tema escuro fica fora (decisão do dono, D10). Salvar o fuso no perfil e usar no banco é a D1b, com SQL que o dono roda.
- Verificação: Babel sem erro; largura igual à da tela em 360, 428 e 1280 px; fuso Manaus emulado mostra "Hora de Manaus".
- Mergeada no PR #51 (14/12/2026), junto com a troca de "Vire Premium" por "Seja Premium".

## Fatia B2b — cores e tamanhos de fonte em tokens

- Objetivo: preparar o terreno para ajustes visuais futuros sem mexer na tela agora. Cada cor ou tamanho de fonte escrito "solto" nos CSS passa a apontar para um token em `assets/tokens.css`.
- Tamanhos: os que já existiam na escala (11 → `--fs-xs`, 12,5 → `--fs-sm`, 13,5 → `--fs-ui`, 15 → `--fs-body`, 18/22/28/36/40 → títulos) usam o token; os demais ganharam "tamanhos herdados" (`--fs-9` … `--fs-34`) com o mesmo valor. Para enxugar a escala depois, basta mudar só o `tokens.css`.
- Cores: transparências com as cores da marca viram `rgba(var(--ink-rgb), .04)` e semelhantes; branco vira `var(--white)`. Tokens novos só no `tokens.css`, nenhum tema os redefine.
- Números (`node scripts/contar-tokens.js`): cores soltas 164 → 28; tamanhos soltos 553 → 26. O que sobrou são temas antigos do `fides.css`, o painel admin, cores de alerta das contas e tamanhos em rem/clamp.
- Divergência com o plano: o aceite pedia "no máximo 9 tamanhos de fonte" E "diferença de pixels < 1%". Hoje existem ~28 tamanhos em uso; juntar em 9 muda a tela. Esta fatia fez só a parte sem mudança visual; a redução fica para quando o dono quiser.
- Achado: `--fs-md` e `--fs-lg` são usados em Transações (títulos da análise) mas não existem; o tamanho cai para o herdado. Não corrigido aqui para não mudar a tela.
- `Fides-app.html` (rota /teste) não carregava `tokens.css`; passa a carregar, como manda o CLAUDE.md.
- Verificação: cada linha alterada, desfeita a troca, é igual à original (636 linhas); estilos calculados de todos os elementos e prints idênticos, antes × depois, em Visão geral, Transações, Planejamento, Contas, Compromissos, Perfil e Relatórios, a 360 e 1280 px.
- Mergeada no PR #52 (14/12/2026). Prints antes × depois lado a lado: 0 pixel diferente.

## Fatia D1b (Phase 22) — fuso de cada usuário no banco

- Banco (SQL que o dono roda, com desfazer): coluna `profiles.timezone`; trava que só aceita nomes de fuso conhecidos pelo Postgres; o usuário só pode alterar esta coluna nova na própria linha; `fides_today()` passa a usar o fuso do usuário logado, com São Paulo como reserva (sem fuso salvo, sem usuário, ou erro).
- Efeito: as 5 funções que já usam `fides_today()` desde a A0b (pagar fatura, transferir, pagar fatura real, pagar compromisso, editar compromisso) passam a datar "hoje" pelo fuso de cada pessoa. Ex.: pagar um compromisso às 23h30 de Manaus grava a data de Manaus.
- App: na primeira vez que a conta não tem fuso, grava o deste aparelho (uma tentativa por sessão). No Perfil › App › Fuso horário: "Salvo na sua conta" ou, se o aparelho estiver em outro fuso, o botão "Usar a hora de …". Sem a coluna (SQL não rodado), o Perfil continua como na D1a e nada mais muda.
- security-reviewer (agente): APROVADO COM RESSALVAS, todas baixas. Risco aceito: com um fuso extremo, "hoje" pode ficar 1 dia à frente ou atrás de São Paulo, só nos dados do próprio usuário. Aplicado: tentativa automática uma vez por sessão; `search_path` mais rígido na `fides_today()`.
- Verificação: SQL testado num Postgres local (fuso Tóquio muda a data, inclusive dentro de função SECURITY DEFINER; outro usuário intacto; fuso inventado e texto longo recusados; sem usuário = São Paulo; desfazer e reaplicar funcionam). Babel sem erro; Perfil a 360 e 428 px sem estouro.
- Mergeada no PR #53 (14/12/2026), depois de o dono rodar o SQL (conferido: só a coluna nova liberada; as 5 funções usam a `fides_today()` com fuso).

## Paginação dos lançamentos (D13)

- Problema: o app pedia todos os lançamentos num pedido só, e o Supabase devolve no máximo 1.000 linhas por pedido. No ritmo atual (~90 lançamentos por mês) isso chegaria por volta de abril de 2027; a partir daí os mais antigos sumiriam da busca, dos relatórios e da mediana dos limites, sem aviso. O saldo das contas não seria afetado.
- Correção: `buscarTodasTransacoes` busca em partes de 1.000, em ordem estável (data e id), até vir uma parte vazia; se uma parte falhar, mantém os dados que já estavam na tela.
- Verificação: banco falso com 0, 649, 1.000 e 2.500 lançamentos, inclusive com limite de 500 por pedido: todos chegam, sem repetição; falha no meio devolve erro.
- Observação para o futuro: com muitos usuários, o tráfego de saída do plano grátis (5 GB/mês) tende a acabar antes do espaço do banco (500 MB). A saída seria carregar só os meses recentes e buscar os antigos quando pedidos.
- Mergeada no PR #54 (15/12/2026).

## Títulos do "Gasto por categoria" (Transações)

- O card que aparece em Transações no modo período usava dois tamanhos de letra que não existem (`--fs-md`, `--fs-lg`), e os dois caíam em 16 px. Agora o título usa 18 px (`--fs-h4`, igual aos outros títulos da tela) e o total 22 px (`--fs-h3`).
- Decisões do dono (15/12): não reduzir a escala de tamanhos (só organizaria o código); carregar por período fica para o futuro.
- Prints antes × depois (fictícios) em `analises/comparativo-plannerfin/prints-titulos/`.

