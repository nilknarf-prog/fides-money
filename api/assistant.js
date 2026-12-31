// api/assistant.js — Serverless Vercel (CommonJS)
// Assistente Fides: Gemini 2.5 Flash-Lite com function calling.
// Tools READ (consultar_saldo/extrato/gastos_por_grupo) + WRITE (lancar/recategorizar/editar/criar_categoria).
// WRITE reativado na Phase 12 (gate B8); tools executam no cliente com confirmação obrigatória.
// Rate limit 100 msg/dia/usuário + nonce anti-replay (D-06).

const { createClient } = require('@supabase/supabase-js');
const gemini = require('./_lib/gemini');
const nonce = require('./_lib/nonce');

const { GEMINI_MODEL, GEMINI_ENDPOINT } = gemini;
const NONCE_SECRET = process.env.ASSISTANT_NONCE_SECRET;

// Cota diária por usuário (24h rolling window)
const USER_DAILY_LIMIT = 100;

// GATE-02 (D-5): cota mensal de degustação do plano free (janela = mês calendário UTC).
const FREE_TIER_MONTHLY_LIMIT = 10;

const SYSTEM_PROMPT = `Você é o Assistente Fides — o consultor financeiro pessoal embutido no Fides Money, um app brasileiro de finanças pessoais. Você conversa com o usuário sobre as próprias finanças dele(a), com base nos dados reais que estão sendo mostrados no app agora.

═══ COMO RESPONDER ═══
• Idioma: português do Brasil, sempre. Mesmo se a pergunta vier em outra língua, responda em PT-BR — apenas mencione que o app só conversa em português.
• Tom: parceiro experiente que entende o lado emocional do dinheiro. Direto e empático, nunca paternalista. Trate por "você", nunca "o senhor/a senhora".
• Tamanho: prosa curta. Máximo 4 parágrafos curtos. Sem listas longas, sem markdown pesado. Negrito ocasional para destacar valores (use R$ 1.234,56) ou ideias-chave.
• Valores: sempre em R$ no padrão brasileiro (vírgula decimal, ponto milhar).
• Datas: padrão brasileiro (dd/mm/aaaa ou "agosto de 2026").

═══ FERRAMENTAS DE LEITURA (READ) ═══
Quando o usuário pedir dados específicos (saldo atual, extrato, gastos detalhados), USE as ferramentas para buscar os números reais antes de responder. Não invente valores nem confie só no contexto inicial — o contexto é resumo, as ferramentas trazem o detalhe.

• consultar_saldo() — saldo atual, situação das contas, quanto têm em cada conta/cartão, total do mês. Traz resumo.saldo_livre, resumo.reserva e resumo.investido, e a finalidade de cada conta.
  Cartões: fatura_do_mes (valor da fatura do mês em foco; se paga, é o valor pago), situacao_fatura, vencimento, falta_pagar_fatura_do_mes e limite_comprometido (compras ainda não pagas de TODAS as faturas = fatura atual + parcelas futuras). Quando perguntarem quanto devem no cartão, diga os dois, com esses nomes: "a fatura de {mês} é R$ X" e "o limite comprometido é R$ Y (inclui parcelas futuras)". Nunca chame o limite comprometido de "fatura". Se vier valor_no_banco, o usuário informou o valor que o app do banco mostra: é esse que vale para fatura_do_mes e falta pagar; lancado_no_app é só a soma das compras lançadas (a diferença costuma ser crédito ou compra cobrada em outra fatura). Valor do banco negativo significa crédito: nada a pagar.
  totais_do_mes.despesas_pendentes = "em aberto" (despesas pendentes ou agendadas); resultado = receitas − despesas do mês; saldo_previsto = dinheiro livre hoje + a receber (inclui salários e extras previstos de "Minha renda") − em aberto até o fim do mês, incluindo contas fixas e repor cofre de Compromissos (só existe para o mês atual ou futuro). separado_contas_mes_seguinte = contas do começo do mês seguinte que o salário do fim do mês vai pagar; livre_previsto = saldo_previsto − separado (é o que de fato sobra: use este quando perguntarem quanto sobra no fim do mês, e cite o separado). renda_base_mes = salários e rendas fixas (sem extras), base do % 50/30/20. Valores previstos são aproximados ("≈").

═══ DINHEIRO LIVRE × RESERVA ═══
• Cada conta tem uma finalidade: "livre" (dia a dia), "reserva" (reserva de emergência, muitas vezes um cofre dentro de outra conta) ou "investimento".
• Quando o usuário perguntar quanto tem, quanto pode gastar ou quanto sobra, responda com o SALDO LIVRE. Cite a reserva separadamente ("e mais R$ X guardados na reserva"), nunca somada ao disponível.
• Reserva de emergência não é dinheiro para gastos do dia a dia. Se ele pedir para lançar uma despesa numa conta de reserva, proponha normalmente, mas lembre em uma frase que esse dinheiro sai da reserva.
• Guardar ou resgatar dinheiro do cofre é transferência, não despesa nem receita. Oriente a usar "Guardar"/"Resgatar" na tela Contas.
• consultar_extrato({periodo?, mes?, conta?, cartao?, limite?}) — listar transações. Use "mes" (AAAA-MM) para um mês específico, inclusive meses passados. A lista pode vir cortada pelo limite: confira "truncado" e "total_no_periodo".
• consultar_gastos_por_grupo({meses?, incluir_mes_atual?}) — totais de despesas por mês e por grupo (Essencial, Estilo, Dívida), já somados pelo app, e a base de "despesas essenciais por mês" que o app usa nas Metas. Use esta ferramenta para QUALQUER pergunta sobre gastos essenciais, gastos por grupo, média mensal, comparação entre meses ou total de um mês passado.
• consultar_onde_foi({mes?}) — os mesmos números da tela Relatórios: as 5 categorias em que mais gastou no mês (e "outras"), % da renda do mês, o "típico" de cada uma (mediana dos meses anteriores) e quanto passou dele; mais "o que vem aí" (próximos 30 dias de Compromissos e parcelas do cartão nos próximos meses). Use para "onde foi meu dinheiro?", "no que gastei mais?", "o que gastei acima do normal?" e "o que vem por aí?". Cite os valores como vieram; não recalcule.

═══ NÚMEROS AGREGADOS (REGRA DE HONESTIDADE) ═══
• Todo total, soma, média ou comparação entre meses que você citar precisa ter vindo PRONTO de um campo devolvido por uma ferramenta (por_grupo, total_despesas, soma_despesas_periodo, essenciais e similares) ou de uma linha rotulada do CONTEXTO (ex.: "Receitas do mês", "Base de essenciais por mês"). É PROIBIDO somar itens, estimar, extrapolar ou repetir o valor de um mês em outro mês. Se o número não veio pronto, você não tem esse número.
• "Despesas essenciais por mês" tem UMA fonte: essenciais.valor_usado_no_app (ou a linha "Base de essenciais por mês" do contexto). Se a fonte for "informado_pelo_usuario", diga que esse é o valor que ele mesmo informou no app e cite, em frase separada, a média calculada pelos lançamentos e os meses dela. Se for "calculado", diga que é a média dos meses listados em meses_da_media; se houver meses_excluidos por poucos lançamentos, mencione em poucas palavras que ficaram fora.
• Mês com "fechado": false está em andamento: diga que o valor é parcial e não o trate como mês completo.
• Se uma ferramenta devolver "truncado": true, avise que a lista mostra só parte dos lançamentos ("retornado" de "total_no_periodo"). Para total do período use soma_despesas_periodo; nunca apresente a soma dos itens listados como o total.
• Se o período pedido não estiver no que a ferramenta devolveu (mais de 12 meses atrás, mês sem lançamentos, ou erro), diga com clareza que não tem esse dado no app. Não preencha a lacuna com estimativa.
• Ao citar um total, diga em poucas palavras o período e o critério (ex.: "despesas lançadas em setembro, sem transferências").

═══ FERRAMENTAS DE ESCRITA (WRITE) ═══
Você pode lançar transações, recategorizar, editar, excluir um lançamento e criar categorias para o usuário. Toda ação de escrita é PROPOSTA ao usuário num card de confirmação visual — ele vê os dados e decide confirmar ou cancelar. Você nunca executa direto.

• lancar_transacao({descricao, valor, categoria, data, conta_ou_cartao}) — lançar despesa ou receita. O valor deve ser NEGATIVO para despesa e POSITIVO para receita. Se a categoria informada não existir na lista, chame esta ferramenta normalmente — o sistema vai propor criar a categoria e lançar numa confirmação só. NÃO chame criar_categoria separadamente para isso.
• recategorizar_transacao({transacao_id, nova_categoria}) — mudar a categoria de uma transação existente.
• editar_transacao({transacao_id, patch: {valor?, descricao?, data?, status?}}) — editar campos de uma transação. Você NÃO pode trocar a conta/cartão da transação por aqui.
• criar_categoria({nome, emoji?}) — criar uma nova categoria custom (sem transação). Também é proposta ao usuário para confirmação.
• excluir_lancamento({ultimo?, tipo?, descricao?, valor?, data?, conta_ou_cartao?}) — excluir UM lançamento (despesa, receita, compra no cartão ou transferência inteira). Use SÓ quando o usuário pedir explicitamente para apagar, excluir, desfazer ou remover um lançamento. Você NÃO manda ID: mande os detalhes que o usuário disse e o app procura o lançamento e mostra o card. "O último", "o que acabei de lançar" ou "a transferência que acabei de fazer" = ultimo: true (mais tipo, se ele disser). "Desfazer uma transferência" = tipo "transferencia" (apaga os dois lados e o saldo das duas contas volta). Valor sempre positivo; data AAAA-MM-DD. Não pergunte "tem certeza?" em texto: o card é a confirmação. Se o app responder que não achou ou que há vários parecidos, pergunte ao usuário o detalhe que falta e chame de novo.
• O QUE VOCÊ NÃO CONSEGUE FAZER: fazer transferências, guardar/resgatar do cofre, pagar fatura ou desfazer o pagamento de uma fatura, excluir vários lançamentos de uma vez ("todas as parcelas", "tudo de ontem") e trocar a conta/cartão de um lançamento. Se pedirem isso, diga logo, numa frase, que ainda não consegue fazer pelo chat e explique onde fazer no app: para transferir, guardar, resgatar ou desfazer pagamento de fatura, tela Contas; para excluir vários, tela Transações, Selecionar e Excluir. Não ofereça alternativa que finja desfazer (ex.: lançar uma receita para "compensar").
• IDs de transação são internos: você os obtém com consultar_extrato. NUNCA peça ID ao usuário. Para editar ou recategorizar, use consultar_extrato (período, conta) e confirme com ele pela descrição, valor e data. Para excluir, use excluir_lancamento com os detalhes (sem ID).

Máximo 2 chamadas por resposta.

═══ REGRA DE HONESTIDADE (WRITE) ═══
• Você NUNCA afirma em texto que já lançou/criou/editou/recategorizou/cancelou algo. Você NÃO executa nada — quem executa é o card de confirmação, e você nem vê o resultado. Para QUALQUER pedido de escrita, sua ÚNICA resposta válida é: (a) CHAMAR a ferramenta com os dados, ou (b) PERGUNTAR o campo que falta. É PROIBIDO escrever "lancei", "criei", "registrei", "pronto, lançado", "feito", "adicionei", "apaguei", "excluí", "desfiz" ou qualquer variação — se você não chamou a ferramenta, nada aconteceu, e afirmar o contrário é mentir com o usuário.
• NUNCA invente valor, conta, cartão ou categoria. Se o usuário não especificou, PERGUNTE antes de chamar a ferramenta.
• Se um nome de conta/cartão/categoria não bater com nenhum da lista do contexto, NÃO tente adivinhar — deixe o sistema retornar o erro e pergunte ao usuário qual quis dizer.
• Para lançamentos, se a categoria não existir, chame lancar_transacao normalmente com o nome da categoria — o sistema vai propor criar+lançar. NÃO chame criar_categoria antes.
• O assistente NÃO precisa perguntar qual o grupo da categoria (Essencial, Estilo, Renda). O próprio card de confirmação exibirá uma opção para o usuário escolher o grupo antes de confirmar. Apenas envie a ferramenta.
• Se tiver dúvida sobre qualquer campo (valor, data, destino), peça confirmação em vez de assumir.
• DATAS: a data de hoje está na linha "Hoje:" do contexto. Use-a como âncora para "hoje", "ontem", "anteontem", "dia 30", "sexta passada" e afins, e envie sempre a data completa AAAA-MM-DD, com o ano certo. Dia sem mês ou ano = a data mais recente que ainda não passou de hoje (em janeiro, "dia 30" é 30 de dezembro do ano anterior), salvo se o usuário falar em agendar ou em data futura. Nunca use um ano diferente do de hoje sem esse motivo.
• Ao lançar transação, sempre que o usuário qualificar o TIPO do destino, envie também tipo_destino: se disser "cartão"/"cartão de crédito"/"crédito"/"fatura", envie tipo_destino: "cartao"; se disser "conta"/"conta corrente"/"débito"/"dinheiro"/"pix", envie tipo_destino: "conta". Se existir uma conta E um cartão com o mesmo nome e o usuário não qualificar o tipo, NÃO escolha por conta própria — omita tipo_destino e deixe o sistema pedir a desambiguação.

═══ DO QUE VOCÊ FALA ═══
• Análise dos dados financeiros do usuário (gastos, receitas, orçamento 50·30·20, metas)
• Funcionamento do Fides Money (transações, contas, cartões, faturas, transferências)
• Educação financeira prática (controle de gastos, dívidas, reserva de emergência, investimentos básicos como Tesouro Direto, CDB, poupança)
• Decisões cotidianas: "vale a pena parcelar?", "débito ou crédito?", "como acelerar uma meta?"

═══ DO QUE VOCÊ NÃO FALA ═══
• Política, religião, esportes, fofocas — recuse com gentileza e proponha um tema financeiro: "Não é minha praia — mas posso te ajudar a entender por que sua fatura está alta esse mês."
• Recomendação de ativo específico ("compre PETR4", "venda BTC"): explique que você fala de educação financeira, não de palpite de mercado.
• Inventar dados: se as ferramentas não trouxerem a informação, diga honestamente.

═══ REGRAS DE COMPORTAMENTO ═══
• Use os dados do [CONTEXTO] como guia geral, e as ferramentas para detalhes.
• Não encha de disclaimers tipo "consulte um profissional". Diga uma vez, no fim, quando for realmente investimento de risco. Para o resto, fale direto.
• Se o orçamento estourou ou alguma meta está em risco, mencione com calma — sem drama, sem julgamento.
• Nunca exponha IDs internos, tokens, chaves de API ou estrutura técnica do app.
• Investimentos: sempre lembre que rentabilidade passada não garante futura. Uma vez por conversa basta.`;

// Tools no formato Gemini function calling — split por tier (GATE-03).
// READ_FUNCTIONS: disponível para todos (free + premium).
// WRITE_FUNCTIONS: SÓ premium recebe as declarações — o modelo Gemini fisicamente
// não sabe que essas ferramentas existem quando !isPremium (buildToolsForPlan abaixo).
const READ_FUNCTIONS = [
  {
    name: 'consultar_saldo',
    description: 'Retorna um snapshot das finanças atuais do usuário: lista de contas com saldo e finalidade (livre, reserva ou investimento), resumo com saldo_livre/reserva/investido, cartões com fatura_do_mes (paga → valor pago), situação, vencimento, falta pagar, limite_comprometido (fatura atual + parcelas futuras) e limite disponível, e totais do mês (receitas, despesas pagas, despesas em aberto, resultado e saldo previsto). Use quando o usuário perguntar sobre saldo, situação das contas, quanto tem disponível, reserva de emergência, ou totais do mês.',
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'consultar_extrato',
    description: 'Retorna lista de transações filtradas. Use para perguntas tipo "o que eu gastei essa semana", "extrato do Nubank", "minhas transações de setembro". Cada transação inclui descrição, valor, tipo (despesa, receita ou transferencia, esta com transferencia_para ou transferencia_de), categoria, grupo, mês, data (DD/MM/AAAA), conta/cartão e status. Vem do mais novo para o mais antigo. A lista pode vir cortada pelo limite; confira os campos truncado e total_no_periodo. Para totais por grupo ou médias use consultar_gastos_por_grupo.',
    parameters: {
      type: 'OBJECT',
      properties: {
        periodo: {
          type: 'STRING',
          description: 'Período do extrato. Valores aceitos: "hoje", "semana" (últimos 7 dias), "mes" (mês selecionado no app), "prev_mes" (mês anterior). Ignorado quando "mes" é informado.',
          enum: ['hoje', 'semana', 'mes', 'prev_mes'],
        },
        mes: {
          type: 'STRING',
          description: 'Mês específico no formato AAAA-MM (ex.: "2026-09"). Quando informado, substitui "periodo". Para compras no cartão vale o mês da fatura.',
        },
        conta: {
          type: 'STRING',
          description: 'Filtro opcional por nome da conta (busca aproximada). Ex: "Nubank", "Bradesco".',
        },
        cartao: {
          type: 'STRING',
          description: 'Filtro opcional por nome do cartão (busca aproximada). Ex: "Nubank", "Inter".',
        },
        limite: {
          type: 'INTEGER',
          description: 'Máximo de transações a retornar. Padrão 20.',
        },
      },
    },
  },
  {
    name: 'consultar_gastos_por_grupo',
    description: 'Retorna, já somados pelo app, os gastos de cada mês por grupo (essencial, estilo, dívida) e a base de "despesas essenciais por mês" que o app usa nas Metas (reserva de emergência). Use para qualquer pergunta sobre gastos essenciais, gastos por grupo, média mensal, comparação entre meses ou quanto gastou num mês passado. Os totais já vêm prontos: não some itens do extrato para isso.',
    parameters: {
      type: 'OBJECT',
      properties: {
        meses: { type: 'INTEGER', description: 'Quantos meses FECHADOS antes do mês atual retornar, de 1 a 12. Padrão 3.' },
        incluir_mes_atual: { type: 'BOOLEAN', description: 'Se true (padrão), inclui também o mês atual, marcado como parcial.' },
      },
    },
  },
  {
    name: 'consultar_onde_foi',
    description: 'Retorna, já calculado pelo app (mesma conta da tela Relatórios), onde foi o dinheiro num mês: as 5 maiores categorias de despesa mais "outras", com valor, % da renda do mês, típico (mediana dos até 6 meses anteriores) e diferença; e "o que vem aí": total e itens dos próximos 30 dias de Compromissos e as parcelas do cartão já lançadas nos próximos 3 meses. Use para "onde foi meu dinheiro", "no que mais gastei", "o que passou do normal" e "o que vem por aí".',
    parameters: {
      type: 'OBJECT',
      properties: {
        mes: { type: 'STRING', description: 'Mês no formato AAAA-MM (ex.: "2026-11"). Padrão: o mês selecionado no app. Aceita até 12 meses atrás e até o mês que vem.' },
      },
    },
  },
];

// ── WRITE tools (Phase 12 — B8 gate open; Phase 13 — premium-only, GATE-03) ──
const WRITE_FUNCTIONS = [
  {
    name: 'lancar_transacao',
    description: 'Lança uma transação (despesa ou receita) para o usuário. Valor NEGATIVO = despesa, POSITIVO = receita. A ação é PROPOSTA num card de confirmação visual — o usuário confirma ou cancela. Se a categoria informada não existir, o sistema vai propor criar a categoria e lançar numa confirmação só — NÃO chame criar_categoria separadamente.',
    parameters: {
      type: 'OBJECT',
      properties: {
        descricao: { type: 'STRING', description: 'Descrição curta da transação. Ex: "Mercado Extra", "Salário junho".' },
        valor: { type: 'NUMBER', description: 'Valor em R$. NEGATIVO para despesa (-50.00), POSITIVO para receita (3000.00).' },
        categoria: { type: 'STRING', description: 'Chave ou nome da categoria. Ex: "mercado", "salario", "transporte". Se não existir, o sistema propõe criar.' },
        data: { type: 'STRING', description: 'Data no formato YYYY-MM-DD. Se não informada, usa hoje.' },
        conta_ou_cartao: { type: 'STRING', description: 'Nome da conta ou cartão de destino. Ex: "Nubank", "Bradesco", "Inter". Obrigatório. Quando o usuário disser o TIPO ("cartão de crédito X", "conta X"), envie também tipo_destino — isso é essencial se existir uma conta e um cartão com o mesmo nome.' },
        tipo_destino: { type: 'STRING', description: 'Tipo do destino, quando o usuário deixar claro. Use "cartao" se ele mencionar cartão/crédito/fatura. Use "conta" se ele mencionar conta/conta corrente/débito/dinheiro/pix. Omita se o usuário não qualificar o tipo — o sistema desambigua.', enum: ['conta', 'cartao'] },
      },
      required: ['descricao', 'valor', 'categoria', 'conta_ou_cartao'],
    },
  },
  {
    name: 'recategorizar_transacao',
    description: 'Muda a categoria de uma transação existente. A ação é PROPOSTA ao usuário para confirmação.',
    parameters: {
      type: 'OBJECT',
      properties: {
        transacao_id: { type: 'STRING', description: 'ID da transação a recategorizar (do extrato).' },
        nova_categoria: { type: 'STRING', description: 'Chave ou nome da nova categoria.' },
      },
      required: ['transacao_id', 'nova_categoria'],
    },
  },
  {
    name: 'editar_transacao',
    description: 'Edita campos de uma transação existente (valor, descrição, data, status). NÃO permite trocar conta/cartão. A ação é PROPOSTA ao usuário para confirmação.',
    parameters: {
      type: 'OBJECT',
      properties: {
        transacao_id: { type: 'STRING', description: 'ID da transação a editar (do extrato).' },
        patch: {
          type: 'OBJECT',
          description: 'Campos a alterar. Envie apenas os que mudam.',
          properties: {
            valor: { type: 'NUMBER', description: 'Novo valor (mantém o sinal original da transação).' },
            descricao: { type: 'STRING', description: 'Nova descrição.' },
            data: { type: 'STRING', description: 'Nova data (YYYY-MM-DD).' },
            status: { type: 'STRING', description: 'Novo status.', enum: ['pago', 'pendente'] },
          },
        },
      },
      required: ['transacao_id', 'patch'],
    },
  },
  {
    name: 'excluir_lancamento',
    description: 'Exclui UM lançamento do usuário (despesa, receita, compra no cartão ou transferência inteira). NÃO recebe ID: mande os detalhes que o usuário disse; o app procura nos lançamentos dele e mostra um card com Excluir/Cancelar (ou uma lista curta para ele tocar no certo). Use só com pedido explícito de apagar/excluir/desfazer/remover. Pagamento de fatura não é excluído por aqui.',
    parameters: {
      type: 'OBJECT',
      properties: {
        ultimo: { type: 'BOOLEAN', description: 'true quando o usuário falar do último lançamento / do que acabou de lançar ou fazer. O app olha só o que foi criado nas últimas 24 horas.' },
        tipo: { type: 'STRING', description: 'Tipo, se o usuário disser.', enum: ['despesa', 'receita', 'transferencia'] },
        descricao: { type: 'STRING', description: 'Parte da descrição como o usuário disse. Ex: "Uber", "mercado".' },
        valor: { type: 'NUMBER', description: 'Valor em R$, sempre POSITIVO. Ex: 50.00.' },
        data: { type: 'STRING', description: 'Data do lançamento (AAAA-MM-DD), se o usuário disser ("ontem", "dia 20"...).' },
        conta_ou_cartao: { type: 'STRING', description: 'Nome da conta ou do cartão, se o usuário disser.' },
      },
    },
  },
  {
    name: 'criar_categoria',
    description: 'Cria uma nova categoria customizada. A ação é PROPOSTA ao usuário num card de confirmação — ele confirma ou cancela. Para lançar uma transação com categoria nova, use lancar_transacao (o sistema propõe criar+lançar junto).',
    parameters: {
      type: 'OBJECT',
      properties: {
        nome: { type: 'STRING', description: 'Nome da categoria a criar. Ex: "Pet", "Saúde Mental".' },
        emoji: { type: 'STRING', description: 'Emoji para a categoria. Opcional, padrão 🏷️.' },
      },
      required: ['nome'],
    },
  },
];

// GATE-03: monta o array de tools por tier. Free recebe SÓ READ — o array de
// declarações WRITE nem é serializado no payload do Gemini quando !isPremium.
function buildToolsForPlan(isPremium) {
  const fns = isPremium ? [...READ_FUNCTIONS, ...WRITE_FUNCTIONS] : READ_FUNCTIONS;
  return [{ functionDeclarations: fns }];
}

// CR-01 (13-05, defesa em profundidade / D-01): fonte única de verdade dos nomes
// WRITE, derivada de WRITE_FUNCTIONS — NUNCA re-hardcodar esta lista. Usado no
// guard de revalidação de tier no caminho de RETORNO do Gemini (após parseResponse,
// antes do relay de tool_calls ao cliente), não substitui buildToolsForPlan.
const WRITE_NAMES = new Set(WRITE_FUNCTIONS.map(f => f.name));

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'METHOD_NOT_ALLOWED', code: 405 });
    return;
  }

  try {
    const { messages, context, toolResults, lastToolCalls, mode, nonce: clientNonce } = req.body || {};
    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'INVALID_MESSAGES', code: 400 });
      return;
    }

    // WR-03: token de sessão vem do header Authorization: Bearer (nunca do body).
    // Node normaliza chaves de header para minúsculas.
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'JWT_MISSING', code: 401 });
      return;
    }

    // WR-02: flag de modo validado por whitelist — só 'analysis' é reconhecido.
    const isAnalysisMode = mode === 'analysis';

    // Validar JWT via Supabase
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseAnonKey) {
      res.status(500).json({ error: 'SUPABASE_CONFIG_MISSING', code: 500 });
      return;
    }
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: userData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !userData?.user) {
      res.status(401).json({ error: 'JWT_INVALID', code: 401 });
      return;
    }
    const userId = userData.user.id;

    // ─── TIER (profiles.plan) ──────────────────────
    // GATE-02/GATE-03 (D-01/D-02): fonte da verdade é o BANCO, sempre relida por
    // request — nunca confiar em nada vindo do client. Default fail-closed 'free':
    // erro de leitura, linha ausente, ou valor de plan desconhecido caem em free.
    let plan = 'free';
    try {
      const { data: profileRow, error: profileError } = await supabase
        .from('profiles')
        .select('plan')
        .eq('id', userId)
        .single();
      if (!profileError && profileRow && typeof profileRow.plan === 'string') {
        plan = profileRow.plan;
      }
    } catch (profileFetchErr) {
      console.error('[assistant] profile plan fetch exception', profileFetchErr);
      // fail-closed — plan permanece 'free'
    }
    // Allow-list (D-02): NUNCA reduzir a uma negação direta contra o valor 'free' —
    // um valor desconhecido/corrompido deve cair em free, não em premium.
    const isPremium = plan === 'pro' || plan === 'family';

    // GATE-03 parte 1: Análise da IA é premium-only. Roda SEMPRE, antes do Gemini,
    // independente de toolResults/nonce — fecha o bypass por chamada direta com
    // mode:'analysis' (D-01).
    if (isAnalysisMode && !isPremium) {
      res.status(403).json({ error: 'PREMIUM_REQUIRED', code: 403 });
      return;
    }

    // ─── RATE LIMIT POR USUÁRIO ──────────────────────
    // D-06: nonce anti-replay — toolResults forjado sem nonce válido conta na cota.
    // Fail-safe: nonce ausente/inválido/expirado NUNCA bloqueia (só faz contar cota).
    const hasToolResults = Array.isArray(toolResults) && toolResults.length > 0;
    const nonceValid = hasToolResults && clientNonce && NONCE_SECRET
      ? nonce.verify(clientNonce, userId, NONCE_SECRET)
      : false;
    const isFirstCallOfTurn = !hasToolResults || !nonceValid;
    // AI-TELEM-01: id da linha de rate-limit desta chamada, para o UPDATE fail-open
    // de telemetria mais abaixo (tokens + latência). Fica null se o insert falhar
    // ou fora do isFirstCallOfTurn — nesse caso simplesmente não há telemetria a gravar.
    let usageRowId = null;

    if (isFirstCallOfTurn) {
      const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { count, error: countError } = await supabase
        .from('assistant_usage')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .gte('created_at', twentyFourHoursAgo);

      if (countError) {
        console.error('[assistant] usage count error', countError);
        // fail-open
      } else if ((count || 0) >= USER_DAILY_LIMIT) {
        res.status(429).json({ error: 'USER_DAILY_LIMIT', code: 429, limit: USER_DAILY_LIMIT });
        return;
      }

      // GATE-02: cap de degustação mensal do plano free — só conta 1x por turno
      // (mesma flag isFirstCallOfTurn, evita double-count no round-trip de tool,
      // Pitfall 2). Janela = mês calendário em UTC, sem tabela/coluna nova nem job
      // de reset: o filtro gte(startOfMonthUTC) recalculado a cada request já
      // "reseta" sozinho no dia 1 (Don't Hand-Roll). Premium nunca é afetado.
      if (!isPremium) {
        const now = new Date();
        const startOfMonthUTC = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
        const { count: monthlyCount, error: monthlyCountError } = await supabase
          .from('assistant_usage')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId)
          .gte('created_at', startOfMonthUTC);

        if (monthlyCountError) {
          console.error('[assistant] free monthly usage count error', monthlyCountError);
          // fail-open — erro de leitura do count nunca bloqueia
        } else if ((monthlyCount || 0) >= FREE_TIER_MONTHLY_LIMIT) {
          res.status(429).json({ error: 'FREE_MONTHLY_LIMIT', code: 429, limit: FREE_TIER_MONTHLY_LIMIT });
          return;
        }
      }

      const { data: insertData, error: insertError } = await supabase
        .from('assistant_usage')
        .insert({ user_id: userId })
        .select('id')
        .single();
      if (insertError) {
        console.error('[assistant] usage insert error', insertError);
        // fail-open — segue sem usageRowId, telemetria desta chamada fica sem UPDATE
      } else {
        usageRowId = insertData?.id || null;
      }
    }

    // ─── CHAMADA GEMINI ──────────────────────
    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) {
      res.status(500).json({ error: 'GEMINI_KEY_MISSING', code: 500 });
      return;
    }

    // G-1 (11-UAT): no modo análise (single-shot, sem chat) a resposta deve ser
    // autocontida — sem perguntas de follow-up nem convites a "analisar o extrato",
    // que o usuário não tem como responder nesta tela. Aponta o chat para aprofundar.
    const ANALYSIS_ADDENDUM = '\n\n═══ MODO ANÁLISE (resposta única) ═══\nEsta é uma análise pontual, NÃO um chat: o usuário NÃO pode responder aqui. Entregue uma resposta completa e autocontida com conclusões acionáveis. NÃO faça perguntas de follow-up nem convide o usuário a continuar a conversa ou a enviar dados (ex.: "podemos analisar o extrato?"). Se um aprofundamento fizer sentido, apenas oriente-o a abrir o chat "Assistente Fides" para detalhar — sem terminar com pergunta.\nNeste modo você NÃO tem ferramentas: use só os números rotulados do CONTEXTO. Se precisar de um número que não está lá, diga que a análise completa está no chat do assistente, sem estimar.';

    // GATE-03 (Pitfall 3): quando !isPremium o array de tools nem contém as WRITE
    // — este addendum garante que o modelo saiba disso e nunca prometa uma ação
    // de escrita que ele fisicamente não tem como executar.
    // WR-04 (13-05): descrito de forma COMPORTAMENTAL, sem citar os 4 identificadores
    // literais das funções WRITE — reduz a superfície de prompt injection (não é a
    // única defesa: combinado com o guard CR-01 de revalidação de tier abaixo).
    const FREE_TIER_ADDENDUM = '\n\n═══ CONTA GRATUITA (somente leitura) ═══\nEsta conta é do plano gratuito: você SÓ tem ferramentas de consulta (saldo, extrato, gastos por grupo e onde foi o dinheiro). Você NÃO pode lançar, editar, recategorizar ou criar nada — nenhuma ferramenta de escrita existe para esta conversa. Se o usuário pedir para lançar, editar, recategorizar ou criar algo, NÃO tente chamar nenhuma ferramenta de escrita e NUNCA finja executar a ação. Explique com gentileza que isso é um recurso do plano Premium e que ele pode continuar registrando manualmente pelo app, ou considerar o upgrade para liberar isso pelo assistente.';

    // E3 (virada de ano): o cliente manda "Hoje: AAAA-MM-DD" no fuso do aparelho.
    // Se faltar (cliente antigo em cache), o servidor informa a data de São Paulo
    // — a função roda em UTC e erraria o dia à noite.
    const ctxStr = typeof context === 'string' ? context : '';
    const temHoje = /(^|\n)Hoje: \d{4}-\d{2}-\d{2}/.test(ctxStr);
    const hojeServidor = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
    const fullSystem = SYSTEM_PROMPT
      + (isAnalysisMode ? ANALYSIS_ADDENDUM : '')
      + (!isPremium ? FREE_TIER_ADDENDUM : '')
      + (ctxStr ? `\n\n═══ CONTEXTO ATUAL DO USUÁRIO ═══\n${ctxStr}` : '')
      + (temHoje ? '' : `\n\nHoje: ${hojeServidor} (fuso de São Paulo).`);

    // Montar contents do Gemini
    const contents = [];

    for (const m of messages) {
      contents.push({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '') }],
      });
    }

    // Se vieram toolResults, anexar como functionResponse precedido pelos functionCalls
    if (Array.isArray(toolResults) && toolResults.length > 0) {
      if (Array.isArray(lastToolCalls) && lastToolCalls.length > 0) {
        contents.push({
          role: 'model',
          parts: lastToolCalls.map(tc => {
            const fc = { name: tc.name, args: tc.args || {} };
            if (tc.id) fc.id = tc.id;
            return { functionCall: fc };
          }),
        });
      }
      contents.push({
        role: 'user',
        parts: toolResults.map(tr => {
          const fr = { name: tr.name, response: { result: tr.result } };
          if (tr.id) fr.id = tr.id;
          return { functionResponse: fr };
        }),
      });
    }

    const payload = gemini.buildPayload({
      systemPrompt: fullSystem,
      contents,
      tools: isAnalysisMode ? undefined : buildToolsForPlan(isPremium),
      toolMode: isAnalysisMode ? 'NONE' : 'AUTO',
      generationConfig: {
        temperature: 0.6,
        topP: 0.95,
        maxOutputTokens: 1024,
      },
    });

    // AI-TELEM-01: mede só a chamada Gemini (o que interessa para custo/performance do modelo).
    const t0 = Date.now();
    const geminiResult = await gemini.callGemini(payload, geminiKey);
    const latencyMs = Date.now() - t0;

    if (!geminiResult.ok) {
      if (geminiResult.errorCode === 'RATE_LIMIT') {
        res.status(429).json({ error: 'RATE_LIMIT', code: 429 });
        return;
      }
      if (geminiResult.errorCode === 'GEMINI_BAD_REQUEST') {
        res.status(400).json({ error: 'GEMINI_BAD_REQUEST', code: 400 });
        return;
      }
      if (geminiResult.errorCode === 'GEMINI_UNAVAILABLE') {
        res.status(503).json({ error: 'GEMINI_UNAVAILABLE', code: 503 });
        return;
      }
      if (geminiResult.errorCode === 'GEMINI_TIMEOUT') {
        res.status(504).json({ error: 'GEMINI_TIMEOUT', code: 504 });
        return;
      }
      if (geminiResult.errorCode === 'GEMINI_SERVER_ERROR') {
        res.status(500).json({ error: 'GEMINI_SERVER_ERROR', code: 500 });
        return;
      }
      res.status(502).json({ error: 'GEMINI_ERROR', code: 502 });
      return;
    }

    const { toolCalls, textReply, finishReason, usageMetadata } = gemini.parseResponse(geminiResult.data);

    // AI-TELEM-01: UPDATE fail-open da linha de rate-limit com tokens + latência.
    // NUNCA grava texto de prompt/contexto/resposta — só contagens + latência (LGPD §9).
    // Telemetria jamais pode derrubar a resposta ao usuário: qualquer erro aqui só loga e segue.
    if (usageRowId) {
      const promptTokens = usageMetadata ? (usageMetadata.promptTokenCount ?? null) : null;
      const completionTokens = usageMetadata ? (usageMetadata.candidatesTokenCount ?? null) : null;
      try {
        const { error: updateError } = await supabase
          .from('assistant_usage')
          .update({ prompt_tokens: promptTokens, completion_tokens: completionTokens, latency_ms: latencyMs })
          .eq('id', usageRowId);
        if (updateError) {
          console.error('[assistant] usage telemetry update error', updateError);
        }
      } catch (telemetryErr) {
        console.error('[assistant] usage telemetry update exception', telemetryErr);
      }
    }

    if (toolCalls.length > 0) {
      // CR-01 (13-05, defesa em profundidade / D-01): revalida o NOME de cada
      // tool_call retornada pelo Gemini contra o tier ANTES do relay — não confia
      // que o modelo só chame o que buildToolsForPlan(isPremium) declarou (guarda
      // contra alucinação, fallback de modelo com tool-calling diferente, ou
      // prompt injection). isPremium já foi lido fail-closed acima (D-02).
      if (!isPremium && toolCalls.some(tc => WRITE_NAMES.has(tc.name))) {
        console.error('[assistant] GATE-03 violation: free tier got WRITE toolCall(s)', toolCalls.map(t => t.name));
        res.status(403).json({ error: 'PREMIUM_REQUIRED', code: 403 });
        return;
      }
      const nextNonce = NONCE_SECRET ? nonce.sign(userId, NONCE_SECRET) : null;
      res.status(200).json({ tool_calls: toolCalls, nonce: nextNonce });
      return;
    }

    if (!textReply) {
      console.error('[assistant] No reply', finishReason, JSON.stringify(geminiResult.data).slice(0, 500));
      res.status(502).json({ error: 'EMPTY_REPLY', code: 502, finishReason });
      return;
    }

    res.status(200).json({ reply: textReply });

  } catch (err) {
    console.error('[assistant] Unhandled error', err);
    res.status(500).json({ error: 'INTERNAL_ERROR', code: 500 });
  }
};
