// fides-store.jsx — Shared state with Supabase live/mock dual-mode
//
// Modes:
//   'loading' → checking auth on first render
//   'mock'    → no Supabase or no user; uses static data from fides-data.jsx
//   'live'    → authenticated user; reads/writes Supabase
//
// Components always consume the same useFides() API regardless of mode.

const FidesStoreContext = React.createContext(null);

// ─── Supabase helpers ──────────────────────────────────────────

function isSupabaseReady() {
  return !!(window.fidesDb && window.fidesAuth);
}

async function getAuthUser() {
  if (!isSupabaseReady()) return null;
  try {
    const { data: { user } } = await window.fidesAuth.getUser();
    return user || null;
  } catch (_) {
    return null;
  }
}

// ─── Data normalization (Supabase → UI) ───────────────────────

const STATUS_TO_UI = { cleared: 'pago', pending: 'pendente', scheduled: 'agendado' };
const STATUS_TO_DB = { pago: 'cleared', pendente: 'pending', agendado: 'scheduled' };

// Categorias do sistema (sintéticas) — não vivem em fides-data.jsx nem no banco.
const SYSTEM_CATEGORIES = {
  transferencia: { label: 'Transferência', emoji: '🔁', tint: 'var(--ink-3)', group: 'sistema' },
};

function normalizeTx(row) {
  const dateStr = row.date || '';
  const d = dateStr.length >= 10
    ? dateStr.slice(8, 10) + '/' + dateStr.slice(5, 7)
    : '';
  return {
    _id: row.id,
    val: Number(row.value),
    d,
    date: dateStr,
    desc: row.description,
    cat: row.category,
    acct: row.card_id || row.account_id || row.account || '',
    status: STATUS_TO_UI[row.status] || row.status,
    mes: row.month,
    recur: row.recurrent ? 'mensal' : null,
    subscription: !!row.subscription,
    settled: !!row.settled,
    paidAt: row.paid_at || null,
    isTransfer: !!row.is_transfer,
    transferGroup: row.transfer_group || null,
    // Compromissos (Fatia 2): competência paga por esta transação.
    commitmentId: row.commitment_id || null,
    commitmentMonth: row.commitment_month || null,
    createdAt: row.created_at || new Date().toISOString(),
    // Excluir pelo assistente: só a data real do banco ("Lançado em" some sem ela).
    createdAtDb: row.created_at || null,
  };
}

// commitments row → UI (Fatia 2). kind: despesa | reposicao | receita.
// ─── C1 (Phase 20): limites sugeridos pela MEDIANA ─────────────────────
// Para cada categoria com gasto, olha até `maxMeses` meses fechados antes do
// mês selecionado (só a partir do 1º mês com lançamento: antes disso o usuário
// não usava o app). Mês sem gasto conta como ZERO. A mediana não se deixa puxar
// por um mês fora da curva (a média de antes transformava um gasto anual em
// limite mensal cheio).
//   piso = o que já está assumido no mês selecionado nessa categoria:
//          despesas já lançadas (parcelas do cartão incluídas) + compromissos
//          ativos da categoria que ainda não viraram lançamento no mês.
//   sugerido = max(mediana, piso), arredondado em reais.
//   mediana 0 com gasto no período e piso 0 → "esporádica": sem limite mensal,
//          vale mais como compromisso anual.
// Fixture do plano: 800/900/850 → 850; 0/0/900 → esporádica.
// Função pura: não escreve nada. `atual` = limite que já vale no mês (se houver).
function __mediana(vs) {
  const a = [...vs].sort((x, y) => x - y);
  const n = a.length;
  if (!n) return 0;
  return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
}
function sugerirLimitesMediana({ transactions = [], categories = {}, categoryLimits = {}, commitments = [], selectedMonth, prevMonth, maxMeses = 6 }) {
  const mesDe = (t) => (typeof txMonth === 'function' ? txMonth(t) : t.mes) || '';
  const desp = transactions.filter(t => !t.isTransfer && t.val < 0);
  let primeiro = null;
  desp.forEach(t => { const m = mesDe(t); if (m && (!primeiro || m < primeiro)) primeiro = m; });
  const meses = [];
  let m = selectedMonth;
  for (let i = 0; i < maxMeses; i++) {
    m = prevMonth(m);
    if (!primeiro || m < primeiro) break;
    meses.push(m);
  }
  const setMeses = new Set(meses);
  const porMesCat = {};   // { mes: { cat: soma } }
  const noMes = {};       // gasto já lançado no mês selecionado, por categoria
  desp.forEach(t => {
    const tm = mesDe(t);
    const v = Math.abs(t.val);
    if (tm === selectedMonth) noMes[t.cat] = (noMes[t.cat] || 0) + v;
    if (!setMeses.has(tm)) return;
    porMesCat[tm] = porMesCat[tm] || {};
    porMesCat[tm][t.cat] = (porMesCat[tm][t.cat] || 0) + v;
  });
  // Compromissos ativos no mês ainda sem lançamento ligado.
  const lancadoDoCompromisso = new Set();
  desp.forEach(t => {
    if (t.commitmentId && (t.commitmentMonth || mesDe(t)) === selectedMonth) lancadoDoCompromisso.add(t.commitmentId);
  });
  const cmpNoMes = {};
  (commitments || []).forEach(c => {
    if (c.kind !== 'despesa' || c.paused || !c.category || !c.startMonth) return;
    if (c.startMonth > selectedMonth || (c.endMonth && c.endMonth < selectedMonth)) return;
    if (lancadoDoCompromisso.has(c.id)) return;
    cmpNoMes[c.category] = (cmpNoMes[c.category] || 0) + (Number(c.amount) || 0);
  });

  const out = [];
  const chaves = new Set([...Object.keys(categories), ...Object.keys(noMes), ...Object.keys(cmpNoMes)]);
  chaves.forEach(cat_key => {
    if (!categories[cat_key]) return;
    const valores = meses.map(mm => (porMesCat[mm] || {})[cat_key] || 0);
    const total = valores.reduce((a, b) => a + b, 0);
    const piso = Math.round(((noMes[cat_key] || 0) + (cmpNoMes[cat_key] || 0)) * 100) / 100;
    if (!(total > 0) && !(piso > 0)) return;
    const mediana = __mediana(valores);
    const media = valores.length ? total / valores.length : 0;
    const lim = categoryLimits[cat_key];
    const atual = lim
      ? (lim.byMonth && lim.byMonth[selectedMonth] != null ? Number(lim.byMonth[selectedMonth])
        : (lim.default != null ? Number(lim.default) : null))
      : null;
    const esporadica = !(mediana > 0) && total > 0 && !(piso > 0);
    const c = categories[cat_key] || {};
    out.push({
      cat_key, label: c.label || cat_key, emoji: c.emoji || '🏷️',
      mediana: Math.round(mediana), media: Math.round(media), meses: valores.length,
      total: Math.round(total), piso: Math.round(piso),
      monthly_limit: esporadica ? null : Math.round(Math.max(mediana, piso)),
      esporadica, atual: atual != null && atual > 0 ? atual : null,
      source: 'mediana',
    });
  });
  return out.sort((a, b) => (a.esporadica - b.esporadica) || ((b.monthly_limit || 0) - (a.monthly_limit || 0)));
}

// C1c (Phase 20): avisos de limite do MÊS CORRENTE para o sininho.
// Mesma regra de leitura de categoryUsage (byMonth → default → sem limite) e
// mesma soma de despesas (val < 0, sem transferência, pelo txMonth), mas sempre
// sobre o mês de hoje, não sobre o mês escolhido na tela.
// nivel: 'estourou' (≥ 100%), 'quase' (≥ 80%) ou 'ritmo' (abaixo de 80%, mas o
// gasto do dia a dia, se continuar, passa do limite). O ritmo só vale a partir
// do dia 7. 18/12 (P6): só o gasto do dia a dia é multiplicado; contam UMA vez:
//  - conta fixa (ligada a compromisso);
//  - compra com data fora de "dia 1 até hoje" (mês anterior na fatura, agendada);
//  - compra fora do padrão: ≥ 20% do limite, ≥ R$ 100 e ≥ 2× a compra normal da
//    categoria (mediana das compras nos 3 meses anteriores; sem histórico, valem
//    só os dois primeiros critérios);
//  - parcela: mesma descrição e valor, exatamente 1 vez no mês anterior e 1 neste.
// E o aviso de ritmo exige 4+ dias com gasto do dia a dia na categoria.
// Regra geral: nada depende do nome da categoria, só do histórico de cada pessoa.
const LIMITE_RITMO_DIA_MIN = 7;
const LIMITE_RITMO_DIAS_GASTO = 4;
function __lim_mesAnt(ym, n) {
  let [y, m] = ym.split('-').map(Number);
  m -= n; while (m <= 0) { m += 12; y -= 1; }
  return `${y}-${String(m).padStart(2, '0')}`;
}
function __lim_norm(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\d+\s*\/\s*\d+/g, ' ').replace(/[0-9*#\\-]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function alertasLimites({ transactions = [], categories = {}, categoryLimits = {}, hojeISO }) {
  if (!hojeISO) return [];
  const mes = hojeISO.slice(0, 7);
  const [y, m, d] = hojeISO.split('-').map(Number);
  const diasMes = new Date(y, m, 0).getDate();
  const mesDe = (t) => (typeof txMonth === 'function' ? txMonth(t) : t.mes) || '';
  const ant1 = __lim_mesAnt(mes, 1);
  const ants = new Set([ant1, __lim_mesAnt(mes, 2), __lim_mesAnt(mes, 3)]);
  const ini = mes + '-01';
  const abs = (t) => Math.abs(Number(t.val));
  const fixo = {}, variavel = {};
  const doMes = {};        // cat → despesas variáveis do mês (para o ritmo)
  const comprasAnt = {};   // cat → valores das compras dos 3 meses anteriores
  const assin = (t) => __lim_norm(t.desc) + '|' + abs(t).toFixed(2);
  const contaAnt1 = {}, contaMes = {};
  transactions.forEach(t => {
    if (!(t.val < 0) || t.isTransfer) return;
    const mm = mesDe(t);
    if (mm === mes) {
      const alvo = t.commitmentId ? fixo : variavel;
      alvo[t.cat] = (alvo[t.cat] || 0) + abs(t);
      if (!t.commitmentId) {
        (doMes[t.cat] = doMes[t.cat] || []).push(t);
        const k = t.cat + '|' + assin(t);
        contaMes[k] = (contaMes[k] || 0) + 1;
      }
    } else if (ants.has(mm) && !t.commitmentId) {
      (comprasAnt[t.cat] = comprasAnt[t.cat] || []).push(abs(t));
      if (mm === ant1) { const k = t.cat + '|' + assin(t); contaAnt1[k] = (contaAnt1[k] || 0) + 1; }
    }
  });
  const ordem = { estourou: 0, quase: 1, ritmo: 2 };
  const out = [];
  Object.entries(categories).forEach(([key, c]) => {
    const lim = categoryLimits[key];
    const limit = lim
      ? (lim.byMonth && lim.byMonth[mes] != null ? lim.byMonth[mes] : (lim.default != null ? lim.default : null))
      : null;
    if (!limit || limit <= 0) return;
    const spent = (fixo[key] || 0) + (variavel[key] || 0);
    const pct = Math.round((spent / limit) * 100);
    // Separa o variável em "uma vez só" e "dia a dia".
    const vals = (comprasAnt[key] || []).slice().sort((a, b) => a - b);
    const n = vals.length;
    const compraNormal = n ? (n % 2 ? vals[(n - 1) / 2] : (vals[n / 2 - 1] + vals[n / 2]) / 2) : null;
    let umaVez = 0, diaADia = 0;
    const dias = new Set();
    (doMes[key] || []).forEach(t => {
      const v = abs(t);
      const data = String(t.date || '').slice(0, 10);
      const foraDoPeriodo = !data || data < ini || data > hojeISO;
      const foraDoPadrao = v >= 0.2 * limit && v >= 100 && (compraNormal == null || v >= 2 * compraNormal);
      const k = key + '|' + assin(t);
      const parcela = contaAnt1[k] === 1 && contaMes[k] === 1;
      if (foraDoPeriodo || foraDoPadrao || parcela) { umaVez += v; return; }
      diaADia += v; dias.add(data);
    });
    const projetado = Math.round((fixo[key] || 0) + umaVez + (diaADia / d) * diasMes);
    let nivel = null;
    if (pct >= 100) nivel = 'estourou';
    else if (pct >= 80) nivel = 'quase';
    else if (d >= LIMITE_RITMO_DIA_MIN && d < diasMes && dias.size >= LIMITE_RITMO_DIAS_GASTO && projetado > limit) nivel = 'ritmo';
    if (!nivel) return;
    out.push({ key, label: c.label || key, emoji: c.emoji, tint: c.tint, spent, limit, pct, projetado, nivel, mes });
  });
  return out.sort((a, b) => ordem[a.nivel] - ordem[b.nivel] || b.pct - a.pct);
}

function normalizeCommitment(row) {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title || '',
    amount: Number(row.amount) || 0,
    category: row.category || null,
    accountId: row.account_id || null,
    toAccountId: row.to_account_id || null,
    dueDay: Number(row.due_day) || 1,
    startMonth: row.start_month,
    endMonth: row.end_month || null,
    remindDays: row.remind_days == null ? 7 : Number(row.remind_days),
    paused: !!row.paused,
    // F2 (18-04a): renda prevista. Receita sem classe = 'base' (ver SQL).
    isEstimate: !!row.is_estimate,
    incomeClass: row.kind === 'receita' ? (row.income_class || 'base') : null,
    reserveUntilDay: row.reserve_until_day == null ? null : Number(row.reserve_until_day),
    previousId: row.previous_id || null,
    createdAt: row.created_at || '',
  };
}

// ─── Compromissos: helpers puros (datas em YYYY-MM-DD, fuso do aparelho) ──
// Fatia 1 do plano analises/compromissos-lembretes: junta, de QUALQUER mês,
// as despesas pendentes/agendadas (fora do cartão) e as faturas em aberto,
// com o prazo em dias até o vencimento. Compras e parcelas de cartão nunca
// entram sozinhas: já estão na fatura. Receitas não entram.
const COMPROMISSOS_HORIZONTE = 30;   // dias à frente (decisão 7 do casal)
const COMPROMISSOS_LEMBRAR   = 7;    // contas e faturas avisam 7 dias antes (D5, 06/12)
function isoDeData(dt) {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}
function hojeLocalISO() { return isoDeData(new Date()); }
function diasEntreISO(de, ate) {
  const [y1, m1, d1] = de.split('-').map(Number);
  const [y2, m2, d2] = ate.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}
function somarDiasISO(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDeData(new Date(y, m - 1, d + n));
}
// 'YYYY-MM' + n meses
function somarMeses(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function mesesEntre(de, ate) {
  const [y1, m1] = de.split('-').map(Number);
  const [y2, m2] = ate.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1);
}
// vencimento da competência: dia limitado ao último dia do mês (igual ao SQL)
function vencimentoDoMes(ym, dia) {
  const [y, m] = ym.split('-').map(Number);
  const ultimo = new Date(y, m, 0).getDate();
  return `${ym}-${String(Math.min(dia, ultimo)).padStart(2, '0')}`;
}
// Soma do que já foi pago/reposto por (compromisso, competência).
function pagosPorCompetencia(transactions) {
  const map = {};
  (transactions || []).forEach(t => {
    if (!t.commitmentId || !t.commitmentMonth) return;
    const k = t.commitmentId + '|' + t.commitmentMonth;
    const e = map[k] || (map[k] = { n: 0, soma: 0, txs: [] });
    e.n += 1; e.soma += Math.abs(Number(t.val) || 0); e.txs.push(t);
  });
  return map;
}
function competenciaFeita(c, pago) {
  if (!pago) return false;
  return c.kind === 'reposicao' ? pago.soma >= c.amount - 0.005 : pago.n > 0;
}
// Início da cadeia "Editar a partir de agora" (previous_id) e fim declarado.
function inicioDaCadeia(c, porId) {
  let cur = c, guard = 0;
  while (cur.previousId && porId[cur.previousId] && guard++ < 50) cur = porId[cur.previousId];
  return cur.startMonth;
}
// Resumo de uma série (para a lista "Seus compromissos").
function resumoSerie(c, { commitments, pagos, hojeISO }) {
  const porId = {}; (commitments || []).forEach(x => { porId[x.id] = x; });
  const cadeia = [c]; let cur = c, guard = 0;
  while (cur.previousId && porId[cur.previousId] && guard++ < 50) { cur = porId[cur.previousId]; cadeia.push(cur); }
  const inicio = cur.startMonth;
  const nParcelas = c.endMonth ? mesesEntre(inicio, c.endMonth) + 1 : null;
  let feitas = 0, somaPaga = 0, totalPrevisto = 0;
  cadeia.forEach(s => {
    const fim = s.endMonth || hojeISO.slice(0, 7);
    for (let m = s.startMonth, i = 0; m <= fim && i < 600; m = somarMeses(m, 1), i++) {
      const p = pagos[s.id + '|' + m];
      if (p) somaPaga += p.soma;
      if (competenciaFeita(s, p)) feitas += 1;
      if (s.endMonth) totalPrevisto += s.amount;
    }
  });
  // próxima ocorrência em aberto (a partir do início, sem limite de horizonte)
  let proxima = null;
  for (let m = c.startMonth, i = 0; i < 600; m = somarMeses(m, 1), i++) {
    if (c.endMonth && m > c.endMonth) break;
    if (!competenciaFeita(c, pagos[c.id + '|' + m])) { proxima = m; break; }
  }
  const temPagamento = cadeia.some(s => Object.keys(pagos).some(k => k.startsWith(s.id + '|')));
  return { inicio, nParcelas, feitas, somaPaga, totalPrevisto, proxima,
           proximaVenc: proxima ? vencimentoDoMes(proxima, c.dueDay) : null,
           concluida: !proxima, temPagamento };
}

function vencimentoDaTx(t) {
  if (t.date && /^\d{4}-\d{2}-\d{2}/.test(t.date)) return t.date.slice(0, 10);
  // Mock: sem date; usa o ano/mês de t.mes e o DD/MM de t.d.
  if (t.mes && /^\d{4}-\d{2}$/.test(t.mes) && /^\d{2}\/\d{2}$/.test(t.d || '')) {
    return `${t.mes.slice(0, 4)}-${t.d.slice(3, 5)}-${t.d.slice(0, 2)}`;
  }
  return null;
}
function grupoDoPrazo(dias) {
  if (dias < 0) return 'atrasado';
  if (dias === 0) return 'hoje';
  if (dias <= 7) return 'semana';
  return 'adiante';
}
function computeCompromissos({ transactions, cardList, faturasDoCartao, hojeISO, horizonte = COMPROMISSOS_HORIZONTE, lembrar = COMPROMISSOS_LEMBRAR, commitments = [] }) {
  const itens = [];
  const cardIds = new Set((cardList || []).map(c => c.id));
  (transactions || []).forEach(t => {
    if (t.isTransfer || !(t.val < 0)) return;
    if (t.commitmentId) return;  // já é pagamento de um compromisso (r3)
    if (t.status !== 'pendente' && t.status !== 'agendado') return;
    if (cardIds.has(t.acct)) return;
    const venc = vencimentoDaTx(t);
    if (!venc) return;
    const dias = diasEntreISO(hojeISO, venc);
    if (dias > horizonte) return;
    itens.push({
      key: 'tx:' + t._id, kind: 'tx', txId: t._id, tx: t,
      titulo: t.desc || 'Conta', cat: t.cat, acct: t.acct, recorrente: !!t.recur,
      valor: Math.abs(t.val), vencISO: venc, dias, grupo: grupoDoPrazo(dias), lembrar,
    });
  });
  (cardList || []).forEach(card => {
    let faturas = [];
    try { faturas = faturasDoCartao(card.id) || []; } catch (_) { faturas = []; }
    faturas.forEach(f => {
      // 24-FIX1812b: com "valor no app do banco", vale ele (crédito = nada a pagar).
      const valorF = f.valorAPagar != null ? f.valorAPagar : f.total;
      if (f.recibo || !(valorF > 0) || !f.dtVencimento) return;
      const venc = isoDeData(f.dtVencimento);
      const dias = diasEntreISO(hojeISO, venc);
      if (dias > horizonte) return;
      itens.push({
        key: `fatura:${card.id}|${f.mesFatura}`, kind: 'fatura', cardId: card.id, mesFatura: f.mesFatura,
        titulo: `Fatura ${card.name || 'do cartão'}`, nCompras: (f.txs || []).length,
        fechISO: f.dtFechamento ? isoDeData(f.dtFechamento) : null, status: f.status,
        valor: valorF, vencISO: venc, dias, grupo: grupoDoPrazo(dias), lembrar,
      });
    });
  });
  // Fatia 2: ocorrências virtuais dos compromissos (contas fixas e reposições).
  const ateISO = somarDiasISO(hojeISO, horizonte);
  const mesAte = ateISO.slice(0, 7);
  const pagos = pagosPorCompetencia(transactions);
  const porId = {}; (commitments || []).forEach(c => { porId[c.id] = c; });
  (commitments || []).forEach(c => {
    if (c.paused || (c.kind !== 'despesa' && c.kind !== 'reposicao') || !c.startMonth) return;
    const fim = c.endMonth && c.endMonth < mesAte ? c.endMonth : mesAte;
    const inicioCadeia = inicioDaCadeia(c, porId);
    const nParcelas = c.endMonth ? mesesEntre(inicioCadeia, c.endMonth) + 1 : null;
    for (let m = c.startMonth, i = 0; m <= fim && i < 600; m = somarMeses(m, 1), i++) {
      const venc = vencimentoDoMes(m, c.dueDay);
      const dias = diasEntreISO(hojeISO, venc);
      if (dias > horizonte) continue;
      const pago = pagos[c.id + '|' + m];
      if (competenciaFeita(c, pago)) continue;
      const soma = pago ? pago.soma : 0;
      const repor = c.kind === 'reposicao';
      itens.push({
        key: `cmt:${c.id}|${m}`, kind: repor ? 'reposicao' : 'conta',
        commitment: c, commitmentId: c.id, month: m,
        titulo: c.title, cat: repor ? 'transferencia' : (c.category || 'outros'),
        acct: c.accountId, toAcct: c.toAccountId,
        valor: repor ? Math.max(0, c.amount - soma) : c.amount, valorCheio: c.amount,
        soma, parcial: repor && soma > 0,
        parcela: nParcelas ? mesesEntre(inicioCadeia, m) + 1 : null, nParcelas,
        vencISO: venc, dias, grupo: grupoDoPrazo(dias), lembrar: c.remindDays,
      });
    }
  });

  // F2 (18-04a): receitas previstas ainda não recebidas ("A receber").
  // Ficam FORA de itens/avisos/totais: não acendem o sininho nem entram no
  // que sai das contas.
  const aReceber = [];
  (commitments || []).forEach(c => {
    if (c.paused || c.kind !== 'receita' || !c.startMonth) return;
    const fim = c.endMonth && c.endMonth < mesAte ? c.endMonth : mesAte;
    const inicioCadeia = inicioDaCadeia(c, porId);
    const nParcelas = c.endMonth ? mesesEntre(inicioCadeia, c.endMonth) + 1 : null;
    for (let m = c.startMonth, i = 0; m <= fim && i < 600; m = somarMeses(m, 1), i++) {
      const venc = vencimentoDoMes(m, c.dueDay);
      const dias = diasEntreISO(hojeISO, venc);
      if (dias > horizonte || dias < -60) continue;   // mais de 60 dias sem cair: não é mais "a receber"
      if (m > hojeISO.slice(0, 7)) continue;          // mês que vem ainda não é "a receber" (o SQL recusa ADIANTADO)
      if (competenciaFeita(c, pagos[c.id + '|' + m])) continue;
      aReceber.push({
        key: `rec:${c.id}|${m}`, kind: 'receber',
        commitment: c, commitmentId: c.id, month: m,
        titulo: c.title, cat: c.category || 'salario', acct: c.accountId,
        valor: c.amount, valorCheio: c.amount, soma: 0, parcial: false,
        estimado: !!c.isEstimate, classe: c.incomeClass || 'base',
        parcela: nParcelas ? mesesEntre(inicioCadeia, m) + 1 : null, nParcelas,
        vencISO: venc, dias, grupo: grupoDoPrazo(dias), lembrar: 0,
      });
    }
  });
  aReceber.sort((a, b) => a.vencISO.localeCompare(b.vencISO) || b.valor - a.valor);

  itens.sort((a, b) => a.vencISO.localeCompare(b.vencISO) || b.valor - a.valor);
  const avisos = itens.filter(i => i.dias <= i.lembrar);
  const soma = (arr) => arr.reduce((s, i) => s + i.valor, 0);
  return {
    hojeISO, ateISO,
    itens, avisos, nAvisos: avisos.length, pagos,
    totalSai: soma(itens.filter(i => i.kind !== 'reposicao')),
    totalCofre: soma(itens.filter(i => i.kind === 'reposicao')),
    nAtrasados: itens.filter(i => i.grupo === 'atrasado').length,
    totalAtrasado: soma(itens.filter(i => i.grupo === 'atrasado')),
    totalSemana: soma(itens.filter(i => i.dias >= 0 && i.dias <= 7)),
    total: soma(itens),
    aReceber, totalReceber: soma(aReceber),
  };
}

// F2-b (18-04b): ocorrências previstas para a PROJEÇÃO (sem o teto de 30
// dias do computeCompromissos). Função pura; o resumoMes soma o que vier aqui.
//  - pula pausados, competências feitas e meses fora da série;
//  - começa 2 meses antes do atual (conta atrasada ainda sai do saldo);
//  - receita atrasada > 5 dias sai da soma (aviso "ainda não caiu");
//  - "Ligar?": lançamento à mão sem vínculo, mesma conta, ±5 dias, ±15% do
//    valor, mesmo sinal → a ocorrência fica `fora` da soma (não conta duas
//    vezes) e vira sugestão. Nunca liga sozinho.
const PREV_TOL_DIAS = 5, PREV_TOL_VALOR = 0.15, PREV_RECEITA_ATRASO = 5;
function ocorrenciasPrevistas({ commitments, transactions, hojeISO, ateMes }) {
  const mesAtual = hojeISO.slice(0, 7);
  const desde = somarMeses(mesAtual, -2);
  const pagos = pagosPorCompetencia(transactions);
  const previstos = [], sugestoes = [], atrasadas = [];
  const usadas = new Set();
  const livres = (transactions || []).filter(t => t && !t.commitmentId && !t.isTransfer && !t._isVirtual && vencimentoDaTx(t));
  (commitments || []).forEach(c => {
    if (!c || c.paused || !c.startMonth) return;
    if (c.kind !== 'receita' && c.kind !== 'despesa' && c.kind !== 'reposicao') return;
    const ini = c.startMonth > desde ? c.startMonth : desde;
    const fim = c.endMonth && c.endMonth < ateMes ? c.endMonth : ateMes;
    for (let m = ini, i = 0; m <= fim && i < 600; m = somarMeses(m, 1), i++) {
      const pago = pagos[c.id + '|' + m];
      if (competenciaFeita(c, pago)) continue;
      const vencISO = vencimentoDoMes(m, c.dueDay || 1);
      const dias = diasEntreISO(hojeISO, vencISO);
      const repor = c.kind === 'reposicao';
      const valor = repor ? Math.max(0, c.amount - (pago ? pago.soma : 0)) : Number(c.amount) || 0;
      if (!(valor > 0)) continue;
      const item = { key: `prev:${c.id}|${m}`, mes: m, vencISO, dias, valor, tipo: c.kind,
                     estimado: !!c.isEstimate, commitmentId: c.id, titulo: c.title, acct: c.accountId, fora: false };
      if (!repor) {
        const receita = c.kind === 'receita';
        const tx = livres.find(t => !usadas.has(t._id) && t.acct === c.accountId
          && (receita ? Number(t.val) > 0 : Number(t.val) < 0)
          && Math.abs(diasEntreISO(vencISO, vencimentoDaTx(t))) <= PREV_TOL_DIAS
          && Math.abs(Math.abs(Number(t.val)) - valor) <= valor * PREV_TOL_VALOR + 0.005);
        if (tx) {
          usadas.add(tx._id);
          item.fora = true;
          sugestoes.push({ key: `ligar:${c.id}|${m}`, commitmentId: c.id, month: m, titulo: c.title,
                           tipo: c.kind, valor, vencISO, tx });
        }
      }
      // receita atrasada > 5 dias e sem lançamento parecido: sai da soma
      if (c.kind === 'receita' && !item.fora && dias < -PREV_RECEITA_ATRASO) {
        if (dias >= -60) atrasadas.push(item);
        continue;
      }
      previstos.push(item);
    }
  });
  previstos.sort((a, b) => a.vencISO.localeCompare(b.vencISO));
  return { previstos, sugestoes, atrasadas };
}
// C4 (Phase 24): quanto dá por dia até o próximo salário.
// Usa o CAIXA, não o salário futuro: dinheiro livre de hoje (sem cofres)
// menos tudo o que vence ANTES do salário (contas em aberto, atrasadas,
// faturas, contas fixas e reposição de cofre), dividido pelos dias que faltam
// (de hoje até a véspera do salário). Salário = próxima renda BASE de
// Minha renda ainda não recebida, a partir de amanhã. Sem renda: null.
// Extras a receber antes do salário NÃO entram (conservador).
function porDiaAteSalario({ commitments = [], transactions = [], cardList = [], faturasDoCartao, hojeISO,
                            saldoLivre = 0, foraDoLivre = [] }) {
  if (!hojeISO) return null;
  const base = {};
  (commitments || []).forEach(c => { if (c && c.kind === 'receita' && (c.incomeClass || 'base') === 'base') base[c.id] = c; });
  if (!Object.keys(base).length) return null;
  const { previstos } = ocorrenciasPrevistas({ commitments, transactions, hojeISO, ateMes: somarMeses(hojeISO.slice(0, 7), 2) });
  const sal = previstos.find(p => p.tipo === 'receita' && base[p.commitmentId] && !p.fora && p.dias >= 1);
  if (!sal) return null;
  const dias = sal.dias;
  const cmp = computeCompromissos({ transactions, cardList, faturasDoCartao: faturasDoCartao || (() => []),
                                    hojeISO, horizonte: dias - 1, commitments });
  const fora = new Set(foraDoLivre || []);
  const contas = cmp.itens.filter(i => i.vencISO < sal.vencISO && !(i.kind === 'tx' && fora.has(i.acct)));
  const totalContas = contas.reduce((s, i) => s + i.valor, 0);
  const caixa = (Number(saldoLivre) || 0) - totalContas;
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    salarioISO: sal.vencISO, titulo: sal.titulo, dias,
    livreHoje: r2(Number(saldoLivre) || 0), contas: r2(totalContas), nContas: contas.length,
    caixa: r2(caixa),
    porDia: caixa > 0 ? Math.floor(caixa / dias) : 0,
  };
}
// F2-c (18-04c, D14): renda BASE do mês para o % 50/30/20. Soma as receitas
// base (Minha renda) que valem no mês: recebida → o valor que caiu; ainda
// não → o previsto. Extras ficam fora. null = nenhuma renda base no mês
// (a tela volta a usar as receitas lançadas).
function rendaBaseMes({ commitments, transactions, mes }) {
  const pagos = pagosPorCompetencia(transactions);
  let soma = 0, achou = false;
  (commitments || []).forEach(c => {
    if (!c || c.kind !== 'receita' || (c.incomeClass || 'base') !== 'base' || !c.startMonth) return;
    if (c.startMonth > mes || (c.endMonth && c.endMonth < mes)) return;
    const p = pagos[c.id + '|' + mes];
    if (p && p.n > 0) { soma += p.soma; achou = true; return; }
    if (c.paused) return;
    soma += Number(c.amount) || 0; achou = true;
  });
  return achou && soma > 0 ? Math.round(soma * 100) / 100 : null;
}
// Receitas base com "paga as contas do mês seguinte até o dia N".
function rendasComSeparacao(commitments) {
  return (commitments || [])
    .filter(c => c && c.kind === 'receita' && !c.paused && (c.incomeClass || 'base') === 'base' && Number(c.reserveUntilDay) > 0)
    .map(c => ({ commitmentId: c.id, ateDia: Number(c.reserveUntilDay) }));
}

// Valor manual de essenciais guardado só neste aparelho (PR #10). Usado no
// modo mock e enquanto a coluna profiles.essenciais_mes não existir.
const ESS_LOCAL_KEY = 'fides:essenciais-mes';
function essLocalLer() {
  try { const v = parseFloat(localStorage.getItem(ESS_LOCAL_KEY)); return v > 0 ? v : null; } catch (_) { return null; }
}
function essLocalGravar(v) {
  try { if (Number(v) > 0) localStorage.setItem(ESS_LOCAL_KEY, String(v)); else localStorage.removeItem(ESS_LOCAL_KEY); } catch (_) {}
}

function normalizeAccount(row) {
  return {
    id: row.id,
    name: row.name,
    type: row.type || 'corrente',
    tag: row.tag || '',
    balance: Number(row.balance),
    color: row.color || '#00C37B',
    bank: row.bank || row.name || '',
    // Finalidade (livre | reserva | investimento). Coluna nova: enquanto não
    // existir no banco, toda conta é 'livre' (comportamento de antes).
    purpose: row.purpose || 'livre',
    parentId: row.parent_account_id || null,
  };
}

// ─── Tipo × finalidade da conta ───────────────────────────────
// `type` é só o produto do banco (rótulo: corrente/digital/poupança).
// Quem decide se o saldo é dinheiro livre é `purpose`: uma conta do tipo
// poupança pode ser usada no dia a dia, e um cofre pode estar numa conta
// digital. Regra única — telas e assistente não devem refazer esta conta.
const ACCOUNT_TYPES = {
  corrente: { label: 'Conta corrente', one: 'corrente', many: 'correntes' },
  digital:  { label: 'Conta digital',  one: 'digital',  many: 'digitais'  },
  'poupança': { label: 'Conta poupança', one: 'poupança', many: 'poupanças' },
};
function acctTypeKey(a) {
  const t = String((a && a.type) || 'corrente').toLowerCase();
  if (t === 'poupanca' || t === 'savings') return 'poupança';
  if (t === 'checking') return 'corrente';
  return ACCOUNT_TYPES[t] ? t : 'corrente';
}
function acctTypeLabel(a) { return ACCOUNT_TYPES[acctTypeKey(a)].label; }
// "5 correntes · 1 poupança"
function acctTypeSummary(accounts) {
  const counts = {};
  (accounts || []).forEach(a => { const k = acctTypeKey(a); counts[k] = (counts[k] || 0) + 1; });
  const parts = Object.keys(ACCOUNT_TYPES)
    .filter(k => counts[k])
    .map(k => counts[k] + ' ' + (counts[k] === 1 ? ACCOUNT_TYPES[k].one : ACCOUNT_TYPES[k].many));
  return parts.length ? parts.join(' · ') : 'nenhuma conta';
}
function acctPurpose(a) {
  const p = a && a.purpose;
  return p === 'reserva' || p === 'investimento' ? p : 'livre';
}
function isReserva(a) { return acctPurpose(a) === 'reserva'; }
function isLivre(a)   { return acctPurpose(a) === 'livre'; }
// Saldos por finalidade. total = livre + reserva + investido (patrimônio em contas).
// Ordem para seletores (nova transação, transferência, pagar fatura, import):
// contas livres primeiro, reserva/investimento no fim — o padrão `[0]` nunca
// cai num cofre. Estável: mantém a ordem original dentro de cada grupo.
function sortLivresPrimeiro(accounts) {
  const list = accounts || [];
  return list.filter(isLivre).concat(list.filter(a => !isLivre(a)));
}
function computeBalances(accounts) {
  const out = { saldoLivre: 0, saldoReserva: 0, saldoInvestido: 0, saldoTotal: 0 };
  (accounts || []).forEach(a => {
    const v = Number(a && a.balance) || 0;
    const p = acctPurpose(a);
    if (p === 'reserva') out.saldoReserva += v;
    else if (p === 'investimento') out.saldoInvestido += v;
    else out.saldoLivre += v;
    out.saldoTotal += v;
  });
  return out;
}

// Meta ligada a cofres: atual = Σ saldo das contas ligadas que ainda existem.
function computeGoalsEff(goals, links, accounts) {
  if (!links || !links.length) return goals;
  const byId = {};
  for (const a of accounts || []) byId[a.id] = a;
  const porMeta = {};
  for (const l of links) {
    if (!byId[l.account_id]) continue;
    (porMeta[l.goal_id] = porMeta[l.goal_id] || []).push(l.account_id);
  }
  return (goals || []).map(g => {
    const ids = porMeta[g.id];
    if (!ids || !ids.length) return g;
    const atual = Math.round(ids.reduce((t, id) => t + (Number(byId[id].balance) || 0), 0) * 100) / 100;
    return { ...g, atual, atualManual: g.atual, vinculada: true, contasVinculadas: ids };
  });
}

function normalizeCard(row) {
  return {
    id: row.id,
    name: row.name,
    tag: row.tag || '',
    limit: Number(row.card_limit),
    used: Number(row.used),
    diaVencimento: row.due_day,
    diaFechamento: row.closing_day,
    due: String(row.due_day),
    color: row.color || '#1A1A2E',
    bank: row.bank || '',
    expected_invoice: row.expected_invoice || {},
  };
}

function normalizeGoal(row) {
  const d = new Date(row.created_at || Date.now());
  return {
    id: row.id,
    nome: row.name,
    descricao: row.description || '',
    prazo: row.target_date || null,
    emoji: row.emoji || '🎯',
    tint: row.tint || '#00C37B',
    alvo: Number(row.target),
    atual: Number(row.current),
    contribuicao: Number(row.monthly_contrib),
    criadaEm: String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(),
    cover: row.image_url || null,
    completed: !!row.completed,
    completedAt: row.completed_at || null,
  };
}

// user_categories row → UI category shape. A chave do objeto é row.cat_key.
function normalizeCategory(row) {
  return {
    label: row.label,
    group: row.grp,
    tint:  row.tint,
    emoji: row.emoji,
    custom: row.custom !== false,
  };
}

// C1b: linhas de user_categories com custom=false são só o GRUPO escolhido
// pelo usuário para uma categoria padrão (antes mudar o grupo de uma padrão
// não persistia). Nome, cor e emoji continuam os do código.
function mesclarCategorias(rows) {
  const out = { ...CATEGORIES, ...SYSTEM_CATEGORIES };
  (rows || []).forEach(r => {
    if (r.custom === false) {
      if (CATEGORIES[r.cat_key] && r.grp) out[r.cat_key] = { ...CATEGORIES[r.cat_key], group: r.grp };
      return;
    }
    out[r.cat_key] = normalizeCategory(r);
  });
  return out;
}

// ─── Goal cover Storage helpers (Supabase Storage — bucket goal-covers) ──

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;

function extFromMime(mime) {
  return { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[mime] || null;
}

// Sobe a capa própria do usuário para o bucket goal-covers. Path é sempre
// <user_id>/<uuid>.<ext> — nunca o nome do arquivo do usuário (anti-traversal/colisão).
// Busca TODOS os lançamentos do usuário, em partes. O Supabase devolve no
// máximo 1.000 linhas por pedido; sem isso, quem passasse de 1.000 lançamentos
// perderia os mais antigos na busca, nos relatórios e nos limites (o saldo das
// contas vem pronto do banco e não era afetado). Ordem estável (data e id) para
// nenhuma linha repetir ou sumir entre uma parte e outra. Para quando uma parte
// vem vazia, então funciona mesmo se o limite do servidor for menor que 1.000.
async function buscarTodasTransacoes(uid) {
  const PARTE = 1000, MAX_PARTES = 100;
  const todas = [];
  for (let i = 0; i < MAX_PARTES; i++) {
    const de = todas.length;
    const { data, error } = await window.fidesDb.from('transactions').select('*')
      .eq('user_id', uid)
      .order('date', { ascending: false })
      .order('id', { ascending: true })
      .range(de, de + PARTE - 1);
    if (error) return { data: todas.length ? todas : null, error };
    if (!data || data.length === 0) break;
    todas.push(...data);
  }
  return { data: todas, error: null };
}

// Fuso IANA deste aparelho (ex.: "America/Manaus"), ou '' se o navegador não informa.
function fusoDoAparelho() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) { return ''; }
}

async function uploadGoalCover(userId, file) {
  if (!ALLOWED_MIME.includes(file.type)) throw new Error('Formato não suportado (use JPG, PNG ou WEBP).');
  if (file.size > MAX_BYTES) throw new Error('Arquivo maior que 5MB.');
  const ext = extFromMime(file.type);
  if (!ext) throw new Error('Formato não suportado.');
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await window.fidesDb.storage.from('goal-covers').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  const { data } = window.fidesDb.storage.from('goal-covers').getPublicUrl(path);
  return { url: data.publicUrl, path };
}

// Remove uma capa do bucket goal-covers. Não-throwing — falha é logada, não interrompe o fluxo.
async function deleteGoalCover(path) {
  if (!path) return;
  const { error } = await window.fidesDb.storage.from('goal-covers').remove([path]);
  if (error) console.error('[Fides] deleteGoalCover:', error.message);
}

// ─── FidesProvider ─────────────────────────────────────────────

function FidesProvider({ children }) {
  const [mode, setMode] = React.useState('loading');
  const [userId, setUserId] = React.useState(null);
  const [userName,  setUserName]  = React.useState('');
  const [userEmail, setUserEmail] = React.useState('');
  // GATE-01: tier real do usuário — default 'free' é o fail-closed do cliente (D-02)
  const [userPlan,  setUserPlan]  = React.useState('free');
  // Refs para sincronia sem race condition entre auth events e render
  const loadedUidRef = React.useRef(null);
  const modeRef = React.useRef(mode);
  React.useEffect(() => { modeRef.current = mode; }, [mode]);
  // LOTE-NAME: primeiro nome para saudacoes
  const firstName = React.useMemo(function () {
    if (!userName) return '';
    return String(userName).trim().split(/\s+/)[0] || '';
  }, [userName]);

  // Data state — starts with mock data; replaced on live login
  const [transactions, setTransactions] = React.useState(() =>
    TRANSACTIONS.slice().map((t, i) => ({ ...t, _id: t._id ?? `tx-${i}` }))
  );
  const [accounts, setAccounts] = React.useState(() => ACCOUNTS.slice());
  const [cards,    setCards]    = React.useState(() => CARDS.slice());
  const [goals,    setGoals]    = React.useState(() => METAS.slice());
  // Fatia 5: vínculos meta → cofre ({ goal_id, account_id }). Tabela goal_accounts.
  const [goalLinks, setGoalLinks] = React.useState([]);
  // Faturas pagas pelo valor pago (recibos de card_invoices), chave `cardId|YYYY-MM`.
  // cardInvoicesReady=false enquanto a tabela não existir no banco: o modal
  // de pagamento cai no fluxo antigo (selecionar compras).
  const [cardInvoices, setCardInvoices] = React.useState({});
  const [cardInvoicesReady, setCardInvoicesReady] = React.useState(false);
  // 24-FIX1812b (P4): valor da fatura que o app do banco mostra, por cartão|mês.
  // Só informativo (não mexe em saldo). Sem a tabela, o recurso some.
  const [bankValues, setBankValues] = React.useState({});
  const [bankValuesReady, setBankValuesReady] = React.useState(false);
  // Compromissos (Fatia 2). commitmentsReady=false enquanto a tabela não
  // existir no banco: a aba mostra só pendentes e faturas (Fatia 1).
  const [commitments, setCommitments] = React.useState([]);
  const [commitmentsReady, setCommitmentsReady] = React.useState(false);

  const [categories, setCategories]           = React.useState(() => ({ ...CATEGORIES, ...SYSTEM_CATEGORIES }));
  const [plannedOverrides, setPlannedOverrides] = React.useState({});
  const [categoryLimits, setCategoryLimits]     = React.useState({});
  const [groupTargets, setGroupTargetsState] = React.useState({ essencial: 0.50, estilo: 0.30, divida: 0.20 });
  // "Despesas essenciais por mês" informada pelo usuário (profiles.essenciais_mes).
  // essDbOk: a coluna existe e o select funcionou; senão cai no localStorage
  // deste aparelho (comportamento do PR #10), sem afetar plan nem o resto.
  const [essManual, setEssManual] = React.useState(() => ({ valor: essLocalLer(), em: null }));
  const [essDbOk, setEssDbOk]     = React.useState(false);
  // D1b: fuso salvo na conta (profiles.timezone), lido pela fides_today() do
  // banco. undefined = coluna ainda não existe (SQL não aplicado) ou não lido.
  const [fusoConta, setFusoConta] = React.useState(undefined);
  const [categoryModalOpen, setCategoryModalOpen] = React.useState(false);
  const [selectedMonth, setSelectedMonth]         = React.useState(function() {
    var now = new Date();
    return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  });
  const [assistantOpen, setAssistantOpen]         = React.useState(false);

  // ─── Helpers ─────────────────────────────────────────────────

  const ensureMes = (tx) => ({
    ...tx,
    // Virada de ano: preferir o ano/mês de tx.date (YYYY-MM-DD); t.d é só DD/MM.
    mes: tx.mes || ((tx.date && /^\d{4}-\d{2}/.test(tx.date))
      ? String(tx.date).slice(0, 7)
      : `${new Date().getFullYear()}-${String(tx.d).split('/')[1]}`),
  });

  // Convert UI tx format to Supabase row, using current cards to detect card txs
  function txToRow(tx, uid, liveCards) {
    const [dd = '01', mm = '01'] = (tx.d || '01/01').split('/');
    const currYear = String(new Date().getFullYear());
    const [yyyy = currYear]        = (tx.mes || `${currYear}-01`).split('-');
    const cardIdSet = new Set((liveCards || []).map(c => c.id));
    const isCard    = cardIdSet.has(tx.acct);
    return {
      user_id:      uid,
      description:  tx.desc || '',
      value:        Number(tx.val) || 0,
      category:     tx.cat || 'outros',
      account:      tx.acct || '',
      // WR-01: preserva a `date` de compra já resolvida (ano incluído, vinda do
      // arquivo em resolveRowForImport) em vez de reconstruí-la a partir do ano
      // de `tx.mes` (mês da FATURA). Para cartões o mês da fatura pode cair no
      // ano seguinte (compra 28/12/2025, fatura 2026-01), e reconstruir daria
      // `2026-12-28` — ano/mês errados, quebrando o dedupeKey no re-import
      // (classe do incidente das 196 duplicatas). Só reconstrói se não houver
      // uma `date` YYYY-MM-DD válida.
      date:         (tx.date && /^\d{4}-\d{2}-\d{2}$/.test(tx.date))
                      ? tx.date
                      : `${yyyy}-${mm}-${dd}`,
      month:        (function() {
        if (cardIdSet && cardIdSet.has(tx.acct)) {
          const card = (liveCards || []).find(c => c.id === tx.acct);
          if (card && tx.d) {
            const yr = parseInt(String(tx.date || '').slice(0, 4))
                       || parseInt(String(tx.mes  || '').slice(0, 4))
                       || new Date().getFullYear();
            const mes = window.mesFaturaFor(tx.d, card, yr);
            if (mes) return mes;
          }
        }
        return tx.mes || '';
      })(),
      status:       STATUS_TO_DB[tx.status] || 'cleared',
      recurrent:    !!(tx.recur || tx.recurrent),
      subscription: !!tx.subscription,
      account_id:   isCard ? null : (tx.acct || null),
      card_id:      isCard ? tx.acct : null,
    };
  }

  // ─── Data refresh (live only) ─────────────────────────────────

  const refreshData = React.useCallback(async (uidOverride) => {
    const uid = uidOverride != null ? uidOverride : userId;
    // Devolve { ok, transactions } para quem precisa da lista recém-lida
    // (excluir pelo assistente); os outros chamadores ignoram o retorno.
    if (!uid || !isSupabaseReady()) return { ok: false, motivo: 'sem_banco', transactions: null };
    let lidas = null;
    try {
      const [txRes, acctRes, cardRes, goalRes, catRes, limitsRes] = await Promise.all([
        buscarTodasTransacoes(uid),
        window.fidesDb.from('accounts').select('*').eq('user_id', uid).order('created_at'),
        window.fidesDb.from('cards').select('*').eq('user_id', uid).order('created_at'),
        window.fidesDb.from('goals').select('*').eq('user_id', uid).order('created_at'),
        window.fidesDb.from('user_categories').select('*').eq('user_id', uid).order('created_at'),
        window.fidesDb.from('category_limits').select('cat_key, month, monthly_limit').eq('user_id', uid),
      ]);
      if (!txRes.error)   { lidas = (txRes.data || []).map(normalizeTx); setTransactions(lidas); }
      if (!acctRes.error) setAccounts((acctRes.data     || []).map(normalizeAccount));
      if (!cardRes.error) setCards((cardRes.data         || []).map(normalizeCard));
      if (!goalRes.error) setGoals((goalRes.data         || []).map(normalizeGoal));
      // goal_accounts isolado: se a tabela ainda não existir, metas seguem manuais.
      try {
        const linkRes = await window.fidesDb.from('goal_accounts').select('goal_id, account_id').eq('user_id', uid);
        if (!linkRes.error) setGoalLinks(linkRes.data || []);
        else console.warn('[Fides] goal_accounts indisponível:', linkRes.error.message);
      } catch (e) { console.warn('[Fides] goal_accounts:', e && e.message); }
      // essenciais_mes num select SEPARADO do de plan: se a coluna ainda não
      // existir (SQL não aplicado), só o valor manual fica de fora; plan e o
      // resto do perfil não são afetados.
      try {
        const essRes = await window.fidesDb.from('profiles').select('essenciais_mes, essenciais_mes_at').eq('id', uid).single();
        if (!essRes.error && essRes.data) {
          setEssDbOk(true);
          const v = Number(essRes.data.essenciais_mes);
          if (v > 0) setEssManual({ valor: v, em: essRes.data.essenciais_mes_at || null });
          else {
            // Migra o valor que ficou só neste aparelho (PR #10) para o banco.
            const local = essLocalLer();
            if (local) {
              const em = new Date().toISOString();
              const up = await window.fidesDb.from('profiles').update({ essenciais_mes: local, essenciais_mes_at: em }).eq('id', uid);
              if (!up.error) { essLocalGravar(null); setEssManual({ valor: local, em }); }
              else setEssManual({ valor: local, em: null });
            } else setEssManual({ valor: null, em: null });
          }
        } else {
          setEssDbOk(false);
          setEssManual({ valor: essLocalLer(), em: null });
          if (essRes.error) console.warn('[Fides] essenciais_mes indisponível:', essRes.error.message);
        }
      } catch (e) { console.warn('[Fides] essenciais_mes:', e && e.message); }
      // D1b: fuso da conta num select SEPARADO (sem a coluna, nada mais é
      // afetado). Conta sem fuso salvo recebe o deste aparelho uma vez.
      try {
        const tzRes = await window.fidesDb.from('profiles').select('timezone').eq('id', uid).single();
        if (!tzRes.error && tzRes.data) {
          let salvo = tzRes.data.timezone || null;
          const aqui = fusoDoAparelho();
          let tentou = false;
          try { tentou = sessionStorage.getItem('fides_fuso_tentou') === aqui; } catch (_) {}
          if (!salvo && aqui && !tentou) {
            try { sessionStorage.setItem('fides_fuso_tentou', aqui); } catch (_) {}
            const up = await window.fidesDb.from('profiles').update({ timezone: aqui }).eq('id', uid);
            if (!up.error) salvo = aqui;
            else console.warn('[Fides] timezone não salvo:', up.error.message);
          }
          setFusoConta(salvo);
        } else setFusoConta(undefined);
      } catch (e) { console.warn('[Fides] timezone:', e && e.message); }
      // card_invoices isolado: sem a tabela, o pagamento segue o fluxo antigo.
      try {
        const invRes = await window.fidesDb.from('card_invoices').select('*').eq('user_id', uid);
        if (!invRes.error) {
          const map = {};
          (invRes.data || []).forEach(r => { map[`${r.card_id}|${r.month}`] = r; });
          setCardInvoices(map);
          setCardInvoicesReady(true);
        } else {
          setCardInvoicesReady(false);
          console.warn('[Fides] card_invoices indisponível:', invRes.error.message);
        }
      } catch (e) { setCardInvoicesReady(false); console.warn('[Fides] card_invoices:', e && e.message); }
      // card_invoice_bank_values isolado: sem a tabela (SQL 24-FIX1812b), o campo não aparece.
      try {
        const bvRes = await window.fidesDb.from('card_invoice_bank_values').select('card_id, month, bank_value').eq('user_id', uid);
        if (!bvRes.error) {
          const map = {};
          (bvRes.data || []).forEach(r => { map[`${r.card_id}|${r.month}`] = Number(r.bank_value); });
          setBankValues(map);
          setBankValuesReady(true);
        } else {
          setBankValuesReady(false);
        }
      } catch (e) { setBankValuesReady(false); }
      // commitments isolado: sem a tabela (SQL da Fatia 2 não aplicado), segue a Fatia 1.
      try {
        const cmtRes = await window.fidesDb.from('commitments').select('*').eq('user_id', uid).order('created_at');
        if (!cmtRes.error) { setCommitments((cmtRes.data || []).map(normalizeCommitment)); setCommitmentsReady(true); }
        else { setCommitmentsReady(false); console.warn('[Fides] commitments indisponível:', cmtRes.error.message); }
      } catch (e) { setCommitmentsReady(false); console.warn('[Fides] commitments:', e && e.message); }
      if (txRes.error)   console.error('[Fides] Erro transações:',  txRes.error.message);
      if (acctRes.error) console.error('[Fides] Erro contas:',      acctRes.error.message);
      if (cardRes.error) console.error('[Fides] Erro cartões:',     cardRes.error.message);
      // Categorias: defaults fixos + customizadas do usuário (híbrido).
      // Isolado em try/catch para nunca quebrar o load do restante dos dados.
      try {
        if (catRes && !catRes.error) {
          setCategories(mesclarCategorias(catRes.data));
        } else {
          if (catRes && catRes.error) console.error('[Fides] Erro categorias:', catRes.error.message);
          setCategories({ ...CATEGORIES, ...SYSTEM_CATEGORIES });
        }
      } catch (catErr) {
        console.error('[Fides] Erro categorias:', catErr.message);
        setCategories({ ...CATEGORIES });
      }
      // Limites por categoria. Estrutura por chave:
      //   { cat_key: { byMonth: { 'YYYY-MM': number, ... }, default: number|null } }
      // byMonth = rows com month especifico; default = row com month NULL.
      try {
        const lmap = {};
        if (limitsRes && !limitsRes.error) {
          (limitsRes.data || []).forEach(r => {
            if (!lmap[r.cat_key]) lmap[r.cat_key] = { byMonth: {}, default: null };
            const lim = Number(r.monthly_limit);
            if (r.month == null) lmap[r.cat_key].default = lim;
            else lmap[r.cat_key].byMonth[r.month] = lim;
          });
        } else if (limitsRes && limitsRes.error) {
          console.error('[Fides] Erro limites:', limitsRes.error.message);
        }
        setCategoryLimits(lmap);
      } catch (limErr) {
        console.error('[Fides] Erro limites:', limErr.message);
        setCategoryLimits({});
      }
    } catch (err) {
      console.error('[Fides] Erro refreshData:', err.message);
      return { ok: false, motivo: 'erro', transactions: lidas };
    }
    return lidas ? { ok: true, transactions: lidas } : { ok: false, motivo: 'erro', transactions: null };
  }, [userId]);

  // ─── Auth bootstrap ───────────────────────────────────────────

  const resetToMock = React.useCallback(() => {
    setTransactions(TRANSACTIONS.slice().map((t, i) => ({ ...t, _id: t._id ?? `tx-${i}` })));
    setAccounts(ACCOUNTS.slice());
    setCards(CARDS.slice());
    setGoals(METAS.slice()); setGoalLinks([]); setCardInvoices({}); setCardInvoicesReady(false); setBankValues({}); setBankValuesReady(false); setCommitments([]); setCommitmentsReady(false);
    setUserName('');
    setUserEmail('');
    setUserPlan('free');
  }, []);

  React.useEffect(() => {
    if (!isSupabaseReady()) {
      setMode('mock');
      console.log('[Fides] Store: modo mock (Supabase não disponível)');
      return;
    }

    let mounted = true;

    getAuthUser().then(async user => {
      if (!mounted) return;
      if (user) {
        setUserId(user.id);
        loadedUidRef.current = user.id;
        setMode('live');
        setUserEmail(user.email || '');
        setTransactions([]); setAccounts([]); setCards([]); setGoals([]); setGoalLinks([]); setCardInvoices({}); setCardInvoicesReady(false); setBankValues({}); setBankValuesReady(false); setCommitments([]); setCommitmentsReady(false);
        refreshData(user.id);
        try {
          const { data: profile } = await window.fidesDb.from('profiles').select('name, group_targets, plan').eq('id', user.id).single();
          if (mounted) {
            setUserName(profile?.name || '');
            setUserPlan(profile?.plan || 'free');
            if (profile?.group_targets && typeof profile.group_targets === 'object') {
              setGroupTargetsState({
                essencial: Number(profile.group_targets.essencial) || 0.50,
                estilo:    Number(profile.group_targets.estilo)    || 0.30,
                divida:    Number(profile.group_targets.divida)    || 0.20,
              });
            }
          }
        } catch (_) {}
        console.log('[Fides] Store: modo live — userId:', user.id);
      } else {
        loadedUidRef.current = null;
        setMode('mock');
        console.log('[Fides] Store: modo mock (sem usuário autenticado)');
      }
    });

    const { data: { subscription } } = window.fidesAuth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      const user = session?.user || null;
      if (user) {
        if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') {
          // Re-emissão de SIGNED_IN para o MESMO usuário (focus/token-refresh):
          // só ignora se a store já estiver em modo live (evita travar na tela de login)
          if (user.id === loadedUidRef.current && modeRef.current === 'live') return;
          setUserId(user.id);
          loadedUidRef.current = user.id;
          setMode('live');
          setUserEmail(user.email || '');
          setTransactions([]); setAccounts([]); setCards([]); setGoals([]); setGoalLinks([]); setCardInvoices({}); setCardInvoicesReady(false); setBankValues({}); setBankValuesReady(false); setCommitments([]); setCommitmentsReady(false);
          refreshData(user.id);
          (async () => {
            try {
              const { data: profile } = await window.fidesDb.from('profiles').select('name, group_targets, plan').eq('id', user.id).single();
              if (mounted) {
                setUserName(profile?.name || '');
                setUserPlan(profile?.plan || 'free');
                if (profile?.group_targets && typeof profile.group_targets === 'object') {
                  setGroupTargetsState({
                    essencial: Number(profile.group_targets.essencial) || 0.50,
                    estilo:    Number(profile.group_targets.estilo)    || 0.30,
                    divida:    Number(profile.group_targets.divida)    || 0.20,
                  });
                }
              }
            } catch (_) {}
          })();
          console.log('[Fides] Store: modo live — userId:', user.id);
        }
      } else {
        setUserId(null);
        loadedUidRef.current = null;
        setMode('mock');
        resetToMock();
        console.log('[Fides] Store: modo mock (sem usuário autenticado)');
      }
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe?.();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Callback explícito para transição imediata no formulário de login (sem depender de microtask)
  const handleLoginSuccess = React.useCallback(async (session) => {
    const user = session?.user || (await getAuthUser());
    if (!user) return;
    setUserId(user.id);
    loadedUidRef.current = user.id;
    setMode('live');
    setUserEmail(user.email || '');
    setTransactions([]); setAccounts([]); setCards([]); setGoals([]); setGoalLinks([]); setCardInvoices({}); setCardInvoicesReady(false); setBankValues({}); setBankValuesReady(false); setCommitments([]); setCommitmentsReady(false);
    refreshData(user.id);
    try {
      const { data: profile } = await window.fidesDb.from('profiles').select('name, group_targets, plan').eq('id', user.id).single();
      if (profile) {
        setUserName(profile.name || '');
        setUserPlan(profile.plan || 'free');
        if (profile.group_targets && typeof profile.group_targets === 'object') {
          setGroupTargetsState({
            essencial: Number(profile.group_targets.essencial) || 0.50,
            estilo:    Number(profile.group_targets.estilo)    || 0.30,
            divida:    Number(profile.group_targets.divida)    || 0.20,
          });
        }
      }
    } catch (_) {}
  }, [refreshData]);

  // ─── Transactions ─────────────────────────────────────────────

  const addTransaction = React.useCallback(async (tx) => {
    const merged = ensureMes({ ...tx });
    if (mode === 'live' && userId) {
      try {
        const row = txToRow(merged, userId, cards);
        const { error } = await window.fidesDb.from('transactions').insert(row);
        if (error) throw error;
        // Saldo derivado: recalcula a partir das transacoes 'cleared' (fonte unica)
        if (row.account_id) {
          await window.fidesDb.rpc('recalc_account_balance', { p_account_id: row.account_id });
        }
        // Phase 19-02: o "usado" do cartão é derivado das compras não quitadas
        // (cardsEff); o contador cards.used não é mais incrementado aqui.
        await refreshData(userId);
        return true;
      } catch (err) {
        console.error('[Fides] addTransaction:', err.message);
        // Sem isto a falha era silenciosa: o modal fechava e "nada acontecia".
        window.FidesUI?.toast?.error?.('Não foi possível salvar a transação: ' + (err.message || 'erro desconhecido'));
        return false;
      }
    }
    setTransactions(prev => [
      { ...merged, _new: true, _id: merged._id ?? (Date.now() + Math.random()) },
      ...prev,
    ]);
    return true;
  }, [mode, userId, cards, refreshData]);

  const addTransactions = React.useCallback(async (txs) => {
    if (mode === 'live' && userId) {
      try {
        const rows = txs.map(tx => txToRow(ensureMes(tx), userId, cards));
        const { error } = await window.fidesDb.from('transactions').insert(rows);
        if (error) throw error;
        await refreshData(userId);
        return true;
      } catch (err) {
        console.error('[Fides] addTransactions:', err.message);
        window.FidesUI?.toast?.error?.('Não foi possível salvar as transações: ' + (err.message || 'erro desconhecido'));
        return false;
      }
    }
    const stamp = Date.now();
    setTransactions(prev => [
      ...txs.map((tx, i) => ({
        ...ensureMes(tx), _new: true,
        _id: tx._id ?? (stamp + i / 1000),
      })),
      ...prev,
    ]);
    return true;
  }, [mode, userId, cards, refreshData]);

  const updateTransaction = React.useCallback(async (id, patch) => {
    if (mode === 'live' && userId) {
      try {
        const { data: __prevTx } = await window.fidesDb
          .from('transactions').select('account_id, card_id, date').eq('id', id).single();
        const dbPatch = {};
        if (patch.status !== undefined) dbPatch.status      = STATUS_TO_DB[patch.status] || patch.status;
        if (patch.desc   !== undefined) dbPatch.description = patch.desc;
        if (patch.val    !== undefined) dbPatch.value       = patch.val;
        if (patch.cat    !== undefined) dbPatch.category    = patch.cat;
        if (patch.date) {
          dbPatch.date  = patch.date;
          dbPatch.month = String(patch.date).slice(0, 7);
        }
        if (patch.month !== undefined) dbPatch.month = patch.month;
        // Compra de cartão com data alterada e sem month explícito: month é o
        // mês da FATURA (mesFaturaFor com o ano da data), não o mês civil.
        // Também quando a tx é movida para um cartão sem mudar a data.
        if ((patch.date || patch.acct !== undefined) && patch.month === undefined) {
          const __cardId = (patch.acct !== undefined)
            ? patch.acct
            : (__prevTx && __prevTx.card_id);
          const __card = __cardId ? (cards || []).find(c => c.id === __cardId) : null;
          if (__card) {
            const __dateStr = patch.date || (__prevTx && __prevTx.date) || '';
            const [__y, __m, __d] = String(__dateStr).split('-');
            const __fat = window.mesFaturaFor(`${__d}/${__m}`, __card, parseInt(__y, 10));
            if (__fat && __y && __m && __d) dbPatch.month = __fat;
          }
        }
        if (patch.acct !== undefined) {
          const cardIdSet = new Set((cards || []).map(c => c.id));
          const isCard    = cardIdSet.has(patch.acct);
          dbPatch.account    = patch.acct || '';
          dbPatch.account_id = isCard ? null : (patch.acct || null);
          dbPatch.card_id    = isCard ? patch.acct : null;
        }
        const { error } = await window.fidesDb.from('transactions').update(dbPatch).eq('id', id);
        if (error) throw error;
        const __affected = new Set();
        if (__prevTx && __prevTx.account_id) __affected.add(__prevTx.account_id);
        if (dbPatch.account_id) __affected.add(dbPatch.account_id);
        for (const __acctId of __affected) {
          await window.fidesDb.rpc('recalc_account_balance', { p_account_id: __acctId });
        }
        await refreshData(userId);
      } catch (err) {
        console.error('[Fides] updateTransaction:', err.message);
        avisarErroFatura(err, 'Não foi possível salvar o lançamento.');
        return false;
      }
      return true;
    }
    setTransactions(prev => prev.map(t => t._id === id ? { ...t, ...patch } : t));
    return true;
  }, [mode, userId, refreshData, cards]);

  // Erros da fatura paga pelo valor pago (trigger/RPC) viram Toast legível.
  function avisarErroFatura(err, generico) {
    const msg = String((err && err.message) || '');
    const t = window.FidesUI && window.FidesUI.toast;
    if (!t) return;
    if (msg.includes('FATURA_LINHA_AUTOMATICA')) {
      t.error('Este lançamento faz parte de uma fatura paga. Para mudar valor ou data, desfaça o pagamento da fatura em Contas.');
    } else {
      t.error(generico);
    }
  }

  async function deleteTransaction(id) {
    if (mode !== 'live') return;
    try {
      var result = await window.fidesDb.rpc('delete_transaction', { p_tx_id: id });
      if (result.error) throw result.error;
      await refreshData();
      return true;   // C5: o "Desfazer" do assistente precisa saber se deu certo
    } catch (err) {
      console.error('[Fides] deleteTransaction RPC error:', err);
      avisarErroFatura(err, 'Não foi possível excluir o lançamento.');
      return false;
    }
  }

  // 24-TX1: exclusão em massa. Uma por vez, na ordem recebida, com uma recarga
  // só no fim. Quem chama avisa o resultado (aqui não há toast).
  async function deleteTransactions(ids) {
    const res = { ok: [], falhas: [] };
    if (mode !== 'live') return res;
    for (const id of ids || []) {
      try {
        const { error } = await window.fidesDb.rpc('delete_transaction', { p_tx_id: id });
        if (error) throw error;
        res.ok.push(id);
      } catch (err) {
        console.error('[Fides] deleteTransactions RPC error:', err);
        res.falhas.push(id);
      }
    }
    if ((ids || []).length > 0) await refreshData();
    return res;
  }

  // payCartaoFatura: new signature { cartaoId, accountId, txIds }
  // Live: atomic via RPC pay_card_invoice — server inserts payment tx, debits
  //       account, marks txs settled and reduces card.used in one transaction
  // Mock: marks selected txs as paid (status:'pago') locally
  const payCartaoFatura = React.useCallback(async ({ cartaoId, accountId, txIds } = {}) => {
    if (!txIds?.length) return false;
    if (mode === 'live' && userId && cartaoId && accountId) {
      try {
        const { error } = await window.fidesDb.rpc('pay_card_invoice', {
          p_card_id:    cartaoId,
          p_account_id: accountId,
          p_tx_ids:     txIds,
          p_date:       hojeLocalISO(), // A0b: data do aparelho (o servidor usaria São Paulo)
        });
        if (error) throw error;
        await refreshData(userId);
        return true;
      } catch (err) {
        console.error('[Fides] payCartaoFatura:', err.message);
        return false;
      }
    }
    // mock
    setTransactions(prev => prev.map(t =>
      txIds.includes(t._id) ? { ...t, status: 'pago' } : t
    ));
    return true;
  }, [mode, userId, refreshData]);

  // payCartaoFaturaReal: paga a fatura `mesFatura` pelo VALOR PAGO (= valor real
  // da fatura). RPC pay_card_invoice_real: 1 débito na conta, quita todas as
  // compras lançadas da fatura e lança no cartão o "Restante do cartão"
  // (pago − lançado). Retorna { ok, data } ou { ok:false, code } — sem engolir erro.
  const payCartaoFaturaReal = React.useCallback(async ({ cartaoId, accountId, mesFatura, valor, date } = {}) => {
    if (mode !== 'live' || !userId) return { ok: false, code: 'MODO' };
    try {
      const { data, error } = await window.fidesDb.rpc('pay_card_invoice_real', {
        p_card_id:    cartaoId,
        p_account_id: accountId,
        p_fatura:     mesFatura,
        p_pay_value:  Number(valor),
        p_date:       date || hojeLocalISO(), // nunca nulo (A0)
      });
      if (error) throw error;
      await refreshData(userId);
      return { ok: true, data };
    } catch (err) {
      const msg = String((err && err.message) || '');
      const m = msg.match(/[A-Z_]{4,}/);
      console.error('[Fides] payCartaoFaturaReal:', msg);
      return { ok: false, code: m ? m[0] : 'ERRO', message: msg };
    }
  }, [mode, userId, refreshData]);

  // undoCartaoFatura: desfaz o pagamento da fatura (devolve o valor à conta,
  // apaga o restante e reabre as compras).
  const undoCartaoFatura = React.useCallback(async (cartaoId, mesFatura) => {
    if (mode !== 'live' || !userId) return { ok: false, code: 'MODO' };
    try {
      const { data, error } = await window.fidesDb.rpc('undo_card_invoice_payment', {
        p_card_id: cartaoId, p_fatura: mesFatura,
      });
      if (error) throw error;
      await refreshData(userId);
      return { ok: true, data };
    } catch (err) {
      console.error('[Fides] undoCartaoFatura:', err && err.message);
      return { ok: false, code: 'ERRO' };
    }
  }, [mode, userId, refreshData]);

  // incluirComprasTardias: compra lançada depois de a fatura ser paga entra
  // na fatura paga e sai do "Restante do cartão".
  const incluirComprasTardias = React.useCallback(async (cartaoId, mesFatura) => {
    if (mode !== 'live' || !userId) return { ok: false, code: 'MODO' };
    try {
      const { data, error } = await window.fidesDb.rpc('settle_late_card_purchases', {
        p_card_id: cartaoId, p_fatura: mesFatura,
      });
      if (error) throw error;
      await refreshData(userId);
      return { ok: true, data };
    } catch (err) {
      console.error('[Fides] incluirComprasTardias:', err && err.message);
      return { ok: false, code: 'ERRO' };
    }
  }, [mode, userId, refreshData]);

  // ─── Compromissos (Fatia 2) ───────────────────────────────────
  // Escrita do vínculo só pelas RPCs (pay/link/unlink/edit_commitment_from).
  // Criar, encerrar e excluir vão direto na tabela (RLS do próprio usuário).
  // Todas devolvem { ok, data } ou { ok:false, code } — a tela traduz o code.
  function codigoErro(err) {
    const msg = String((err && (err.message || err.details)) || '');
    const m = msg.match(/[A-Z][A-Z_]{3,}/);
    if (err && (err.code === '42P01' || err.code === 'PGRST202' || err.code === 'PGRST205' || /does not exist|schema cache/i.test(msg))) return 'SEM_SQL';
    return m ? m[0] : (msg || 'ERRO');
  }
  function commitmentToRow(c) {
    return {
      kind: c.kind, title: String(c.title || '').trim(), amount: Number(c.amount),
      category: c.kind === 'reposicao' ? null : (c.category || null),
      account_id: c.accountId || null, to_account_id: c.kind === 'reposicao' ? (c.toAccountId || null) : null,
      due_day: Number(c.dueDay), start_month: c.startMonth, end_month: c.endMonth || null,
      remind_days: Number(c.remindDays),
      ...commitmentExtrasRow(c),
    };
  }
  // F2 (18-04a): colunas da renda prevista. Só vão no insert/update de receita,
  // para não exigir o SQL novo de quem só usa contas e cofres.
  function commitmentExtrasRow(c) {
    if (c.kind !== 'receita') return {};
    const classe = c.incomeClass === 'extra' ? 'extra' : 'base';
    const dia = Number(c.reserveUntilDay);
    return {
      is_estimate: !!c.isEstimate,
      income_class: classe,
      reserve_until_day: classe === 'base' && dia >= 1 && dia <= 31 ? dia : null,
    };
  }
  const mockTxPagamento = (c, month, valor, acct) => {
    const repor = c.kind === 'reposicao';
    const receita = c.kind === 'receita';
    const venc = vencimentoDoMes(month, c.dueDay);
    const hoje = hojeLocalISO();
    // igual ao SQL: receita = o menor entre o dia previsto e hoje
    const data = repor ? hoje : (receita && hoje < venc ? hoje : venc);
    const base = { d: data.slice(8, 10) + '/' + data.slice(5, 7), date: data, mes: repor ? data.slice(0, 7) : month, status: 'pago' };
    if (!repor) return [{ ...base, _id: 'cp' + Date.now() + Math.random().toString(36).slice(2, 7), desc: c.title, cat: c.category || (receita ? 'salario' : 'outros'), acct, val: receita ? valor : -valor, commitmentId: c.id, commitmentMonth: month }];
    const g = 'cg' + Date.now() + Math.random().toString(36).slice(2, 7);
    return [
      { ...base, _id: g + 'a', desc: c.title, cat: 'transferencia', acct, val: -valor, isTransfer: true, transferGroup: g, commitmentId: c.id, commitmentMonth: month },
      { ...base, _id: g + 'b', desc: c.title, cat: 'transferencia', acct: c.toAccountId, val: valor, isTransfer: true, transferGroup: g },
    ];
  };

  const addCommitment = React.useCallback(async (c) => {
    if (mode === 'live' && userId) {
      try {
        const { data, error } = await window.fidesDb.from('commitments')
          .insert({ ...commitmentToRow(c), user_id: userId }).select('*').single();
        if (error) throw error;
        await refreshData(userId);
        return { ok: true, data: normalizeCommitment(data) };
      } catch (err) { console.error('[Fides] addCommitment:', err.message); return { ok: false, code: codigoErro(err) }; }
    }
    const novo = { ...c, id: 'cm' + Date.now() + Math.random().toString(36).slice(2, 7), previousId: null, paused: false };
    setCommitments(prev => [...prev, novo]);
    return { ok: true, data: novo };
  }, [mode, userId, refreshData]);

  // Só campos que não mexem em pagamentos (ex.: Encerrar = end_month).
  const updateCommitment = React.useCallback(async (id, patch) => {
    if (mode === 'live' && userId) {
      try {
        const row = {};
        if ('endMonth' in patch) row.end_month = patch.endMonth || null;
        if ('paused' in patch) row.paused = !!patch.paused;
        row.updated_at = new Date().toISOString();
        const { error } = await window.fidesDb.from('commitments').update(row).eq('id', id).eq('user_id', userId);
        if (error) throw error;
        await refreshData(userId);
        return { ok: true };
      } catch (err) { console.error('[Fides] updateCommitment:', err.message); return { ok: false, code: codigoErro(err) }; }
    }
    setCommitments(prev => prev.map(c => c.id === id ? { ...c, ...patch } : c));
    return { ok: true };
  }, [mode, userId, refreshData]);

  const deleteCommitment = React.useCallback(async (id) => {
    if (mode === 'live' && userId) {
      try {
        const { error } = await window.fidesDb.from('commitments').delete().eq('id', id).eq('user_id', userId);
        if (error) throw error;
        await refreshData(userId);
        return { ok: true };
      } catch (err) { console.error('[Fides] deleteCommitment:', err.message); return { ok: false, code: codigoErro(err) }; }
    }
    setCommitments(prev => prev.filter(c => c.id !== id));
    return { ok: true };
  }, [mode, userId, refreshData]);

  const payCommitment = React.useCallback(async ({ id, month, valor, accountId, complemento } = {}) => {
    if (mode === 'live' && userId) {
      try {
        const { data, error } = await window.fidesDb.rpc('pay_commitment', {
          p_commitment_id: id, p_month: month,
          p_value: valor != null ? Number(valor) : null,
          p_account_id: accountId || null, p_complemento: !!complemento,
        });
        if (error) throw error;
        await refreshData(userId);
        return { ok: true, data };
      } catch (err) { console.error('[Fides] payCommitment:', err.message); return { ok: false, code: codigoErro(err) }; }
    }
    const c = commitments.find(x => x.id === id);
    if (!c) return { ok: false, code: 'COMPROMISSO' };
    if (c.kind === 'receita' && month > hojeLocalISO().slice(0, 7)) return { ok: false, code: 'ADIANTADO' };
    const txs = mockTxPagamento(c, month, Number(valor) || c.amount, accountId || c.accountId);
    setTransactions(prev => [...txs, ...prev]);
    return { ok: true, data: { tx: txs[0]._id } };
  }, [mode, userId, refreshData, commitments]);

  // Desfazer um pagamento = apagar a transação (o par da transferência vai junto).
  const undoCommitmentPayment = React.useCallback(async (txId) => {
    if (mode === 'live' && userId) {
      try {
        const { error } = await window.fidesDb.rpc('delete_transaction', { p_tx_id: txId });
        if (error) throw error;
        await refreshData(userId);
        return { ok: true };
      } catch (err) { console.error('[Fides] undoCommitmentPayment:', err.message); return { ok: false, code: codigoErro(err) }; }
    }
    setTransactions(prev => {
      const t = prev.find(x => x._id === txId);
      return prev.filter(x => x._id !== txId && !(t && t.transferGroup && x.transferGroup === t.transferGroup));
    });
    return { ok: true };
  }, [mode, userId, refreshData]);

  const linkCommitmentPayment = React.useCallback(async ({ txId, id, month, complemento } = {}) => {
    if (mode === 'live' && userId) {
      try {
        const { data, error } = await window.fidesDb.rpc('link_commitment_payment', {
          p_tx_id: txId, p_commitment_id: id, p_month: month, p_complemento: !!complemento,
        });
        if (error) throw error;
        await refreshData(userId);
        return { ok: true, data };
      } catch (err) { console.error('[Fides] linkCommitmentPayment:', err.message); return { ok: false, code: codigoErro(err) }; }
    }
    setTransactions(prev => prev.map(t => t._id === txId ? { ...t, commitmentId: id, commitmentMonth: month } : t));
    return { ok: true };
  }, [mode, userId, refreshData]);

  const unlinkCommitmentPayment = React.useCallback(async (txId) => {
    if (mode === 'live' && userId) {
      try {
        const { error } = await window.fidesDb.rpc('unlink_commitment_payment', { p_tx_id: txId });
        if (error) throw error;
        await refreshData(userId);
        return { ok: true };
      } catch (err) { console.error('[Fides] unlinkCommitmentPayment:', err.message); return { ok: false, code: codigoErro(err) }; }
    }
    setTransactions(prev => prev.map(t => t._id === txId ? { ...t, commitmentId: null, commitmentMonth: null } : t));
    return { ok: true };
  }, [mode, userId, refreshData]);

  const editCommitmentFrom = React.useCallback(async (id, c, incluirAtrasadas) => {
    if (mode === 'live' && userId) {
      try {
        const row = commitmentToRow(c);
        const { data, error } = await window.fidesDb.rpc('edit_commitment_from', {
          p_commitment_id: id, p_title: row.title, p_amount: row.amount, p_due_day: row.due_day,
          p_account_id: row.account_id, p_to_account_id: row.to_account_id, p_category: row.category,
          p_remind_days: row.remind_days, p_end_month: row.end_month,
          p_incluir_atrasadas: !!incluirAtrasadas,
        });
        if (error) throw error;
        // F2: a RPC não conhece as colunas da renda prevista; grava em seguida
        // na série devolvida (nova ou a mesma). Não é atômico: se falhar, avisa.
        let avisoRenda = false;
        if (c.kind === 'receita' && data && data.id) {
          const { error: e2 } = await window.fidesDb.from('commitments')
            .update({ ...commitmentExtrasRow(c), updated_at: new Date().toISOString() })
            .eq('id', data.id).eq('user_id', userId);
          if (e2) { avisoRenda = true; console.error('[Fides] editCommitmentFrom (renda):', e2.message); }
        }
        await refreshData(userId);
        return { ok: true, data, avisoRenda };
      } catch (err) { console.error('[Fides] editCommitmentFrom:', err.message); return { ok: false, code: codigoErro(err) }; }
    }
    // demo: edita no lugar
    setCommitments(prev => prev.map(x => x.id === id ? { ...x, ...c, kind: x.kind, startMonth: x.startMonth } : x));
    return { ok: true, data: { id, nova_serie: false } };
  }, [mode, userId, refreshData]);

  // transferFunds: movimentação entre contas (sem trava de saldo — permite negativo)
  // Live: atomic via RPC transfer_funds. Mock: dois lançamentos locais marcados isTransfer.
  const transferFunds = React.useCallback(async ({ from, to, val, date, desc } = {}) => {
    if (!from || !to || from === to || !(Number(val) > 0)) return false;
    if (mode === 'live' && userId) {
      try {
        const { error } = await window.fidesDb.rpc('transfer_funds', {
          p_from:  from,
          p_to:    to,
          p_value: Number(val),
          p_date:  date || hojeLocalISO(), // nunca nulo: nulo cai em UTC no servidor (A0)
          p_desc:  desc || null,
        });
        if (error) throw error;
        await refreshData(userId);
        return true;
      } catch (err) {
        console.error('[Fides] transferFunds:', err.message);
        return false;
      }
    }
    // mock: dois lançamentos locais (demo)
    const grp = 'tf' + Date.now();
    const mkMes = (d) => (d || hojeLocalISO()).slice(0,7);
    setTransactions(prev => ([
      { _id: grp+'a', d: '', mes: mkMes(date), desc: desc || 'Transferência', cat: 'transferencia', acct: from, val: -Number(val), status: 'pago', isTransfer: true },
      { _id: grp+'b', d: '', mes: mkMes(date), desc: desc || 'Transferência', cat: 'transferencia', acct: to,   val:  Number(val), status: 'pago', isTransfer: true },
      ...prev,
    ]));
    return true;
  }, [mode, userId, refreshData]);

  // ─── Accounts ─────────────────────────────────────────────────

  const addAccount = React.useCallback(async (acct) => {
    if (mode === 'live' && userId) {
      try {
        const { data, error } = await window.fidesDb.from('accounts').insert({
          user_id: userId,
          name:    acct.name || '',
          type:    acct.type || 'corrente',
          purpose: acct.purpose || 'livre',
          parent_account_id: acct.parentId || null,
          tag:     acct.tag  || '',
          balance:         Number(acct.balance) || 0,
          opening_balance: Number(acct.balance) || 0,
          color:   acct.color || '#00C37B',
          bank:    acct.bank || acct.name || '',
        }).select('id').single();
        if (error) throw error;
        await refreshData(userId);
        return (data && data.id) || null;   // usado por "Criar cofre" (fatia 3b)
      } catch (err) {
        console.error('[Fides] addAccount:', err.message);
        return null;
      }
    }
    const newId = acct.id ?? ('acct_' + Date.now());
    setAccounts(prev => [
      { ...acct, id: newId, _new: true },
      ...prev,
    ]);
    return newId;
  }, [mode, userId, refreshData]);

  const updateAccount = React.useCallback(async (id, patch) => {
    if (mode === 'live' && userId) {
      try {
        const { balance: __targetBal, parentId: __parentId, ...__patch } = patch;
        // Só colunas reais de accounts vão no PATCH: qualquer chave extra faz o
        // PostgREST recusar tudo com 400 PGRST204 (rename não salvava).
        const ACCOUNT_COLS = ['name', 'type', 'purpose', 'parent_account_id', 'tag', 'color', 'bank'];
        const __rest = {};
        for (const k of ACCOUNT_COLS) if (__patch[k] !== undefined) __rest[k] = __patch[k];
        // UI (parentId) → coluna (parent_account_id)
        if (__parentId !== undefined) __rest.parent_account_id = __parentId || null;
        if (Object.keys(__rest).length) {
          const { error } = await window.fidesDb.from('accounts').update(__rest).eq('id', id);
          if (error) throw error;
        }
        if (__targetBal !== undefined && __targetBal !== null && Number.isFinite(Number(__targetBal))) {
          const { error: balErr } = await window.fidesDb.rpc('set_account_balance', { p_account_id: id, p_target: Number(__targetBal) });
          if (balErr) throw balErr;
        }
        await refreshData(userId);
        return { ok: true };
      } catch (err) {
        // Antes o erro só ia pro console e o modal fechava como se tivesse salvo.
        console.error('[Fides] updateAccount:', err && err.message);
        await refreshData(userId);
        return { ok: false, message: (err && err.message) || 'erro desconhecido', code: err && err.code };
      }
    }
    setAccounts(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a));
    return { ok: true };
  }, [mode, userId, refreshData]);

  const deleteAccount = React.useCallback(async (id) => {
    if (mode === 'live' && userId) {
      try {
        const { error } = await window.fidesDb.from('accounts').delete().eq('id', id);
        if (error) throw error;
        await refreshData(userId);
      } catch (err) {
        console.error('[Fides] deleteAccount:', err.message);
      }
      return;
    }
    setAccounts(prev => prev.filter(a => a.id !== id));
  }, [mode, userId, refreshData]);

  // ─── Goals ────────────────────────────────────────────────────

  const addGoal = React.useCallback(async (g) => {
    if (mode === 'live' && userId) {
      try {
        const { error } = await window.fidesDb.from('goals').insert({
          user_id: userId,
          name:        g.nome || '',
          target:      Number(g.alvo) || 0,
          target_date: g.prazo || null,
          description: g.descricao || '',
          emoji:       g.emoji || '🎯',
          tint:        g.tint || '#00C37B',
          image_url:   g.cover || null,
          current:     Number(g.atual) || 0,
        });
        if (error) throw error;
        await refreshData(userId);
      } catch (err) {
        console.error('[Fides] addGoal:', err.message);
      }
      return;
    }
    setGoals(prev => [
      { ...g, id: g.id ?? ('goal_' + Date.now()), _new: true },
      ...prev,
    ]);
  }, [mode, userId, refreshData]);

  const updateGoal = React.useCallback(async (id, patch) => {
    if (mode === 'live' && userId) {
      try {
        const { error } = await window.fidesDb.from('goals').update(patch).eq('id', id);
        if (error) throw error;
        await refreshData(userId);
      } catch (err) {
        console.error('[Fides] updateGoal:', err.message);
      }
      return;
    }
    setGoals(prev => prev.map(x => x.id === id ? { ...x, ...patch } : x));
  }, [mode, userId, refreshData]);

  const deleteGoal = React.useCallback(async (id) => {
    if (mode === 'live' && userId) {
      try {
        const { error } = await window.fidesDb.from('goals').delete().eq('id', id);
        if (error) throw error;
        await refreshData(userId);
      } catch (err) {
        console.error('[Fides] deleteGoal:', err.message);
      }
      return;
    }
    setGoals(prev => prev.filter(x => x.id !== id));
  }, [mode, userId, refreshData]);

  // Liga a meta aos cofres escolhidos (substitui o conjunto). [] = volta ao manual.
  // Devolve { ok, message }.
  const setGoalAccounts = React.useCallback(async (goalId, accountIds) => {
    const ids = Array.from(new Set((accountIds || []).filter(Boolean)));
    if (mode === 'live' && userId) {
      try {
        const { error: delErr } = await window.fidesDb.from('goal_accounts').delete().eq('goal_id', goalId);
        if (delErr) throw delErr;
        if (ids.length) {
          const { error: insErr } = await window.fidesDb.from('goal_accounts')
            .insert(ids.map(account_id => ({ goal_id: goalId, account_id, user_id: userId })));
          if (insErr) throw insErr;
        }
        await refreshData(userId);
        return { ok: true };
      } catch (err) {
        console.error('[Fides] setGoalAccounts:', err && err.message);
        await refreshData(userId);
        return { ok: false, message: (err && err.message) || 'erro', code: err && err.code };
      }
    }
    setGoalLinks(prev => [
      ...prev.filter(l => l.goal_id !== goalId && !ids.includes(l.account_id)),
      ...ids.map(account_id => ({ goal_id: goalId, account_id })),
    ]);
    return { ok: true };
  }, [mode, userId, refreshData]);

  // ─── Cards ────────────────────────────────────────────────────

  const addCard = React.useCallback(async (card) => {
    if (mode === 'live' && userId) {
      try {
        const { error } = await window.fidesDb.from('cards').insert({
          user_id:     userId,
          name:        card.name        || '',
          tag:         card.tag         || '',
          card_limit:  Number(card.limit) || 0,
          used:        0,
          due_day:     parseInt(card.due || card.diaVencimento || 10),
          closing_day: parseInt(card.diaFechamento || 3),
          color:       card.color || '#1A1A2E',
          bank:        card.bank || card.name || '',
        });
        if (error) throw error;
        await refreshData(userId);
      } catch (err) {
        console.error('[Fides] addCard:', err.message);
      }
      return;
    }
    setCards(prev => [
      { ...card, id: card.id ?? ('card_' + Date.now()), used: 0, _new: true },
      ...prev,
    ]);
  }, [mode, userId, refreshData]);

  const updateCard = React.useCallback(async (id, patch) => {
    if (mode === 'live' && userId) {
      try {
        const dbPatch = { ...patch };
        if (patch.limit         !== undefined) { dbPatch.card_limit  = patch.limit;         delete dbPatch.limit; }
        if (patch.diaVencimento !== undefined) { dbPatch.due_day     = patch.diaVencimento; delete dbPatch.diaVencimento; }
        if (patch.diaFechamento !== undefined) { dbPatch.closing_day = patch.diaFechamento; delete dbPatch.diaFechamento; }
        if (patch.expected_invoice !== undefined) { dbPatch.expected_invoice = patch.expected_invoice; }
        const { error } = await window.fidesDb.from('cards').update(dbPatch).eq('id', id);
        if (error) throw error;
        await refreshData(userId);
      } catch (err) {
        console.error('[Fides] updateCard:', err.message);
      }
      return;
    }
    setCards(prev => prev.map(c => c.id === id ? { ...c, ...patch } : c));
  }, [mode, userId, refreshData]);

  const deleteCard = React.useCallback(async (id) => {
    if (mode === 'live' && userId) {
      try {
        const { error } = await window.fidesDb.from('cards').delete().eq('id', id);
        if (error) throw error;
        await refreshData(userId);
      } catch (err) {
        console.error('[Fides] deleteCard:', err.message);
      }
      return;
    }
    setCards(prev => prev.filter(c => c.id !== id));
  }, [mode, userId, refreshData]);

  // ─── Categories (híbrido: defaults fixos + custom persistidas no Supabase) ─

  // Cria uma categoria custom. Garante chave única contra defaults + custom.
  // Otimista local; no modo live também grava em user_categories (revert em erro).
  const addCategory = React.useCallback(async (id, draft) => {
    // Garante unicidade da chave contra TODAS as categorias atuais.
    let uniqueId = id;
    let n = 2;
    while (categories[uniqueId]) {
      uniqueId = `${id}-${n}`;
      n += 1;
    }
    const newCat = {
      label: draft.label,
      emoji: draft.emoji,
      tint:  draft.tint,
      group: draft.group,
      custom: true,
    };
    setCategories(prev => ({ ...prev, [uniqueId]: newCat }));
    if (mode === 'live' && userId) {
      try {
        const { error } = await window.fidesDb.from('user_categories').insert({
          user_id: userId,
          cat_key: uniqueId,
          label:   draft.label,
          emoji:   draft.emoji,
          tint:    draft.tint,
          grp:     draft.group,
        });
        if (error) throw error;
      } catch (err) {
        console.error('[Fides] addCategory:', err.message);
        setCategories(prev => { const nx = { ...prev }; delete nx[uniqueId]; return nx; });
        window.FidesUI.toast.error('Não foi possível salvar a categoria. Tente novamente.');
      }
    }
    return uniqueId;
  }, [mode, userId, categories]);

  // Atualiza uma categoria. Defaults permanecem read-only no banco — apenas
  // categorias custom são persistidas. Estado local é otimista (revert em erro).
  const updateCategory = React.useCallback(async (id, patch) => {
    const prevCat = categories[id];
    if (!prevCat) return;
    setCategories(prev => prev[id] ? { ...prev, [id]: { ...prev[id], ...patch } } : prev);
    // C1b: categoria padrão só pode mudar de grupo; grava numa linha custom=false.
    if (mode === 'live' && userId && !prevCat.custom && patch.group !== undefined && CATEGORIES[id]) {
      try {
        const { error } = await window.fidesDb.from('user_categories').upsert({
          user_id: userId, cat_key: id, label: prevCat.label, emoji: prevCat.emoji, tint: prevCat.tint,
          grp: patch.group, custom: false,
        }, { onConflict: 'user_id,cat_key' });
        if (error) throw error;
      } catch (err) {
        console.error('[Fides] updateCategory (padrão):', err.message);
        setCategories(prev => ({ ...prev, [id]: prevCat }));
        window.FidesUI.toast.error('Não foi possível mudar o grupo. Tente novamente.');
      }
      return;
    }
    if (mode === 'live' && userId && prevCat.custom) {
      try {
        const dbPatch = {};
        if (patch.label !== undefined) dbPatch.label = patch.label;
        if (patch.emoji !== undefined) dbPatch.emoji = patch.emoji;
        if (patch.tint  !== undefined) dbPatch.tint  = patch.tint;
        if (patch.group !== undefined) dbPatch.grp   = patch.group;
        if (Object.keys(dbPatch).length) {
          const { error } = await window.fidesDb.from('user_categories')
            .update(dbPatch).eq('user_id', userId).eq('cat_key', id);
          if (error) throw error;
        }
      } catch (err) {
        console.error('[Fides] updateCategory:', err.message);
        setCategories(prev => ({ ...prev, [id]: prevCat }));
        window.FidesUI.toast.error('Não foi possível atualizar a categoria. Tente novamente.');
      }
    }
  }, [mode, userId, categories]);

  // Exclui uma categoria custom. Reatribui as transações dela para 'outros'
  // (local + banco) antes de remover. Em erro em qualquer etapa, reverte tudo.
  const deleteCategory = React.useCallback(async (id) => {
    const prevCat = categories[id];
    if (!prevCat || !prevCat.custom) return; // defaults não podem ser excluídos
    const txSnapshot = transactions;
    setTransactions(prev => prev.map(t => t.cat === id ? { ...t, cat: 'outros' } : t));
    setCategories(prev => { const nx = { ...prev }; delete nx[id]; return nx; });
    if (mode === 'live' && userId) {
      try {
        const { error: txErr } = await window.fidesDb.from('transactions')
          .update({ category: 'outros' }).eq('user_id', userId).eq('category', id);
        if (txErr) throw txErr;
        const { error: catErr } = await window.fidesDb.from('user_categories')
          .delete().eq('user_id', userId).eq('cat_key', id);
        if (catErr) throw catErr;
      } catch (err) {
        console.error('[Fides] deleteCategory:', err.message);
        setTransactions(txSnapshot);
        setCategories(prev => ({ ...prev, [id]: prevCat }));
        window.FidesUI.toast.error('Não foi possível excluir a categoria. Tente novamente.');
      }
    }
  }, [mode, userId, categories, transactions]);

  // Mudar de grupo: custom → update de `grp`; padrão → linha custom=false (C1b).
  const moveCategory = React.useCallback((id, newGroup) => {
    updateCategory(id, { group: newGroup });
  }, [updateCategory]);
  const setPlanned = React.useCallback((catId, value) => {
    setPlannedOverrides(p => ({ ...p, [catId]: value }));
  }, []);

  // ─── Category limits (Lote 3) ─────────────────────────────────
  // scope: 'this' (mes selecionado), 'default' (month=null) ou 'custom'
  // (cada month do array `months`). Para month=null fazemos delete+insert,
  // pois o unique constraint do Postgres nao deduplica linhas com NULL, entao
  // um upsert com onConflict nao funcionaria nesse caso.
  const setCategoryLimit = React.useCallback(async (cat_key, limit, scope, months) => {
    const val = Number(limit);
    if (!cat_key || !isFinite(val) || val <= 0) {
      throw new Error('Limite invalido');
    }
    if (mode !== 'live' || !userId) return;
    const persist = async (month) => {
      if (month == null) {
        // Com a constraint "unique nulls not distinct" (supabase/category-limits-
        // nulls-not-distinct.sql) o upsert já basta; o delete antes mantém o
        // comportamento seguro enquanto o SQL não roda. Antes era delete+insert,
        // que em chamadas paralelas criou 13 linhas iguais de mercado.
        await window.fidesDb.from('category_limits').delete()
          .eq('user_id', userId).eq('cat_key', cat_key).is('month', null);
        const { error } = await window.fidesDb.from('category_limits')
          .upsert([{ user_id: userId, cat_key: cat_key, month: null, monthly_limit: val }],
                  { onConflict: 'user_id,cat_key,month' });
        if (error) throw error;
      } else {
        const { error } = await window.fidesDb.from('category_limits')
          .upsert([{ user_id: userId, cat_key: cat_key, month: month, monthly_limit: val }],
                  { onConflict: 'user_id,cat_key,month' });
        if (error) throw error;
      }
    };
    try {
      if (scope === 'default') {
        await persist(null);
      } else if (scope === 'custom') {
        const list = months || [];
        if (!list.length) return;
        for (let i = 0; i < list.length; i++) await persist(list[i]);
      } else {
        await persist(selectedMonth);
      }
      await refreshData(userId);
    } catch (err) {
      console.error('[Fides] setCategoryLimit:', err.message);
      throw err;
    }
  }, [mode, userId, selectedMonth, refreshData]);

  // scope: 'this' (mes selecionado), 'default' (month=null) ou 'specific'
  // (o month passado como argumento).
  const removeCategoryLimit = React.useCallback(async (cat_key, scope, month) => {
    if (!cat_key) return;
    if (mode !== 'live' || !userId) return;
    try {
      let q = window.fidesDb.from('category_limits').delete()
        .eq('user_id', userId).eq('cat_key', cat_key);
      if (scope === 'default') {
        q = q.is('month', null);
      } else if (scope === 'specific') {
        q = q.eq('month', month);
      } else {
        q = q.eq('month', selectedMonth);
      }
      const { error } = await q;
      if (error) throw error;
      await refreshData(userId);
    } catch (err) {
      console.error('[Fides] removeCategoryLimit:', err.message);
      throw err;
    }
  }, [mode, userId, selectedMonth, refreshData]);

  // ─── Category limits — copiar de outro mes (Lote 6) ───────────
  // Copia todos os overrides (month != null) de sourceMonth para targetMonth.
  // Sobrescreve overrides existentes em targetMonth (upsert). Nao toca em
  // defaults (month=null). Retorna { copied: n } com n = qtd de categorias
  // copiadas (0 se sourceMonth nao tiver nenhum override).
  const copyLimitsFromMonth = React.useCallback(async (sourceMonth, targetMonth) => {
    if (mode !== 'live' || !userId) return { copied: 0 };
    if (!sourceMonth || !targetMonth || sourceMonth === targetMonth) return { copied: 0 };
    const entries = Object.entries(categoryLimits)
      .filter(([, lim]) => lim && lim.byMonth && lim.byMonth[sourceMonth] != null)
      .map(([cat_key, lim]) => ({ cat_key, monthly_limit: Number(lim.byMonth[sourceMonth]) }));
    if (!entries.length) return { copied: 0 };
    try {
      const rows = entries.map(e => ({
        user_id: userId, cat_key: e.cat_key, month: targetMonth, monthly_limit: e.monthly_limit
      }));
      const { error } = await window.fidesDb.from('category_limits')
        .upsert(rows, { onConflict: 'user_id,cat_key,month' });
      if (error) throw error;
      await refreshData(userId);
      return { copied: entries.length };
    } catch (err) {
      console.error('[Fides] copyLimitsFromMonth:', err.message);
      throw err;
    }
  }, [mode, userId, categoryLimits, refreshData]);

  // ─── Category limits — sugestões pela mediana (C1 · Phase 20) ──
  // Ver sugerirLimitesMediana (topo do arquivo). Não escreve no banco.
  const computeSuggestions = React.useCallback(() => sugerirLimitesMediana({
    transactions, categories, categoryLimits, commitments, selectedMonth, prevMonth,
  }), [selectedMonth, transactions, categories, categoryLimits, commitments, prevMonth]);

  // ─── Category limits — aplicar sugestoes selecionadas (Lote 6B) ─
  // Recebe a lista (ja filtrada pelo usuario) e faz upsert no mes selecionado.
  // Retorna { applied: n }.
  const applySuggestions = React.useCallback(async (list) => {
    if (mode !== 'live' || !userId) return { applied: 0 };
    if (!list || !list.length) return { applied: 0 };
    try {
      const rows = list.map(s => ({
        user_id: userId, cat_key: s.cat_key, month: selectedMonth,
        monthly_limit: Number(s.monthly_limit)
      }));
      const { error } = await window.fidesDb.from('category_limits')
        .upsert(rows, { onConflict: 'user_id,cat_key,month' });
      if (error) throw error;
      await refreshData(userId);
      return { applied: list.length };
    } catch (err) {
      console.error('[Fides] applySuggestions:', err.message);
      throw err;
    }
  }, [mode, userId, selectedMonth, refreshData]);

  const updateProfile = React.useCallback(async function (newName) {
    const trimmed = String(newName || '').trim();
    if (!trimmed || trimmed.length < 2) return { error: 'Nome muito curto' };
    const cleaned = trimmed.replace(/[^a-zA-ZÀ-ÿ0-9 .'-]/g, '').trim();
    if (!cleaned) return { error: 'Nome inválido' };
    const uid = userId;
    if (!uid) return { error: 'Usuário não autenticado' };
    const { error } = await window.fidesDb
      .from('profiles')
      .update({ name: cleaned })
      .eq('id', uid);
    if (!error) setUserName(cleaned);
    return { error: error?.message || null };
  }, [userId]);

  // Grava (ou apaga, com valor vazio/zero) o "essenciais por mês" manual.
  const setEssenciaisManual = React.useCallback(async (valor) => {
    const v = Number(valor) > 0 ? Math.round(Number(valor) * 100) / 100 : null;
    const em = v != null ? new Date().toISOString() : null;
    if (mode === 'live' && userId && essDbOk) {
      const { error } = await window.fidesDb.from('profiles')
        .update({ essenciais_mes: v, essenciais_mes_at: em }).eq('id', userId);
      if (error) return { ok: false, message: error.message };
    } else {
      essLocalGravar(v);
    }
    setEssManual({ valor: v, em });
    return { ok: true };
  }, [mode, userId, essDbOk]);

  // D1b: troca o fuso salvo na conta pelo informado (ex.: o deste aparelho).
  const salvarFuso = React.useCallback(async (tz) => {
    if (mode !== 'live' || !userId || fusoConta === undefined || !tz) return { ok: false };
    const { error } = await window.fidesDb.from('profiles').update({ timezone: tz }).eq('id', userId);
    if (error) return { ok: false, message: error.message };
    setFusoConta(tz);
    return { ok: true };
  }, [mode, userId, fusoConta]);

  const setGroupTargets = React.useCallback(async (patch) => {
    const next = { ...groupTargets, ...patch };
    next.essencial = Math.max(0, Number(next.essencial) || 0);
    next.estilo    = Math.max(0, Number(next.estilo)    || 0);
    next.divida    = Math.max(0, Number(next.divida)    || 0);
    if (mode === 'live' && userId) {
      const { error } = await window.fidesDb
        .from('profiles')
        .update({ group_targets: next })
        .eq('id', userId);
      if (error) throw error;
    }
    setGroupTargetsState(next);
  }, [mode, userId, groupTargets]);

  const resetGroupTargets = React.useCallback(async () => {
    const def = { essencial: 0.50, estilo: 0.30, divida: 0.20 };
    if (mode === 'live' && userId) {
      const { error } = await window.fidesDb
        .from('profiles')
        .update({ group_targets: def })
        .eq('id', userId);
      if (error) throw error;
    }
    setGroupTargetsState(def);
  }, [mode, userId]);

  // ─── Month helpers ────────────────────────────────────────────

  const prevMonth = (ym) => {
    const [y, m] = ym.split('-').map(s => parseInt(s, 10));
    if (m === 1) return `${y - 1}-12`;
    return `${y}-${String(m - 1).padStart(2, '0')}`;
  };
  const monthLabel = (ym) => {
    const meses      = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
    const mesesLongos = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
    const [y, m] = ym.split('-').map(s => parseInt(s, 10));
    return { short: `${meses[m - 1]} · ${y}`, long: `${mesesLongos[m - 1]} de ${y}` };
  };
  // monthsInRange: array de 'YYYY-MM' inclusivo de fromYM até toYM (base TX-03/TX-04).
  function monthsInRange(fromYM, toYM) {
    const out = [];
    let [y, m] = fromYM.split('-').map(Number);
    const [ey, em] = toYM.split('-').map(Number);
    while (y < ey || (y === ey && m <= em)) {
      out.push(`${y}-${String(m).padStart(2, '0')}`);
      m++; if (m > 12) { m = 1; y++; }
    }
    return out;
  }

  // ─── Derived state ────────────────────────────────────────────

  const monthTransactions = React.useMemo(() =>
    transactions.filter(t => txMonth(t) === selectedMonth),
  [transactions, selectedMonth]);

  // rangeTransactions: superset de monthTransactions para múltiplos meses (TX-04).
  // Sem filtrar is_transfer/val — a lista mostra tudo, igual a monthTransactions.
  const rangeTransactions = React.useCallback((fromYM, toYM) => {
    const months = new Set(monthsInRange(fromYM, toYM));
    return transactions.filter(t => months.has(txMonth(t)));
  }, [transactions]);

  // Lote 4D — receitas virtuais derivadas de recorrência
  // F2-b: com renda cadastrada em "Minha renda", a projeção usa os
  // compromissos de receita; a receita virtual antiga (cópia do mês anterior)
  // contaria o salário duas vezes.
  const temRendaPrevista = React.useMemo(() => (commitments || []).some(c => {
    if (c.kind !== 'receita' || c.paused) return false;
    return !c.endMonth || c.endMonth >= hojeLocalISO().slice(0, 7);
  }), [commitments]);
  const virtualRecurringRevenue = React.useMemo(() => {
    if (temRendaPrevista) return [];
    const recurTemplates = {};
    transactions.forEach(t => {
      if (t.recur === 'mensal' && t.val > 0 && !t.isTransfer && !t._isVirtual && !t.commitmentId) {
        const key = (t.desc || '').toLowerCase().trim();
        if (!key) return;
        if (!recurTemplates[key] || t.mes > recurTemplates[key].mes) {
          recurTemplates[key] = t;
        }
      }
    });
    const virtuals = [];
    Object.keys(recurTemplates).forEach(key => {
      const tpl = recurTemplates[key];
      if (tpl.mes === selectedMonth) return;
      const hasReal = monthTransactions.some(t =>
        !t._isVirtual && t.val > 0 && !t.isTransfer &&
        (t.desc || '').toLowerCase().trim() === key
      );
      if (hasReal) return;
      const dd = String(tpl.d || '01').split('/')[0].padStart(2, '0');
      virtuals.push({
        ...tpl,
        _id:       'virtual:' + tpl._id + ':' + selectedMonth,
        _isVirtual: true,
        mes:       selectedMonth,
        status:    'pendente',
        date:      selectedMonth + '-' + dd,
      });
    });
    return virtuals;
  }, [transactions, monthTransactions, selectedMonth, temRendaPrevista]);

  const prevMonthTransactions = React.useMemo(() => {
    const pm = prevMonth(selectedMonth);
    return transactions.filter(t => txMonth(t) === pm);
  }, [transactions, selectedMonth]);

  const spendByCategory = React.useMemo(() => {
    const map = {};
    monthTransactions.forEach(t => {
      if (t.val < 0 && !t.isTransfer) map[t.cat] = (map[t.cat] || 0) + Math.abs(t.val);
    });
    return Object.entries(map).map(([key, val]) => {
      const c = categories[key] || { label: key, tint: '#888', emoji: '🏷️' };
      return { key, val, label: c.label, tint: c.tint, emoji: c.emoji };
    }).sort((a, b) => b.val - a.val);
  }, [monthTransactions, categories]);

  // spendByCategoryRange: derivação paralela a spendByCategory, reprocessa
  // transactions completo sobre um range [fromYM, toYM] (TX-03). Não altera
  // spendByCategory (consumida por DashboardStudio e fides-claude.jsx).
  const spendByCategoryRange = React.useCallback((fromYM, toYM) => {
    const months = new Set(monthsInRange(fromYM, toYM));
    const map = {};
    transactions.forEach(t => {
      if (t.val < 0 && !t.isTransfer && months.has(txMonth(t))) {
        map[t.cat] = (map[t.cat] || 0) + Math.abs(t.val);
      }
    });
    return Object.entries(map).map(([key, val]) => {
      const c = categories[key] || { label: key, tint: '#888', emoji: '🏷️' };
      return { key, val, label: c.label, tint: c.tint, emoji: c.emoji };
    }).sort((a, b) => b.val - a.val);
  }, [transactions, categories]);

  // Uso vs limite por categoria para o mes selecionado. Regra de leitura:
  // limite do mes especifico (byMonth[selectedMonth]) tem prioridade sobre o
  // default; sem nenhum dos dois, a categoria fica sem limite (status null).
  const categoryUsage = React.useMemo(() => {
    const spentByKey = {};
    spendByCategory.forEach(s => { spentByKey[s.key] = Math.abs(s.val || 0); });
    const rank = { over: 0, warn: 1, ok: 2 };
    return Object.entries(categories).map(([cat_key, c]) => {
      const lim = categoryLimits[cat_key];
      const limit = lim
        ? (lim.byMonth && lim.byMonth[selectedMonth] != null
            ? lim.byMonth[selectedMonth]
            : (lim.default != null ? lim.default : null))
        : null;
      const spent = spentByKey[cat_key] || 0;
      const pct = limit ? Math.round((spent / limit) * 100) : null;
      const status = !limit ? null
        : pct >= 100 ? 'over'
        : pct >= 80 ? 'warn'
        : 'ok';
      return {
        cat_key: cat_key,
        label: c.label,
        emoji: c.emoji,
        grp: c.group,
        spent: spent,
        limit: limit,
        pct: pct,
        status: status
      };
    }).sort((a, b) => {
      const ra = a.status == null ? 3 : rank[a.status];
      const rb = b.status == null ? 3 : rank[b.status];
      if (ra !== rb) return ra - rb;
      return b.spent - a.spent;
    });
  }, [categoryLimits, spendByCategory, selectedMonth, categories]);

  const budgetGroups = React.useMemo(() => {
    // BUDGET_GROUPS é usado APENAS para label/target do grupo (50·30·20).
    // O limite por categoria vem de categoryLimits (regra byMonth→default→null, mesma de categoryUsage).
    return ['essencial', 'estilo', 'divida'].map(groupId => {
      const def = BUDGET_GROUPS.find(g => g.id === groupId);
      const cats = Object.entries(categories)
        .filter(([, c]) => c.group === groupId)
        .map(([id, c]) => {
          const lim = categoryLimits[id];
          const limit = lim
            ? (lim.byMonth && lim.byMonth[selectedMonth] != null
                ? lim.byMonth[selectedMonth]
                : (lim.default != null ? lim.default : null))
            : null;
          const spent = monthTransactions
            .filter(t => t.cat === id && t.val < 0 && !t.isTransfer)
            .reduce((s, t) => s + Math.abs(t.val), 0);
          return { cat: id, limit, spent, _custom: c.custom === true };
        })
        // Visível só se: categoria custom, limite definido pelo usuário, ou houve gasto.
        .filter(c => c._custom || c.limit != null || c.spent > 0)
        .map(({ _custom, ...c }) => c);
      const groupLimit = cats.every(c => c.limit == null) ? null : cats.reduce((s, c) => s + (c.limit || 0), 0);
      const spent = cats.reduce((s, c) => s + c.spent, 0);
      // Base do % do limite (D3): só o gasto das categorias que têm limite.
      const spentLimited = cats.reduce((s, c) => s + (c.limit != null ? c.spent : 0), 0);
      const catsWithLimit = cats.filter(c => c.limit != null).length;
      const pct = groupLimit != null ? Math.round((spentLimited / groupLimit) * 100) : null;
      return { id: groupId, label: def?.label || groupId, target: groupTargets[groupId] || 0, limit: groupLimit, spent, spentLimited, spentUnlimited: spent - spentLimited, catsWithLimit, pct, cats };
    });
  }, [monthTransactions, categories, categoryLimits, selectedMonth, groupTargets]);

  // Mês da fatura de uma tx de cartão.
  // Live: transactions.month JÁ é o mês da fatura (gravado por txToRow /
  // updateTransaction com mesFaturaFor + ano de date) — fonte única, a mesma
  // da tela Transações. Recalcular de t.d (DD/MM) com o ano de t.mes jogava
  // compras de 19–31/12 para jan do ano+2 (bug de virada de ano).
  // Mock: TRANSACTIONS não tem date e t.mes = mês da compra → recalcula.
  const faturaKeyOf = (t, card) => {
    if (mode === 'live') {
      if (t.mes && /^\d{4}-\d{2}$/.test(t.mes)) return t.mes;
      const yr = t.date ? parseInt(String(t.date).slice(0, 4), 10) : new Date().getFullYear();
      return mesFaturaFor(t.d, card, yr);
    }
    const yr = parseInt((t.mes || `${new Date().getFullYear()}-01`).split('-')[0], 10);
    return mesFaturaFor(t.d, card, yr);
  };

  // faturasPorCartao: mode-aware so live card UUIDs resolve correctly
  const faturasPorCartao = React.useMemo(() => {
    const map = {};
    const cardList  = mode === 'live' ? cards : CARDS;
    const cardIdSet = new Set(cardList.map(c => c.id));
    transactions.forEach(t => {
      const isSettled = mode === 'live' ? t.settled : (t.status === 'pago');
      if (!cardIdSet.has(t.acct) || isSettled || t.isTransfer) return;
      const card = cardList.find(c => c.id === t.acct);
      const fat  = faturaKeyOf(t, card);
      if (!fat) return;
      const key = `${t.acct}|${fat}`;
      if (!map[key]) map[key] = { cardId: t.acct, mesFatura: fat, total: 0, txs: [] };
      map[key].total += -Number(t.val);  // estorno (val > 0) abate
      map[key].txs.push(t);
    });
    return map;
  }, [transactions, cards, mode]);

  // faturaAbertaPorCartao: agrega TODAS as txs não quitadas do cartão, independente
  // do mês de fatura — permite pagar a qualquer tempo (antes do fechamento).
  const faturaAbertaPorCartao = React.useMemo(() => {
    const map = {};
    const cardList  = mode === 'live' ? cards : CARDS;
    const cardIdSet = new Set(cardList.map(c => c.id));
    transactions.forEach(t => {
      const isSettled = mode === 'live' ? t.settled : (t.status === 'pago');
      if (!cardIdSet.has(t.acct) || isSettled || t.isTransfer) return;
      if (!map[t.acct]) map[t.acct] = { cardId: t.acct, total: 0, txs: [] };
      map[t.acct].total += -Number(t.val);  // estorno abate
      map[t.acct].txs.push(t);
    });
    return map;
  }, [transactions, cards, mode]);

  // Phase 19-02 (P0-3): "limite comprometido" derivado = compras não quitadas
  // do cartão, todas as faturas (parcelas futuras incluídas), sem movimentações,
  // estornos abatem, piso 0. Substitui o contador cards.used (defasado).
  // 24-FIX1812b: fatura sem recibo com "valor no app do banco" troca o lançado
  // dela pelo valor do banco (o banco já abateu créditos do limite).
  const cardsEff = React.useMemo(() => cards.map(c => {
    const ab = faturaAbertaPorCartao[c.id];
    let ajuste = 0;
    Object.keys(bankValues).forEach(k => {
      const [cid, mes] = k.split('|');
      if (cid !== c.id || cardInvoices[k]) return;
      const f = faturasPorCartao[k];
      ajuste += bankValues[k] - ((f && f.total) || 0);
    });
    const used = Math.max(0, Math.round((((ab && ab.total) || 0) + ajuste) * 100) / 100);
    return { ...c, usedDb: c.used, used };
  }), [cards, faturaAbertaPorCartao, bankValues, cardInvoices, faturasPorCartao]);

  // Grava (ou apaga, com valor null) o valor da fatura no app do banco.
  // Sem upsert: update e, se não havia linha, insert (grant por coluna).
  const setValorBancoFatura = React.useCallback(async (cardId, mes, valor) => {
    if (mode !== 'live' || !window.fidesDb) return { ok: false, code: 'OFFLINE' };
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes || ''))) return { ok: false, code: 'MES' };
    const key = `${cardId}|${mes}`;
    try {
      if (valor == null) {
        const { error } = await window.fidesDb.from('card_invoice_bank_values').delete().eq('card_id', cardId).eq('month', mes);
        if (error) return { ok: false, code: 'DB' };
        setBankValues(prev => { const n = { ...prev }; delete n[key]; return n; });
        return { ok: true };
      }
      const v = Math.round(Number(valor) * 100) / 100;
      if (!Number.isFinite(v) || Math.abs(v) >= 10000000) return { ok: false, code: 'VALOR' };
      const up = await window.fidesDb.from('card_invoice_bank_values').update({ bank_value: v })
        .eq('card_id', cardId).eq('month', mes).select('id');
      if (up.error) return { ok: false, code: 'DB' };
      if (!up.data || up.data.length === 0) {
        const ins = await window.fidesDb.from('card_invoice_bank_values').insert({ card_id: cardId, month: mes, bank_value: v });
        if (ins.error) return { ok: false, code: 'DB' };
      }
      setBankValues(prev => ({ ...prev, [key]: v }));
      return { ok: true };
    } catch (_) { return { ok: false, code: 'DB' }; }
  }, [mode]);

  const faturasDoCartao = React.useCallback((cardId) => {
    const cardList = mode === 'live' ? cards : CARDS;
    const card = cardList.find(c => c.id === cardId);
    if (!card) return [];

    const faturas = Object.values(faturasPorCartao).filter(f => f.cardId === cardId);

    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    // Pagar pelo valor pago: a fatura do ciclo atual e a anterior podem ser
    // pagas mesmo sem compras lançadas (o valor vira "Restante do cartão").
    if (mode === 'live' && cardInvoicesReady) {
      const hojeD = `${String(hoje.getDate()).padStart(2,'0')}/${String(hoje.getMonth()+1).padStart(2,'0')}`;
      const aberta = mesFaturaFor(hojeD, card, hoje.getFullYear());
      if (aberta) {
        const [ay, am] = aberta.split('-').map(Number);
        const anterior = am === 1 ? `${ay-1}-12` : `${ay}-${String(am-1).padStart(2,'0')}`;
        [anterior, aberta].forEach(m => {
          if (cardInvoices[`${cardId}|${m}`]) return;
          if (faturas.some(f => f.mesFatura === m)) return;
          faturas.push({ cardId, mesFatura: m, total: 0, txs: [] });
        });
      }
    }

    const mapped = faturas.map(fat => {
      const { dtFechamento, dtVencimento } = computeFaturaDates(fat.mesFatura, card);

      let status = 'aberta';
      if (hoje > dtVencimento) {
        status = 'vencida';
      } else if (hoje > dtFechamento || hoje.getTime() === dtFechamento.getTime()) {
        status = 'fechada';
      }

      const recibo = cardInvoices[`${cardId}|${fat.mesFatura}`] || null;
      const vb = bankValues[`${cardId}|${fat.mesFatura}`];
      const valorBanco = !recibo && vb != null ? vb : null;
      return { ...fat, dtFechamento, dtVencimento, status, recibo, valorBanco,
        valorAPagar: valorBanco != null ? Math.max(0, valorBanco) : fat.total };
    });

    mapped.sort((a, b) => a.mesFatura.localeCompare(b.mesFatura));
    return mapped;
  }, [faturasPorCartao, cards, mode, cardInvoices, cardInvoicesReady, bankValues]);

  // faturasPorCartaoCompleto: igual a faturasPorCartao, mas inclui txs JÁ quitadas
  // (settled). Permite o card de Contas exibir uma fatura paga do mês selecionado
  // ("Fatura paga · R$ X") sem reabri-la para pagamento.
  const faturasPorCartaoCompleto = React.useMemo(() => {
    const map = {};
    const cardList  = mode === 'live' ? cards : CARDS;
    const cardIdSet = new Set(cardList.map(c => c.id));
    transactions.forEach(t => {
      if (!cardIdSet.has(t.acct) || t.isTransfer) return;
      const card = cardList.find(c => c.id === t.acct);
      const fat  = faturaKeyOf(t, card);
      if (!fat) return;
      const key = `${t.acct}|${fat}`;
      if (!map[key]) map[key] = { cardId: t.acct, mesFatura: fat, total: 0, totalAberto: 0, txs: [], txsAbertas: [] };
      const isSettled = mode === 'live' ? t.settled : (t.status === 'pago');
      map[key].total += -Number(t.val);
      map[key].txs.push(t);
      if (!isSettled) {
        map[key].totalAberto += -Number(t.val);
        map[key].txsAbertas.push(t);
      }
    });
    return map;
  }, [transactions, cards, mode]);

  // faturasDoCartaoCompleto: mesma forma de faturasDoCartao, porém inclui faturas
  // pagas (status 'paga' quando não restam txs em aberto). USO: exibição no card,
  // escopada ao mês selecionado. NÃO usar para pagar (txs já quitadas dentro).
  const faturasDoCartaoCompleto = React.useCallback((cardId) => {
    const cardList = mode === 'live' ? cards : CARDS;
    const card = cardList.find(c => c.id === cardId);
    if (!card) return [];

    const faturas = Object.values(faturasPorCartaoCompleto).filter(f => f.cardId === cardId);

    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);

    const mapped = faturas.map(fat => {
      const { dtFechamento, dtVencimento } = computeFaturaDates(fat.mesFatura, card);

      const recibo = cardInvoices[`${cardId}|${fat.mesFatura}`] || null;
      const paga = fat.txsAbertas.length === 0 || !!recibo;
      let status = 'aberta';
      if (paga) {
        status = 'paga';
      } else if (hoje > dtVencimento) {
        status = 'vencida';
      } else if (hoje > dtFechamento || hoje.getTime() === dtFechamento.getTime()) {
        status = 'fechada';
      }

      const vb = bankValues[`${cardId}|${fat.mesFatura}`];
      const valorBanco = !recibo && vb != null ? vb : null;
      // Banco mostra crédito (≤ 0) e não há recibo: nada a pagar, mas não é "paga".
      // valorBancoSalvo: o valor do banco mesmo depois de paga (aviso de pago a menos).
      return { ...fat, dtFechamento, dtVencimento, status, paga, recibo, valorBanco,
        valorBancoSalvo: vb != null ? vb : null,
        valorAPagar: valorBanco != null ? Math.max(0, valorBanco) : fat.totalAberto };
    });

    mapped.sort((a, b) => a.mesFatura.localeCompare(b.mesFatura));
    return mapped;
  }, [faturasPorCartaoCompleto, cards, mode, cardInvoices, bankValues]);

  // Saldos por finalidade (regra única; ver computeBalances). Hook sempre
  // chamado, sem retorno antecipado no provider (Rules of Hooks).
  const balances = React.useMemo(() => computeBalances(accounts), [accounts]);

  // Phase 19 (F0a-1): números do mês de uma fonte só (FidesCalc.resumoMes).
  // resumoDoMes(ym) serve outros meses (comparativo, gráfico).
  // F2-b (18-04b): ocorrências previstas dos compromissos (receitas, contas,
  // cofres) até 13 meses à frente, ou até o mês aberto + 1.
  const previsao = React.useMemo(() => {
    const hojeISO = hojeLocalISO();
    const base = somarMeses(hojeISO.slice(0, 7), 13);
    const sel = somarMeses(selectedMonth, 1);
    return ocorrenciasPrevistas({ commitments, transactions, hojeISO, ateMes: sel > base ? sel : base });
  }, [commitments, transactions, selectedMonth]);
  const rendasSeparacao = React.useMemo(() => rendasComSeparacao(commitments), [commitments]);
  const rendaBaseDoMes = React.useCallback((ym) => rendaBaseMes({ commitments, transactions, mes: ym }), [commitments, transactions]);
  const rendaBase = React.useMemo(() => rendaBaseDoMes(selectedMonth), [rendaBaseDoMes, selectedMonth]);
  const resumoDoMes = React.useCallback((ym, receitaVirtual) => window.FidesCalc.resumoMes({
    transactions, mes: ym, mesAtual: window.FidesCalc.ym(new Date()),
    saldoLivre: balances.saldoLivre,
    foraDoLivre: accounts.filter(a => !isLivre(a)).map(a => a.id),
    cartoes: cards.map(c => c.id),
    receitaVirtual: receitaVirtual || 0,
    previstos: previsao.previstos,
    rendasComSeparacao: rendasSeparacao,
    cardsInfo: cards,
  }), [transactions, accounts, cards, balances.saldoLivre, previsao, rendasSeparacao]);
  const resumoMes = React.useMemo(() => resumoDoMes(
    selectedMonth, (virtualRecurringRevenue || []).reduce((s, t) => s + t.val, 0)
  ), [resumoDoMes, selectedMonth, virtualRecurringRevenue]);
  // Fatia 5: meta ligada a cofres → atual = soma dos saldos ligados (valor manual
  // fica em atualManual). Meta sem vínculo segue manual. Calculado aqui (não em
  // tela) para Dashboard, Metas e assistente usarem o mesmo número.
  const goalsEff = React.useMemo(() => computeGoalsEff(goals, goalLinks, accounts), [goals, goalLinks, accounts]);
  const accountsPicker = React.useMemo(() => sortLivresPrimeiro(accounts), [accounts]);

  // ─── Computed flags ───────────────────────────────────────────

  const isLoading = mode === 'loading';
  const isEmpty   = mode === 'live'
    && transactions.length === 0
    && accounts.length === 0
    && cards.length === 0;

  // ─── Compromissos (Fatia 1): pendentes + faturas de qualquer mês ──
  // "Hoje" no fuso do aparelho; atualiza na virada do dia (intervalo de 1 min
  // e ao voltar para a aba), para "vence hoje" não ficar errado após 0h.
  const [diaHoje, setDiaHoje] = React.useState(() => hojeLocalISO());
  React.useEffect(() => {
    const tick = () => { const h = hojeLocalISO(); setDiaHoje(p => (p === h ? p : h)); };
    const iv = setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', tick); };
  }, []);
  const compromissos = React.useMemo(() => computeCompromissos({
    transactions,
    cardList: mode === 'live' ? cards : CARDS,
    faturasDoCartao,
    hojeISO: diaHoje,
    commitments,
  }), [transactions, cards, mode, faturasDoCartao, diaHoje, commitments]);
  // C4: por dia até o salário (sempre sobre hoje).
  const porDiaSalario = React.useMemo(() => porDiaAteSalario({
    commitments, transactions, cardList: mode === 'live' ? cards : CARDS, faturasDoCartao,
    hojeISO: diaHoje, saldoLivre: balances.saldoLivre,
    foraDoLivre: (accounts || []).filter(a => !isLivre(a)).map(a => a.id),
  }), [commitments, transactions, cards, mode, faturasDoCartao, diaHoje, balances.saldoLivre, accounts]);
  // C1c: avisos de limite do mês de hoje (sininho).
  const alertasLimite = React.useMemo(() => alertasLimites({
    transactions, categories, categoryLimits, hojeISO: diaHoje,
  }), [transactions, categories, categoryLimits, diaHoje]);

  // ─── Context value ────────────────────────────────────────────

  const value = {
    // Mode & auth
    mode, userId, isLoading, isEmpty,
    handleLoginSuccess,
    userName, firstName, userEmail,
    // GATE-01: tier real (D-02, allow-list fail-closed — nunca negação !== 'free')
    userPlan, isPremium: userPlan === 'pro' || userPlan === 'family',
    refreshData: () => refreshData(userId),
    goals: goalsEff, goalLinks, setGoalAccounts, addGoal, updateGoal, deleteGoal,
    uploadGoalCover, deleteGoalCover,
    // Transactions
    transactions, addTransaction, addTransactions, payCartaoFatura, transferFunds,
    updateTransaction, deleteTransaction, deleteTransactions,
    // D1b: fuso da conta
    fusoConta, salvarFuso,
    // Accounts
    accounts, addAccount, updateAccount, deleteAccount,
    // Saldos por finalidade: saldoLivre, saldoReserva, saldoInvestido, saldoTotal
    ...balances,
    accountsPicker,
    // Cards
    cards: cardsEff, addCard, updateCard, deleteCard,
    // Categories
    categories, addCategory, updateCategory, deleteCategory, moveCategory,
    plannedOverrides, setPlanned,
    essenciaisManual: essManual.valor, essenciaisManualEm: essManual.em, setEssenciaisManual,
    // Category limits (Lote 3)
    categoryLimits, categoryUsage, setCategoryLimit, removeCategoryLimit,
    alertasLimite, porDiaSalario,
    // Category limits — copiar/sugerir (Lote 6 / 6B)
    copyLimitsFromMonth, computeSuggestions, applySuggestions,
    // Profile
    updateProfile,
    // Group targets (Lote 4B)
    groupTargets, setGroupTargets, resetGroupTargets,
    // Month
    selectedMonth, setSelectedMonth, prevMonth, monthLabel,
    // Derived
    monthTransactions, prevMonthTransactions, virtualRecurringRevenue, resumoMes, resumoDoMes,
    spendByCategory, budgetGroups, faturasPorCartao, faturaAbertaPorCartao, faturasDoCartao, faturasDoCartaoCompleto,
    cardInvoices, cardInvoicesReady, bankValuesReady, setValorBancoFatura, payCartaoFaturaReal, undoCartaoFatura, incluirComprasTardias,
    compromissos, commitments, commitmentsReady: mode === 'live' ? commitmentsReady : true,
    addCommitment, updateCommitment, deleteCommitment, payCommitment, undoCommitmentPayment,
    linkCommitmentPayment, unlinkCommitmentPayment, editCommitmentFrom,
    previsao, temRendaPrevista, rendaBase, rendaBaseDoMes,
    // Range analytics (TX-03/TX-04 foundation)
    spendByCategoryRange, rangeTransactions,
    // UI toggles
    categoryModalOpen,
    assistantOpen,
    openCategoryModal:  () => setCategoryModalOpen(true),
    closeCategoryModal: () => setCategoryModalOpen(false),
    openAssistant:      () => setAssistantOpen(true),
    closeAssistant:     () => setAssistantOpen(false),
  };

  return (
    <FidesStoreContext.Provider value={value}>
      {children}
    </FidesStoreContext.Provider>
  );
}

// Hook with safe fallback so V3 reference dashboards work without a provider.
function useFides() {
  const ctx = React.useContext(FidesStoreContext);
  if (ctx) return ctx;
  return {
    mode: 'mock', userId: null, isLoading: false, isEmpty: false,
    userName: '', firstName: '', userEmail: '',
    userPlan: 'free', isPremium: false,
    refreshData: async () => {},
    goals: [], goalLinks: [], setGoalAccounts: async () => ({ ok: true }), addGoal: () => {}, updateGoal: () => {}, deleteGoal: () => {},
    uploadGoalCover: async () => {}, deleteGoalCover: async () => {},
    transactions: TRANSACTIONS,
    monthTransactions: TRANSACTIONS,
    prevMonthTransactions: [],
    addTransaction: () => {}, addTransactions: () => {}, payCartaoFatura: () => {}, transferFunds: () => {},
    updateTransaction: () => {}, deleteTransaction: () => {}, deleteTransactions: async () => ({ ok: [], falhas: [] }),
    accounts: ACCOUNTS, addAccount: () => {}, updateAccount: () => {}, deleteAccount: () => {},
    ...computeBalances(ACCOUNTS),
    accountsPicker: sortLivresPrimeiro(ACCOUNTS),
    cards: CARDS, addCard: () => {}, updateCard: () => {}, deleteCard: () => {},
    categories: CATEGORIES,
    addCategory: () => {}, updateCategory: () => {}, deleteCategory: () => {}, moveCategory: () => {},
    plannedOverrides: {}, setPlanned: () => {},
    essenciaisManual: null, essenciaisManualEm: null, setEssenciaisManual: async () => ({ ok: true }),
    categoryLimits: {}, categoryUsage: [], alertasLimite: [], porDiaSalario: null,
    setCategoryLimit: () => {}, removeCategoryLimit: () => {},
    groupTargets: { essencial: 0.50, estilo: 0.30, divida: 0.20 },
    setGroupTargets: async () => {}, resetGroupTargets: async () => {},
    selectedMonth: hojeLocalISO().slice(0, 7), setSelectedMonth: () => {},
    prevMonth: (ym) => ym, monthLabel: (ym) => ({ short: ym, long: ym }),
    spendByCategory: SPEND_BY_CATEGORY,
    budgetGroups: BUDGET_GROUPS,
    faturasPorCartao: {},
    faturaAbertaPorCartao: {},
    faturasDoCartao: () => [],
    faturasDoCartaoCompleto: () => [],
    cardInvoices: {}, cardInvoicesReady: false, bankValuesReady: false, setValorBancoFatura: async () => ({ ok: false }),
    payCartaoFaturaReal: async () => ({ ok: false }), undoCartaoFatura: async () => ({ ok: false }),
    incluirComprasTardias: async () => ({ ok: false }),
    virtualRecurringRevenue: [],
    previsao: { previstos: [], sugestoes: [], atrasadas: [] }, temRendaPrevista: false,
    rendaBase: null, rendaBaseDoMes: () => null,
    resumoDoMes: (ym) => window.FidesCalc.resumoMes({ transactions: TRANSACTIONS, mes: ym, saldoLivre: computeBalances(ACCOUNTS).saldoLivre, cartoes: CARDS.map(c => c.id) }),
    resumoMes: window.FidesCalc.resumoMes({ transactions: TRANSACTIONS, mes: hojeLocalISO().slice(0, 7), saldoLivre: computeBalances(ACCOUNTS).saldoLivre, cartoes: CARDS.map(c => c.id) }),
    compromissos: computeCompromissos({ transactions: TRANSACTIONS, cardList: CARDS, faturasDoCartao: () => [], hojeISO: hojeLocalISO() }),
    commitments: [], commitmentsReady: false,
    addCommitment: async () => ({ ok: false }), updateCommitment: async () => ({ ok: false }), deleteCommitment: async () => ({ ok: false }),
    payCommitment: async () => ({ ok: false }), undoCommitmentPayment: async () => ({ ok: false }),
    linkCommitmentPayment: async () => ({ ok: false }), unlinkCommitmentPayment: async () => ({ ok: false }),
    editCommitmentFrom: async () => ({ ok: false }),
    spendByCategoryRange: () => [],
    rangeTransactions: () => [],
    openCategoryModal: () => {}, closeCategoryModal: () => {},
    openAssistant: () => {}, closeAssistant: () => {},
    assistantOpen: false, categoryModalOpen: false,
  };
}

// ─── <CategoryAvatar/> ────────────────────────────────────────
function CategoryAvatar({ cat, size = 32, categories: categoriesProp }) {
  const ctx  = React.useContext(FidesStoreContext);
  const cats = categoriesProp || ctx?.categories || CATEGORIES;
  const c    = cats[cat] || { label: cat || '?', tint: '#888', emoji: null };
  const radius = Math.max(6, size * 0.28);
  return (
    <span className="fds-cat-avatar"
          style={{
            width: size, height: size,
            borderRadius: radius,
            background: c.tint + '1A',
            border: `1px solid ${c.tint}33`,
            display: 'inline-flex',
            alignItems: 'center', justifyContent: 'center',
            fontSize: Math.round(size * 0.52),
            lineHeight: 1,
            flex: 'none',
            fontFamily: '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",system-ui,sans-serif',
          }}>
      {c.emoji || (
        <span style={{ color: c.tint, fontSize: size * 0.42, fontWeight: 600, fontFamily: 'inherit' }}>
          {(c.label || '?')[0]}
        </span>
      )}
    </span>
  );
}

// ─── <MoveCatDropdown/> ───────────────────────────────────────
function MoveCatDropdown({ id, currentGroup }) {
  const { moveCategory } = useFides();
  const [open, setOpen]  = React.useState(false);
  const ref              = React.useRef(null);

  React.useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close, { passive: true });
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
    };
  }, [open]);

  const groups = [
    { id: 'essencial', label: 'Essencial',        pct: '50%' },
    { id: 'estilo',    label: 'Estilo de vida',    pct: '30%' },
    { id: 'divida',    label: 'Futuro',            pct: '20%' },
  ].filter(g => g.id !== currentGroup);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        className="cat-move-btn"
        title="Mover para outro grupo"
        onPointerUp={(e) => { e.stopPropagation(); setOpen(v => !v); }}
      >
        <Icon.Arrow size={13}/>
      </button>
      {open && (
        <div className="cat-move-dd">
          {groups.map(g => (
            <button
              key={g.id}
              className="cat-move-dd-item"
              onPointerUp={() => { moveCategory(id, g.id); setOpen(false); }}
            >
              <span className="pct">{g.pct}</span>
              {g.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── <CategoriaModal/> ────────────────────────────────────────
const CATEGORY_TINTS = [
  '#F59E0B','#EF4444','#DC2626','#7C3AED','#0EA5E9','#16A34A','#F97316',
  '#0891B2','#CA8A04','#EC4899','#A855F7','#22C55E','#8B5CF6','#06B6D4',
  '#F43F5E','#B91C1C','#0F766E','#10B981','#84CC16','#3B82F6','#6366F1',
];

function CategoriaModal({ open, onClose }) {
  const { categories, addCategory, updateCategory, deleteCategory, moveCategory } = useFides();
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onClose);
  const [activeGroup, setActiveGroup] = React.useState('essencial');
  const [creating, setCreating]       = React.useState(false);
  const [draft, setDraft]             = React.useState({
    label: '', emoji: '🛒', tint: '#F59E0B', group: 'essencial',
  });

  if (!rendered) return null;

  const grouped = ['essencial', 'estilo', 'divida', 'receita'].map(g => ({
    id: g,
    label: g === 'essencial' ? 'Essencial'
         : g === 'estilo'    ? 'Estilo de vida'
         : g === 'divida'    ? 'Futuro · guardar, investir, dívidas'
         : 'Receitas',
    cats: Object.entries(categories).filter(([, c]) => c.group === g),
  }));

  const handleSave = () => {
    if (!draft.label.trim()) return;
    const id = draft.label.toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
      .slice(0, 20) || 'custom_' + Date.now();
    // Editar uma categoria custom existente não pode chamar insert (viola unique):
    // roteia para updateCategory. Caso contrário, cria nova via addCategory.
    if (categories[id] && categories[id].custom) {
      updateCategory(id, draft);
    } else {
      addCategory(id, draft);
    }
    setCreating(false);
    setDraft({ label: '', emoji: '🛒', tint: '#F59E0B', group: activeGroup });
  };

  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose} style={{ position: 'fixed', inset: 0, zIndex: 200 }}>
      <div className={"fds-modal cat-modal" + (closing ? " is-closing" : "")} onClick={e => e.stopPropagation()} style={{ maxWidth: 720 }}>
        <header className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow">Personalizar</div>
            <h2 className="fds-modal-title">Categorias</h2>
          </div>
          <button className="fds-icon-btn" onClick={requestClose}><Icon.X size={16}/></button>
        </header>

        <div className="cat-tabs">
          {grouped.map(g => (
            <button key={g.id}
                    className={`cat-tab${activeGroup === g.id ? ' on' : ''}`}
                    onClick={() => { setActiveGroup(g.id); setDraft(d => ({ ...d, group: g.id })); }}>
              {g.label}
              <span className="cat-tab-count">{g.cats.length}</span>
            </button>
          ))}
        </div>

        <div className="cat-modal-body">
          {creating ? (
            <div className="cat-create">
              <div className="cat-create-row">
                <div className="cat-create-preview">
                  <span className="cat-create-chip" style={{ background: draft.tint + '1A', borderColor: draft.tint + '33' }}>
                    <span style={{ fontSize: 26 }}>{draft.emoji}</span>
                  </span>
                  <div>
                    <input className="cat-create-name"
                           autoFocus
                           value={draft.label}
                           onChange={e => setDraft(d => ({ ...d, label: e.target.value }))}
                           placeholder="Nome da categoria"/>
                    <div className="cat-create-meta">
                      em <strong>{grouped.find(g => g.id === draft.group)?.label}</strong>
                    </div>
                  </div>
                </div>
                <div className="cat-create-actions">
                  <button className="fds-btn-ghost" onClick={() => setCreating(false)}>Cancelar</button>
                  <button className="fds-btn-primary" onClick={handleSave} disabled={!draft.label.trim()}>
                    <Icon.Check size={14}/> Criar categoria
                  </button>
                </div>
              </div>

              <div className="cat-create-section">
                <div className="cat-create-lbl">Emoji</div>
                <div className="cat-emoji-grid">
                  {EMOJI_PALETTE.map(e => (
                    <button key={e}
                            className={`cat-emoji${draft.emoji === e ? ' on' : ''}`}
                            onClick={() => setDraft(d => ({ ...d, emoji: e }))}>
                      {e}
                    </button>
                  ))}
                </div>
              </div>

              <div className="cat-create-section">
                <div className="cat-create-lbl">Cor</div>
                <div className="cat-tints">
                  {CATEGORY_TINTS.map(t => (
                    <button key={t}
                            className={`cat-tint${draft.tint === t ? ' on' : ''}`}
                            style={{ background: t }}
                            onClick={() => setDraft(d => ({ ...d, tint: t }))}>
                      {draft.tint === t && <Icon.Check size={12}/>}
                    </button>
                  ))}
                </div>
              </div>

              <div className="cat-create-section">
                <div className="cat-create-lbl">Grupo (regra 50·30·20)</div>
                <div className="cat-groups">
                  {[
                    ['essencial', 'Essencial',   '50%', 'var(--ok)'],
                    ['estilo',    'Estilo',      '30%', 'var(--info)'],
                    ['divida',    'Futuro',      '20%', 'var(--bad)'],
                    ['receita',   'Receita',     '—',   'var(--ink-2)'],
                  ].map(([id, lbl, pct, color]) => (
                    <button key={id}
                            className={`cat-group-opt${draft.group === id ? ' on' : ''}`}
                            onClick={() => setDraft(d => ({ ...d, group: id }))}
                            style={draft.group === id ? { borderColor: color, background: color + '14' } : {}}>
                      <span className="cat-group-pct" style={{ color }}>{pct}</span>
                      <span className="cat-group-lbl">{lbl}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <button className="cat-add-btn" onClick={() => { setDraft(d => ({ ...d, group: activeGroup })); setCreating(true); }}>
              <Icon.Plus size={14}/> Nova categoria em <strong>{grouped.find(g => g.id === activeGroup)?.label}</strong>
            </button>
          )}

          <div className="cat-grid">
            {grouped.find(g => g.id === activeGroup)?.cats.map(([id, c]) => (
              <div className="cat-card" key={id}>
                <CategoryAvatar cat={id} size={40}/>
                <div className="cat-card-meta">
                  <div className="cat-card-name">{c.label}</div>
                  <div className="cat-card-sub">{c.custom ? 'Personalizada' : 'Padrão'}</div>
                </div>
                <MoveCatDropdown id={id} currentGroup={activeGroup}/>
                {c.custom && (
                  <button className="cat-card-del" onClick={() => deleteCategory(id)} title="Excluir">
                    <Icon.X size={13}/>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <footer className="fds-modal-foot">
          <span className="fds-muted" style={{ fontSize: 12 }}>
            {Object.keys(categories).length} categorias · {Object.values(categories).filter(c => c.custom).length} personalizadas
          </span>
          <button className="fds-btn-primary" onClick={requestClose}>Fechar</button>
        </footer>
      </div>
    </div>
  );
}

Object.assign(window, {
  FidesStoreContext, FidesProvider, useFides,
  CategoryAvatar, CategoriaModal, CATEGORY_TINTS,
  MoveCatDropdown,
  acctTypeLabel, acctTypeSummary, acctPurpose, isReserva, isLivre, computeBalances, sortLivresPrimeiro,
  computeCompromissos, hojeLocalISO, diasEntreISO, ocorrenciasPrevistas, rendasComSeparacao, rendaBaseMes,
  somarMeses, mesesEntre, vencimentoDoMes, resumoSerie, somarDiasISO,
});
