// fides-claude.jsx — Assistente Fides com Gemini 2.5 Flash-Lite
// Lote A2.2: tools WRITE com card de confirmação + limpeza de histórico após 2h.
// - 9 tools: 4 READ (consultar_saldo, consultar_extrato, consultar_gastos_por_grupo, consultar_onde_foi) + 5 WRITE
// - WRITE: lancar, recategorizar, editar, criar_categoria, excluir_lancamento (com card de confirmação)
// - Limpeza automática do chat após 2h de inatividade

const MAX_TOOL_ITERATIONS = 2;
const COOLDOWN_NORMAL_SEC = 10;
const COOLDOWN_RATELIMIT_SEC = 60;
const HISTORY_TIMEOUT_MS = 2 * 60 * 60 * 1000; // 2 horas
// AI-RETRY-CLIENT-01: o backend já faz retry + fallback de modelo numa mesma request
// (até 5 tentativas upstream em 2 pools, 1 slot de cota). Esta camada só cobre o caso raro
// em que a request inteira ainda volta 503 (GEMINI_UNAVAILABLE): 1 retentativa transparente
// esconde o blip. Mantido em 1 de propósito — cada request que chega ao backend consome 1
// slot da cota diária mesmo quando o Gemini falha, então nada de tempestade de retries aqui.
const ASSISTANT_RETRY_ON_503 = 1;
const ASSISTANT_RETRY_DELAY_MS = 1200;
// AI-WRITE-MIRROR-01: bump de versão da chave de sessão — invalida sessões já poluídas pelo
// espelhamento de desfecho WRITE (12-06) num único deploy, sem esperar HISTORY_TIMEOUT_MS.
const STORAGE_KEY_MESSAGES = 'fides_assistant_messages_v2';
const STORAGE_KEY_LAST_ACTIVITY = 'fides_assistant_last_activity_v2';
const TOAST_DURATION_MS = 3000;

// AI-WRITE-MIRROR-01: constantes de desfecho sintético (synthesizeWriteReply) — fonte única,
// reusada pelo guard anti-espelho (isSyntheticWriteOutcome). Mensagens compostas a partir
// destas constantes são marcadas `writeOutcome: true` e NUNCA reenviadas ao Gemini como
// texto de histórico (ver o `.filter` da montagem do history em `send`).
const WRITE_OUTCOME_CANCEL = 'Ok, cancelei então. Se quiser, é só me pedir de novo. 👍';
const WRITE_OUTCOME_SUCCESS_PREFIX = 'Pronto! ';
const WRITE_OUTCOME_SUCCESS_NO_PARTS = 'Pronto, feito! ✓';

// Tools que requerem confirmação visual antes de executar
const TOOLS_REQUIRING_CONFIRMATION = ['lancar_transacao', 'recategorizar_transacao', 'editar_transacao', 'criar_categoria', 'excluir_lancamento'];

// Excluir pelo assistente (analises/assistente-excluir, aprovado em 30/12/2026).
// O modelo nunca manda ID: manda critérios e o app procura nos lançamentos do
// próprio usuário. "O último" olha só o que foi criado nas últimas 24 h.
const EXCLUIR_JANELA_MS = 24 * 60 * 60 * 1000;
const EXCLUIR_MAX_OPCOES = 5;
// Sem acento e em minúsculas, para comparar descrições e nomes.
function cla_norm(x) {
  return String(x == null ? '' : x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

// C5 (Phase 24): "Desfazer" por 1 hora depois do "Pronto!". O registro fica
// só na memória desta aba (não vai para o sessionStorage nem para a IA): só
// desfaz o que o assistente gravou aqui. O banco confere o dono (RLS / RPC).
const CLA_DESFAZER_MS = 60 * 60 * 1000;
const CLA_DESFAZER = {};   // undoKey -> { acoes: [...], ate }

// Data de hoje (AAAA-MM-DD) no relógio do aparelho, que está no fuso do usuário.
function hojeISO() {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}
// C5: data AAAA-MM-DD de um lançamento (date do banco ou, no mock, mes + d).
function cla_isoDaTx(t) {
  if (t && t.date && /^\d{4}-\d{2}-\d{2}/.test(t.date)) return String(t.date).slice(0, 10);
  if (t && t.mes && /^\d{4}-\d{2}$/.test(t.mes) && /^\d{2}\/\d{2}$/.test(t.d || '')) return `${t.mes.slice(0, 4)}-${t.d.slice(3, 5)}-${t.d.slice(0, 2)}`;
  return null;
}
// AAAA-MM-DD -> DD/MM/AAAA para os cards de confirmação (mostra o ano).
function dataBR(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || '—');
}

function FidesAssistant() {
  const fs = useFides();
  const {
    assistantOpen, closeAssistant,
    transactions, monthTransactions, accounts, cards, categories,
    spendByCategory, budgetGroups, faturaAbertaPorCartao, faturasDoCartao, faturasDoCartaoCompleto, resumoMes,
    selectedMonth, monthLabel, goals, userName, firstName,
    addTransaction, updateTransaction, deleteTransaction, addCategory,
    saldoLivre, saldoReserva, saldoInvestido,
    essenciaisManual, essenciaisManualEm,
  } = fs;
  // Fatia 4 (poupança/reserva): finalidade da conta para o contexto e o consultar_saldo.
  const finalidadeDe = (a) => (window.acctPurpose ? window.acctPurpose(a) : 'livre');
  const nomeContaPorId = (id) => { const p = (accounts || []).find(x => x.id === id); return p ? p.name : null; };
  const descConta = (a) => {
    const f = finalidadeDe(a);
    if (f === 'livre') return '';
    const dentro = a.parentId ? nomeContaPorId(a.parentId) : null;
    return (f === 'reserva' ? ', RESERVA de emergência' : ', INVESTIMENTO') + (dentro ? ` (cofre dentro de ${dentro})` : '');
  };
  const resumoSaldos = () => ({
    saldo_livre:   Number((Number(saldoLivre) || 0).toFixed(2)),
    reserva:       Number((Number(saldoReserva) || 0).toFixed(2)),
    investido:     Number((Number(saldoInvestido) || 0).toFixed(2)),
  });
  const lbl = monthLabel(selectedMonth);
  // Texto do usuário (nome de categoria, descrição) vai para o modelo: corta e
  // tira quebras de linha para limitar auto-injeção de instruções.
  const limpa = (x, n) => String(x == null ? '' : x).replace(/[\r\n\t]+/g, ' ').trim().slice(0, n);
  // Base de essenciais: mesma regra das Metas (window.FidesCalc, fides-data.jsx)
  // e o mesmo valor manual do store (profiles.essenciais_mes).
  const baseEss = () => window.FidesCalc.essenciaisBase({ transactions, categories, manual: essenciaisManual, informadoEm: essenciaisManualEm });

  // Estado: tenta carregar do sessionStorage com verificação de timeout
  const initState = () => {
    try {
      const lastActivity = parseInt(sessionStorage.getItem(STORAGE_KEY_LAST_ACTIVITY), 10);
      if (lastActivity && (Date.now() - lastActivity) < HISTORY_TIMEOUT_MS) {
        const stored = sessionStorage.getItem(STORAGE_KEY_MESSAGES);
        if (stored) return JSON.parse(stored);
      }
    } catch (e) {
      console.warn('[FidesAssistant] sessionStorage init failed', e);
    }
    return [];
  };

  const [messages, setMessages] = React.useState(initState);
  const [input, setInput] = React.useState('');
  const [thinking, setThinking] = React.useState(false);
  const [thinkingLabel, setThinkingLabel] = React.useState('');
  const [error, setError] = React.useState(null);
  const [cooldown, setCooldown] = React.useState(0);
  const [rateLimitMode, setRateLimitMode] = React.useState(null);
  const [pendingConfirmation, setPendingConfirmation] = React.useState(null); // { toolCall, resolved }
  const [toast, setToast] = React.useState(null); // { text, ts }
  const [trocarCat, setTrocarCat] = React.useState(false);   // C5: seletor do card aberto
  const [desfazendo, setDesfazendo] = React.useState(null);  // undoKey em andamento
  const listRef = React.useRef(null);

  // Ponte p/ o guard de ⌘K (Plan 05)
  React.useEffect(() => {
    window.__fidesWriteConfirmPending = !!pendingConfirmation;
    return () => { window.__fidesWriteConfirmPending = false; };
  }, [pendingConfirmation]);

  // Persistir mensagens + timestamp
  React.useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY_MESSAGES, JSON.stringify(messages));
      sessionStorage.setItem(STORAGE_KEY_LAST_ACTIVITY, String(Date.now()));
    } catch (e) {
      console.warn('[FidesAssistant] sessionStorage save failed', e);
    }
  }, [messages]);

  // Welcome message ao abrir vazio
  React.useEffect(() => {
    if (assistantOpen && messages.length === 0) {
      setMessages([{
        role: 'assistant',
        content: `Olá${firstName ? `, ${firstName}` : ''}! Sou o Assistente Fides. Posso consultar seus saldos, analisar seu extrato e responder duvidas sobre suas financas. Estou aqui para ajudar. Você está vendo o ${lbl.long} agora — me pergunte algo.`,
        ts: Date.now(),
      }]);
    }
  }, [assistantOpen]);

  // Auto-scroll
  React.useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, thinking, thinkingLabel, cooldown, pendingConfirmation]);

  // Countdown
  React.useEffect(() => {
    if (cooldown <= 0) {
      if (rateLimitMode) setRateLimitMode(null);
      return;
    }
    const t = setTimeout(() => setCooldown(c => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown, rateLimitMode]);

  // Toast auto-dismiss
  React.useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), TOAST_DURATION_MS);
    return () => clearTimeout(t);
  }, [toast]);

  if (!assistantOpen) return null;

  // Phase 19-02: cartão com os nomes do glossário. fatura_do_mes = fatura do mês
  // em foco (paga → valor pago); limite_comprometido = compras não quitadas de
  // todas as faturas (cards já vem derivado do store, cardsEff).
  const cartaoInfo = (c) => {
    const fats = faturasDoCartaoCompleto ? faturasDoCartaoCompleto(c.id) : [];
    const f = fats.find(x => x.mesFatura === selectedMonth) || null;
    const paga = !!(f && f.paga);
    const pagoRaw = f && f.recibo && f.recibo.paid_value != null ? Number(f.recibo.paid_value) : NaN;
    const pago = Number.isFinite(pagoRaw) ? pagoRaw : null;
    // 24-FIX1812b: sem recibo, o valor informado do app do banco é o que vale.
    const banco = f && !paga && f.valorBanco != null ? Number(f.valorBanco) : null;
    const valor = f ? (pago != null ? pago : banco != null ? Math.max(0, banco) : f.total) : 0;
    const falta = f && !paga ? (banco != null ? Math.max(0, banco) : Number(f.totalAberto || 0)) : 0;
    const comprometido = Number(c.used) || 0;
    const limite = Number(c.limit) || 0;
    return {
      nome: c.name,
      fatura_do_mes: Number(valor.toFixed(2)),
      situacao_fatura: !f ? 'sem fatura neste mês' : (paga ? 'paga' : (f.status || 'aberta')),
      ...(pago != null && Math.abs(pago - f.total) > 0.005 ? { lancado_no_app: Number(f.total.toFixed(2)) } : {}),
      ...(banco != null ? { valor_no_banco: Number(banco.toFixed(2)), lancado_no_app: Number(Number(f.totalAberto || 0).toFixed(2)) } : {}),
      falta_pagar_fatura_do_mes: Number(falta.toFixed(2)),
      vencimento: f && f.dtVencimento ? f.dtVencimento.toLocaleDateString('pt-BR') : null,
      limite_comprometido: Number(comprometido.toFixed(2)),
      limite_total: limite,
      limite_disponivel: Math.max(0, Number((limite - comprometido).toFixed(2))),
    };
  };

  // ─── Contexto resumido ────────────────────
  const buildContext = () => {
    const receitas  = monthTransactions.filter(t => !t.isTransfer && t.val > 0).reduce((s,t) => s + t.val, 0);
    const despesas  = monthTransactions.filter(t => !t.isTransfer && t.val < 0).reduce((s,t) => s + Math.abs(t.val), 0);
    // Em aberto = glossário (só despesas, pendente + agendado), mesma fonte das telas.
    const pendentes = resumoMes ? resumoMes.emAberto : monthTransactions.filter(t => !t.isTransfer && t.val < 0 && (t.status === 'pendente' || t.status === 'agendado')).reduce((s,t) => s + Math.abs(t.val), 0);
    const top3 = (spendByCategory || []).slice(0, 3).map(c => `${c.label} ${fmtBRL(c.val)}`).join(', ');
    // % da renda (mesma unidade da meta) + limite só nas categorias com limite (D3).
    // F2-c (D14): mesma base das telas (renda base de Minha renda, se houver).
    const baseOrc = fs.rendaBase != null ? fs.rendaBase : receitas;
    const orcStatus = (budgetGroups || []).map(g => {
      const daRenda = baseOrc > 0 ? `${Math.round((g.spent / baseOrc) * 100)}% da renda (meta ${Math.round((g.target || 0) * 100)}%)` : 'sem receitas no mês para calcular % da renda';
      const lim = g.limit != null
        ? `; ${fmtBRL(g.spentLimited || 0)} de ${fmtBRL(g.limit)} nas categorias com limite${g.spentUnlimited > 0.005 ? `, ${fmtBRL(g.spentUnlimited)} sem limite` : ''}`
        : '; sem limite definido';
      return `${g.label}: ${fmtBRL(g.spent)} gastos, ${daRenda}${lim}`;
    }).join('; ');
    const metasInfo = (goals && goals.length > 0)
      ? goals.map(m => `${m.nome}: ${fmtBRL(m.atual)} de ${fmtBRL(m.alvo)} (${Math.round(m.alvo > 0 ? m.atual / m.alvo * 100 : 0)}%, aportando ${fmtBRL(m.contribuicao)}/mês)`).join('; ')
      : 'nenhuma';
    const categoriasDisponiveis = Object.entries(categories || {})
      .filter(([k, v]) => v && v.label)
      .map(([k, v]) => `${limpa(v.label, 40)} (id: ${k}, grupo ${v.group || '—'})`)
      .slice(0, 30)
      .join(', ');
    return [
      userName ? `Usuário: ${userName}.` : '',
      // E3: âncora de data para "ontem", "dia 30", "sexta passada" — com ano,
      // no relógio do aparelho (fuso do usuário), para não errar na virada de ano.
      `Hoje: ${hojeISO()} (${new Date().toLocaleDateString('pt-BR', { weekday: 'long' })}).`,
      `Mês em foco: ${lbl.long}.`,
      (() => {
        const b = baseEss();
        if (b.valor == null) return 'Base de essenciais por mês usada no app: ainda sem dados suficientes.';
        const meses = window.FidesCalc.listaMeses(b.meses_da_media);
        return b.fonte === 'informado_pelo_usuario'
          ? `Base de essenciais por mês usada no app: ${fmtBRL(b.valor)} (informada pelo usuário; média calculada ${b.media_calculada != null ? fmtBRL(b.media_calculada) + ' de ' + meses : 'indisponível'}).`
          : `Base de essenciais por mês usada no app: ${fmtBRL(b.valor)} (média de ${meses}).`;
      })(),
      `Receitas do mês: ${fmtBRL(receitas)}. Despesas: ${fmtBRL(despesas)}. Em aberto (despesas pendentes ou agendadas): ${fmtBRL(pendentes)}.`
        + (resumoMes ? ` Resultado do mês (receitas − despesas): ${fmtBRL(resumoMes.resultado)}.` + (resumoMes.saldoPrevisto != null ? ` Saldo previsto no fim do mês: ${fmtBRL(resumoMes.saldoPrevisto)}.` : '')
          + (resumoMes.separado ? ` Separado para as contas de 1 a ${resumoMes.separado.ateDia} do mês seguinte: ${fmtBRL(resumoMes.separado.valor)}.` : '')
          + (resumoMes.livrePrevisto != null ? ` Livre previsto (saldo previsto − separado): ${fmtBRL(resumoMes.livrePrevisto)}.` : '') : '')
        + (fs.rendaBase != null ? ` Renda fixa do mês (salários de Minha renda, sem extras): ${fmtBRL(fs.rendaBase)}.` : ''),
      `Top gastos por categoria: ${top3 || 'nenhum gasto categorizado ainda'}.`,
      `Status do Planejamento (50·30·20): ${orcStatus || 'sem limites definidos'}.`,
      `Metas em curso: ${metasInfo}.`,
      (accounts && accounts.length > 0) ? `Contas: ${accounts.map(a => `${a.name} (id: ${a.id}, saldo ${fmtBRL(a.balance)}${descConta(a)})`).join(', ')}.` : 'Nenhuma conta cadastrada.',
      (accounts && accounts.length > 0) ? (() => { const r = resumoSaldos(); return `Saldo livre (dia a dia): ${fmtBRL(r.saldo_livre)}.` + (r.reserva ? ` Reserva de emergência (fora do saldo livre): ${fmtBRL(r.reserva)}.` : '') + (r.investido ? ` Investido (fora do saldo livre): ${fmtBRL(r.investido)}.` : ''); })() : '',
      (cards && cards.length > 0) ? `Cartões: ${cards.map(c => { const i = cartaoInfo(c); return `${c.name} (id: ${c.id}; fatura de ${lbl.long}: ${fmtBRL(i.fatura_do_mes)}, ${i.situacao_fatura}${i.vencimento ? `, vence ${i.vencimento}` : ''}; limite comprometido ${fmtBRL(i.limite_comprometido)} de ${fmtBRL(i.limite_total)} = fatura atual + parcelas futuras)`; }).join(', ')}.` : 'Nenhum cartão cadastrado.',
      `Categorias disponíveis: ${categoriasDisponiveis || 'apenas as padrão'}.`
    ].filter(Boolean).join(' ');
  };

  // ─── Helpers: resolver nomes em UUIDs ──────
  // Ordem: nome exato → conta livre que contém o texto → qualquer conta que
  // contém o texto. Assim "mercado pago" cai na carteira, nunca no
  // "Cofre Mercado Pago" (reserva), a menos que o usuário diga "cofre".
  const findAccountByName = (query) => {
    if (!query) return null;
    const q = String(query).toLowerCase().trim();
    const list = (accounts || []).filter(a => a.name);
    const exact = list.find(a => a.name.toLowerCase().trim() === q);
    if (exact) return exact;
    const contains = list.filter(a => a.name.toLowerCase().includes(q));
    return contains.find(a => !window.isReserva || !window.isReserva(a)) || contains[0] || null;
  };

  const findCardByName = (query) => {
    if (!query) return null;
    const q = String(query).toLowerCase().trim();
    return (cards || []).find(c => c.name && c.name.toLowerCase().includes(q)) || null;
  };

  const findCategoryByName = (query) => {
    if (!query) return null;
    const q = String(query).toLowerCase().trim();
    const cats = Object.entries(categories || {});
    // 1. match exato por id (ex.: "mercado")
    if (categories[q]) return { id: q, ...categories[q] };
    // 2. match exato por label (ex.: "Presente")
    let entry = cats.find(([, v]) => v && v.label && v.label.toLowerCase().trim() === q);
    // 3. label contém a query (ex.: "aliment" → "Alimentação")
    if (!entry) entry = cats.find(([, v]) => v && v.label && v.label.toLowerCase().includes(q));
    // 4. a query contém o label (ex.: "presente de natal" → "Presente") — evita criar
    //    categoria duplicada quando o usuário só detalhou a existente. Label de 1 palavra
    //    casa por token exato (não deixa "conta" casar dentro de "descontos"); label de
    //    várias palavras casa por substring (o espaço já torna o acerto improvável de errar).
    if (!entry) {
      const qTokens = q.split(/\s+/).filter(Boolean);
      entry = cats.find(([, v]) => {
        if (!v || !v.label) return false;
        const lbl = v.label.toLowerCase().trim();
        if (!lbl) return false;
        return lbl.includes(' ') ? q.includes(lbl) : qTokens.includes(lbl);
      });
    }
    return entry ? { id: entry[0], ...entry[1] } : null;
  };

  // ─── Executores das tools ──────────────────
  // READ-ONLY (executam direto)
  const toolExecutors = {
    consultar_saldo: () => {
      const receitas  = monthTransactions.filter(t => !t.isTransfer && t.val > 0).reduce((s,t) => s + t.val, 0);
      const despesasPagas = monthTransactions.filter(t => !t.isTransfer && t.val < 0 && t.status === 'pago').reduce((s,t) => s + Math.abs(t.val), 0);
      const despesasPendentes = resumoMes ? resumoMes.emAberto : monthTransactions.filter(t => !t.isTransfer && t.val < 0 && (t.status === 'pendente' || t.status === 'agendado')).reduce((s,t) => s + Math.abs(t.val), 0);
      return {
        mes: lbl.long,
        // finalidade: 'livre' (dia a dia) | 'reserva' (emergência) | 'investimento'.
        // Só 'livre' entra em saldo_livre; reserva/investimento não são dinheiro para gastar.
        contas: (accounts || []).map(a => {
          const dentro = a.parentId ? nomeContaPorId(a.parentId) : null;
          return { nome: a.name, saldo: Number(a.balance) || 0, finalidade: finalidadeDe(a), ...(dentro ? { cofre_dentro_de: dentro } : {}) };
        }),
        resumo: resumoSaldos(),
        cartoes: (cards || []).map(cartaoInfo),
        totais_do_mes: {
          receitas: Number(receitas.toFixed(2)),
          despesas_pagas: Number(despesasPagas.toFixed(2)),
          despesas_pendentes: Number(despesasPendentes.toFixed(2)),
          ...(resumoMes ? {
            resultado: resumoMes.resultado,
            ...(resumoMes.saldoPrevisto != null ? { saldo_previsto: resumoMes.saldoPrevisto } : {}),
            ...(resumoMes.saldoPrevisto != null ? { separado_contas_mes_seguinte: resumoMes.separado ? resumoMes.separado.valor : 0 } : {}),
            ...(resumoMes.livrePrevisto != null ? { livre_previsto: resumoMes.livrePrevisto } : {}),
            ...(fs.rendaBase != null ? { renda_base_mes: fs.rendaBase } : {}),
          } : {}),
        },
      };
    },

    consultar_extrato: (args = {}) => {
      const mesArg = args.mes != null ? String(args.mes).trim() : '';
      if (mesArg && !/^\d{4}-(0[1-9]|1[0-2])$/.test(mesArg)) {
        return { error: 'MES_INVALIDO', message: 'Use o formato AAAA-MM, por exemplo 2026-09.' };
      }
      const periodo = mesArg ? 'mes_especifico' : String(args.periodo || 'mes').toLowerCase();
      const filtroContaQ = String(args.conta || '').toLowerCase().trim();
      const filtroCartaoQ = String(args.cartao || '').toLowerCase().trim();
      const limite = Math.max(1, Math.min(50, parseInt(args.limite, 10) || 20));

      let pool = [];
      if (mesArg) {
        // Mês de competência (cartão = mês da fatura), igual às telas.
        pool = transactions.filter(t => txMonth(t) === mesArg);
      } else if (periodo === 'hoje') {
        // E3: compara a data completa (com ano). Só DD/MM misturava o mesmo
        // dia de anos diferentes.
        const todayKey = hojeISO();
        pool = transactions.filter(t => String(t.date || '').slice(0, 10) === todayKey);
      } else if (periodo === 'semana') {
        const seven = new Date(); seven.setDate(seven.getDate() - 7);
        pool = transactions.filter(t => {
          if (!t.dateObj) {
            // Data real da compra (YYYY-MM-DD). t.mes de cartão é o mês da
            // FATURA — usar o ano dele gerava datas futuras na virada de ano.
            // Compara dias de calendário (strings YYYY-MM-DD locais), não instantes.
            if (t.date && /^\d{4}-\d{2}-\d{2}$/.test(t.date)) {
              const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;
              return t.date >= ymd(seven) && t.date <= ymd(new Date());
            }
            try {
              const [dd, mm] = (t.d || '').split('/');
              const [yyyy] = (t.mes || '').split('-');
              const dt = new Date(`${yyyy}-${mm}-${dd}`);
              return dt >= seven;
            } catch { return false; }
          }
          return t.dateObj >= seven;
        });
      } else if (periodo === 'prev_mes') {
        const [yyyy, mm] = selectedMonth.split('-').map(Number);
        const prev = mm === 1 ? `${yyyy-1}-12` : `${yyyy}-${String(mm-1).padStart(2,'0')}`;
        pool = transactions.filter(t => t.mes === prev);
      } else {
        pool = monthTransactions;
      }

      if (filtroContaQ) {
        pool = pool.filter(t => {
          const acc = accounts.find(a => a.id === t.acct || a.id === t.account_id);
          if (!acc) return false;
          return acc.name.toLowerCase().includes(filtroContaQ);
        });
      }

      if (filtroCartaoQ) {
        pool = pool.filter(t => {
          const card = cards.find(c => c.id === t.card_id || c.id === t.acct);
          if (!card) return false;
          return card.name.toLowerCase().includes(filtroCartaoQ);
        });
      }

      // Mais novo primeiro: data e, no mesmo dia, hora de criação.
      pool = pool.slice().sort((a, b) =>
        String(cla_isoDaTx(b) || '').localeCompare(String(cla_isoDaTx(a) || ''))
        || String(b.createdAtDb || '').localeCompare(String(a.createdAtDb || '')));
      const nomeConta = (t) => {
        const a = accounts.find(x => x.id === t.acct || x.id === t.account_id);
        if (a) return a.name;
        const c = cards.find(x => x.id === t.acct || x.id === t.card_id);
        return c ? c.name : null;
      };
      const items = pool.slice(0, limite).map(t => {
        const cat = categories[t.cat] || {};
        const accObj = accounts.find(a => a.id === t.acct || a.id === t.account_id);
        const cardObj = cards.find(c => c.id === t.card_id || c.id === t.acct);
        // Transferência: os dois lados vêm marcados e dizem de onde/para onde.
        const outro = t.isTransfer && t.transferGroup
          ? transactions.find(x => x.transferGroup === t.transferGroup && x !== t && (x._id || x.id) !== (t._id || t.id))
          : null;
        const iso = cla_isoDaTx(t);
        return {
          id: t._id || t.id,
          descricao: limpa(t.desc, 80),
          valor: Number(t.val) || 0,
          tipo: t.isTransfer && t.transferGroup ? 'transferencia' : ((Number(t.val) || 0) >= 0 ? 'receita' : 'despesa'),
          ...(outro ? ((Number(t.val) || 0) < 0 ? { transferencia_para: nomeConta(outro) } : { transferencia_de: nomeConta(outro) }) : {}),
          categoria: limpa(cat.label || t.cat || '—', 40),
          categoria_id: t.cat,
          grupo: cat.group || null,
          mes: txMonth(t),
          data: iso ? dataBR(iso) : (t.d || ''),
          conta: accObj ? accObj.name : null,
          cartao: cardObj ? cardObj.name : null,
          status: t.status || 'pago',
          eh_movimentacao: !!t.isTransfer,
        };
      });

      // Somas sobre o PERÍODO inteiro (antes eram só dos itens que sobravam do corte).
      const somaPool = (sinal) => pool
        .filter(t => !t.isTransfer && (sinal < 0 ? Number(t.val) < 0 : Number(t.val) > 0))
        .reduce((s, t) => s + Math.abs(Number(t.val) || 0), 0);
      const despesasRetornadas = items.filter(i => i.tipo === 'despesa' && !i.eh_movimentacao).reduce((s,i) => s + Math.abs(i.valor), 0);

      return {
        periodo,
        ...(mesArg ? { mes: mesArg } : {}),
        filtros: { conta: filtroContaQ || null, cartao: filtroCartaoQ || null },
        total_no_periodo: pool.length,
        total_encontrado: pool.length,
        retornado: items.length,
        truncado: items.length < pool.length,
        soma_despesas_periodo: Number(somaPool(-1).toFixed(2)),
        soma_receitas_periodo: Number(somaPool(1).toFixed(2)),
        soma_despesas_retornadas: Number(despesasRetornadas.toFixed(2)),
        transacoes: items,
      };
    },

    // C2c (Phase 21): mesmos números da tela Relatórios (relatorioOndeFoi /
    // relatorioOQueVem em fides-relatorios.jsx). Só lê o que já está carregado
    // para o próprio usuário; o único parâmetro é o mês, validado aqui.
    consultar_onde_foi: (args = {}) => {
      const mesArg = args.mes != null && String(args.mes).trim() !== '' ? String(args.mes).trim() : selectedMonth;
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mesArg)) {
        return { error: 'MES_INVALIDO', message: 'Use o formato AAAA-MM, por exemplo 2026-09.' };
      }
      const hoje = new Date();
      const atual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
      const idx = (ym) => { const [y, m] = ym.split('-').map(Number); return y * 12 + m; };
      const dist = idx(mesArg) - idx(atual);
      if (dist > 1 || dist < -12) {
        return { error: 'MES_FORA_DO_ALCANCE', message: 'Consigo ver de 12 meses atrás até o mês que vem.' };
      }
      if (typeof window.relatorioOndeFoi !== 'function' || typeof window.relatorioOQueVem !== 'function') {
        return { error: 'INDISPONIVEL', message: 'Os relatórios ainda não carregaram. Tente de novo.' };
      }
      // Mês aberto na tela: o mesmo resumo da tela (com a receita recorrente virtual).
      const rm = mesArg === selectedMonth ? resumoMes : (typeof fs.resumoDoMes === 'function' ? fs.resumoDoMes(mesArg) : null);
      const renda = rm ? Number(rm.receitas) || 0 : 0;
      const o = window.relatorioOndeFoi({ transactions, categories, mes: mesArg, mesAtual: atual, renda });
      const v = window.relatorioOQueVem({ compromissos: fs.compromissos, transactions, cardIds: (cards || []).map(c => c.id), mesAtual: atual });
      const r2 = (n) => Number((Number(n) || 0).toFixed(2));
      const pct = (p) => p == null ? null : Math.round(p * 1000) / 10;
      const linha = (l) => ({
        categoria: limpa(l.label, 40),
        valor: r2(l.val),
        pct_da_renda: pct(l.pctRenda),
        ...(l.mediana != null ? { tipico: r2(l.mediana), diferenca_do_tipico: r2(l.diff) } : {}),
        ...(l.tendencia ? { situacao: l.tendencia === 'acima' ? 'acima_do_tipico' : l.tendencia === 'fora' ? 'fora_do_comum_neste_mes' : 'abaixo_do_tipico' } : {}),
      });
      return {
        mes: mesArg,
        rotulo: monthLabel(mesArg).long,
        em_andamento: mesArg >= atual,
        criterio: 'Despesas lançadas no mês (no cartão, o mês da fatura), sem transferências nem pagamento de fatura. Típico = mediana dos meses anteriores (até 6). Mês em andamento ainda vai crescer.',
        total_despesas_lancadas: r2(o.total),
        renda_do_mes: r2(renda),
        principais: o.linhas.map(linha),
        ...(o.outras ? { outras: { descricao: limpa(o.outras.label, 60), valor: r2(o.outras.val), pct_da_renda: pct(o.outras.pctRenda) } } : {}),
        comparacao_disponivel: o.comparar,
        meses_comparados: o.mesesComparados,
        o_que_vem_ai: {
          ate: v.ateISO,
          total_sai_das_contas: r2(v.totalSai),
          qtd_itens: v.qtd,
          proximos: v.itens.map(i => ({ titulo: limpa(i.titulo, 60), vence: i.vencISO, valor: r2(i.valor) })),
          parcelas_cartao_proximos_meses: v.parcelas.map(p => ({ mes: p.mes, valor: r2(p.total) })),
        },
      };
    },

    // Totais por mês e por grupo, já somados pelo app, e a base de essenciais
    // das Metas. Mesma regra (window.FidesCalc) — o modelo não soma nada.
    consultar_gastos_por_grupo: (args = {}) => {
      const n = Math.max(1, Math.min(12, parseInt(args.meses, 10) || 3));
      const incluirAtual = args.incluir_mes_atual !== false;
      const C = window.FidesCalc;
      const hoje = new Date();
      const atual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
      const fechados = C.mesesFechados(hoje, n);
      const meses = (incluirAtual ? [atual, ...fechados] : fechados).slice().reverse();
      const por = C.gastosPorGrupoMensal(transactions, categories, meses);
      const topCats = (m) => {
        const acc = {};
        for (const t of transactions) {
          if (!t || t.isTransfer || !(Number(t.val) < 0) || txMonth(t) !== m) continue;
          acc[t.cat] = (acc[t.cat] || 0) + Math.abs(Number(t.val));
        }
        return Object.entries(acc).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => ({
          categoria: limpa((categories[k] || {}).label || k, 40),
          grupo: (categories[k] || {}).group || null,
          valor: Number(v.toFixed(2)),
        }));
      };
      const b = baseEss();
      return {
        hoje: hoje.toLocaleDateString('sv-SE'),
        criterio: 'Despesas lançadas (pagas e pendentes), sem transferências nem pagamentos de fatura marcados como movimentação. Compras no cartão contam no mês da fatura.',
        meses: meses.map(m => ({
          mes: m,
          rotulo: monthLabel(m).long,
          fechado: m !== atual,
          ...(m === atual ? { parcial: true } : {}),
          por_grupo: { essencial: por[m].essencial, estilo: por[m].estilo, divida: por[m].divida, sem_grupo: por[m].sem_grupo },
          total_despesas: por[m].total_despesas,
          qtd_lancamentos: por[m].qtd,
          principais_categorias: topCats(m),
        })),
        essenciais: {
          valor_usado_no_app: b.valor,
          fonte: b.fonte,
          media_calculada: b.media_calculada,
          mediana_calculada: b.mediana_calculada,
          meses_da_media: b.meses_da_media,
          meses_excluidos: b.meses_excluidos,
          valor_informado_pelo_usuario: b.valor_informado_pelo_usuario,
          aviso: 'Compras no cartão que não foram lançadas uma a uma (só o pagamento da fatura) não aparecem como essenciais; a média pode ficar baixa.',
        },
      };
    },
  };

  // Resolver tool WRITE preparando os argumentos finais (UUIDs)
  const resolveWriteToolArgs = (toolCall) => {
    const { name, args } = toolCall;
    if (name === 'lancar_transacao') {
      const ref = args.conta_ou_cartao || '';
      // WR-01: um tipo_destino presente mas fora do enum ('conta'|'cartao') — ex. 'cartão'/
      // 'crédito' acentuado que o modelo às vezes emite — não pode cair no fallback posicional
      // abaixo: isso reintroduz o destino errado silencioso que o 12-07 matou. Normaliza as
      // variantes óbvias; se ainda assim não reconhecer, fail-closed (pede desambiguação).
      let tipo = args.tipo_destino;
      if (typeof tipo === 'string' && tipo.trim()) {
        const norm = tipo.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
        if (norm === 'cartao' || norm === 'credito' || norm === 'cartao de credito') tipo = 'cartao';
        else if (norm === 'conta' || norm === 'debito' || norm === 'pix' || norm === 'conta corrente') tipo = 'conta';
        else return { error: `Não entendi se "${ref}" é uma conta ou um cartão. Diga "cartão ${ref}" para o cartão de crédito ou "conta ${ref}" para a conta corrente.` };
      } else {
        tipo = undefined;
      }
      // AI-DEST-HOMONIMO-01: consultar SEMPRE os dois (nunca condicionar findCardByName a
      // "nenhuma conta casou") — senão o qualificador "cartão" do usuário nunca entra na
      // decisão e uma conta homônima sempre vence pela ordem (12-UAT Test 1).
      const accMatch = findAccountByName(ref);
      const cardMatch = findCardByName(ref);

      let target = null;
      if (tipo === 'cartao') {
        if (!cardMatch) {
          return { error: `Não encontrei um cartão chamado "${ref}". Cartões disponíveis: ${(cards||[]).map(c=>c.name).join(', ') || 'nenhum'}` };
        }
        target = { type: 'card', id: cardMatch.id, name: cardMatch.name, obj: cardMatch };
      } else if (tipo === 'conta') {
        if (!accMatch) {
          return { error: `Não encontrei uma conta chamada "${ref}". Contas disponíveis: ${(accounts||[]).map(a=>a.name).join(', ') || 'nenhuma'}` };
        }
        target = { type: 'account', id: accMatch.id, name: accMatch.name, reserva: !!(window.isReserva && window.isReserva(accMatch)) };
      } else if (accMatch && cardMatch) {
        // Homônimo sem tipo declarado: NUNCA escolher pela ordem (fail-closed) — pedir
        // desambiguação explícita ao usuário.
        return { error: `Encontrei uma conta E um cartão chamados "${ref}" — qual você quis dizer? Diga "cartão ${ref}" para o cartão de crédito ou "conta ${ref}" para a conta corrente.` };
      } else if (accMatch) {
        target = { type: 'account', id: accMatch.id, name: accMatch.name, reserva: !!(window.isReserva && window.isReserva(accMatch)) };
      } else if (cardMatch) {
        target = { type: 'card', id: cardMatch.id, name: cardMatch.name, obj: cardMatch };
      } else {
        return { error: `Não encontrei conta ou cartão chamado "${ref}". Contas/cartões disponíveis: ${[...(accounts||[]).map(a=>a.name), ...(cards||[]).map(c=>c.name)].join(', ')}` };
      }

      const cat = findCategoryByName(args.categoria);
      let catId, catLabel;
      let createCategory = null;
      if (cat) {
        catId = cat.id;
        catLabel = cat.label;
      } else {
        catLabel = String(args.categoria || '').trim();
        catId = catLabel.toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
        if (!catId) return { error: `Categoria inválida.` };
        createCategory = { label: catLabel, catKey: catId, emoji: '🏷️', group: 'estilo' };
      }
      
      let yr, mm, dd;
      if (args.data && /^\d{4}-\d{2}-\d{2}$/.test(args.data)) {
        [yr, mm, dd] = args.data.split('-');
      } else {
        const today = new Date();
        yr = String(today.getFullYear());
        mm = String(today.getMonth() + 1).padStart(2, '0');
        dd = String(today.getDate()).padStart(2, '0');
      }
      const isoDate = `${yr}-${mm}-${dd}`;
      const dateStr = `${dd}/${mm}`;
      
      const val = Number(args.valor) || 0;
      return {
        resolved: {
          tipo: val >= 0 ? 'receita' : 'despesa',
          val,
          desc: args.descricao,
          cat: catId,
          catLabel,
          createCategory,
          isoDate,
          dateStr,
          ano: parseInt(yr, 10),
          status: args.status || 'pago',
          target,
        },
      };
    }
    if (name === 'recategorizar_transacao') {
      const tx = transactions.find(t => (t._id || t.id) === args.transacao_id);
      if (!tx) return { error: `Transação ${args.transacao_id} não encontrada.` };
      const cat = findCategoryByName(args.nova_categoria);
      if (!cat) return { error: `Categoria "${args.nova_categoria}" não encontrada.` };
      return {
        resolved: {
          tx,
          newCatId: cat.id,
          newCatLabel: cat.label,
        },
      };
    }
    if (name === 'editar_transacao') {
      const tx = transactions.find(t => (t._id || t.id) === args.transacao_id);
      if (!tx) return { error: `Transação ${args.transacao_id} não encontrada.` };
      const novaData = args.patch && args.patch.data;
      if (novaData !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(novaData))) {
        return { error: 'Data inválida: use AAAA-MM-DD, com o ano.' };
      }
      return {
        resolved: {
          tx,
          patch: args.patch || {},
        },
      };
    }
    if (name === 'criar_categoria') {
      const label = String(args.nome || '').trim();
      if (!label) return { error: 'Label da categoria é obrigatório.' };
      const catKey = label.toLowerCase().replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
      if (!catKey) return { error: 'Categoria inválida.' };
      return {
        resolved: {
          label,
          catKey,
          emoji: String(args.emoji || '🏷️'),
          group: 'estilo'
        }
      };
    }
    return { error: `Tool ${name} não suportada.` };
  };

  // ── Excluir pelo assistente: achar o lançamento sem ID ─────────────────
  // Linhas automáticas da fatura (pagamento com recibo e "Restante do cartão")
  // e pagamentos antigos (movimentação sem transfer_group) não se apagam pelo chat.
  const idsAutomaticos = () => {
    const ids = new Set();
    Object.values(fs.cardInvoices || {}).forEach(r => {
      if (r && r.payment_tx_id) ids.add(r.payment_tx_id);
      if (r && r.gap_tx_id) ids.add(r.gap_tx_id);
    });
    return ids;
  };
  const ehAutomatica = (t, autos) => autos.has(t._id || t.id) || (!!t.isTransfer && !t.transferGroup);
  const nomeOrigem = (t) => {
    const c = (cards || []).find(x => x.id === t.acct || x.id === t.card_id);
    if (c) return { tipo: 'cartao', nome: c.name, obj: c };
    const a = (accounts || []).find(x => x.id === t.acct || x.id === t.account_id);
    return a ? { tipo: 'conta', nome: a.name, obj: a } : { tipo: 'conta', nome: '—', obj: null };
  };
  // Junta os dois lados de uma transferência num candidato só.
  const montarCandidatos = (lista) => {
    const grupos = {}, out = [];
    for (const t of lista) {
      if (t.isTransfer && t.transferGroup) {
        if (!grupos[t.transferGroup]) { grupos[t.transferGroup] = { tipo: 'transferencia', linhas: [] }; out.push(grupos[t.transferGroup]); }
        grupos[t.transferGroup].linhas.push(t);
      } else {
        out.push({ tipo: (Number(t.val) || 0) >= 0 ? 'receita' : 'despesa', linhas: [t] });
      }
    }
    return out.map(c => {
      if (c.tipo !== 'transferencia') return { ...c, principal: c.linhas[0] };
      const saida = c.linhas.find(t => Number(t.val) < 0) || c.linhas[0];
      const entrada = c.linhas.find(t => t !== saida) || null;
      return { ...c, principal: saida, saida, entrada };
    });
  };
  const criadoEm = (c) => c.linhas.reduce((m, t) => (t.createdAtDb && t.createdAtDb > m ? t.createdAtDb : m), '');
  const resolverExclusao = async (args) => {
    const r = fs.refreshData ? await fs.refreshData() : null;
    const lista = (r && r.ok && Array.isArray(r.transactions)) ? r.transactions : (transactions || []);
    const desatualizado = !!(r && !r.ok && r.motivo === 'erro');
    const autos = idsAutomaticos();
    let cands = montarCandidatos(lista);

    const tipo = ['despesa', 'receita', 'transferencia'].includes(args.tipo) ? args.tipo : null;
    const desc = cla_norm(args.descricao);
    const valor = args.valor != null && args.valor !== '' ? Math.abs(Number(args.valor)) : null;
    const data = /^\d{4}-\d{2}-\d{2}$/.test(String(args.data || '')) ? String(args.data) : null;
    const ref = cla_norm(args.conta_ou_cartao);
    const ultimo = args.ultimo === true || args.ultimo === 'true';
    if (!ultimo && !tipo && !desc && valor == null && !data && !ref) {
      return { error: 'Preciso de pelo menos um detalhe do lançamento (descrição, valor, data ou conta). Pergunte ao usuário qual é.' };
    }
    if (tipo) cands = cands.filter(c => c.tipo === tipo);
    if (desc) cands = cands.filter(c => c.linhas.some(t => { const d = cla_norm(t.desc); return d && (d.includes(desc) || (d.length >= 3 && desc.includes(d))); }));
    if (valor != null && Number.isFinite(valor)) cands = cands.filter(c => c.linhas.some(t => Math.abs(Math.abs(Number(t.val) || 0) - valor) < 0.005));
    if (data) cands = cands.filter(c => c.linhas.some(t => cla_isoDaTx(t) === data));
    if (ref) cands = cands.filter(c => c.linhas.some(t => { const n = cla_norm(nomeOrigem(t).nome); return n && (n.includes(ref) || (n.length >= 3 && ref.includes(n))); }));

    const naoAuto = cands.filter(c => !c.linhas.some(t => ehAutomatica(t, autos)));
    if (ultimo) {
      // 1º: o que o assistente lançou nesta aba (registro do "Desfazer").
      const regs = Object.values(CLA_DESFAZER).filter(g => g && Date.now() < g.ate).sort((a, b) => b.ate - a.ate);
      for (const g of regs) {
        const a = (g.acoes || []).find(x => x.tipo === 'apagar');
        const c = a && naoAuto.find(k => k.linhas.some(t => (t._id || t.id) === a.txId));
        if (c) return { resolved: { candidatos: [c], escolhido: 0, desatualizado } };
      }
      // 2º: o que foi criado nas últimas 24 h, mais novo primeiro.
      const limite = new Date(Date.now() - EXCLUIR_JANELA_MS).toISOString();
      const recentes = naoAuto.filter(c => { const m = criadoEm(c); return m && m >= limite; })
        .sort((a, b) => criadoEm(b).localeCompare(criadoEm(a)));
      if (!recentes.length) return { error: 'Não achei nada lançado nas últimas 24 horas com esses dados. Pergunte ao usuário a descrição, o valor ou a data do lançamento.' };
      // Empate (parcelas ou recorrências criadas juntas): a pessoa escolhe.
      const topo = Date.parse(criadoEm(recentes[0]));
      const empate = recentes.filter(c => Math.abs(Date.parse(criadoEm(c)) - topo) < 2000);
      if (empate.length > EXCLUIR_MAX_OPCOES) return { error: 'Vários lançamentos foram criados juntos agora há pouco. Pergunte ao usuário qual deles (descrição, valor ou data).' };
      return { resolved: { candidatos: empate, escolhido: empate.length === 1 ? 0 : null, desatualizado } };
    }
    if (!naoAuto.length) {
      if (cands.length) return { resolved: { candidatos: [cands[0]], escolhido: 0, bloqueado: true, desatualizado } };
      return { error: 'Não achei nenhum lançamento com esses dados. Pergunte ao usuário outro detalhe (descrição como aparece no app, valor, data ou conta).' };
    }
    if (naoAuto.length > EXCLUIR_MAX_OPCOES) {
      return { error: `Achei ${naoAuto.length} lançamentos parecidos. Pergunte ao usuário mais um detalhe (valor, data ou conta) para achar o certo.` };
    }
    return { resolved: { candidatos: naoAuto, escolhido: naoAuto.length === 1 ? 0 : null, desatualizado } };
  };
  // Fatura do cartão já paga (há recibo do mês)?
  const faturaPaga = (t, o) => !!(o.tipo === 'cartao' && o.obj && (fs.cardInvoices || {})[`${o.obj.id}|${t.mes}`]);
  const executarExclusao = async (resolved) => {
    const c = resolved.candidatos[resolved.escolhido];
    if (!c) return { cancelled: true, message: 'Nenhum lançamento escolhido.' };
    const t = c.principal;
    const ok = await deleteTransaction(t._id || t.id);
    if (ok !== true) {
      // A loja já mostra o aviso do erro (toast); no modo demonstração ela não grava.
      return { error: 'EXECUTION_ERROR', localTerminal: true,
        message: fs.mode && fs.mode !== 'live' ? 'No modo demonstração não dá para excluir.' : 'Não excluí: nada mudou. Tente de novo em Transações.' };
    }
    const v = fmtBRL(Math.abs(Number(t.val) || 0));
    if (c.tipo === 'transferencia') {
      const de = nomeOrigem(c.saida).nome, para = c.entrada ? nomeOrigem(c.entrada).nome : '—';
      return { success: true, message: `Excluí a transferência de ${v} de ${de} para ${para}. O saldo das duas contas voltou.` };
    }
    return { success: true, message: `Excluí "${limpa(t.desc, 60)}" (${v}).` };
  };

  // Executar tool WRITE após confirmação do usuário
  const executeWriteTool = async (toolCall, resolved) => {
    const { name } = toolCall;
    try {
      if (name === 'excluir_lancamento') return await executarExclusao(resolved);
      if (name === 'lancar_transacao') {
        const r = resolved;
        if (r.createCategory) {
          await addCategory(r.createCategory.catKey, {
            label: r.createCategory.label,
            emoji: r.createCategory.emoji,
            group: r.createCategory.group,
            custom: true
          });
        }
        
        const isCard = r.target.type === 'card';
        const p_month = isCard 
          ? window.mesFaturaFor(r.dateStr, r.target.obj, r.ano)
          : r.isoDate.substring(0, 7);
          
        const p_status = isCard ? 'pending' : (r.status === 'pago' ? 'cleared' : 'pending');
        
        const { data: rpcData, error: rpcError } = await window.fidesDb.rpc('wa_log_transaction', {
          p_description: r.desc,
          p_value: r.val,
          p_category: r.cat,
          p_date: r.isoDate,
          p_month: p_month,
          p_status: p_status,
          p_account_id: isCard ? null : r.target.id,
          p_card_id: isCard ? r.target.id : null
        });
        
        if (rpcError) throw rpcError;
        
        if (fs.refreshData) await fs.refreshData();
        const novoId = rpcData && typeof rpcData === 'object' ? rpcData.id : null;
        return { success: true, message: `Lancei ${fmtBRL(Math.abs(r.val))} (${r.desc}) em ${r.target.name}.`,
                 undo: novoId ? { tipo: 'apagar', txId: novoId, desc: r.desc } : null };
      }
      if (name === 'recategorizar_transacao') {
        const okCat = await updateTransaction(resolved.tx._id || resolved.tx.id, { cat: resolved.newCatId });
        if (okCat === false) return { error: 'EXECUTION_ERROR', message: 'Não consegui salvar a nova categoria.' };
        return { success: true, message: `Categoria atualizada para "${resolved.newCatLabel}".`,
                 undo: { tipo: 'restaurar', txId: resolved.tx._id || resolved.tx.id, desc: resolved.tx.desc,
                         antes: { cat: resolved.tx.cat }, depois: { cat: resolved.newCatId } } };
      }
      if (name === 'editar_transacao') {
        const patch = {};
        if (resolved.patch.valor !== undefined) {
          // Manter sinal do valor original
          const sign = (Number(resolved.tx.val) || 0) >= 0 ? 1 : -1;
          patch.val = sign * Math.abs(Number(resolved.patch.valor));
        }
        if (resolved.patch.descricao !== undefined) patch.desc = String(resolved.patch.descricao);
        // A store só grava a data a partir de patch.date (YYYY-MM-DD); patch.d
        // era ignorado e a edição de data pelo assistente não salvava.
        if (resolved.patch.data !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(String(resolved.patch.data))) {
          patch.date = String(resolved.patch.data);
          patch.d = patch.date.slice(8, 10) + '/' + patch.date.slice(5, 7);
        }
        if (resolved.patch.status !== undefined) patch.status = String(resolved.patch.status);
        const okEd = await updateTransaction(resolved.tx._id || resolved.tx.id, patch);
        if (okEd === false) return { error: 'EXECUTION_ERROR', message: 'Não consegui salvar a alteração.' };
        // C5: guarda os valores de antes só dos campos que mudaram.
        const t0 = resolved.tx, antes = {};
        if (patch.val !== undefined) antes.val = Number(t0.val) || 0;
        if (patch.desc !== undefined) antes.desc = t0.desc || '';
        if (patch.date !== undefined) { const d0 = cla_isoDaTx(t0); if (d0) { antes.date = d0; antes.d = d0.slice(8, 10) + '/' + d0.slice(5, 7); } }
        if (patch.status !== undefined) antes.status = t0.status;
        const podeDesfazer = Object.keys(antes).length > 0 && (patch.date === undefined || antes.date);
        return { success: true, message: `Transação atualizada.`,
                 undo: podeDesfazer ? { tipo: 'restaurar', txId: t0._id || t0.id, desc: t0.desc, antes, depois: patch } : null };
      }
      if (name === 'criar_categoria') {
        await addCategory(resolved.catKey, { label: resolved.label, emoji: resolved.emoji, group: resolved.group, custom: true });
        setToast({ text: `✓ Categoria "${resolved.label}" criada`, ts: Date.now() });
        return { success: true, categoria_id: resolved.catKey, label: resolved.label, emoji: resolved.emoji, group: resolved.group, message: `Criei a categoria "${resolved.label}".` };
      }
      return { error: 'UNKNOWN_TOOL' };
    } catch (err) {
      console.error('[FidesAssistant] executeWriteTool error', err);
      return { error: 'EXECUTION_ERROR', message: String(err?.message || err) };
    }
  };

  // Executar tools (loop principal)
  const executeTools = async (toolCalls) => {
    const results = [];
    // Excluir vem sozinho: nunca junto de outra escrita, e só 1 por resposta.
    const nomes = (toolCalls || []).map(tc => tc && tc.name);
    const temOutraEscrita = nomes.some(n => n !== 'excluir_lancamento' && TOOLS_REQUIRING_CONFIRMATION.includes(n));
    let exclusoes = 0;
    for (const tc of toolCalls) {
      try {
        if (tc.name === 'excluir_lancamento') {
          exclusoes++;
          if (temOutraEscrita || exclusoes > 1) {
            results.push({ name: tc.name, args: tc.args, id: tc.id, result: { error: 'EXCLUSAO_SOZINHA', message: temOutraEscrita
              ? 'A exclusão precisa vir sozinha, sem outra ação junto. Faça uma coisa de cada vez: termine a outra ação e peça a exclusão depois.'
              : 'Só dá para excluir 1 lançamento por vez. Exclua o primeiro e peça o próximo depois.' } });
            continue;
          }
        }
        // CR-01 (13-05, defesa em profundidade / D-01): guarda redundante do
        // lado cliente — mesmo que o servidor já revalide (api/assistant.js),
        // conta free nunca abre o card de confirmação de uma WRITE tool.
        // Reusa fs.isPremium capturado no topo do componente (useFides(), linha
        // 36) — NÃO adicionar novo useFides()/hook aqui (Rules of Hooks).
        if (TOOLS_REQUIRING_CONFIRMATION.includes(tc.name) && !fs.isPremium) {
          results.push({ name: tc.name, args: tc.args, id: tc.id, result: { error: 'PREMIUM_REQUIRED', message: 'Recurso Premium. Continue registrando manualmente pelo app ou faça upgrade para lançar via assistente.' } });
          continue;
        }
        if (TOOLS_REQUIRING_CONFIRMATION.includes(tc.name)) {
          // Resolver args (resolver UUIDs). Excluir procura o lançamento (async: relê do banco).
          const resolution = tc.name === 'excluir_lancamento' ? await resolverExclusao(tc.args || {}) : resolveWriteToolArgs(tc);
          if (resolution.error) {
            results.push({ name: tc.name, args: tc.args, id: tc.id, result: { error: 'RESOLUTION_ERROR', message: resolution.error } });
            continue;
          }
          // Aguardar confirmação do usuário (Promise resolvida pelos botões)
          const confirmed = await new Promise(resolve => {
            setPendingConfirmation({
              toolCall: tc,
              resolved: resolution.resolved,
              onDecide: (decision) => resolve(decision),
            });
          });
          setPendingConfirmation(null);
          if (confirmed === 'cancel') {
            const bloq = tc.name === 'excluir_lancamento' && resolution.resolved && resolution.resolved.bloqueado;
            results.push({ name: tc.name, args: tc.args, id: tc.id, result: bloq
              ? { cancelled: true, bloqueado: true, message: 'Lançamento automático da fatura: não se exclui pelo chat.' }
              : { cancelled: true, message: 'Usuário cancelou a operação.' } });
            continue;
          }
          // Executar
          const execResult = await executeWriteTool(tc, resolution.resolved);
          const undo = execResult && execResult.undo;
          if (execResult) delete execResult.undo;
          const entrada = { name: tc.name, args: tc.args, id: tc.id, result: execResult };
          // C5: fora do JSON (não enumerável): o id do desfazer nunca vai para a IA.
          if (undo) Object.defineProperty(entrada, 'undo', { value: undo, enumerable: false });
          results.push(entrada);
        } else {
          // Tool sem confirmação (READ ou WRITE leve)
          const fn = toolExecutors[tc.name];
          if (!fn) {
            results.push({ name: tc.name, args: tc.args, id: tc.id, result: { error: 'TOOL_NOT_FOUND' } });
            continue;
          }
          const result = fn(tc.args || {});
          results.push({ name: tc.name, args: tc.args, id: tc.id, result });
        }
      } catch (err) {
        console.error('[FidesAssistant] tool exec error', tc.name, err);
        results.push({ name: tc.name, args: tc.args, id: tc.id, result: { error: 'EXECUTION_ERROR', message: String(err?.message || err) } });
      }
    }
    return results;
  };

  const friendlyError = (errCode) => {
    const map = {
      JWT_MISSING:         'Sua sessão não foi reconhecida. Faça login de novo.',
      JWT_INVALID:         'Sua sessão expirou. Faça login de novo.',
      RATE_LIMIT:          'O assistente está com muitas conversas no momento. Aguarde para tentar de novo.',
      USER_DAILY_LIMIT:    'Você atingiu o limite diário de mensagens com o assistente. Tente novamente em algumas horas.',
      GEMINI_KEY_MISSING:  'O assistente está indisponível agora. Tente em instantes.',
      GEMINI_BAD_REQUEST:  'Não consegui entender sua mensagem. Tente reformular.',
      EMPTY_REPLY:         'O assistente não conseguiu responder dessa vez. Tente reformular.',
      GEMINI_ERROR:        'O assistente está temporariamente fora do ar. Tente em instantes.',
      GEMINI_UNAVAILABLE:  'Serviço indisponível no momento. Tente novamente em instantes.',
      GEMINI_TIMEOUT:      'O assistente demorou demais. Tente novamente.',
      GEMINI_SERVER_ERROR: 'Erro interno do assistente. Tente novamente em instantes.',
      INTERNAL_ERROR:      'Algo deu errado do nosso lado. Tente novamente.',
      NETWORK:             'Sem conexão. Verifique a internet.',
      TOOL_LIMIT:          'O assistente ficou em loop. Tente reformular a pergunta.',
      FREE_MONTHLY_LIMIT:  'Você usou toda a degustação gratuita de IA deste mês. O Premium libera uso amplo da IA, com limite justo de uso — veja os planos no seu Perfil.',
      PREMIUM_REQUIRED:    'Esse recurso é exclusivo do plano Premium. Veja os planos no seu Perfil.',
    };
    return map[errCode] || 'Não consegui responder agora. Tente de novo em instantes.';
  };

  const callAssistant = async (history, toolResults, lastToolCalls, jwt, nonceStr) => {
    const ctx = buildContext();
    const res = await fetch('/api/assistant', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${jwt}`,
      },
      body: JSON.stringify({
        messages: history,
        context: ctx,
        toolResults: toolResults || null,
        lastToolCalls: lastToolCalls || null,
        nonce: nonceStr || null
      }),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  };

  // AI-RETRY-CLIENT-01: retentativa transparente só no 503 (GEMINI_UNAVAILABLE). O nonce é
  // HMAC stateless (TTL 120s), então reenviar a mesma request com toolResults+nonce é seguro
  // (sem replay nem gasto duplo). Erros não-503 (429/401/400/...) sobem na hora, sem retry.
  const callAssistantWithRetry = async (history, toolResults, lastToolCalls, jwt, nonceStr) => {
    let res = await callAssistant(history, toolResults, lastToolCalls, jwt, nonceStr);
    for (let r = 0; r < ASSISTANT_RETRY_ON_503 && !res.ok && res.status === 503; r++) {
      await new Promise(resolve => setTimeout(resolve, ASSISTANT_RETRY_DELAY_MS));
      res = await callAssistant(history, toolResults, lastToolCalls, jwt, nonceStr);
    }
    return res;
  };

  // AI-WRITE-NOCALL-01: monta a confirmação de um lote de tools WRITE 100% localmente, a partir
  // dos resultados que já temos — sem gastar uma 2ª chamada ao Gemini só pro texto. Usado tanto
  // no atalho pós-WRITE (corta ~50% da cota/tokens em lançamentos) quanto na degradação quando
  // a chamada seguinte falha.
  const synthesizeWriteReply = (results) => {
    const parts = [];
    let anySuccess = false, anyCancel = false;
    for (const r of (results || [])) {
      const res = r && r.result;
      if (!res) continue;
      if (res.success) { anySuccess = true; if (res.message) parts.push(res.message); }
      else if (res.bloqueado) { return 'Tudo bem, esse lançamento continua como está.'; }
      else if (res.cancelled) { anyCancel = true; }
      else if (res.localTerminal) { return res.message || 'Nada mudou.'; }
    }
    if (anySuccess) return parts.length ? `${WRITE_OUTCOME_SUCCESS_PREFIX}${parts.join(' ')}` : WRITE_OUTCOME_SUCCESS_NO_PARTS;
    if (anyCancel) return WRITE_OUTCOME_CANCEL;
    return 'Feito.';
  };

  // AI-WRITE-MIRROR-01: defesa em profundidade — os textos de desfecho WRITE são artefatos
  // 100% locais (só synthesizeWriteReply os produz) e um cancelamento real é resolvido
  // localmente (short-circuit allWrite && allTerminal) antes de chegar ao Gemini. Logo, um
  // reply de TEXTO (sem tool_call) que reproduza um desses textos só pode ser espelhamento.
  const isSyntheticWriteOutcome = (text) => {
    const t = String(text || '').trim();
    if (!t) return false;
    if (t === WRITE_OUTCOME_CANCEL) return true;
    if (t === WRITE_OUTCOME_SUCCESS_NO_PARTS) return true;
    // CR-01: só é espelhamento se reproduzir VERBATIM um desfecho sintético de fato emitido
    // nesta sessão (mensagens marcadas writeOutcome). Casar o prefixo genérico 'Pronto! '
    // descartava respostas legítimas — inclusive o turno de texto após um tool READ
    // (consultar_saldo/consultar_extrato), onde 'Pronto! ...' é resposta válida, não espelho.
    if (messages.some(m => m && m.writeOutcome && String(m.content || '').trim() === t)) return true;
    return false;
  };

  // AI-WRITE-FABRICATION-01: o guard verbatim acima (isSyntheticWriteOutcome) só pega ECO de um
  // desfecho sintético já emitido. Mas o flash-lite, sob toolMode AUTO, às vezes FABRICA um
  // desfecho de escrita do zero em TEXTO ("Entendido! Lancei R$ 1,00...") sem chamar a ferramenta
  // — o card nunca aparece e nada é salvo, mas o usuário é informado que "lancei" (12-UAT Test 4).
  // Como TODA escrita real vira uma mensagem writeOutcome via card de confirmação, um reply de
  // TEXTO (sem tool_call) que AFIRME conclusão de escrita é sempre mentira. Detecta paráfrases
  // (não só verbatim) por verbo de conclusão em 1ª pessoa / particípio de desfecho. NÃO casa
  // infinitivos ("posso lançar", "quer criar?") nem perguntas de esclarecimento legítimas.
  const claimsWriteCompletion = (text) => {
    const t = String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (!t.trim()) return false;
    return /\b(lancei|lancado|lancada|lancados|lancadas|criei|criada|criado|criados|criadas|cancelei|cancelada|cancelado|editei|editada|editado|registrei|registrada|registrado|adicionei|adicionada|adicionado|recategorizei|apaguei|apagado|apagada|exclui|excluido|excluida|desfiz|desfeito|desfeita|removi|removido|removida)\b/.test(t);
  };

  // C5: guarda o que dá para desfazer deste lote (só sucesso) por 1 hora.
  const registrarDesfazer = (results) => {
    const acoes = (results || []).filter(r => r && r.result && r.result.success && r.undo).map(r => r.undo);
    if (!acoes.length) return null;
    const key = 'u' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    CLA_DESFAZER[key] = { acoes, ate: Date.now() + CLA_DESFAZER_MS };
    return key;
  };
  const podeDesfazer = (m) => !!(m && m.undoKey && !m.desfeito && CLA_DESFAZER[m.undoKey] && Date.now() < CLA_DESFAZER[m.undoKey].ate);
  // Confere se o lançamento ainda está como o assistente deixou antes de voltar.
  const igualAoDepois = (tx, depois) => Object.keys(depois).every(k => {
    if (k === 'd') return true;
    if (k === 'val') return Math.abs((Number(tx.val) || 0) - Number(depois.val)) < 0.005;
    if (k === 'date') return cla_isoDaTx(tx) === depois.date;
    return String(tx[k] == null ? '' : tx[k]) === String(depois[k] == null ? '' : depois[k]);
  });
  const desfazer = async (m) => {
    if (desfazendo) return;
    const reg = CLA_DESFAZER[m.undoKey];
    const marcar = (texto) => setMessages(prev => [
      ...prev.map(x => x === m || (x.undoKey && x.undoKey === m.undoKey) ? { ...x, desfeito: true } : x),
      { role: 'assistant', content: texto, ts: Date.now(), writeOutcome: true },
    ]);
    // Tira do mapa antes do primeiro await: um segundo clique não roda de novo.
    delete CLA_DESFAZER[m.undoKey];
    if (!reg || Date.now() >= reg.ate) { marcar('Já passou 1 hora: não dá mais para desfazer por aqui. Você pode mudar em Transações.'); return; }
    setDesfazendo(m.undoKey);
    const feitos = [], falhas = [];
    for (const a of reg.acoes.slice().reverse()) {
      const tx = (transactions || []).find(t => (t._id || t.id) === a.txId);
      const nome = a.desc ? `"${a.desc}"` : 'o lançamento';
      if (!tx) { falhas.push(`não achei ${nome}`); continue; }
      if (a.tipo === 'apagar') {
        const ok = await deleteTransaction(a.txId);
        if (ok !== true) falhas.push(`não consegui apagar ${nome}`); else feitos.push(`apaguei ${nome}`);
      } else if (a.tipo === 'restaurar') {
        if (!igualAoDepois(tx, a.depois)) { falhas.push(`${nome} mudou depois, então não mexi`); continue; }
        const ok = await updateTransaction(a.txId, a.antes);
        if (ok === false) falhas.push(`não consegui voltar ${nome}`); else feitos.push(`voltei ${nome} como estava`);
      }
    }
    setDesfazendo(null);
    const partes = [];
    if (feitos.length) partes.push('Desfeito: ' + feitos.join('; ') + '.');
    if (falhas.length) partes.push('Atenção: ' + falhas.join('; ') + '.');
    marcar(partes.join(' ') || 'Nada para desfazer.');
  };

  const send = async (q) => {
    const question = (q ?? input).trim();
    if (!question || thinking || cooldown > 0 || pendingConfirmation) return;
    setInput('');
    setError(null);
    const userMsg = { role: 'user', content: question, ts: Date.now() };
    setMessages(prev => [...prev, userMsg]);
    setThinking(true);
    setThinkingLabel('');

    try {
      let jwt = null;
      if (window.fidesAuth && typeof window.fidesAuth.getSession === 'function') {
        const { data: sessionData } = await window.fidesAuth.getSession();
        jwt = sessionData?.session?.access_token || null;
      }
      if (!jwt) {
        setError(friendlyError('JWT_MISSING'));
        setThinking(false);
        setThinkingLabel('');
        return;
      }

      // AI-WRITE-MIRROR-01: exclui desfechos WRITE sintéticos (writeOutcome) do history enviado
      // ao Gemini — permanecem visíveis na UI (array `messages` intacto), mas deixam de ser a
      // fonte que o modelo espelhava verbatim em turnos seguintes.
      const history = [...messages, userMsg]
        .filter(m => (m.role === 'user' || m.role === 'assistant') && !m.writeOutcome)
        .map(m => ({ role: m.role, content: m.content }));

      let toolResults = null;
      let lastToolCalls = null;
      let iteration = 0;
      let lastNonce = null;
      let forcedWriteRetry = false;

      while (iteration < MAX_TOOL_ITERATIONS) {
        const { ok, status, data } = await callAssistantWithRetry(history, toolResults, lastToolCalls, jwt, lastNonce);

        if (!ok) {
          // AI-WRITE-DEGRADE-01: se um WRITE já executou neste turno (transação criada etc.),
          // a ação do usuário ESTÁ concluída — esta chamada seguinte só geraria o texto de
          // confirmação. Se ela falhar (429/503/timeout), NÃO mostrar erro nem travar 60s:
          // sintetiza a confirmação a partir do resultado da tool que já rodou.
          const hadSuccessfulWrite = Array.isArray(toolResults)
            && toolResults.some(r => r && r.result && r.result.success);
          if (hadSuccessfulWrite) {
            setMessages(prev => [...prev, { role: 'assistant', content: synthesizeWriteReply(toolResults), ts: Date.now(), writeOutcome: true, undoKey: registrarDesfazer(toolResults) }]);
            setCooldown(COOLDOWN_NORMAL_SEC);
            setThinking(false);
            setThinkingLabel('');
            return;
          }
          const errCode = data?.error;
          if (status === 429) {
            if (errCode === 'USER_DAILY_LIMIT') {
              setError(friendlyError('USER_DAILY_LIMIT'));
              setRateLimitMode('user');
              setCooldown(COOLDOWN_RATELIMIT_SEC);
            } else if (errCode === 'FREE_MONTHLY_LIMIT') {
              setError(friendlyError('FREE_MONTHLY_LIMIT'));
              setRateLimitMode('user');
              setCooldown(COOLDOWN_RATELIMIT_SEC);
            } else {
              setError(friendlyError('RATE_LIMIT'));
              setRateLimitMode('global');
              setCooldown(COOLDOWN_RATELIMIT_SEC);
            }
          } else {
            setError(friendlyError(errCode));
            setCooldown(COOLDOWN_NORMAL_SEC);
          }
          setThinking(false);
          setThinkingLabel('');
          return;
        }

        if (Array.isArray(data?.tool_calls) && data.tool_calls.length > 0) {
          if (data.nonce) lastNonce = data.nonce;
          lastToolCalls = data.tool_calls;
          setThinkingLabel('consultando seus dados...');
          // executeTools agora é async (pode esperar confirmação)
          toolResults = await executeTools(data.tool_calls);

          // AI-WRITE-NOCALL-01: se TODAS as tools deste lote são WRITE e terminaram num estado
          // final (sucesso ou cancelado), a resposta já está inteira no resultado local — pula a
          // 2ª chamada ao Gemini (que só geraria o textinho) e sintetiza aqui. Corta ~50% da cota
          // gasta em lançamentos. READ (consultar_*) e erros de WRITE seguem pro modelo, que
          // precisa interpretar os dados / ajudar a recuperar.
          const allWrite = data.tool_calls.every(tc => TOOLS_REQUIRING_CONFIRMATION.includes(tc.name));
          const allTerminal = Array.isArray(toolResults) && toolResults.length > 0
            && toolResults.every(r => r && r.result && (r.result.success || r.result.cancelled || r.result.localTerminal));
          if (allWrite && allTerminal) {
            setMessages(prev => [...prev, { role: 'assistant', content: synthesizeWriteReply(toolResults), ts: Date.now(), writeOutcome: true, undoKey: registrarDesfazer(toolResults) }]);
            setCooldown(COOLDOWN_NORMAL_SEC);
            setThinking(false);
            setThinkingLabel('');
            return;
          }

          iteration++;
          continue;
        }

        const reply = data?.reply;
        if (!reply) {
          setError(friendlyError('EMPTY_REPLY'));
          setCooldown(COOLDOWN_NORMAL_SEC);
          setThinking(false);
          setThinkingLabel('');
          return;
        }
        if (isSyntheticWriteOutcome(reply)) {
          // AI-WRITE-MIRROR-01: guard anti-espelho — reply de texto idêntico a um desfecho WRITE
          // sintético (sem tool_call) é sempre espelhamento. Suprime (não exibe, não persiste) e
          // substitui por uma mensagem neutra, sem re-semear poluição.
          setMessages(prev => [...prev, { role: 'assistant', content: 'Não fiquei certo do que já foi feito — pode repetir o que você quer lançar?', ts: Date.now() }]);
          setCooldown(COOLDOWN_NORMAL_SEC);
          setThinking(false);
          setThinkingLabel('');
          return;
        }
        if (claimsWriteCompletion(reply)) {
          // AI-WRITE-FABRICATION-01: chegar aqui significa que data.tool_calls veio VAZIO (o branch
          // de tool_calls acima faz continue/return) — ou seja, o modelo AFIRMOU concluir uma escrita
          // em texto sem chamar ferramenta nenhuma: NADA foi salvo. Nunca exibir a afirmação falsa.
          // 1x: injeta correção no history e re-tenta em AUTO. NÃO forço mode 'ANY' de propósito —
          // forçar a chamada faria o modelo INVENTAR campos que o usuário não deu (viola "NUNCA
          // invente"; melhor ele perguntar). Se insistir na fabricação, cai no fail-safe honesto.
          if (!forcedWriteRetry) {
            forcedWriteRetry = true;
            history.push({
              role: 'user',
              content: 'ATENÇÃO: sua última resposta afirmou que algo foi feito, mas você NÃO chamou nenhuma ferramenta — então NADA foi salvo. Se você tem todos os dados (valor, categoria, destino), CHAME a ferramenta agora. Se falta algum dado, PERGUNTE. Nunca afirme que lançou/criou/cancelou sem chamar a ferramenta.'
            });
            toolResults = null;
            lastToolCalls = null;
            lastNonce = null;
            iteration++;
            continue;
          }
          setMessages(prev => [...prev, { role: 'assistant', content: 'Não executei nada ainda — nenhum lançamento foi salvo. Pode repetir o pedido? Ex: "lance 50 no mercado, categoria alimentação, conta Nubank".', ts: Date.now() }]);
          setCooldown(COOLDOWN_NORMAL_SEC);
          setThinking(false);
          setThinkingLabel('');
          return;
        }
        setMessages(prev => [...prev, { role: 'assistant', content: reply, ts: Date.now() }]);
        setCooldown(COOLDOWN_NORMAL_SEC);
        setThinking(false);
        setThinkingLabel('');
        return;
      }

      setError(friendlyError('TOOL_LIMIT'));
      setCooldown(COOLDOWN_NORMAL_SEC);
      setThinking(false);
      setThinkingLabel('');
    } catch (err) {
      console.error('[FidesAssistant] send error', err);
      setError(friendlyError('NETWORK'));
      setCooldown(COOLDOWN_NORMAL_SEC);
      setThinking(false);
      setThinkingLabel('');
    }
  };

  const quickPrompts = [
    'Quanto eu tenho disponível?',
    'O que gastei essa semana?',
    'Como está meu orçamento?',
    'Lança R$ 50 no mercado',
  ];

  const errorWithCountdown = error && cooldown > 0 && rateLimitMode
    ? `${error} Aguarde ${cooldown}s.`
    : error;

  const sendDisabled = !input.trim() || thinking || cooldown > 0 || !!pendingConfirmation;

  // Render card de confirmação inline
  // Card do excluir: montado só com as linhas lidas do banco, nunca com texto do modelo.
  const renderExclusaoCard = (resolved, onDecide) => {
    const { candidatos, escolhido, bloqueado, desatualizado } = resolved;
    const escolher = (i) => { resolved.escolhido = i; setPendingConfirmation(p => (p ? { ...p } : p)); };
    const fmtCriado = (iso) => {
      const d = iso ? new Date(iso) : null;
      if (!d || isNaN(d)) return null;
      return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} às ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };
    const linha = (label, value, k) => (
      <div key={k || label} className="cla-confirm-row">
        <span className="cla-confirm-label">{label}</span>
        <strong className="cla-confirm-value">{value}</strong>
      </div>
    );
    const nomeMes = (mes) => { const [y, m] = String(mes || '').split('-').map(Number); return y && m ? monthLabel(mes) : ''; };
    const btnStyle = { touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' };

    // 2 a 5 parecidos: a pessoa toca no certo.
    if (escolhido == null) {
      return (
        <div className="cla-confirm-card cla-excluir">
          <div className="cla-confirm-title">🗑️ Qual lançamento excluir?</div>
          <div className="cla-excluir-lista" role="radiogroup" aria-label="Escolha o lançamento">
            {candidatos.map((c, i) => {
              const t = c.principal, o = nomeOrigem(t);
              const outroMes = t.mes && t.mes !== selectedMonth ? ` · ${nomeMes(t.mes)}` : '';
              return (
                <button key={i} type="button" role="radio" aria-checked="false" className="cla-excluir-opcao" style={btnStyle} onClick={() => escolher(i)}>
                  <span className="cla-excluir-opcao-desc">{c.tipo === 'transferencia' ? `Transferência ${nomeOrigem(c.saida).nome} → ${c.entrada ? nomeOrigem(c.entrada).nome : '—'}` : (t.desc || '—')}</span>
                  <span className="cla-excluir-opcao-meta">{fmtBRL(Math.abs(Number(t.val) || 0))} · {dataBR(cla_isoDaTx(t))} · {o.nome}{outroMes}</span>
                </button>
              );
            })}
          </div>
          <div className="cla-confirm-actions">
            <button className="cla-confirm-cancel" style={btnStyle} onClick={() => onDecide('cancel')}>Cancelar</button>
          </div>
        </div>
      );
    }

    const c = candidatos[escolhido], t = c.principal, o = nomeOrigem(t);
    const v = fmtBRL(Math.abs(Number(t.val) || 0));
    const criado = fmtCriado(criadoEm(c));
    const rows = [];
    const avisos = [];
    if (bloqueado) {
      rows.push(linha('Lançamento', t.desc || '—'), linha('Valor', v), linha('Data', dataBR(cla_isoDaTx(t))), linha(o.tipo === 'cartao' ? 'Cartão' : 'Conta', o.nome));
      return (
        <div className="cla-confirm-card cla-excluir is-bloqueado">
          <div className="cla-confirm-title">⚠️ Esse eu não excluo por aqui</div>
          <div className="cla-confirm-details">{rows}</div>
          <p className="cla-excluir-aviso">Ele faz parte do pagamento de uma fatura. Excluir pelo chat deixaria a fatura errada. Para desfazer, vá em Contas › cartão › Desfazer pagamento.</p>
          <div className="cla-confirm-actions">
            <button className="cla-confirm-ok" style={btnStyle} onClick={() => onDecide('cancel')}>Entendi</button>
          </div>
        </div>
      );
    }
    let titulo;
    if (c.tipo === 'transferencia') {
      const de = nomeOrigem(c.saida).nome, para = c.entrada ? nomeOrigem(c.entrada).nome : '—';
      titulo = '🗑️ Excluir transferência?';
      rows.push(linha('De → Para', `${de} → ${para}`), linha('Valor', v), linha('Data', dataBR(cla_isoDaTx(t))));
      avisos.push(`O saldo de ${de} volta a ter ${v} a mais, e o de ${para}, ${v} a menos. Os dois lados somem juntos.`);
    } else {
      titulo = c.tipo === 'receita' ? '🗑️ Excluir receita?' : '🗑️ Excluir despesa?';
      rows.push(linha('Descrição', t.desc || '—'), linha('Valor', v), linha('Data', dataBR(cla_isoDaTx(t))), linha(o.tipo === 'cartao' ? 'Cartão' : 'Conta', o.nome));
      if (o.tipo === 'cartao') {
        if (faturaPaga(t, o)) avisos.push(`A fatura de ${nomeMes(t.mes) || 'este mês'} já foi paga: o valor passa para o "Restante" do cartão e o saldo da conta não muda.`);
        else avisos.push(`O limite usado do cartão diminui ${v}. O saldo das contas não muda.`);
      } else if (t.status === 'pago' || t.status === 'cleared') {
        avisos.push(c.tipo === 'receita' ? `O saldo de ${o.nome} fica ${v} menor.` : `O saldo de ${o.nome} fica ${v} maior.`);
      }
      if (/\b\d{1,2}\s*\/\s*\d{1,2}\b/.test(String(t.desc || ''))) avisos.push('Apaga só esta parcela. As outras continuam.');
      if (t.recur || t.commitmentId) avisos.push(`Apaga só este mês${t.mes ? ` (${nomeMes(t.mes)})` : ''}. Os próximos continuam.`);
    }
    if (criado) rows.push(linha('Lançado em', criado));
    if (desatualizado) avisos.push('Não consegui reler seus dados agora: pode faltar o que foi lançado em outro aparelho há pouco.');
    avisos.push('Não dá para desfazer pelo chat.');
    return (
      <div className="cla-confirm-card cla-excluir">
        <div className="cla-confirm-title">{titulo}</div>
        <div className="cla-confirm-details">{rows}</div>
        {avisos.map((a, i) => <p key={i} className="cla-excluir-aviso">{a}</p>)}
        <div className="cla-confirm-actions">
          <button className="cla-confirm-cancel" style={btnStyle} onClick={() => onDecide('cancel')}>Cancelar</button>
          <button className="cla-confirm-ok cla-confirm-danger" style={btnStyle} onClick={() => onDecide('confirm')}>Excluir</button>
        </div>
      </div>
    );
  };

  const renderConfirmationCard = () => {
    if (!pendingConfirmation) return null;
    const { toolCall, resolved, onDecide } = pendingConfirmation;
    if (toolCall.name === 'excluir_lancamento') return renderExclusaoCard(resolved, onDecide);
    let title = '';
    let details = [];

    if (toolCall.name === 'lancar_transacao') {
      title = resolved.tipo === 'despesa' ? '📌 Lançar despesa' : '💰 Lançar receita';
      if (resolved.createCategory) {
        details.push({ label: 'Nova categoria', value: `Vou criar "${resolved.createCategory.label}"` });
        details.push({ 
          label: 'Grupo da categoria', 
          value: (
            <select
              defaultValue={resolved.createCategory.group || 'estilo'}
              onChange={(e) => { resolved.createCategory.group = e.target.value; }}
              style={{ padding: '2px 4px', fontSize: 13, borderRadius: 4, border: '1px solid var(--ink-4)', background: 'var(--bg)', color: 'var(--ink-1)', outline: 'none' }}
            >
              <option value="essencial">Essencial</option>
              <option value="estilo">Estilo de Vida</option>
              <option value="renda">Renda</option>
              <option value="ignorados">Ignorados</option>
            </select>
          ) 
        });
      }
      details.push(
        { label: 'Descrição', value: resolved.desc },
        { label: 'Valor', value: fmtBRL(Math.abs(resolved.val)) },
        { label: resolved.target.type === 'account' ? 'Conta' : 'Cartão', value: (resolved.target.reserva && resolved.val < 0) ? `${resolved.target.name} ⚠️ reserva de emergência` : resolved.target.name },
        { label: 'Categoria', value: resolved.catLabel },
        { label: 'Data', value: dataBR(resolved.isoDate) },
        { label: 'Status', value: resolved.status === 'pago' ? 'Pago' : 'Pendente' }
      );
    } else if (toolCall.name === 'recategorizar_transacao') {
      title = '🏷️ Mudar categoria';
      details = [
        { label: 'Transação', value: resolved.tx.desc || '—' },
        { label: 'Valor', value: fmtBRL(Math.abs(Number(resolved.tx.val) || 0)) },
        { label: 'Nova categoria', value: resolved.newCatLabel },
      ];
    } else if (toolCall.name === 'editar_transacao') {
      title = '✏️ Editar transação';
      const changes = [];
      if (resolved.patch.valor !== undefined) changes.push({ label: 'Novo valor', value: fmtBRL(Math.abs(Number(resolved.patch.valor))) });
      if (resolved.patch.descricao !== undefined) changes.push({ label: 'Nova descrição', value: resolved.patch.descricao });
      if (resolved.patch.data !== undefined) changes.push({ label: 'Nova data', value: dataBR(resolved.patch.data) });
      if (resolved.patch.status !== undefined) changes.push({ label: 'Novo status', value: resolved.patch.status === 'pago' ? 'Pago' : 'Pendente' });
      details = [
        { label: 'Transação', value: resolved.tx.desc || '—' },
        ...changes,
      ];
    } else if (toolCall.name === 'criar_categoria') {
      title = '🏷️ Criar categoria';
      details = [
        { label: 'Nome', value: resolved.label },
        { label: 'Emoji', value: resolved.emoji },
        { 
          label: 'Grupo', 
          value: (
            <select
              defaultValue={resolved.group || 'estilo'}
              onChange={(e) => { resolved.group = e.target.value; }}
              style={{ padding: '2px 4px', fontSize: 13, borderRadius: 4, border: '1px solid var(--ink-4)', background: 'var(--bg)', color: 'var(--ink-1)', outline: 'none' }}
            >
              <option value="essencial">Essencial</option>
              <option value="estilo">Estilo de Vida</option>
              <option value="renda">Renda</option>
              <option value="ignorados">Ignorados</option>
            </select>
          )
        }
      ];
    }

    // C5: "Trocar categoria" antes de confirmar (lançar e mudar categoria).
    const podeTrocar = toolCall.name === 'lancar_transacao' || toolCall.name === 'recategorizar_transacao';
    const opcoesCat = podeTrocar ? Object.entries(categories || {})
      .filter(([id, v]) => v && v.label && id !== 'transferencia')
      .sort((a, b) => a[1].label.localeCompare(b[1].label, 'pt-BR')) : [];
    const catAtual = toolCall.name === 'lancar_transacao' ? (resolved.createCategory ? '' : resolved.cat) : resolved.newCatId;
    const escolherCat = (id) => {
      const c = categories && categories[id];
      if (!c) return;
      if (toolCall.name === 'lancar_transacao') {
        resolved.cat = id; resolved.catLabel = c.label; resolved.createCategory = null;
      } else {
        resolved.newCatId = id; resolved.newCatLabel = c.label;
      }
      setTrocarCat(false);
      setPendingConfirmation(p => (p ? { ...p } : p));
    };
    const blocoTrocar = podeTrocar && (trocarCat ? (
      <label className="cla-trocar">
        <span>Escolha a categoria</span>
        <select autoFocus value={catAtual || ''} onChange={(e) => escolherCat(e.target.value)}>
          {!catAtual && <option value="">Escolha…</option>}
          {opcoesCat.map(([id, v]) => (
            <option key={id} value={id}>{v.emoji ? v.emoji + ' ' : ''}{v.label}</option>
          ))}
        </select>
      </label>
    ) : (
      <button type="button" className="cla-trocar-btn" onClick={() => setTrocarCat(true)}
        style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
        Trocar categoria
      </button>
    ));

    return (
      <div className="cla-confirm-card">
        <div className="cla-confirm-title">{title}</div>
        <div className="cla-confirm-details">
          {details.map((d, i) => (
            <div key={i} className="cla-confirm-row">
              <span className="cla-confirm-label">{d.label}</span>
              <strong className="cla-confirm-value">{d.value}</strong>
            </div>
          ))}
        </div>
        {blocoTrocar}
        <div className="cla-confirm-actions">
          <button
            className="cla-confirm-cancel"
            onClick={() => { setTrocarCat(false); onDecide('cancel'); }}
            style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
            Cancelar
          </button>
          <button
            className="cla-confirm-ok"
            onClick={() => { setTrocarCat(false); onDecide('confirm'); }}
            style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
            Confirmar
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      <div className="cla-backdrop" onClick={closeAssistant}/>
      <aside className="cla-panel" role="dialog" aria-label="Assistente Fides">
        <header className="cla-head">
          <div className="cla-head-l">
            <div className="cla-head-mark"><Icon.Sparkles size={16}/></div>
            <div>
              <div className="cla-head-eyebrow">Conversar com</div>
              <div className="cla-head-title">Assistente Fides</div>
            </div>
          </div>
          <button className="fds-icon-btn" onClick={closeAssistant} title="Fechar" style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
            <Icon.X size={16}/>
          </button>
        </header>

        <div className="cla-context">
          <Icon.Eye size={11}/>
          Vendo: <strong>{lbl.long}</strong> · {monthTransactions.length} lançamentos
        </div>

        <div className="cla-messages" ref={listRef}>
          {messages.map((m, i) => (
            <div key={i} className={`cla-msg cla-msg-${m.role}`}>
              {m.role === 'assistant' && (
                <div className="cla-msg-avatar"><Icon.Sparkles size={12}/></div>
              )}
              <div className="cla-msg-bubble">
                {m.content.split('\n').map((line, j) => (
                  <p key={j}>{line}</p>
                ))}
                {m.role === 'assistant' && podeDesfazer(m) && (
                  <button type="button" className="cla-undo" disabled={!!desfazendo || thinking || !!pendingConfirmation}
                    onClick={() => desfazer(m)}
                    style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
                    {desfazendo === m.undoKey ? 'Desfazendo…' : 'Desfazer'}
                  </button>
                )}
              </div>
            </div>
          ))}
          {thinking && (
            <div className="cla-msg cla-msg-assistant">
              <div className="cla-msg-avatar"><Icon.Sparkles size={12}/></div>
              <div className="cla-msg-bubble cla-thinking">
                {thinkingLabel ? (
                  <span style={{ fontSize: 13, color: 'var(--ink-3)', fontStyle: 'italic' }}>{thinkingLabel}</span>
                ) : (
                  <><span/><span/><span/></>
                )}
              </div>
            </div>
          )}
          {renderConfirmationCard()}
          {error && (
            <div className="cla-msg cla-msg-error">
              <Icon.X size={12}/> {errorWithCountdown}
            </div>
          )}
        </div>

        {messages.length <= 1 && !thinking && !pendingConfirmation && (
          <div className="cla-suggestions">
            {quickPrompts.map(p => (
              <button
                key={p}
                className="cla-suggestion"
                onClick={() => send(p)}
                disabled={cooldown > 0}
                style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', opacity: cooldown > 0 ? 0.5 : 1 }}>
                {p}
              </button>
            ))}
          </div>
        )}

        <form className="cla-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={cooldown > 0 && !rateLimitMode ? `Aguarde ${cooldown}s para enviar...` : pendingConfirmation ? 'Confirme ou cancele a ação acima...' : 'Pergunte sobre suas finanças, o app, investimentos…'}
            disabled={thinking || cooldown > 0 || !!pendingConfirmation}
            style={{ fontSize: 16 }}
            autoFocus/>
          <button type="submit" disabled={sendDisabled} style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
            {thinking ? <Icon.Clock size={14}/> : <Icon.Right size={14}/>}
          </button>
        </form>

        <div className="cla-foot">
          <span>Respostas geradas por IA — podem conter erros. Confira valores antes de decidir.</span>
        </div>

        {toast && (
          <div className="cla-toast" role="status">
            {toast.text}
          </div>
        )}
      </aside>
    </>
  );
}

function FidesAssistantFAB() {
  const { openAssistant, assistantOpen } = useFides();
  // 19-03a (celular): recolhe ao rolar para baixo, volta ao rolar para cima ou
  // ao parar; some com o teclado aberto. Hooks SEMPRE antes do return null
  // (Rules of Hooks). Só age em telas ≤ 768 px (o CSS só posiciona lá).
  const [tucked, setTucked] = React.useState(false);
  const [teclado, setTeclado] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia ? window.matchMedia('(max-width: 768px)') : null;
    let lastY = window.scrollY || 0;
    let idle = null;
    const onScroll = () => {
      if (mq && !mq.matches) return;
      const y = window.scrollY || 0;
      if (y > lastY + 8 && y > 120) setTucked(true);
      else if (y < lastY - 8) setTucked(false);
      lastY = y;
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => setTucked(false), 600);
    };
    // Só campos que abrem teclado (checkbox, rádio, botão etc. não abrem).
    const SEM_TECLADO = { checkbox: 1, radio: 1, button: 1, submit: 1, reset: 1, range: 1, color: 1, file: 1, image: 1, hidden: 1 };
    const ehCampo = (el) => !!el && ((el.tagName === 'INPUT' && !SEM_TECLADO[(el.type || '').toLowerCase()]) || el.tagName === 'TEXTAREA' || el.isContentEditable);
    const onFocusIn = (e) => { if (mq && mq.matches && ehCampo(e.target)) setTeclado(true); };
    const onFocusOut = (e) => { if (ehCampo(e.target)) setTeclado(false); };
    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      if (idle) clearTimeout(idle);
    };
  }, []);
  if (assistantOpen) return null;
  return (
    <button
      className={'cla-fab' + (tucked ? ' is-tucked' : '') + (teclado ? ' is-hidden' : '')}
      onClick={openAssistant}
      title="Conversar com o Assistente Fides"
      style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
      <Icon.Sparkles size={20}/>
      <span className="cla-fab-pulse"/>
    </button>
  );
}

Object.assign(window, { FidesAssistant, FidesAssistantFAB });
