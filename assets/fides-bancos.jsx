// fides-bancos.jsx — Catálogo de bancos + logo + seletor (Phase 24 · B1)
//
// Regras (plano comparativo PlannerFin, fatia B1):
// - Logo ORIGINAL sobre fundo neutro: nunca recolorir, nunca esticar.
// - Casamento por PALAVRA, sem acento: "Itaú", "itau", "Banco Itaú" → Itaú;
//   "Internacional" NÃO vira Inter.
// - Banco fora do catálogo vira iniciais, sem bloquear nada.
// - Segurança: o endereço da imagem sai SÓ do catálogo (chave fixa → arquivo
//   fixo). Nada do que o usuário digita entra no `src`.
// - Grava a chave do catálogo na coluna `bank` que já existe (sem mudança no banco).
// Origem dos arquivos: assets/banks/LEIA-ME.md.

const BANCOS = [
  { k: 'nubank',      nome: 'Nubank',          file: 'nubank.svg',      ap: ['nubank', 'nu', 'nu bank', 'nu pagamentos', 'ultravioleta'] },
  { k: 'itau',        nome: 'Itaú',            file: 'itau.svg',        ap: ['itau', 'itau unibanco', 'personnalite'] },
  { k: 'bradesco',    nome: 'Bradesco',        file: 'bradesco.svg',    ap: ['bradesco'] },
  { k: 'bb',          nome: 'Banco do Brasil', file: 'bb.svg',          ap: ['bb', 'banco do brasil', 'bco do brasil', 'ourocard'] },
  { k: 'caixa',       nome: 'Caixa',           file: 'caixa.svg',       ap: ['caixa', 'caixa tem', 'caixa economica', 'cef'] },
  { k: 'santander',   nome: 'Santander',       file: 'santander.svg',   ap: ['santander'] },
  { k: 'inter',       nome: 'Inter',           file: 'inter.svg',       ap: ['inter', 'banco inter', 'bancointer'] },
  { k: 'c6',          nome: 'C6 Bank',         file: 'c6.svg',          ap: ['c6', 'c6 bank', 'c6bank'] },
  { k: 'mercadopago', nome: 'Mercado Pago',    file: 'mercadopago.svg', ap: ['mercado pago', 'mercadopago'] },
  { k: 'picpay',      nome: 'PicPay',          file: 'picpay.svg',      ap: ['picpay', 'pic pay'] },
  { k: 'pagbank',     nome: 'PagBank',         file: 'pagbank.svg',     ap: ['pagbank', 'pag bank', 'pagseguro', 'pag seguro'] },
  { k: '99pay',       nome: '99Pay',           file: '99pay.svg',       ap: ['99pay', '99 pay'] },
  { k: 'infinitepay', nome: 'InfinitePay',     file: 'infinitepay.svg', ap: ['infinitepay', 'infinite pay', 'infinitypay', 'infinity pay'] },
  { k: 'btg',         nome: 'BTG Pactual',     file: 'btg.svg',         ap: ['btg', 'btg pactual'] },
  { k: 'xp',          nome: 'XP',              file: 'xp.svg',          ap: ['xp', 'xp investimentos'] },
  { k: 'sicredi',     nome: 'Sicredi',         file: 'sicredi.svg',     ap: ['sicredi'] },
  { k: 'sicoob',      nome: 'Sicoob',          file: 'sicoob.svg',      ap: ['sicoob'] },
  { k: 'stone',       nome: 'Stone',           file: 'stone.svg',       ap: ['stone'] },
  { k: 'digio',       nome: 'Digio',           file: 'digio.svg',       ap: ['digio'] },
  { k: 'bv',          nome: 'BV',              file: 'bv.svg',          ap: ['bv', 'banco bv', 'votorantim'] },
];
const BANCOS_POR_CHAVE = BANCOS.reduce((m, b) => { m[b.k] = b; return m; }, {});

// "Banco Itaú-Unibanco" → "banco itau unibanco"
function bancoNorm(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function __bancoNoTexto(txt) {
  const n = bancoNorm(txt);
  if (!n) return null;
  if (BANCOS_POR_CHAVE[n]) return BANCOS_POR_CHAVE[n];      // chave gravada pelo seletor
  const pad = ' ' + n + ' ';
  let melhor = null, tam = 0;
  for (const b of BANCOS) {
    for (const a of b.ap) {
      // Palavra inteira: " inter " casa em "banco inter", não em "internacional".
      if (a.length > tam && pad.includes(' ' + a + ' ')) { melhor = b; tam = a.length; }
    }
  }
  return melhor;
}

// Procura primeiro na coluna `bank`, depois no nome da conta/cartão.
function acharBanco(bank, name) {
  return __bancoNoTexto(bank) || __bancoNoTexto(name);
}

function BankLogo({ bank = '', name = '', size = 40, radius }) {
  const b = acharBanco(bank, name);
  const r = radius != null ? radius : Math.max(6, Math.round(size * 0.25));
  if (b) {
    return (
      <span className="fds-bank-logo" style={{ width: size, height: size, borderRadius: r }}>
        <img src={'assets/banks/' + b.file} alt={b.nome} title={b.nome}
             width={Math.round(size * 0.86)} height={Math.round(size * 0.86)} loading="lazy"/>
      </span>
    );
  }
  // Fora do catálogo: iniciais com cor automática (não bloqueia nada).
  const txt = String(name || bank || '').trim();
  const initials = txt.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const colors = ['#4F46E5', '#0891B2', '#059669', '#D97706', '#DC2626'];
  const bg = colors[(initials.charCodeAt(0) || 0) % colors.length];
  return (
    <span className="fds-bank-logo fds-bank-ini" aria-hidden="true"
          style={{ width: size, height: size, borderRadius: r, background: bg, fontSize: Math.round(size * 0.36) }}>
      {initials || '?'}
    </span>
  );
}

// Seletor em grade: busca, "seus bancos" primeiro e "Outro banco".
// value = chave do catálogo ('' = outro/nenhum). onPick(chave, nome).
function BancoPicker({ value = '', onPick, usados = [] }) {
  const [q, setQ] = React.useState('');
  const lista = React.useMemo(() => {
    const nq = bancoNorm(q);
    const base = nq
      ? BANCOS.filter(b => bancoNorm(b.nome).includes(nq) || b.ap.some(a => a.includes(nq)))
      : BANCOS;
    const usadosSet = new Set(usados);
    return [...base].sort((a, b) => (usadosSet.has(b.k) ? 1 : 0) - (usadosSet.has(a.k) ? 1 : 0));
  }, [q, usados]);
  return (
    <div className="fds-banco-picker">
      <input className="fds-input fds-banco-busca" type="search" placeholder="Buscar banco"
             value={q} onChange={e => setQ(e.target.value)} aria-label="Buscar banco"/>
      <div className="fds-banco-grade" role="radiogroup" aria-label="Banco">
        {lista.map(b => (
          <button type="button" key={b.k} role="radio" aria-checked={value === b.k}
                  className={'fds-banco-op' + (value === b.k ? ' on' : '')}
                  onClick={() => onPick && onPick(b.k, b.nome)}>
            <BankLogo bank={b.k} size={32}/>
            <span>{b.nome}</span>
          </button>
        ))}
        <button type="button" role="radio" aria-checked={!value}
                className={'fds-banco-op' + (!value ? ' on' : '')}
                onClick={() => onPick && onPick('', '')}>
          <span className="fds-bank-logo fds-banco-outro" style={{ width: 32, height: 32, borderRadius: 8 }}>+</span>
          <span>Outro banco</span>
        </button>
      </div>
    </div>
  );
}
