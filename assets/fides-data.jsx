// fides-data.jsx — mock data + shared utilities + icon set
// All icon components are Lucide-inspired, stroke=1.6, rounded.

// ─── Money formatters ─────────────────────────────────────────
const fmtBRL = (n, opts = {}) => {
  const { sign = false, compact = false } = opts;
  if (compact && Math.abs(n) >= 1000) {
    const v = (n / 1000).toFixed(n >= 10000 ? 0 : 1);
    return (sign && n > 0 ? '+' : '') + 'R$\u00a0' + v + 'k';
  }
  const s = Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const prefix = n < 0 ? '−R$\u00a0' : (sign && n > 0 ? '+R$\u00a0' : 'R$\u00a0');
  return prefix + s;
};
const fmtPct = (n, opts = {}) => {
  const { sign = true } = opts;
  const s = Math.abs(n).toFixed(1) + '%';
  return n < 0 ? '−' + s : (sign && n > 0 ? '+' + s : s);
};

// Split a BRL formatted string into [currency, integer, decimal] so we can
// style each part — common in fintech to de-emphasize the cents.
function splitBRL(n) {
  const negative = n < 0;
  const abs = Math.abs(n);
  const [int, dec] = abs.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).split(',');
  return { sign: negative ? '−' : '', currency: 'R$', int, dec };
}

// ─── Mock data ────────────────────────────────────────────────
const USER = { name: 'Usuário Exemplo', initials: 'UE', email: 'exemplo@fides.app', plan: 'Pro' };

const ACCOUNTS = [
  { id: 'bradesco', name: 'Bradesco', tag: '1001', balance: 4218.30, type: 'corrente', color: '#CC092F' },
  { id: 'nubank', name: 'Nubank', tag: '2002', balance: 1892.44, type: 'corrente', color: '#820AD1' },
  { id: 'infinity', name: 'InfinityPay', tag: '3003', balance: 700.12, type: 'digital', color: '#0F172A' },
];

const CARDS = [
  { id: 'nu',    name: 'Nubank Ultravioleta', tag: '••2002', limit: 12000, used: 3284.12, due: '15/jun',
    diaFechamento: 5,  diaVencimento: 15, color: '#820AD1' },
  { id: 'inter', name: 'Inter Black',         tag: '••4004', limit:  8000, used: 1207.99, due: '02/jun',
    diaFechamento: 22, diaVencimento: 2,  color: '#FF7A00' },
];

// Auxiliares de data
// Fallback (t.mes vazio): ano/mês de t.date; sem date, ano corrente + mês de t.d.
const txMonth = (t) => t.mes
  || ((t.date && /^\d{4}-\d{2}/.test(t.date)) ? String(t.date).slice(0, 7)
      : `${new Date().getFullYear()}-${String(t.d).split('/')[1]}`);
const ymOf    = (y, m) => `${y}-${String(m).padStart(2,'0')}`;

// Dada uma data dd/mm e um cartão, devolve o YYYY-MM do mês em que
// a fatura VENCE. Leva em conta diaFechamento + diaVencimento.
function mesFaturaFor(dStr, card, year = new Date().getFullYear()) {
  if (!card) return null;
  const [dd, mm] = String(dStr).split('/').map(s => parseInt(s, 10));
  if (!dd || !mm) return null;
  const fechamento = card.diaFechamento || 5;
  // mês em que a fatura fecha (= mês da fatura, convencao BR)
  // dia exato do fechamento ja pertence ao proximo ciclo, portanto >=
  let monthClose = mm;
  if (dd >= fechamento) monthClose = mm + 1;
  let y = year;
  while (monthClose > 12) { monthClose -= 12; y += 1; }
  return ymOf(y, monthClose);
}

// Fonte única de derivação de dtFechamento/dtVencimento de uma fatura
// (D-02/D-03) — usada por faturasDoCartao e faturasDoCartaoCompleto em
// fides-store.jsx. mesFatura = mês em que a fatura FECHA (convenção de
// mesFaturaFor acima). Cartão com diaVencimento >= diaFechamento vence no
// mesmo mês; caso contrário (ex.: Bradesco fecha 19/vence 1), vence no mês
// seguinte.
function computeFaturaDates(mesFatura, card) {
  const [yy, mm] = mesFatura.split('-');
  const ano = parseInt(yy, 10);
  const mes = parseInt(mm, 10) - 1; // 0-based — mês em que a fatura FECHA (D-02)

  const diaF = parseInt(card.diaFechamento, 10) || 5;
  const diaV = parseInt(card.diaVencimento, 10) || parseInt(card.due, 10) || 10;

  const dtFechamento = new Date(ano, mes, diaF);
  // D-03: vence no mesmo mês do fechamento se diaV >= diaF, senão mês seguinte
  const dtVencimento = diaV >= diaF
    ? new Date(ano, mes, diaV)
    : new Date(ano, mes + 1, diaV);

  return { dtFechamento, dtVencimento };
}

// Verifica se uma conta/cartão id é cartão de crédito (vs débito)
const isCardId = (acctId) => CARDS.some(c => c.id === acctId);

const CATEGORIES = {
  salario:     { label: 'Salário',     group: 'receita',   tint: '#10B981', emoji: '💰' },
  freelance:   { label: 'Freelance',   group: 'receita',   tint: '#0EA5E9', emoji: '💻' },
  mercado:     { label: 'Mercado',     group: 'essencial', tint: '#F59E0B', emoji: '🛒' },
  alimentacao: { label: 'Alimentação', group: 'essencial', tint: '#EF4444', emoji: '🍽️' },
  combustivel: { label: 'Combustível', group: 'essencial', tint: '#DC2626', emoji: '⛽' },
  carro:       { label: 'Carro',       group: 'essencial', tint: '#7C3AED', emoji: '🚗' },
  celular:     { label: 'Celular',     group: 'essencial', tint: '#0EA5E9', emoji: '📱' },
  saude:       { label: 'Saúde',       group: 'essencial', tint: '#16A34A', emoji: '💊' },
  casa:        { label: 'Casa',        group: 'essencial', tint: '#F97316', emoji: '🏠' },
  educacao:    { label: 'Educação',    group: 'essencial', tint: '#0891B2', emoji: '📚' },
  pets:        { label: 'Pets',        group: 'essencial', tint: '#CA8A04', emoji: '🐾' },
  casa_deco:   { label: 'Casa & Decoração', group: 'essencial', tint: '#D97706', emoji: '🛋️' },
  compras:     { label: 'Compras',     group: 'estilo',    tint: '#EC4899', emoji: '🛍️' },
  lazer:       { label: 'Lazer',       group: 'estilo',    tint: '#A855F7', emoji: '🎮' },
  academia:    { label: 'Academia',    group: 'estilo',    tint: '#22C55E', emoji: '💪' },
  assinaturas: { label: 'Assinaturas', group: 'estilo',    tint: '#8B5CF6', emoji: '📺' },
  viagem:      { label: 'Viagem',      group: 'estilo',    tint: '#06B6D4', emoji: '✈️' },
  presentes:   { label: 'Presentes',   group: 'estilo',    tint: '#F43F5E', emoji: '🎁' },
  vestuario:   { label: 'Vestuário',        group: 'estilo',    tint: '#6366F1', emoji: '👕' },
  beleza:      { label: 'Beleza & Cuidados', group: 'estilo',   tint: '#A855F7', emoji: '💇' },
  eletronicos: { label: 'Eletrônicos',      group: 'estilo',    tint: '#64748B', emoji: '📱' },
  outros:      { label: 'Outros',           group: 'estilo',    tint: '#94A3B8', emoji: '📦' },
  divida:      { label: 'Dívida',      group: 'divida',    tint: '#B91C1C', emoji: '💳' },
  investimento:{ label: 'Investimento',group: 'divida',    tint: '#0F766E', emoji: '📈' },
  emprestimo:  { label: 'Empréstimo',  group: 'divida',    tint: '#7F1D1D', emoji: '🏦' },
};

// B2a (24-B2): ícones vetoriais das categorias PADRÃO. Categoria criada pelo
// usuário continua com o emoji que ele escolheu. Traço 24×24, cor = tint.
const CAT_ICONS = {
  salario:      <><rect x="3" y="6" width="18" height="13" rx="2"/><circle cx="12" cy="12.5" r="2.6"/><path d="M6 9.5h.01M18 15.5h.01"/></>,
  freelance:    <><rect x="3" y="7" width="18" height="12" rx="2"/><path d="M9 7V5h6v2M3 12h18"/></>,
  mercado:      <><path d="M3 4h2l2.2 10.5h10.6L20 7H6.2"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/></>,
  alimentacao:  <><path d="M7 3v8M5 3v5a2 2 0 004 0V3M7 11v10M17 3c-2 1.5-2.5 4-2.5 7h2.5v11"/></>,
  combustivel:  <><rect x="4" y="3" width="10" height="18" rx="1.5"/><path d="M4 10h10M14 8l3 2v7a1.5 1.5 0 003 0V9l-3-3"/></>,
  carro:        <><path d="M5 16V12l2-5h10l2 5v4M3 16h18v2H3z"/><circle cx="7.5" cy="14" r=".6"/><circle cx="16.5" cy="14" r=".6"/></>,
  celular:      <><rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M11 18.5h2"/></>,
  saude:        <><path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/><path d="M12 10v4M10 12h4"/></>,
  casa:         <><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-5h4v5"/></>,
  educacao:     <><path d="M4 5.5A2 2 0 016 4h13v15H6a2 2 0 00-2 2V5.5z"/><path d="M4 19a2 2 0 012-2h13"/></>,
  pets:         <><circle cx="6.5" cy="10" r="1.7"/><circle cx="10" cy="6" r="1.7"/><circle cx="14" cy="6" r="1.7"/><circle cx="17.5" cy="10" r="1.7"/><path d="M12 12c-3 0-5 3.5-5 5.5 0 1.5 1.3 2 2.5 2 1 0 1.7-.5 2.5-.5s1.5.5 2.5.5c1.2 0 2.5-.5 2.5-2 0-2-2-5.5-5-5.5z"/></>,
  casa_deco:    <><path d="M5 11V8a2 2 0 012-2h10a2 2 0 012 2v3"/><path d="M3 13a2 2 0 014 0v2h10v-2a2 2 0 014 0v5H3v-5zM6 18v2M18 18v2"/></>,
  compras:      <><path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 016 0v2"/></>,
  lazer:        <><rect x="3" y="8" width="18" height="10" rx="4"/><path d="M8 11v4M6 13h4M15.5 12h.01M17.5 14h.01"/></>,
  academia:     <><path d="M3 10v4M6 8v8M18 8v8M21 10v4M6 12h12"/></>,
  assinaturas:  <><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M10.5 8.8l4 2.2-4 2.2zM8 20h8"/></>,
  viagem:       <><path d="M10.5 13.5L3 11l1.5-1.5 8 1 4.5-4.5a1.8 1.8 0 012.5 2.5L15 13l1 8-1.5 1.5-2.5-7.5-3.5 3.5V21L7 22l-1-3-3-1 1.5-1.5H7z"/></>,
  presentes:    <><rect x="4" y="9" width="16" height="11" rx="1"/><path d="M3 9h18M12 9v11M12 9c-1.5-3-5-3.5-5-1.5S10 9 12 9zm0 0c1.5-3 5-3.5 5-1.5S14 9 12 9z"/></>,
  vestuario:    <><path d="M9 3l3 2 3-2 5 3-2 4-2-1v12H8V9l-2 1-2-4 5-3z"/></>,
  beleza:       <><circle cx="7" cy="17" r="2.5"/><circle cx="17" cy="17" r="2.5"/><path d="M8.8 15.2L18 4M15.2 15.2L6 4"/></>,
  eletronicos:  <><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/></>,
  outros:       <><path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5v-9z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/></>,
  divida:       <><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18M7 15h3"/></>,
  investimento: <><path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/></>,
  emprestimo:   <><path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/></>,
  transferencia:<><path d="M4 8h14l-3-3M20 16H6l3 3"/></>,
};
// Categoria do app (não custom) com ícone próprio → vetor; senão null (emoji).
function iconeDaCategoria(key, cat) {
  if (cat && cat.custom === true) return null;
  return CAT_ICONS[key] ? CAT_ICONS[key] : null;
}

// Emoji palette for the category creator picker
const EMOJI_PALETTE = [
  '🛒','🍽️','🍔','☕','⛽','🚗','🚕','🚌','🚲','📱','💻','🖥️',
  '🏠','🏢','🛏️','🛋️','💡','🔌','💊','🏥','🩺','🦷','👶','🐾',
  '📚','🎓','✏️','📓','🛍️','👗','👕','👟','💄','💅','💇','🧴',
  '🎮','🎬','🎵','🎤','🎨','📸','🎂','🍰','🍷','🍺','🎁','💐',
  '✈️','🏖️','🗺️','🚢','🏨','🎫','💪','🧘','⚽','🏀','🎾','🏊',
  '📺','🎧','📡','🔔','💰','💵','💳','🏦','📈','📉','🪙','💼',
  '🎯','📌','⭐','🔥','❤️','🌱','🌳','🌍','🐶','🐱','🐠','🌸',
];

// Transações — Maio 2026 (corrente) + histórico Abr/Mar 2026
// Cartão de crédito usa o id do cartão como `acct` (nu, inter); demais usam contas.
// Cada tx ganha `mes: 'YYYY-MM'` derivado da data de COMPRA — orçamento conta no
// mês em que foi feita, não no mês da fatura.
const TRANSACTIONS = [
  // ── Maio 2026 (mês corrente) ────────────────────────────────
  { d: '30/05', mes: '2026-05', desc: 'Salário Empresa A',      cat: 'salario',     acct: 'bradesco', val:  5000.00, status: 'pendente', recur: 'mensal' },
  { d: '28/05', mes: '2026-05', desc: 'Salário Empresa B',      cat: 'salario',     acct: 'bradesco', val:  3000.00, status: 'pendente', recur: 'mensal' },
  { d: '24/05', mes: '2026-05', desc: 'Parcela Crédito Pessoal',cat: 'divida',      acct: 'bradesco', val:  -400.00, status: 'pago',     recur: 'mensal' },
  { d: '18/05', mes: '2026-05', desc: 'Renegociação empréstimo',cat: 'divida',      acct: 'nubank',   val:  -300.00, status: 'pendente', sub: '1/47' },
  { d: '15/05', mes: '2026-05', desc: 'Claro',                  cat: 'celular',     acct: 'nubank',   val:  -123.62, status: 'pendente', recur: 'mensal' },
  { d: '13/05', mes: '2026-05', desc: 'Mercado Atacadão',       cat: 'mercado',     acct: 'bradesco', val:  -143.08, status: 'pendente' },
  // Crédito (Nubank fecha dia 5) — compras de Maio entram na fatura de Junho
  { d: '12/05', mes: '2026-05', desc: 'Bolo de aniversário'  , cat: 'compras',     acct: 'nu',       val:  -159.00, status: 'pendente' },
  { d: '10/05', mes: '2026-05', desc: 'Jantar em família',      cat: 'alimentacao', acct: 'nu',       val:   -79.00, status: 'pendente' },
  { d: '09/05', mes: '2026-05', desc: 'Smart Fit',              cat: 'academia',    acct: 'nu',       val:   -89.90, status: 'pendente', recur: 'mensal' },
  { d: '07/05', mes: '2026-05', desc: 'Netflix',                cat: 'assinaturas', acct: 'nu',       val:   -39.90, status: 'pendente', recur: 'mensal' },
  { d: '06/05', mes: '2026-05', desc: 'Spotify Família',        cat: 'assinaturas', acct: 'nu',       val:   -21.90, status: 'pendente', recur: 'mensal' },
  { d: '03/05', mes: '2026-05', desc: 'Almoço Outback',         cat: 'alimentacao', acct: 'nu',       val:  -118.40, status: 'pendente' },
  // Crédito Inter (fecha dia 22) — compras antes de 22/05 entram na fatura de Junho
  { d: '11/05', mes: '2026-05', desc: 'Carro — manutenção',     cat: 'carro',       acct: 'inter',    val:  -148.25, status: 'pendente' },
  // Débito
  { d: '11/05', mes: '2026-05', desc: 'Pão & frios',            cat: 'mercado',     acct: 'nubank',   val:   -34.78, status: 'pago' },
  { d: '08/05', mes: '2026-05', desc: 'Combustível Shell',      cat: 'combustivel', acct: 'bradesco', val:  -210.00, status: 'pago' },
  { d: '05/05', mes: '2026-05', desc: 'Freela landing page',    cat: 'freelance',   acct: 'infinity', val:  1200.00, status: 'pago' },
  { d: '04/05', mes: '2026-05', desc: 'Farmácia',               cat: 'saude',       acct: 'nubank',   val:   -67.80, status: 'pago' },
  { d: '02/05', mes: '2026-05', desc: 'Mercado Carrefour',      cat: 'mercado',     acct: 'bradesco', val:  -286.55, status: 'pago' },
  { d: '01/05', mes: '2026-05', desc: 'Aluguel',                cat: 'divida',      acct: 'bradesco', val: -1450.00, status: 'pago',     recur: 'mensal' },

  // ── Abril 2026 (histórico) ──────────────────────────────────
  { d: '28/04', mes: '2026-04', desc: 'Salário Empresa A',      cat: 'salario',     acct: 'bradesco', val:  5000.00, status: 'pago',     recur: 'mensal' },
  { d: '26/04', mes: '2026-04', desc: 'Salário Empresa B',      cat: 'salario',     acct: 'bradesco', val:  3000.00, status: 'pago',     recur: 'mensal' },
  { d: '22/04', mes: '2026-04', desc: 'Parcela Crédito Pessoal',cat: 'divida',      acct: 'bradesco', val:  -400.00, status: 'pago',     recur: 'mensal' },
  { d: '20/04', mes: '2026-04', desc: 'Camiseta nova',          cat: 'compras',     acct: 'nu',       val:  -129.90, status: 'pago' },
  { d: '15/04', mes: '2026-04', desc: 'Claro',                  cat: 'celular',     acct: 'nubank',   val:  -123.62, status: 'pago',     recur: 'mensal' },
  { d: '14/04', mes: '2026-04', desc: 'Restaurante japonês',    cat: 'alimentacao', acct: 'nu',       val:  -187.00, status: 'pago' },
  { d: '12/04', mes: '2026-04', desc: 'Mercado Atacadão',       cat: 'mercado',     acct: 'bradesco', val:  -198.45, status: 'pago' },
  { d: '10/04', mes: '2026-04', desc: 'Combustível Shell',      cat: 'combustivel', acct: 'bradesco', val:  -240.00, status: 'pago' },
  { d: '09/04', mes: '2026-04', desc: 'Smart Fit',              cat: 'academia',    acct: 'nu',       val:   -89.90, status: 'pago',     recur: 'mensal' },
  { d: '07/04', mes: '2026-04', desc: 'Netflix',                cat: 'assinaturas', acct: 'nu',       val:   -39.90, status: 'pago',     recur: 'mensal' },
  { d: '06/04', mes: '2026-04', desc: 'Spotify Família',        cat: 'assinaturas', acct: 'nu',       val:   -21.90, status: 'pago',     recur: 'mensal' },
  { d: '03/04', mes: '2026-04', desc: 'Mercado Carrefour',      cat: 'mercado',     acct: 'bradesco', val:  -312.20, status: 'pago' },
  { d: '01/04', mes: '2026-04', desc: 'Aluguel',                cat: 'divida',      acct: 'bradesco', val: -1450.00, status: 'pago',     recur: 'mensal' },

  // ── Março 2026 (histórico mais esparso) ────────────────────
  { d: '28/03', mes: '2026-03', desc: 'Salário Empresa A',      cat: 'salario',     acct: 'bradesco', val:  5000.00, status: 'pago',     recur: 'mensal' },
  { d: '26/03', mes: '2026-03', desc: 'Salário Empresa B',      cat: 'salario',     acct: 'bradesco', val:  3000.00, status: 'pago',     recur: 'mensal' },
  { d: '24/03', mes: '2026-03', desc: 'Tênis novo',             cat: 'compras',     acct: 'nu',       val:  -389.00, status: 'pago' },
  { d: '22/03', mes: '2026-03', desc: 'Parcela Crédito Pessoal',cat: 'divida',      acct: 'bradesco', val:  -400.00, status: 'pago',     recur: 'mensal' },
  { d: '15/03', mes: '2026-03', desc: 'Claro',                  cat: 'celular',     acct: 'nubank',   val:  -123.62, status: 'pago',     recur: 'mensal' },
  { d: '12/03', mes: '2026-03', desc: 'Mercado Carrefour',      cat: 'mercado',     acct: 'bradesco', val:  -421.30, status: 'pago' },
  { d: '08/03', mes: '2026-03', desc: 'Combustível Shell',      cat: 'combustivel', acct: 'bradesco', val:  -220.00, status: 'pago' },
  { d: '01/03', mes: '2026-03', desc: 'Aluguel',                cat: 'divida',      acct: 'bradesco', val: -1450.00, status: 'pago',     recur: 'mensal' },
];

// Monthly trend — for area chart
const MONTHLY = [
  { m: 'Jan', rec: 8000, des: 6432 },
  { m: 'Fev', rec: 8000, des: 5912 },
  { m: 'Mar', rec: 8000, des: 7104 },
  { m: 'Abr', rec: 8000, des: 6890 },
  { m: 'Mai', rec: 9200, des: 5832 },
  { m: 'Jun', rec: 8000, des: 6200, future: true },
  { m: 'Jul', rec: 8000, des: 5400, future: true },
];

// Category distribution for current month
const SPEND_BY_CATEGORY = [
  { key: 'divida',      label: 'Dívida',      val: 2150.00, tint: '#B91C1C' },
  { key: 'mercado',     label: 'Mercado',     val:  464.41, tint: '#F59E0B' },
  { key: 'carro',       label: 'Carro',       val:  148.25, tint: '#7C3AED' },
  { key: 'combustivel', label: 'Combustível', val:  210.00, tint: '#DC2626' },
  { key: 'alimentacao', label: 'Alimentação', val:  197.40, tint: '#EF4444' },
  { key: 'compras',     label: 'Compras',     val:  159.00, tint: '#EC4899' },
  { key: 'celular',     label: 'Celular',     val:  123.62, tint: '#0EA5E9' },
  { key: 'academia',    label: 'Academia',    val:   89.90, tint: '#22C55E' },
  { key: 'assinaturas', label: 'Assinaturas', val:   61.80, tint: '#8B5CF6' },
  { key: 'saude',       label: 'Saúde',       val:   67.80, tint: '#16A34A' },
];

const BUDGET_GROUPS = [
  { id: 'essencial', label: 'Essencial',          target: 0.50, spent: 1283.51, limit: 4000.00,
    cats: [
      { cat: 'mercado',     limit:  700, spent: 464.41 },
      { cat: 'alimentacao', limit:  400, spent: 197.40 },
      { cat: 'combustivel', limit:  300, spent: 210.00 },
      { cat: 'carro',       limit:  250, spent: 148.25 },
      { cat: 'celular',     limit:  150, spent: 123.62 },
      { cat: 'saude',       limit:  200, spent:  67.80 },
    ] },
  { id: 'estilo', label: 'Estilo de vida',     target: 0.30, spent:  310.70, limit: 2400.00,
    cats: [
      { cat: 'compras',     limit:  400, spent: 159.00 },
      { cat: 'lazer',       limit:  300, spent:   0 },
      { cat: 'academia',    limit:   90, spent:  89.90 },
      { cat: 'assinaturas', limit:  100, spent:  61.80 },
    ] },
  { id: 'divida', label: 'Futuro', target: 0.20, spent: 2150.00, limit: 1600.00,
    cats: [
      { cat: 'divida',       limit: 1800, spent: 2150.00 },
      { cat: 'investimento', limit:  500, spent:    0 },
    ] },
];

// ─── Metas (savings goals) ────────────────────────────────────
const METAS = [
  {
    id: 'reserva',
    nome: 'Reserva de emergência',
    descricao: '6 meses de despesas — uma cama segura para imprevistos',
    emoji: '🛡️',
    tint: '#0F766E',
    alvo: 15000,
    atual: 6800,
    contribuicao: 600,
    criadaEm: '01/2025',
    alvoData: '12/2026',
    cor: 'verde',
    prioridade: 1,
  },
  {
    id: 'maceio',
    nome: 'Apartamento em Maceió',
    descricao: 'Entrada de 20% num 2 quartos perto da praia',
    emoji: '🏖️',
    tint: '#06B6D4',
    alvo: 80000,
    atual: 12500,
    contribuicao: 1500,
    criadaEm: '03/2024',
    alvoData: '12/2030',
    cor: 'azul',
    prioridade: 2,
  },
  {
    id: 'notebook',
    nome: 'Notebook novo',
    descricao: 'MacBook Pro 14" para o trabalho',
    emoji: '💻',
    tint: '#7C3AED',
    alvo: 8000,
    atual: 5200,
    contribuicao: 400,
    criadaEm: '11/2025',
    alvoData: '11/2026',
    cor: 'roxo',
    prioridade: 3,
  },
  {
    id: 'pos',
    nome: 'Pós-graduação',
    descricao: 'Especialização em Direito Digital',
    emoji: '🎓',
    tint: '#F59E0B',
    alvo: 24000,
    atual: 2400,
    contribuicao: 300,
    criadaEm: '02/2026',
    alvoData: '02/2032',
    cor: 'amarelo',
    prioridade: 4,
  },
];

const METAS_ATINGIDAS = [
  { nome: 'Viagem São Paulo', emoji: '✈️', valor: 3200, mesAtingido: '03/2025' },
  { nome: 'Curso de inglês',  emoji: '🇬🇧', valor: 2400, mesAtingido: '11/2024' },
];

// ─── Icons (Lucide-style, stroke 1.6, currentColor) ───────────
const __ico = (path) => ({ size = 18, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} style={style}>{path}</svg>
);
const Icon = {
  Home:      __ico(<><path d="M3 11l9-7 9 7v9a2 2 0 01-2 2h-4v-6h-6v6H5a2 2 0 01-2-2v-9z"/></>),
  Receipt:   __ico(<><path d="M5 3h14v18l-3-2-3 2-3-2-3 2-2-1.5V3z"/><path d="M9 8h6M9 12h6M9 16h4"/></>),
  Pie:       __ico(<><circle cx="12" cy="12" r="9"/><path d="M12 3v9l8 4"/></>),
  Wallet:    __ico(<><rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M16 14h2"/></>),
  Goal:      __ico(<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/></>),
  Users:     __ico(<><circle cx="9" cy="8" r="3.4"/><path d="M2.5 20a6.5 6.5 0 0113 0M16 11a3 3 0 100-6M21.5 20a5.5 5.5 0 00-4-5.3"/></>),
  Plus:      __ico(<><path d="M12 5v14M5 12h14"/></>),
  User:      __ico(<><circle cx="12" cy="8" r="3.6"/><path d="M4 21a8 8 0 0116 0"/></>),
  Search:    __ico(<><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></>),
  Bell:      __ico(<><path d="M6 8a6 6 0 1112 0c0 4 1.5 5.5 2 6.5H4c.5-1 2-2.5 2-6.5zM10 19a2 2 0 004 0"/></>),
  Settings:  __ico(<><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z"/></>),
  Filter:    __ico(<><path d="M3 5h18l-7 8v6l-4-2v-4L3 5z"/></>),
  Calendar:  __ico(<><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 9h18M8 3v4M16 3v4"/></>),
  Down:      __ico(<><path d="M6 9l6 6 6-6"/></>),
  Up:        __ico(<><path d="M6 15l6-6 6 6"/></>),
  Right:     __ico(<><path d="M9 6l6 6-6 6"/></>),
  Left:      __ico(<><path d="M15 6l-6 6 6 6"/></>),
  X:         __ico(<><path d="M5 5l14 14M19 5L5 19"/></>),
  Check:     __ico(<><path d="M4 12l5 5L20 6"/></>),
  Eye:       __ico(<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></>),
  EyeOff:    __ico(<><path d="M3 3l18 18M10.6 6.2A10 10 0 0112 6c6.5 0 10 7 10 7a17 17 0 01-3.4 4M6.6 6.6A17 17 0 002 12s3 6.5 9.4 6.9M9.9 9.9a3 3 0 004.2 4.2"/></>),
  TrendUp:   __ico(<><path d="M3 17l6-6 4 4 8-8M14 7h7v7"/></>),
  Bars:      __ico(<><path d="M3 21h18M6 17v-6M11 17V5M16 17v-9M21 17v-3"/></>),
  TrendDown: __ico(<><path d="M3 7l6 6 4-4 8 8M14 17h7v-7"/></>),
  Sparkles:  __ico(<><path d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3zM19 14l.9 2.1L22 17l-2.1.9L19 20l-.9-2.1L16 17l2.1-.9L19 14z"/></>),
  Arrow:     __ico(<><path d="M5 12h14M13 6l6 6-6 6"/></>),
  ArrowUp:   __ico(<><path d="M12 19V5M5 12l7-7 7 7"/></>),
  ArrowDown: __ico(<><path d="M12 5v14M5 12l7 7 7-7"/></>),
  Dots:      __ico(<><circle cx="12" cy="6" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="18" r="1.3" fill="currentColor"/></>),
  Import:    __ico(<><path d="M12 3v12M7 10l5 5 5-5M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"/></>),
  Export:    __ico(<><path d="M12 15V3M7 8l5-5 5 5M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"/></>),
  Clock:     __ico(<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>),
  Card:      __ico(<><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h3"/></>),
  Bank:      __ico(<><path d="M3 9l9-5 9 5v2H3V9zM5 11v7M9 11v7M15 11v7M19 11v7M3 21h18"/></>),
  Tag:       __ico(<><path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="8" cy="8" r="1.3" fill="currentColor"/></>),
  Refresh:   __ico(<><path d="M21 12a9 9 0 11-3-6.7M21 4v5h-5"/></>),
  Menu:      __ico(<><path d="M4 6h16M4 12h16M4 18h16"/></>),
  Wifi:      __ico(<><path d="M5 12.55a11 11 0 0114 0M8.5 16a6.5 6.5 0 017 0M12 20l.01 0"/></>),
};


// ─── FidesCalc: regra única de "despesas essenciais por mês" ──────────
// Fonte de verdade para Metas (alvo sugerido, "cobre N meses") e para o
// assistente. Função pura: não usa hooks. Fica dentro de um IIFE e só
// window.FidesCalc vai para o escopo global (Babel-standalone compartilha
// nomes entre scripts).
// Critério da despesa: val < 0, sem movimentação (isTransfer), qualquer
// status (pago, pendente, agendado), mês = txMonth (cartão = mês da fatura).
const FidesCalc = (function () {
  const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const mesesFechados = (hoje, n) => {
    const d = hoje || new Date();
    const out = [];
    for (let k = 1; k <= n; k++) out.push(ym(new Date(d.getFullYear(), d.getMonth() - k, 1)));
    return out; // mais recente primeiro
  };
  const proxMes = (m) => {
    const [y, mm] = m.split('-').map(Number);
    return mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`;
  };
  const r2 = (x) => Math.round(x * 100) / 100;
  const ehDespesa = (t) => t && !t.isTransfer && Number(t.val) < 0;

  // { 'YYYY-MM': { essencial, estilo, divida, sem_grupo, total_despesas, qtd } }
  function gastosPorGrupoMensal(transactions, categories, meses) {
    const alvo = new Set(meses || []);
    const out = {};
    for (const m of alvo) out[m] = { essencial: 0, estilo: 0, divida: 0, sem_grupo: 0, total_despesas: 0, qtd: 0 };
    for (const t of transactions || []) {
      if (!ehDespesa(t)) continue;
      const m = txMonth(t);
      if (!alvo.has(m)) continue;
      const v = Math.abs(Number(t.val));
      const g = ((categories || {})[t.cat] || {}).group;
      const k = (g === 'essencial' || g === 'estilo' || g === 'divida') ? g : 'sem_grupo';
      out[m][k] += v;
      out[m].total_despesas += v;
      out[m].qtd += 1;
    }
    for (const m of Object.keys(out)) for (const k of Object.keys(out[m])) if (k !== 'qtd') out[m][k] = r2(out[m][k]);
    return out;
  }

  const mediana = (xs) => {
    if (!xs.length) return null;
    const a = [...xs].sort((x, y) => x - y);
    const h = Math.floor(a.length / 2);
    return a.length % 2 ? a[h] : (a[h - 1] + a[h]) / 2;
  };

  // Base usada no app. manual > 0 prevalece sobre o calculado.
  // Meses da média: os 3 mais recentes, entre os 6 fechados, que (1) não são
  // anteriores ao primeiro mês completo de uso e (2) têm despesas totais de
  // pelo menos 50% da mediana dos candidatos.
  function essenciaisBase({ transactions, categories, hoje, manual, informadoEm } = {}) {
    let primeiro = null;
    for (const t of transactions || []) {
      const m = t && txMonth(t);
      if (m && /^\d{4}-\d{2}$/.test(m) && (!primeiro || m < primeiro)) primeiro = m;
    }
    const primeiroCompleto = primeiro ? proxMes(primeiro) : null;
    const candidatos = mesesFechados(hoje, 6);
    const por = gastosPorGrupoMensal(transactions, categories, candidatos);
    const excluidos = [];
    const elegiveis = [];
    for (const m of candidatos) {
      if (!primeiroCompleto) continue; // sem lançamentos: nada a excluir nem a usar
      if (m < primeiroCompleto) excluidos.push({ mes: m, motivo: 'antes_do_primeiro_mes_completo' });
      else elegiveis.push(m);
    }
    const med = mediana(elegiveis.map(m => por[m].total_despesas));
    const validos = [];
    for (const m of elegiveis) {
      if (!(por[m].total_despesas > 0) || por[m].total_despesas < 0.5 * med) excluidos.push({ mes: m, motivo: 'poucos_lancamentos' });
      else validos.push(m);
    }
    const usados = validos.slice(0, 3);
    const vals = usados.map(m => por[m].essencial);
    const media = vals.length ? r2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
    const man = Number(manual) > 0 ? r2(Number(manual)) : null;
    return {
      valor: man != null ? man : media,
      fonte: man != null ? 'informado_pelo_usuario' : (media != null ? 'calculado' : 'sem_dado'),
      media_calculada: media,
      mediana_calculada: vals.length ? r2(mediana(vals)) : null,
      meses_da_media: [...usados].reverse(), // ordem cronológica
      meses_excluidos: excluidos.filter(e => !usados.includes(e.mes)).sort((a, b) => a.mes.localeCompare(b.mes)),
      essencial_por_mes: Object.fromEntries(usados.map(m => [m, por[m].essencial])),
      valor_informado_pelo_usuario: man,
      informado_em: man != null ? (informadoEm || null) : null,
    };
  }

  // ─── resumoMes: os números do mês, de uma fonte só ──────────────────
  // Glossário (Phase 19 / F0a-1). Dashboard, Transações, Planejamento e,
  // depois, assistente e Relatórios leem daqui.
  //  - despesas      = val < 0, sem movimentação, qualquer status
  //  - despesasPagas = despesas com status pago
  //  - emAberto      = despesas pendentes OU agendadas (valor e contagem)
  //  - aReceber      = receitas pendentes ou agendadas
  //  - resultado     = receitas − despesas
  //  - saldoPrevisto = só para mês ≥ mês atual: dinheiro livre hoje
  //                    + a receber com mês ≤ M − em aberto com mês ≤ M
  //                    (lançamentos em cofres ficam fora). Mês passado: null.
  // Mês de compra no cartão = mês da fatura (txMonth).
  const ABERTO = { pendente: 1, agendado: 1 };
  // F2-b (18-04b): mês de competência. Receita ligada a uma receita prevista
  // conta no mês previsto (salário de dezembro que caiu em 01/01 é de dezembro).
  const mesCompetencia = (t) => (t && t.commitmentMonth && Number(t.val) > 0) ? t.commitmentMonth : txMonth(t);
  const isoDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // Vencimento de uma despesa em aberto: cartão = vencimento da fatura do mês
  // dela; conta = a própria data.
  function vencDaDespesa(t, cardsPorId) {
    const card = cardsPorId[t.acct];
    if (card) { try { return isoDe(computeFaturaDates(txMonth(t), card).dtVencimento); } catch (_) { return null; } }
    if (t.date && /^\d{4}-\d{2}-\d{2}/.test(t.date)) return String(t.date).slice(0, 10);
    if (t.mes && /^\d{4}-\d{2}$/.test(t.mes) && /^\d{2}\/\d{2}$/.test(t.d || '')) return `${t.mes.slice(0, 4)}-${t.d.slice(3, 5)}-${t.d.slice(0, 2)}`;
    return null;
  }
  // previstos (F2-b): ocorrências ainda abertas dos compromissos, já sem as
  // que parecem lançadas à mão ("Ligar?") e sem a receita atrasada > 5 dias.
  //   { mes, vencISO, valor (>0), tipo: 'receita'|'despesa'|'reposicao',
  //     estimado, commitmentId, fora }
  //   fora = true: parece já lançado à mão ("Ligar?"). Não soma em nada, mas
  //   conta como "o salário entra em M" para o Separado.
  // rendasComSeparacao: [{ commitmentId, ateDia }] receitas base com
  //   "paga as contas do mês seguinte até o dia N", não pausadas.
  function resumoMes({ transactions, mes, mesAtual, saldoLivre = 0, foraDoLivre = [], cartoes = [], receitaVirtual = 0,
                       previstos = [], rendasComSeparacao = [], cardsInfo = [] } = {}) {
    const fora = new Set(foraDoLivre || []);
    const cards = new Set(cartoes || []);
    const atual = mesAtual || ym(new Date());
    const tempo = mes < atual ? 'passado' : (mes === atual ? 'atual' : 'futuro');
    const o = {
      mes, tempo, lancamentos: 0, qtdReceitas: 0, qtdDespesas: 0, qtdMovimentacoes: 0,
      receitas: 0, despesas: 0, despesasPagas: 0, emAberto: 0, qtdEmAberto: 0, qtdEmAbertoCartao: 0, aReceber: 0,
    };
    const abertoPorMes = {};   // despesas em aberto (contas livres e cartões), mês ≤ M
    let aReceberAteM = 0;
    for (const t of transactions || []) {
      if (!t) continue;
      const m = txMonth(t);
      const mc = mesCompetencia(t);
      const v = Number(t.val) || 0;
      const aberto = !!ABERTO[t.status];
      if (mc === mes) {
        o.lancamentos += 1;
        if (t.isTransfer) o.qtdMovimentacoes += 1;
        else if (v > 0) { o.qtdReceitas += 1; o.receitas += v; if (aberto) o.aReceber += v; }
        else if (v < 0) {
          o.qtdDespesas += 1; o.despesas += -v;
          if (t.status === 'pago') o.despesasPagas += -v;
          if (aberto) { o.emAberto += -v; o.qtdEmAberto += 1; if (cards.has(t.acct)) o.qtdEmAbertoCartao += 1; }
        }
      }
      if (tempo !== 'passado' && m && m <= mes && !t.isTransfer && aberto && !fora.has(t.acct)) {
        if (v > 0) aReceberAteM += v;
        else if (v < 0) abertoPorMes[m] = (abertoPorMes[m] || 0) - v;
      }
    }
    o.receitas += Number(receitaVirtual) || 0;
    // F2-b (D8): previstos do próprio mês entram no Resultado com "≈"
    o.receitasPrevistas = 0; o.despesasPrevistas = 0; o.temEstimativa = false;
    if (tempo !== 'passado') {
      for (const p of previstos || []) {
        if (p.fora || p.mes !== mes) continue;
        if (p.tipo === 'receita') o.receitasPrevistas += p.valor;
        else if (p.tipo === 'despesa') o.despesasPrevistas += p.valor;
        if (p.estimado) o.temEstimativa = true;
      }
      o.receitas += o.receitasPrevistas;
      o.despesas += o.despesasPrevistas;
    }
    o.resultado = o.receitas - o.despesas;
    if (tempo === 'passado') {
      o.saldoPrevisto = null;
      o.composicao = null;
      o.separado = null; o.livrePrevisto = null;
    } else {
      const meses = Object.keys(abertoPorMes).sort();
      const emAbertoAteM = meses.reduce((s, k) => s + abertoPorMes[k], 0);
      let recPrev = 0, contasPrev = 0, cofrePrev = 0, estimado = false;
      for (const p of previstos || []) {
        if (p.fora || p.mes > mes) continue;
        if (p.tipo === 'receita') { recPrev += p.valor; if (p.estimado) estimado = true; }
        else if (p.tipo === 'despesa') contasPrev += p.valor;
        else if (p.tipo === 'reposicao') cofrePrev += p.valor;
      }
      o.saldoPrevisto = r2(saldoLivre + aReceberAteM + recPrev - emAbertoAteM - contasPrev - cofrePrev);

      // Separado(M): contas do mês seguinte, até o dia N, que o dinheiro que
      // entra até o fim de M vai pagar. Só conta o que ainda está em aberto e
      // o que NÃO está no saldo de M (mês > M), para nada sair duas vezes.
      const prox = proxMes(mes);
      let ateDia = 0;
      for (const r of rendasComSeparacao || []) {
        const entraEmM = (previstos || []).some(p => p.tipo === 'receita' && p.commitmentId === r.commitmentId && p.mes === mes)
          || (transactions || []).some(t => t && t.commitmentId === r.commitmentId && Number(t.val) > 0
               && (txMonth(t) === mes || (t.commitmentMonth === mes && txMonth(t) < mes)));
        if (entraEmM && r.ateDia > ateDia) ateDia = r.ateDia;
      }
      let separado = 0, nSeparado = 0;
      if (ateDia > 0) {
        const cardsPorId = {}; (cardsInfo || []).forEach(c => { if (c && c.id) cardsPorId[c.id] = c; });
        const limite = `${prox}-${String(ateDia).padStart(2, '0')}`;
        for (const t of transactions || []) {
          if (!t || t.isTransfer || !ABERTO[t.status] || fora.has(t.acct)) continue;
          const v = Number(t.val) || 0;
          if (!(v < 0) || !(txMonth(t) > mes)) continue;
          const venc = vencDaDespesa(t, cardsPorId);
          if (venc && venc.slice(0, 7) === prox && venc <= limite) { separado += -v; nSeparado += 1; }
        }
        for (const p of previstos || []) {
          if (p.fora || p.tipo !== 'despesa' || p.mes !== prox) continue;
          if (p.vencISO <= limite) { separado += p.valor; nSeparado += 1; }
        }
      }
      o.separado = separado > 0 ? { valor: r2(separado), n: nSeparado, ateDia, mes: prox } : null;
      o.livrePrevisto = r2(o.saldoPrevisto - (o.separado ? o.separado.valor : 0));
      o.saldoEstimado = estimado || o.temEstimativa;
      o.composicao = {
        livreHoje: r2(saldoLivre),
        aReceber: r2(aReceberAteM),
        recebePrevisto: r2(recPrev),
        contasPrevistas: r2(contasPrev),
        cofrePrevisto: r2(cofrePrev),
        emAberto: meses.map(k => ({ mes: k, valor: r2(abertoPorMes[k]) })),
      };
    }
    // 19-05: receita virtual (recorrentes ainda não lançadas) exposta e uma flag
    // única de "há previsto no mês" para Dashboard e Transações (mesmo "≈").
    o.receitaVirtual = Number(receitaVirtual) || 0;
    for (const k of ['receitas', 'despesas', 'despesasPagas', 'emAberto', 'aReceber', 'resultado', 'receitasPrevistas', 'despesasPrevistas', 'receitaVirtual']) o[k] = r2(o[k]);
    o.temPrevisto = tempo !== 'passado' && (o.receitasPrevistas + o.despesasPrevistas + o.receitaVirtual) > 0;
    return o;
  }

  const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  // "dezembro" (ano atual) ou "janeiro de 2027" (outro ano).
  const nomeMesLongo = (m, hoje) => {
    const [y, mm] = String(m).split('-').map(Number);
    const anoAtual = (hoje || new Date()).getFullYear();
    const n = MESES_LONGOS[mm - 1] || m;
    return y === anoAtual ? n : `${n} de ${y}`;
  };
  const maiuscula = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  // 19-05: valor com sinal explícito ("+R$ 1,00" / "−R$ 1,00"), igual nas telas.
  const fmtSinal = (v) => `${v < 0 ? '−' : '+'}${fmtBRL(Math.abs(v))}`;

  const MESES_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const nomeMes = (m) => MESES_PT[Number(String(m).slice(5, 7)) - 1] || m;
  // "jul, set e out"
  const listaMeses = (ms) => {
    const n = (ms || []).map(nomeMes);
    return n.length <= 1 ? (n[0] || '') : n.slice(0, -1).join(', ') + ' e ' + n[n.length - 1];
  };

  return { mesesFechados, gastosPorGrupoMensal, essenciaisBase, nomeMes, listaMeses, resumoMes, nomeMesLongo, maiuscula, fmtSinal, ym, mesCompetencia, proxMes };
})();

Object.assign(window, {
  fmtBRL, fmtPct, splitBRL,
  USER, ACCOUNTS, CARDS, CATEGORIES, TRANSACTIONS,
  MONTHLY, SPEND_BY_CATEGORY, BUDGET_GROUPS, EMOJI_PALETTE,
  METAS, METAS_ATINGIDAS,
  txMonth, ymOf, mesFaturaFor, isCardId,
  FidesCalc,
  Icon,
});
