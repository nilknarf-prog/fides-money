// fides-transacoes.jsx — Transações list + filters + Nova Transação modal

// Distingue tap de scroll em listas tocaveis (iOS): so dispara onTap se o
// ponteiro nao se moveu mais que 8px entre pointerdown e pointerup. Sem isso,
// rolar a lista de categorias acaba selecionando um item por engano.
function makeTapHandler(onTap) {
  var startX = 0;
  var startY = 0;
  var moved = false;
  return {
    onPointerDown: function (e) {
      startX = e.clientX;
      startY = e.clientY;
      moved = false;
    },
    onPointerMove: function (e) {
      var dx = Math.abs(e.clientX - startX);
      var dy = Math.abs(e.clientY - startY);
      if (dx > 8 || dy > 8) moved = true;
    },
    onPointerUp: function (e) {
      if (!moved) onTap(e);
    }
  };
}

// ─── Helpers locais ─────────────────────────────────────────────
var TX_MONTHS_LBL = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

// Chave de ordenação AAAA-MM-DD. Usa a data real (t.date, com ano); só cai
// no DD/MM + ano do mês de competência para lançamentos locais sem date.
// Antes ordenava por mês*100+dia, sem ano: na fatura de janeiro as compras
// de 28/12 subiam acima das de 05/01.
function txSortKey(t) {
  var iso = String((t && t.date) || '');
  if (/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso.slice(0, 10);
  var parts = String((t && t.d) || '').split('/');
  var mes = String((t && t.mes) || '');
  var ano = parseInt(mes.slice(0, 4), 10) || 0;
  // Compra de cartão: mes é o da fatura; dezembro numa fatura de janeiro é do ano anterior.
  if (ano && (parseInt(parts[1], 10) || 0) > (parseInt(mes.slice(5, 7), 10) || 13)) ano -= 1;
  return String(ano).padStart(4, '0') + '-' + String(parts[1] || '00').padStart(2, '0') + '-' + String(parts[0] || '00').padStart(2, '0');
}

// Ano para uma data digitada só com dia e mês (DD/MM).
// modo 'passado' (import de extrato): o ano atual, ou o anterior se a data
//   cairia mais de 31 dias no futuro. Extrato de dezembro importado em
//   janeiro vai para dezembro do ano anterior.
// modo 'proximo' (formulário/transferência): o ano que deixa a data mais
//   perto de hoje. Em janeiro, 28/12 é o dezembro que passou; em dezembro,
//   10/01 é o janeiro que vem (agendamento).
function inferirAnoDDMM(dd, mm, modo) {
  var hoje = new Date();
  var base = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate()).getTime();
  var y = hoje.getFullYear();
  var dist = function (ano) { return new Date(ano, mm - 1, dd).getTime() - base; };
  if (modo === 'passado') {
    return dist(y) > 31 * 86400000 ? y - 1 : y;
  }
  var melhor = y;
  [y - 1, y + 1].forEach(function (ano) {
    if (Math.abs(dist(ano)) < Math.abs(dist(melhor))) melhor = ano;
  });
  return melhor;
}

function acctNameOf(id, accounts, cards) {
  var a = accounts.find(function(x) { return x.id === id; });
  if (a) return { name: a.name, color: a.color, kind: 'conta', bank: a.bank };
  var c = cards.find(function(x) { return x.id === id; });
  if (c) return { name: c.name, color: c.color || 'var(--ink-3)', kind: 'cartao', bank: c.bank };
  return null;
}

// rangeFromPreset: deriva [fromYM, toYM] a partir do mes ancora (selectedMonth)
// e de um preset (TX-03/TX-04). 'custom' nao usa este helper — o usuario edita
// fromYM/toYM diretamente. Nunca retorna undefined (base para lazy useState).
function rangeFromPreset(selectedMonth, preset) {
  var parts = String(selectedMonth || '').split('-');
  var y = parseInt(parts[0], 10) || new Date().getFullYear();
  var m = parseInt(parts[1], 10) || 1;

  if (preset === 'ano') {
    return [y + '-01', y + '-12'];
  }

  var back = preset === '12m' ? 11 : preset === '6m' ? 5 : 2; // default '3m'
  var sy = y, sm = m - back;
  while (sm < 1) { sm += 12; sy -= 1; }
  var from = sy + '-' + String(sm).padStart(2, '0');
  return [from, selectedMonth];
}

// ymShortLabel: 'YYYY-MM' -> 'Mmm YYYY' reusando TX_MONTHS_LBL (idioma dos
// tabs de mes), para exibir o rotulo do intervalo de range no lugar de lbl.long.
function ymShortLabel(ym) {
  var parts = String(ym || '').split('-');
  var idx = (parseInt(parts[1], 10) || 1) - 1;
  return (TX_MONTHS_LBL[idx] || '') + ' ' + (parts[0] || '');
}

// Texto curto do período para o botão: "Ano 2026", "Out–Dez", "Nov/26–Jan/27".
function periodoCurto(fromYM, toYM, preset) {
  var a = String(fromYM).split('-'), b = String(toYM).split('-');
  var ma = TX_MONTHS_LBL[parseInt(a[1], 10) - 1], mb = TX_MONTHS_LBL[parseInt(b[1], 10) - 1];
  if (preset === 'ano') return 'Ano ' + a[0];
  if (fromYM === toYM) return ma + '/' + a[0].slice(2);
  if (a[0] !== b[0]) return ma + '/' + a[0].slice(2) + '–' + mb + '/' + b[0].slice(2);
  return ma + '–' + mb;
}

// Busca por valor como a pessoa lê: "12,00", "1.200,00" ou "1200".
function txCasaValor(t, q) {
  var limpo = q.replace(/r\$|\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '');
  if (!/^[-−+]?\d[\d.,]*$/.test(limpo)) return false;
  limpo = limpo.replace(/[-−+]/, '').replace(',', '.');
  return Math.abs(Number(t.val) || 0).toFixed(2).indexOf(limpo) >= 0;
}

// csvSafeCell: neutraliza CSV-injection (T-09-CSV, finding #1 [HIGH] do
// 09-REVIEWS). Qualquer celula user-controlled que comece com =, +, -, @ e'
// interpretada como formula pelo Excel/LibreOffice ao abrir o CSV — prefixa
// com aspa simples para forcar leitura como texto, sem descartar o dado.
function csvSafeCell(s) {
  var str = String(s == null ? '' : s);
  return /^[=+\-@]/.test(str) ? ("'" + str) : str;
}

// ─── Import: dedupe + resolução de destino (IMP-01/IMP-02, D-09..D-12) ──
// dedupeKey: chave normalizada description+value+date (D-09) — dia exato,
// sem tolerância (D-10). Usada tanto sobre transações já existentes
// (buildDedupeIndex) quanto sobre linhas recém-parseadas do CSV/OFX (mesmo
// formato YYYY-MM-DD dos dois lados, para a comparação bater).
function dedupeKey(tx) {
  var desc = String((tx && tx.desc) || '').trim().toLowerCase().replace(/\s+/g, ' ');
  // WR-03: preserva o SINAL — um +R$100 (estorno) e um −R$100 (compra) não são
  // a mesma transação e não devem colapsar na mesma chave.
  var cents = Math.round(Number(tx && tx.val) * 100);
  var day = String((tx && tx.date) || '').slice(0, 10);
  // WR-03: inclui a identidade da conta/cartão — a mesma compra em dois cartões
  // distintos (ex.: Uber em dois cartões) é legítima e não deve ser marcada como
  // duplicata. `acct` do lado existente vem de card_id/account_id (fides-store);
  // do lado importado vem do destino resolvido (resolveRowForImport).
  var acct = String((tx && tx.acct) || '');
  return desc + '|' + cents + '|' + day + '|' + acct;
}

function buildDedupeIndex(transactions) {
  return new Set((transactions || []).map(dedupeKey));
}

// IMPORT_DEST_ORIGEM: valor sentinel do dropdown de destino que significa "usar
// a origem de cada linha do arquivo" (resolução POR LINHA por acctNameRaw). Um
// id real de conta/cartão sobrepõe (força todas as linhas para esse destino).
var IMPORT_DEST_ORIGEM = '__origem__';

// resolveRowForImport: resolve o destino (conta/cartão) e o mês/fatura POR LINHA
// (D-11/D-12, G1/G2). Quando `fallbackDestId` é um id real, ele força o destino
// de TODAS as linhas (override do modal). Quando é o sentinel de "origem do
// arquivo" (ou ausente), o destino de cada linha é resolvido a partir de
// `row.acctNameRaw` casando por NOME contra accounts (primeiro) e depois cards —
// é isso que faz o reimport do próprio export casar a tx existente (dedupeKey
// inclui `acct`, WR-03) e ser marcado como duplicata mesmo p/ compra de cartão
// pendente. O status é sempre EXPLÍCITO (nunca `undefined` → nunca cai no
// fallback 'cleared'/pago do txToRow, G2): 'arquivo' respeita row.status, senão
// usa o modo escolhido. Espelha o padrão FIX-EDIT-MES (Pitfall 6): o mês já sai
// calculado, sem depender do recálculo só-live do txToRow.
function resolveRowForImport(row, fallbackDestId, accounts, cards, statusMode) {
  var destId = null;
  // Override explícito: usuário escolheu uma conta/cartão → força TODAS as linhas.
  if (fallbackDestId && fallbackDestId !== IMPORT_DEST_ORIGEM) {
    destId = fallbackDestId;
  } else {
    // "Da origem do arquivo": resolve o destino da própria linha por acctNameRaw.
    var raw = String(row.acctNameRaw || '').trim().toLowerCase();
    if (raw) {
      var mAcct = (accounts || []).find(function(a) { return String(a.name || '').trim().toLowerCase() === raw; });
      if (mAcct) destId = mAcct.id;
      if (!destId) {
        var mCard = (cards || []).find(function(c) { return String(c.name || '').trim().toLowerCase() === raw; });
        if (mCard) destId = mCard.id;
      }
    }
    if (!destId) {
      destId = ((accounts || [])[0] && (accounts || [])[0].id) || ((cards || [])[0] && (cards || [])[0].id);
    }
  }
  var cardIdSet = new Set((cards || []).map(function(c) { return c.id; }));
  var isCard = cardIdSet.has(destId);
  var mes = row.mesFromCsv;
  if (isCard) {
    var card = (cards || []).find(function(c) { return c.id === destId; });
    if (card) {
      var mesCalc = window.mesFaturaFor(row.d, card, row.ano);
      if (mesCalc) mes = mesCalc;
    }
  }
  // Status explícito (G2): 'arquivo'/ausente → status real da linha; senão o modo.
  var status = (!statusMode || statusMode === 'arquivo') ? (row.status || 'pendente') : statusMode;
  return Object.assign({}, row, {
    acct: destId,
    mes: mes,
    card_id: isCard ? destId : undefined,
    status: status,
  });
}

// parseBRNumber: normaliza valor monetário aceitando tanto o formato agrupado
// brasileiro (`1.450,00` → `.` é separador de milhar, `,` é decimal) quanto o
// formato sem agrupamento do próprio export do app (`5417,00`) e o formato
// ponto-decimal (`-12.50` / OFX `-54.17`). Só remove os pontos de milhar quando
// AMBOS `.` e `,` estão presentes; caso contrário só converte a vírgula decimal.
// Preserva o sinal negativo (CR-01 — evita corromper valores ≥ R$ 1.000).
function parseBRNumber(s) {
  var str = String(s == null ? '' : s).trim();
  if (str.indexOf('.') >= 0 && str.indexOf(',') >= 0) {
    str = str.replace(/\./g, '').replace(',', '.');
  } else {
    str = str.replace(',', '.');
  }
  return parseFloat(str);
}

// splitCsvLine: tokenizer que respeita campos entre aspas (WR-02). O export do
// app envolve `desc` em aspas justamente porque pode conter o separador `;`
// (ex.: descrição com ponto-e-vírgula). Um `line.split(sep)` cru deslocaria
// todas as colunas seguintes (val/status/recur). Trata o campo entre aspas como
// atômico e desescapa `""` → `"`, espelhando o formato exportado.
function splitCsvLine(line, sep) {
  var out = [], cur = '', inQ = false;
  for (var i = 0; i < line.length; i++) {
    var ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === sep && !inQ) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map(function (c) { return c.trim(); });
}

// parseCsvRows / parseOfxRows: extraem as linhas do arquivo em objetos puros,
// SEM gravar nada (IMP-01) — a gravação só acontece na confirmação do
// ImportPreviewModal, via handleImportConfirm. `date` (YYYY-MM-DD) é montada
// a partir do próprio arquivo (nunca de selectedMonth) para o dedupe (D-09) e
// para resolveRowForImport casarem no mesmo formato.
function parseCsvRows(text, categories) {
  var lines = String(text || '').split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return { rows: [], errors: 0 };
  var sep = lines[0].includes(';') ? ';' : ',';
  var nowY = new Date().getFullYear();
  var rows = [];
  var errors = 0;
  lines.slice(1).forEach(function(line, i) {
    var cols = splitCsvLine(line, sep);
    var d = cols[0], desc = cols[1], cat = cols[2], acctNameRaw = cols[3], valStr = cols[4], status = cols[5], recur = cols[6];
    if (!desc || !valStr) { errors++; return; }
    var valRaw = parseBRNumber(valStr);
    if (isNaN(valRaw)) { errors++; return; }
    var catEntry = Object.entries(categories || {}).find(function(entry) {
      return (entry[1].label || '').toLowerCase() === (cat || '').toLowerCase();
    });
    var catKey = catEntry ? catEntry[0] : 'outros';
    var parts = String(d || '').split('/');
    var dd = String(parts[0] || new Date().getDate()).padStart(2, '0');
    var mm = String(parts[1] || (new Date().getMonth() + 1)).padStart(2, '0');
    // Sem ano no CSV: infere (extrato é passado). Ano com 2 dígitos vira 20xx.
    var anoCsv = parseInt(parts[2], 10);
    if (anoCsv > 0 && anoCsv < 100) anoCsv += 2000;
    var ano = anoCsv || (parts[0] && parts[1]
      ? inferirAnoDDMM(parseInt(dd, 10), parseInt(mm, 10), 'passado')
      : nowY);
    rows.push({
      _key: i,
      desc: desc,
      val: valRaw,
      cat: catKey,
      d: dd + '/' + mm,
      ano: ano,
      date: ano + '-' + mm + '-' + dd,
      mesFromCsv: ano + '-' + mm,
      acctNameRaw: acctNameRaw || '',
      status: status === 'pago' ? 'pago' : 'pendente',
      recur: recur || null,
    });
  });
  return { rows: rows, errors: errors };
}

function parseOfxRows(text) {
  var blocks = String(text || '').match(/<STMTTRN>[\s\S]*?<\/STMTTRN>/gi) || [];
  var getTag = function(block, tag) {
    var m = block.match(new RegExp('<' + tag + '>([^<\n\r]+)', 'i'));
    return m ? m[1].trim() : '';
  };
  var nowY = new Date().getFullYear();
  var rows = [];
  var errors = 0;
  blocks.forEach(function(block, i) {
    var memo = getTag(block, 'MEMO') || getTag(block, 'NAME') || '';
    var amtStr = getTag(block, 'TRNAMT');
    var dtRaw = getTag(block, 'DTPOSTED');
    if (!memo || !amtStr) { errors++; return; }
    var amt = parseBRNumber(amtStr);
    if (isNaN(amt)) { errors++; return; }
    var yyyy = dtRaw.slice(0, 4) || String(nowY);
    var mm = dtRaw.slice(4, 6) || '01';
    var dd = dtRaw.slice(6, 8) || '01';
    rows.push({
      _key: i,
      desc: memo,
      val: amt,
      cat: 'outros',
      d: dd + '/' + mm,
      ano: parseInt(yyyy, 10),
      date: yyyy + '-' + mm + '-' + dd,
      mesFromCsv: yyyy + '-' + mm,
      acctNameRaw: '',
      status: 'pendente',
      recur: null,
    });
  });
  return { rows: rows, errors: errors };
}

// ─── Grupos por conta ou categoria (24-TX1) ─────────────────────
// Funções puras. Agrupa TODO o filtro, por id, e só depois a tela decide
// quantas linhas mostrar. Antes o corte em páginas vinha primeiro e a visão por
// conta só mostrava os bancos dos primeiros lançamentos, com total parcial.
var GRUPO_PASSO = 20;
var LISTA_PASSO = 50;
function txCent(v) { return Math.round((Number(v) || 0) * 100) || 0; }
// Mais novo primeiro: data, criação, id (ordem sempre igual).
function txMaisNovo(a, b) {
  var ka = txSortKey(a), kb = txSortKey(b);
  if (ka !== kb) return ka < kb ? 1 : -1;
  var ca = String(a.createdAt || ''), cb = String(b.createdAt || '');
  if (ca !== cb) return ca < cb ? 1 : -1;
  var ia = String(a._id || ''), ib = String(b._id || '');
  return ia < ib ? -1 : ia > ib ? 1 : 0;
}
function txSemCategoria(t, categories) {
  return !t.isTransfer && (!t.cat || t.cat === 'outros' || !categories[t.cat]);
}
// Movimentações ficam fora de `resultado` (vão em movIn/movOut), então a soma
// dos grupos é igual ao Resultado do topo. Valores em centavos.
function agruparTx(lista, modo, accounts, cards, categories) {
  var origem = {};
  accounts.forEach(function(a) {
    origem[a.id] = { chave: 'conta:' + a.id, nome: a.name || 'Conta', bank: a.bank, cartao: false,
      etiqueta: a.purpose === 'reserva' ? 'Reserva' : a.purpose === 'investimento' ? 'Investimento' : '' };
  });
  cards.forEach(function(c) {
    origem[c.id] = { chave: 'cartao:' + c.id, nome: c.name || 'Cartão', bank: c.bank, cartao: true, etiqueta: 'Cartão' };
  });
  var mapa = {}, grupos = [];
  lista.forEach(function(t) {
    var info;
    if (modo === 'conta') {
      info = origem[t.acct] || { chave: 'sem-conta', nome: 'Sem conta', fim: true };
    } else if (t.isTransfer) {
      info = { chave: 'mov', nome: 'Movimentações', fim: true };
    } else if (txSemCategoria(t, categories)) {
      info = { chave: 'cat:outros', nome: 'Sem categoria', cat: 'outros' };
    } else {
      info = { chave: 'cat:' + t.cat, nome: categories[t.cat].label || t.cat, cat: t.cat };
    }
    var g = mapa[info.chave];
    if (!g) {
      g = mapa[info.chave] = Object.assign({ txs: [], resultado: 0, movIn: 0, movOut: 0, nMov: 0 }, info);
      grupos.push(g);
    }
    g.txs.push(t);
    var c = txCent(t.val);
    if (t.isTransfer) {
      g.nMov++;
      if (c > 0) g.movIn += c; else g.movOut -= c;
    } else g.resultado += c;
  });
  grupos.forEach(function(g) { g.txs.sort(txMaisNovo); });
  grupos.sort(function(a, b) {
    if (!!a.fim !== !!b.fim) return a.fim ? 1 : -1;
    // Categoria: maior gasto primeiro. Conta: A a Z, conta antes do cartão.
    if (modo === 'categoria' && a.resultado !== b.resultado) return a.resultado - b.resultado;
    return a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' })
      || (a.cartao ? 1 : 0) - (b.cartao ? 1 : 0)
      || (a.chave < b.chave ? -1 : a.chave > b.chave ? 1 : 0);
  });
  return grupos;
}
function fmtCentSinal(c) { return c === 0 ? fmtBRL(0) : window.FidesCalc.fmtSinal(c / 100); }

// O que avisar e em que ordem apagar uma seleção. `recibos` = cardInvoices do
// store. Regras do servidor (delete_transaction): transferência apaga as duas
// pontas; pagamento de fatura desfaz a fatura e leva a linha "restante" junto;
// a linha "restante" sozinha é recusada.
function planejarExclusao(txs, recibos) {
  var pagamento = {}, restante = {}, quitada = {};
  Object.keys(recibos || {}).forEach(function(k) {
    var inv = recibos[k] || {};
    if (inv.payment_tx_id) pagamento[inv.payment_tx_id] = inv;
    if (inv.gap_tx_id) restante[inv.gap_tx_id] = inv;
    (inv.settled_tx_ids || []).forEach(function(id) { quitada[id] = inv; });
  });
  var marcados = {};
  txs.forEach(function(t) { marcados[t._id] = true; });
  var plano = { passos: [], nPagamento: 0, nQuitada: 0, nTransfer: 0, nBloqueada: 0 };
  var porTransf = {};
  txs.forEach(function(t) {
    var id = t._id;
    if (pagamento[id]) {
      var passoPg = { id: id, itens: 1, pagamento: true };
      if (pagamento[id].gap_tx_id && marcados[pagamento[id].gap_tx_id]) passoPg.itens++;
      plano.nPagamento++;
      plano.passos.push(passoPg);
    } else if (restante[id]) {
      if (!marcados[restante[id].payment_tx_id]) plano.nBloqueada++;
    } else if (t.transferGroup) {
      if (porTransf[t.transferGroup]) { porTransf[t.transferGroup].itens++; return; }
      plano.nTransfer++;
      plano.passos.push(porTransf[t.transferGroup] = { id: id, itens: 1 });
    } else {
      if (quitada[id] && !marcados[quitada[id].payment_tx_id]) plano.nQuitada++;
      plano.passos.push({ id: id, itens: 1 });
    }
  });
  // Pagamentos primeiro: desfazer a fatura libera as compras dela.
  plano.passos.sort(function(a, b) { return (b.pagamento ? 1 : 0) - (a.pagamento ? 1 : 0); });
  plano.itens = plano.passos.reduce(function(n, p) { return n + p.itens; }, 0);
  return plano;
}

// ─── Persistencia page-local (TX-06) ────────────────────────────
// fides:tx.state guarda so preferencias de visualizacao de Transacoes
// (sort/filtro/range) — NUNCA o selectedMonth global, que e'
// compartilhado por Dashboard/Orcamento/PlnMesInsights (finding #2 do
// 09-REVIEWS). JSON.parse/localStorage sempre dentro de try/catch (T-09-LS —
// dado corrompido nao pode quebrar o app).
var TX_STATE_KEY = 'fides:tx.state';
var TX_TIPOS = ['todas', 'receitas', 'despesas', 'pendentes', 'pagas', 'fixas', 'semcat', 'movimentacoes'];
// Só devolve valores que a tela conhece: preferência antiga ou corrompida cai
// no padrão. pageSize (24-TX2: saiu da tela) é ignorado.
function normalizeTxState(raw) {
  var s = raw && typeof raw === 'object' ? raw : {};
  var um = function(v, lista, padrao) { return lista.indexOf(v) >= 0 ? v : padrao; };
  var ym = function(v) { return typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : null; };
  var adv = s.advFilters && typeof s.advFilters === 'object' ? s.advFilters : {};
  var ids = function(v) { return Array.isArray(v) ? v.filter(function(x) { return typeof x === 'string'; }) : []; };
  var sortBy = um(s.sortBy, ['data', 'categoria', 'conta', 'valor'], 'data');
  var de = ym(s.fromYM), ate = ym(s.toYM);
  return {
    sortBy: sortBy,
    // "Menor valor primeiro" saiu da tela: vira "Maior valor".
    sortOrder: sortBy === 'data' && s.sortOrder === 'asc' ? 'asc' : 'desc',
    filterType: um(s.filterType, TX_TIPOS, 'todas'),
    advFilters: {
      categoriasSelected: ids(adv.categoriasSelected),
      contasSelected: ids(adv.contasSelected),
      recurring: um(adv.recurring, ['all', 'recurring', 'oneTime'], 'all'),
    },
    rangeMode: s.rangeMode === true,
    rangePreset: um(s.rangePreset, ['3m', '6m', '12m', 'ano', 'custom'], '3m'),
    fromYM: de && ate && de <= ate ? de : null,
    toYM: de && ate && de <= ate ? ate : null,
  };
}
function readTxState() {
  var raw = null;
  try { raw = JSON.parse(localStorage.getItem(TX_STATE_KEY)); } catch (_) {}
  return normalizeTxState(raw);
}
function writeTxState(obj) {
  try {
    localStorage.setItem(TX_STATE_KEY, JSON.stringify(obj));
  } catch (_) {
    // localStorage indisponivel/quota excedida — falha silenciosa, sem quebrar o app
  }
}

// ─── Modal de filtros avancados (bottom sheet) ──────────────────
// Tipos que não cabem nos quatro botões da barra. Um por vez.
var TX_TIPO_EXTRA = {
  pagas:         { rotulo: 'Só pagas',          volta: 'despesas' },
  fixas:         { rotulo: 'Só contas fixas',   volta: 'despesas' },
  movimentacoes: { rotulo: 'Só movimentações',  volta: 'todas' },
  semcat:        { rotulo: 'Sem categoria',     volta: 'todas' },
};
function TxAdvFiltersModal({ open, onClose, filters, tipo, tipos, onApply, categories, accounts, cards }) {
  var initial = filters || { categoriasSelected: [], contasSelected: [], recurring: 'all' };
  var [draft, setDraft] = React.useState(initial);
  var [draftTipo, setDraftTipo] = React.useState(null);

  React.useEffect(function() {
    if (!open) return undefined;
    setDraft(filters || { categoriasSelected: [], contasSelected: [], recurring: 'all' });
    setDraftTipo(TX_TIPO_EXTRA[tipo] ? tipo : null);
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('keydown', onKey);
    return function() { document.removeEventListener('keydown', onKey); };
  }, [open]);

  if (!open) return null;

  function toggleCat(id) {
    var list = draft.categoriasSelected.indexOf(id) >= 0
      ? draft.categoriasSelected.filter(function(x) { return x !== id; })
      : draft.categoriasSelected.concat([id]);
    setDraft(Object.assign({}, draft, { categoriasSelected: list }));
  }
  function toggleAcct(id) {
    var list = draft.contasSelected.indexOf(id) >= 0
      ? draft.contasSelected.filter(function(x) { return x !== id; })
      : draft.contasSelected.concat([id]);
    setDraft(Object.assign({}, draft, { contasSelected: list }));
  }
  function toggleAllCards() {
    var cardIds = (cards || []).map(function(c) { return c.id; });
    var allOn = cardIds.length > 0 && cardIds.every(function(id) {
      return draft.contasSelected.indexOf(id) >= 0;
    });
    var list;
    if (allOn) {
      list = draft.contasSelected.filter(function(id) { return cardIds.indexOf(id) < 0; });
    } else {
      list = draft.contasSelected.slice();
      cardIds.forEach(function(id) {
        if (list.indexOf(id) < 0) list.push(id);
      });
    }
    setDraft(Object.assign({}, draft, { contasSelected: list }));
  }
  function clearAll() {
    var cleared = { categoriasSelected: [], contasSelected: [], recurring: 'all' };
    setDraft(cleared);
    setDraftTipo(null);
    onApply(cleared, 'todas');
    onClose();
  }

  var catEntries = Object.entries(categories);
  var safeAccountsList = accounts || [];
  var safeCardsList = cards || [];
  var allCardsSelected = safeCardsList.length > 0 && safeCardsList.every(function(c) {
    return draft.contasSelected.indexOf(c.id) >= 0;
  });

  return (
    <div className="fds-tx-adv-backdrop" onClick={onClose}>
      <div className="fds-tx-adv-sheet" role="dialog" aria-modal="true" aria-label="Filtros" onClick={function(e) { e.stopPropagation(); }}>
        <header className="fds-tx-adv-head">
          <h2 className="fds-tx-adv-title">Filtros</h2>
          <button className="fds-tx-adv-close" onClick={onClose} aria-label="Fechar">
            <Icon.X size={16}/>
          </button>
        </header>

        <div className="fds-tx-adv-body">
          <section className="fds-tx-adv-section">
            <h3 className="fds-tx-adv-label">Mostrar só</h3>
            <div className="fds-tx-adv-chips">
              {tipos.map(function(x) {
                var on = draftTipo === x.k;
                return (
                  <button key={x.k} type="button" aria-pressed={on}
                          className={'fds-chip' + (on ? ' on' : '')}
                          onClick={function() { setDraftTipo(on ? null : x.k); }}>
                    {x.l}
                  </button>
                );
              })}
            </div>
            <p className="fds-tx-adv-nota">Movimentação é dinheiro que mudou de lugar entre suas contas, inclusive pagamento de fatura. Não conta como receita nem despesa.</p>
          </section>

          <section className="fds-tx-adv-section">
            <h3 className="fds-tx-adv-label">Categorias</h3>
            <div className="fds-tx-adv-chips">
              {catEntries.map(function(entry) {
                var k = entry[0], c = entry[1];
                var on = draft.categoriasSelected.indexOf(k) >= 0;
                return (
                  <button key={k} type="button"
                          className={'fds-chip' + (on ? ' on' : '')}
                          onClick={function() { toggleCat(k); }}>
                    <span className="fds-tx-adv-cat-emoji">{c.emoji || '·'}</span>
                    {c.label}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="fds-tx-adv-section">
            <h3 className="fds-tx-adv-label">Contas</h3>
            <div className="fds-tx-adv-chips">
              {safeAccountsList.map(function(a) {
                var on = draft.contasSelected.indexOf(a.id) >= 0;
                return (
                  <button key={a.id} type="button"
                          className={'fds-chip' + (on ? ' on' : '')}
                          onClick={function() { toggleAcct(a.id); }}>
                    <span className="fds-tx-adv-acct-dot" style={{ background: a.color || 'var(--ink-3)' }}/>
                    {a.name}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="fds-tx-adv-section">
            <div className="fds-tx-adv-label-row">
              <h3 className="fds-tx-adv-label">Cartões</h3>
              {safeCardsList.length > 0 && (
                <button type="button" className="fds-tx-adv-selall" onClick={toggleAllCards}>
                  {allCardsSelected ? 'Desmarcar todos os cartões' : 'Selecionar todos os cartões'}
                </button>
              )}
            </div>
            <div className="fds-tx-adv-chips">
              {safeCardsList.map(function(a) {
                var on = draft.contasSelected.indexOf(a.id) >= 0;
                return (
                  <button key={a.id} type="button"
                          className={'fds-chip' + (on ? ' on' : '')}
                          onClick={function() { toggleAcct(a.id); }}>
                    <span className="fds-tx-adv-acct-dot" style={{ background: a.color || 'var(--ink-3)' }}/>
                    {a.name}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="fds-tx-adv-section">
            <h3 className="fds-tx-adv-label">Recorrência</h3>
            <div className="fds-tx-adv-radio-group">
              {[
                { value: 'all', label: 'Todas' },
                { value: 'recurring', label: 'Apenas recorrentes' },
                { value: 'oneTime', label: 'Apenas únicas' },
              ].map(function(opt) {
                return (
                  <label key={opt.value} className="fds-tx-adv-radio">
                    <input type="radio" name="tx-adv-recur" value={opt.value}
                           checked={draft.recurring === opt.value}
                           onChange={function() {
                             setDraft(Object.assign({}, draft, { recurring: opt.value }));
                           }}/>
                    <span>{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </section>
        </div>

        <footer className="fds-tx-adv-foot">
          <button type="button" className="fds-btn-ghost" onClick={clearAll}>
            Limpar filtros
          </button>
          <button type="button" className="fds-btn-primary"
                  onClick={function() {
                    var saiu = !draftTipo && TX_TIPO_EXTRA[tipo];
                    onApply(draft, draftTipo || (saiu ? saiu.volta : tipo));
                    onClose();
                  }}>
            <Icon.Check size={14}/> Aplicar
          </button>
        </footer>
      </div>
    </div>
  );
}

// ─── Componente principal ──────────────────────────────────────
// Uma linha da lista. Fora de Transacoes e com React.memo: marcar um item não
// redesenha os outros.
const TxLinha = React.memo(function TxLinha({ t, cat, origem, marcada, selecionando, comAno, onMarcar, onEditar }) {
  var c = cat || { label: t.cat, tint: 'var(--muted-2)', emoji: '🏷️' };
  var neg = t.val < 0;
  var pos = t.val > 0;
  var isTransfer = !!t.isTransfer;
  var amtClass = 'fds-tx-v2-card-amt' + (neg ? ' neg' : pos ? ' pos' : '');
  return (
    <div className={'fds-tx-v2-card'
                    + (marcada ? ' selected' : '')
                    + (isTransfer ? ' transfer' : '')
                    + (t._new ? ' is-new' : '')}
         onClick={function(e) {
           if (e.target.closest('.fds-tx-v2-card-check')) return;
           if (e.target.closest('.fds-tx-v2-card-menu')) return;
           // Com "Selecionar" ligado, tocar no lançamento marca em vez de abrir.
           if (selecionando) onMarcar(t._id); else onEditar(t);
         }}>
      <label className="fds-tx-v2-card-check"
             onClick={function(e) { e.stopPropagation(); }}>
        <input type="checkbox" className="fds-cbx"
               checked={marcada}
               onChange={function() { onMarcar(t._id); }}
               aria-label={'Selecionar ' + (t.desc || 'transação')}/>
      </label>

      <div className="fds-tx-v2-card-avatar"
           style={{ background: 'color-mix(in oklab, ' + (c.tint || 'var(--muted-2)') + ' 18%, transparent)' }}>
        <CategoryAvatar cat={t.cat} size={28}/>
      </div>

      <div className="fds-tx-v2-card-main">
        <div className="fds-tx-v2-card-row1">
          <button type="button" className="fds-tx-v2-card-desc">{t.desc}</button>
          <span className={amtClass}>
            {pos ? '+' : neg ? '−' : '↔'} R$&nbsp;
            {Math.abs(t.val).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
          </span>
        </div>

        <div className="fds-tx-v2-card-row2">
          {t.status === 'pago' && (
            <span className="fds-tx-v2-card-pago" title="Pago" role="img" aria-label="Pago"><Icon.Check size={12}/></span>
          )}
          {t.status === 'pendente' && (
            <span className="fds-tx-v2-badge status-pendente">
              <Icon.Clock size={10}/> Pendente
            </span>
          )}
          {t.status === 'agendado' && (
            <span className="fds-tx-v2-badge status-agendado">
              <Icon.Calendar size={10}/> Agendado
            </span>
          )}
          <span className="fds-tx-v2-card-meta">
            <span className="fds-tx-v2-card-dot" style={{ background: c.tint || 'var(--muted-2)' }}/>
            {c.label}
          </span>

          {origem && (
            <span className="fds-tx-v2-card-meta fds-tx-v2-card-origem">
              {acharBanco(origem.bank, origem.name)
                ? <BankLogo bank={origem.bank} name={origem.name} size={16} radius={4}/>
                : origem.kind === 'cartao'
                ? <Icon.Card size={11}/>
                : <span className="fds-tx-v2-card-dot" style={{ background: origem.color }}/>}
              {origem.name}
            </span>
          )}

          <span className="fds-tx-v2-card-meta fds-tx-v2-card-date">
            {comAno && t.date ? t.date.slice(8, 10) + '/' + t.date.slice(5, 7) + '/' + t.date.slice(2, 4) : t.d}
          </span>

          {t.recur && (
            <span className="fds-tx-v2-badge recur">
              <Icon.Refresh size={10}/> {t.recur}
            </span>
          )}
          {t.sub && <span className="fds-tx-v2-badge sub">{t.sub}</span>}
        </div>
      </div>

      <button type="button" className="fds-tx-v2-card-menu"
              aria-label="Editar transação"
              onClick={function(e) {
                e.stopPropagation();
                onEditar(t);
              }}>
        <Icon.Dots size={15}/>
      </button>
    </div>
  );
});

// Grupo de um banco, cartão ou categoria: cabeçalho com o total do grupo
// inteiro e, aberto, as linhas aos poucos.
function TxGrupo({ g, idx, aberto, limite, nMarcados, soMov, onAlternar, onMais, linha }) {
  var corpoId = 'tx-grupo-' + idx;
  var faltam = g.txs.length - limite;
  var soTemMov = g.nMov === g.txs.length;
  return (
    <section className="fds-tx-v2-grupo">
      <h3 className={'fds-tx-v2-grupo-h' + (aberto ? ' preso' : '')}>
        <button type="button" className={'fds-tx-v2-group' + (aberto ? ' aberto' : '')}
                aria-expanded={aberto} aria-controls={corpoId}
                onClick={function(e) {
                  // Fechar com o cabeçalho preso no topo: volta ao começo do grupo,
                  // senão a tela pula para o meio de outro banco.
                  var h = e.currentTarget.parentNode, sec = h.parentNode;
                  if (aberto && h.getBoundingClientRect().top > sec.getBoundingClientRect().top + 1) sec.scrollIntoView({ block: 'start' });
                  onAlternar();
                }}>
          {g.cat ? <CategoryAvatar cat={g.cat} size={28}/>
            : g.fim ? <span className="fds-tx-v2-group-emoji" aria-hidden="true">{g.chave === 'mov' ? '🔁' : '❔'}</span>
            : <BankLogo bank={g.bank} name={g.nome} size={28} radius={7}/>}
          <span className="fds-tx-v2-group-left">
            <span className="fds-tx-v2-group-name">
              {g.nome}{g.etiqueta && g.nome.toLowerCase().indexOf(g.etiqueta.toLowerCase()) < 0 && <span className="fds-tx-v2-group-tag">{g.etiqueta}</span>}
            </span>
            <span className="fds-tx-v2-group-count">
              {g.txs.length} lançamento{g.txs.length === 1 ? '' : 's'}
              {nMarcados > 0 && <strong> · {nMarcados} marcado{nMarcados === 1 ? '' : 's'}</strong>}
            </span>
          </span>
          {soMov ? (
            <span className="fds-tx-v2-group-mov">
              <span>entrou {fmtBRL(g.movIn / 100)}</span><span>saiu {fmtBRL(g.movOut / 100)}</span>
            </span>
          ) : soTemMov ? (
            <span className="fds-tx-v2-group-count">{g.chave === 'mov' ? 'fora da soma' : 'só movimentações'}</span>
          ) : (
            <span className="fds-tx-v2-group-total" style={{ color: g.resultado >= 0 ? 'var(--ok)' : 'var(--bad)' }}>
              {fmtCentSinal(g.resultado)}
            </span>
          )}
          <span className="fds-tx-v2-group-seta" aria-hidden="true"><Icon.Down size={14}/></span>
        </button>
      </h3>
      <div id={corpoId} hidden={!aberto}>
        {aberto && g.nMov > 0 && !soMov && (
          <div className="fds-tx-v2-group-nota">
            Movimentações: entrou {fmtBRL(g.movIn / 100)} · saiu {fmtBRL(g.movOut / 100)} (fora da soma)
          </div>
        )}
        {aberto && g.txs.slice(0, limite).map(linha)}
        {aberto && faltam > 0 && (
          <button type="button" className="fds-tx-v2-mais" onClick={onMais}>
            Mostrar mais {Math.min(GRUPO_PASSO, faltam)} ({faltam === 1 ? 'falta 1' : 'faltam ' + faltam})
          </button>
        )}
      </div>
    </section>
  );
}

function Transacoes({ variant, onAdd }) {
  const { monthTransactions, rangeTransactions, spendByCategoryRange, transactions, categories, selectedMonth, setSelectedMonth, monthLabel, addTransaction, addTransactions, updateTransaction, deleteTransactions, cardInvoices, accountsPicker: accounts, cards, resumoMes, rendaBase } = useFides();
  // 24-TX2: folha aberta ('meses' | 'organizar' | 'arquivos' | null).
  const [folha, setFolha] = React.useState(null);
  const [inicial] = React.useState(readTxState); // lê e valida uma vez só
  const quemAbriu = React.useRef(null);
  // ─── Persistencia page-local (TX-06): todos os useState abaixo que compoem
  // o snapshot persistido usam lazy initializer lendo readTxState(), com
  // fallback ao default anterior. NUNCA hidrata/restaura selectedMonth (global).
  const [sortBy, setSortBy] = React.useState(inicial.sortBy);         // data | categoria | conta | valor
  const [sortOrder, setSortOrder] = React.useState(inicial.sortOrder);    // desc | asc
  // 24-TX1: grupos começam fechados. `abertos` guarda só o que a pessoa abriu
  // ou fechou à mão (chave -> bool); `limites`, quantas linhas cada um mostra.
  const [abertos, setAbertos] = React.useState({});
  const [limites, setLimites] = React.useState({});
  const [filterType, setFilterType] = React.useState(inicial.filterType); // todas | receitas | despesas | pendentes
  const [search, setSearch] = React.useState('');
  const [marcados, setMarcados] = React.useState(new Set()); // Set<tx._id>; a tela usa selectedIds = marcados ∩ filtro
  // 24-TX3: no celular as caixas só aparecem depois de "Selecionar".
  const [selecionando, setSelecionando] = React.useState(false);
  const [advFilterOpen, setAdvFilterOpen] = React.useState(false);
  const [advFilters, setAdvFilters] = React.useState(inicial.advFilters);
  const [bulkCatPicker, setBulkCatPicker] = React.useState(false);
  const [editingTx, setEditingTx] = React.useState(null);
  // importPreview: { rows, fmt, errors } | null — controla o ImportPreviewModal
  // (IMP-01). Declarado incondicional no topo do componente (Rules of Hooks).
  const [importPreview, setImportPreview] = React.useState(null);
  // activeSlice (UX-04): fatia ativa do Donut do modo Periodo, para o centro
  // dinamico. Declarado incondicional no topo (Rules of Hooks) — nunca dentro
  // do bloco {rangeMode && ...}.
  const [activeSlice, setActiveSlice] = React.useState(null);

  // ─── Range mode (TX-03/TX-04): [fromYM, toYM] alimenta lista e analytics ─
  const [rangeMode, setRangeMode] = React.useState(inicial.rangeMode); // false = mes unico (comportamento atual)
  const [rangePreset, setRangePreset] = React.useState(inicial.rangePreset); // 3m | 6m | 12m | ano | custom
  // fromYM/toYM SEMPRE React.useState com lazy init via readTxState() (fallback
  // rangeFromPreset) — nunca undefined no 1o render (monthsInRange faz
  // fromYM.split('-') no store).
  const [fromYM, setFromYM] = React.useState(function() {
    return inicial.fromYM || rangeFromPreset(selectedMonth, rangePreset)[0];
  });
  const [toYM, setToYM] = React.useState(function() {
    return inicial.toYM || rangeFromPreset(selectedMonth, rangePreset)[1];
  });

  // Unico effect que escreve fromYM/toYM: sincroniza com o preset (nao-custom)
  // ou com o mes ancora. Em 'custom' o usuario edita via setFromYM/setToYM direto.
  React.useEffect(function() {
    if (rangePreset !== 'custom') {
      var r = rangeFromPreset(selectedMonth, rangePreset);
      setFromYM(r[0]);
      setToYM(r[1]);
    }
  }, [rangePreset, selectedMonth]);

  // Altura da barra do topo, para o cabeçalho do grupo parar logo abaixo dela.
  const [topoPreso, setTopoPreso] = React.useState(0);
  React.useEffect(function() {
    var mast = document.querySelector('.stu-mast');
    if (!mast) return undefined;
    function medir() {
      var pos = getComputedStyle(mast).position;
      setTopoPreso(pos === 'sticky' || pos === 'fixed' ? Math.floor(mast.getBoundingClientRect().height) : 0);
    }
    medir();
    window.addEventListener('resize', medir);
    var ro = window.ResizeObserver ? new ResizeObserver(medir) : null;
    if (ro) ro.observe(mast);
    return function() { window.removeEventListener('resize', medir); if (ro) ro.disconnect(); };
  }, []);

  // Unico effect que persiste o snapshot page-local (TX-06). Escopo
  // deliberadamente restrito a visualizacao (sort/filtro/range) —
  // NUNCA inclui selectedMonth (mutaria/restauraria o mes global, proibido
  // pelo finding #2 do 09-REVIEWS).
  React.useEffect(function() {
    writeTxState({
      sortBy: sortBy,
      sortOrder: sortOrder,
      filterType: filterType,
      advFilters: advFilters,
      rangeMode: rangeMode,
      rangePreset: rangePreset,
      fromYM: fromYM,
      toYM: toYM,
    });
  }, [sortBy, sortOrder, filterType, advFilters, rangeMode, rangePreset, fromYM, toYM]);

  const refConfirm = window.FidesUI.useConfirm();
  const confirmAction = refConfirm.confirm;
  const ConfirmHost = refConfirm.ConfirmHost;

  const safeAccounts = accounts || [];
  const safeCards = cards || [];

  const lblRaw = monthLabel(selectedMonth);
  const lbl = (lblRaw && typeof lblRaw === 'object')
    ? lblRaw
    : { short: String(lblRaw || selectedMonth), long: String(lblRaw || selectedMonth) };

  // Rotulo do intervalo ativo, usado no controle de range e nos contadores
  // da lista quando rangeMode esta ativo.
  const rangeLabel = ymShortLabel(fromYM) + ' – ' + ymShortLabel(toYM);
  const scopeLabel = rangeMode ? rangeLabel : lbl.long;

  // rangeList: memoizado no consumidor (Pitfall 4) — o store expoe
  // rangeTransactions como React.useCallback (nao useMemo), entao o
  // consumidor precisa cachear por [fromYM, toYM] para nao recomputar a
  // cada render.
  const rangeList = React.useMemo(function() {
    return rangeTransactions(fromYM, toYM);
  }, [rangeTransactions, fromYM, toYM]);

  // Gasto por categoria do período inteiro (D8 de 30/12; antes era só o mês).
  const gastoPeriodo = React.useMemo(function() {
    return rangeMode ? spendByCategoryRange(fromYM, toYM) : [];
  }, [rangeMode, spendByCategoryRange, fromYM, toYM]);
  const totalGasto = gastoPeriodo.reduce(function(s, d) { return s + d.val; }, 0);

  const baseList = rangeMode ? rangeList : monthTransactions;

  const flow = baseList.filter(function(t) { return !t.isTransfer; });

  // ─── Filtragem ─────────────────────────────────────────────
  const filtered = React.useMemo(function() {
    var result = baseList.slice();

    if (filterType === 'receitas') {
      result = result.filter(function(t) { return !t.isTransfer && t.val > 0; });
    } else if (filterType === 'despesas') {
      result = result.filter(function(t) { return !t.isTransfer && t.val < 0; });
    } else if (filterType === 'pendentes') {
      // "Em aberto" (glossário, Phase 19): só despesas, pendentes ou agendadas.
      result = result.filter(function(t) { return !t.isTransfer && t.val < 0 && (t.status === 'pendente' || t.status === 'agendado'); });
    } else if (filterType === 'pagas') {
      // 24-A4: Pagas + Em aberto = Despesas.
      result = result.filter(function(t) { return !t.isTransfer && t.val < 0 && !(t.status === 'pendente' || t.status === 'agendado'); });
    } else if (filterType === 'fixas') {
      // Atalho "Contas fixas": despesas de Compromissos ou marcadas como recorrentes.
      result = result.filter(function(t) { return !t.isTransfer && t.val < 0 && (!!t.commitmentId || !!t.recur); });
    } else if (filterType === 'semcat') {
      result = result.filter(function(t) { return !t.isTransfer && (!t.cat || t.cat === 'outros' || !categories[t.cat]); });
    } else if (filterType === 'movimentacoes') {
      result = result.filter(function(t) { return t.isTransfer; });
    }

    if (search) {
      var q = search.trim().toLowerCase();
      result = result.filter(function(t) {
        var inDesc = (t.desc || '').toLowerCase().indexOf(q) >= 0;
        var inVal = txCasaValor(t, q);
        var catLbl = (categories[t.cat] && categories[t.cat].label) || t.cat || '';
        var inCat = catLbl.toLowerCase().indexOf(q) >= 0;
        return inDesc || inVal || inCat;
      });
    }

    if (advFilters.categoriasSelected.length > 0) {
      result = result.filter(function(t) {
        return advFilters.categoriasSelected.indexOf(t.cat) >= 0;
      });
    }
    if (advFilters.contasSelected.length > 0) {
      result = result.filter(function(t) {
        return advFilters.contasSelected.indexOf(t.acct) >= 0;
      });
    }
    if (advFilters.recurring === 'recurring') {
      result = result.filter(function(t) { return !!t.recur; });
    } else if (advFilters.recurring === 'oneTime') {
      result = result.filter(function(t) { return !t.recur; });
    }

    return result;
  }, [baseList, filterType, search, advFilters, categories]);

  // ─── Ordenacao ─────────────────────────────────────────────
  const sorted = React.useMemo(function() {
    var copy = filtered.slice();
    var dir = sortOrder === 'desc' ? -1 : 1;

    if (sortBy === 'data') {
      copy.sort(function(a, b) {
        var ka = txSortKey(a), kb = txSortKey(b);
        if (ka !== kb) return (ka < kb ? -1 : 1) * dir;
        return -txMaisNovo(a, b) * dir;
      });
    } else if (sortBy === 'valor') {
      copy.sort(function(a, b) {
        return (Math.abs(a.val) - Math.abs(b.val)) * dir || txMaisNovo(a, b);
      });
    } else {
      // Conta e categoria: a ordem dos grupos vem de agruparTx.
      copy.sort(txMaisNovo);
    }

    return copy;
  }, [filtered, sortBy, sortOrder]);

  // ─── Grupos (sobre todo o filtro) ─────────────────────────
  // Sem contas nem cartões carregados, "por conta" vira lista simples.
  const porConta = sortBy === 'conta' && (safeAccounts.length > 0 || safeCards.length > 0);
  const isGroupedSort = sortBy === 'categoria' || porConta;
  const grupos = React.useMemo(function() {
    return isGroupedSort ? agruparTx(sorted, sortBy, accounts || [], cards || [], categories) : null;
  }, [isGroupedSort, sorted, sortBy, accounts, cards, categories]);

  // Volta ao começo quando muda o que a pessoa escolheu ver, e não quando os
  // dados mudam: salvar uma edição não pode fechar grupos nem encurtar a lista.
  const recorte = rangeMode ? fromYM + '|' + toYM : selectedMonth;
  React.useEffect(function() {
    setLimites({});
  }, [recorte, filterType, search, advFilters, sortBy, sortOrder]);
  React.useEffect(function() { setAbertos({}); }, [recorte, search, advFilters, sortBy]);

  // Busca, filtro de conta/categoria ou um grupo só: já vem aberto.
  const abrirSozinho = !!search || advFilters.categoriasSelected.length > 0
    || advFilters.contasSelected.length > 0 || (!!grupos && grupos.length === 1);
  function grupoAberto(g) { return abertos[g.chave] != null ? abertos[g.chave] : abrirSozinho; }
  function abrirTodos(sim) {
    var next = {};
    (grupos || []).forEach(function(g) { next[g.chave] = sim; });
    setAbertos(next);
  }

  // Lista sem grupos: 50 por vez, com "Mostrar mais".
  const limiteLista = limites.lista || LISTA_PASSO;
  const visiveis = isGroupedSort ? [] : sorted.slice(0, limiteLista);

  // Conta/cartão e logo por id, para as linhas não procurarem a cada desenho.
  const origemPorId = React.useMemo(function() {
    var m = {};
    (accounts || []).concat(cards || []).forEach(function(x) {
      if (!m[x.id]) m[x.id] = acctNameOf(x.id, accounts || [], cards || []);
    });
    return m;
  }, [accounts, cards]);
  const abrirEdicao = React.useCallback(function(t) { setEditingTx(Object.assign({}, t)); }, []);

  // Seleção que vale: o que está marcado E aparece no filtro de agora.
  const selectedIds = React.useMemo(function() {
    if (marcados.size === 0) return marcados;
    return new Set(sorted.filter(function(t) { return marcados.has(t._id); }).map(function(t) { return t._id; }));
  }, [marcados, sorted]);

  // ── Exportar extrato (CSV ou OFX) ────────────────────────────
  const exportaFiltrado = filtered.length < baseList.length;
  const handleExport = React.useCallback((fmt = 'csv') => {
    if (fmt === 'ofx') {
      const now = new Date();
      const dtNow = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}120000`;
      const txLines = filtered.map(t => {
        const trnType = t.val >= 0 ? 'CREDIT' : 'DEBIT';
        // WR-02: deriva ano/mês/dia da data ISO da PRÓPRIA transação (t.date),
        // não de selectedMonth — senão linhas cross-year (ou export de range
        // multi-ano) recebem o ano do mês visto e furam o dedupe no reimport.
        const isoOk = /^\d{4}-\d{2}-\d{2}$/.test(t.date || '');
        const parts = (t.d || '01/01').split('/');
        const dd = isoOk ? t.date.slice(8,10) : (parts[0] || '01').padStart(2,'0');
        const mm = isoOk ? t.date.slice(5,7) : (parts[1] || '01').padStart(2,'0');
        const yyyy = isoOk ? t.date.slice(0,4) : (selectedMonth.split('-')[0] || String(new Date().getFullYear()));
        const dtPosted = `${yyyy}${mm}${dd}120000`;
        const amt = t.val.toFixed(2);
        const memo = (t.desc || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
        const fitid = t._id || `${dtPosted}-${Math.random().toString(36).slice(2,8)}`;
        return `<STMTTRN>\n<TRNTYPE>${trnType}\n<DTPOSTED>${dtPosted}\n<TRNAMT>${amt}\n<FITID>${fitid}\n<MEMO>${memo}\n</STMTTRN>`;
      }).join('\n');
      const ofx = [
        'OFXHEADER:100','DATA:OFXSGML','VERSION:102','SECURITY:NONE',
        'ENCODING:UTF-8','CHARSET:1252','COMPRESSION:NONE',
        'OLDFILEUID:NONE','NEWFILEUID:NONE','',
        '<OFX>','<SIGNONMSGSRSV1>','<SONRS>','<STATUS>',
        '<CODE>0','<SEVERITY>INFO','</STATUS>',
        `<DTSERVER>${dtNow}`,'<LANGUAGE>POR','</SONRS>','</SIGNONMSGSRSV1>',
        '<BANKMSGSRSV1>','<STMTTRNRS>','<TRNUID>1','<STATUS>',
        '<CODE>0','<SEVERITY>INFO','</STATUS>','<STMTRS>','<CURDEF>BRL',
        '<BANKACCTFROM>','<BANKID>0000','<ACCTID>Fides','<ACCTTYPE>CHECKING','</BANKACCTFROM>',
        '<BANKTRANLIST>',`<DTSTART>${dtNow}`,`<DTEND>${dtNow}`,
        txLines,
        '</BANKTRANLIST>','<LEDGERBAL>','<BALAMT>0.00',`<DTASOF>${dtNow}`,'</LEDGERBAL>',
        '</STMTRS>','</STMTTRNRS>','</BANKMSGSRSV1>','</OFX>',
      ].join('\n');
      const blob = new Blob([ofx], { type: 'application/x-ofx;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `fides-extrato-${selectedMonth}.ofx`; a.click();
      URL.revokeObjectURL(url);
    } else {
      const headers = ['Data','Descrição','Categoria','Conta','Valor','Status','Recorrência'];
      const rows = filtered.map(t => {
        const catLabel = csvSafeCell(categories[t.cat]?.label || t.cat || '');
        // G1: resolve o NOME de origem também em `cards` — para tx de cartão,
        // t.acct é um card_id que NÃO está em `accounts`. Sem isto, a coluna Conta
        // levava o id cru e o reimport nunca casava o cartão (caía no débito).
        const acctName = csvSafeCell(
          accounts.find(a => a.id === t.acct)?.name ||
          cards.find(c => c.id === t.acct)?.name ||
          t.acct || ''
        );
        const valFmt = t.val.toFixed(2).replace('.', ',');
        // CR-01: grava DD/MM/YYYY (ano incluído) para o reimport casar o dedupe
        // cross-year. Deriva do ISO completo do store (t.date, YYYY-MM-DD);
        // fallback p/ t.d legado (DD/MM) quando a data ISO faltar.
        const dataCell = /^\d{4}-\d{2}-\d{2}$/.test(t.date || '')
          ? `${t.date.slice(8,10)}/${t.date.slice(5,7)}/${t.date.slice(0,4)}`
          : (t.d || '');
        return [
          dataCell,
          `"${csvSafeCell(t.desc || '').replace(/"/g, '""')}"`,
          catLabel, acctName, valFmt, t.status || '', t.recur || ''
        ].join(';');
      });
      const csv = [headers.join(';'), ...rows].join('\n');
      const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const fileScope = (rangeMode ? `${fromYM}_a_${toYM}` : selectedMonth) + (exportaFiltrado ? '-filtrado' : '');
      a.href = url; a.download = `fides-extrato-${fileScope}.csv`; a.click();
      setTimeout(function() { URL.revokeObjectURL(url); }, 60000); // iPhone lê o arquivo depois do toque
    }
  }, [filtered, categories, accounts, cards, selectedMonth, rangeMode, fromYM, toYM, exportaFiltrado]);

  // ── Importar extrato (CSV ou OFX) — parse-then-preview (IMP-01/IMP-02) ──
  // Nunca grava nesta etapa (D-06): só parseia o arquivo, calcula as flags de
  // dedupe (D-09/D-10) e abre o ImportPreviewModal via setImportPreview. A
  // gravação em lote só acontece na confirmação (handleImportConfirm), via
  // addTransactions. Parou de forçar o mês global no import (bug D-11) — o
  // mês de cada linha é resolvido por linha em resolveRowForImport.
  const handleImport = React.useCallback((fmt = 'csv') => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = fmt === 'ofx' ? '.ofx,.qfx' : '.csv,text/csv';
    input.onchange = (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        const text = ev.target.result;
        const parsed = fmt === 'ofx' ? parseOfxRows(text) : parseCsvRows(text, categories);
        if (parsed.rows.length === 0) {
          window.FidesUI.toast.error(
            parsed.errors > 0
              ? `Nenhuma transação válida encontrada (${parsed.errors} linha(s) inválida(s)).`
              : 'Nenhuma transação encontrada no arquivo.'
          );
          return;
        }
        // WR-03: a chave de dedupe agora inclui a conta de destino, que só é
        // conhecida na confirmação. Por isso o flag de duplicata NÃO é mais
        // calculado aqui (as linhas ainda não têm `acct`) — passamos o índice
        // das transações existentes para o modal recalcular por linha contra a
        // conta selecionada em resolveRowForImport.
        const existingKeys = buildDedupeIndex(transactions);
        setImportPreview({ rows: parsed.rows, fmt, errors: parsed.errors, existingKeys });
      };
      reader.readAsText(file, 'UTF-8');
    };
    input.click();
  }, [categories, transactions]);

  // Confirmação do ImportPreviewModal: grava só as linhas marcadas, resolvendo
  // mês/fatura e conta/cartão POR LINHA (D-11/D-12) antes da gravação em lote
  // via addTransactions (Pitfall 6 — nunca depender só do fallback do
  // txToRow, que só recalcula mês em modo live).
  const handleImportConfirm = React.useCallback(async (selectedRows, destAcctId, statusMode) => {
    const payloads = selectedRows.map(row => {
      const resolved = resolveRowForImport(row, destAcctId, safeAccounts, safeCards, statusMode);
      return {
        desc: resolved.desc,
        val: resolved.val,
        cat: resolved.cat,
        acct: resolved.acct,
        d: resolved.d,
        date: resolved.date,
        status: resolved.status,
        recur: resolved.recur,
        mes: resolved.mes,
        card_id: resolved.card_id,
      };
    });
    await addTransactions(payloads);
    setImportPreview(null);
    window.FidesUI.toast.success(`${payloads.length} transação(ões) importada(s).`);
  }, [addTransactions, safeAccounts, safeCards]);

  // ─── Totais (sobre 'filtered') ────────────────────────────
  const totals = React.useMemo(function() {
    var nonTransfer = filtered.filter(function(t) { return !t.isTransfer; });
    return {
      receitas: nonTransfer.filter(function(t) { return t.val > 0; })
                           .reduce(function(s, t) { return s + t.val; }, 0),
      despesas: -nonTransfer.filter(function(t) { return t.val < 0; })
                            .reduce(function(s, t) { return s + t.val; }, 0),
      saldo: nonTransfer.reduce(function(s, t) { return s + txCent(t.val); }, 0) / 100,
    };
  }, [filtered]);
  // Lista só com movimentações: "0,00" não diz nada; mostra entrou e saiu.
  const movs = React.useMemo(function() {
    var r = { so: filtered.length > 0, entrou: 0, saiu: 0 };
    filtered.forEach(function(t) {
      if (!t.isTransfer) { r.so = false; return; }
      var c = txCent(t.val);
      if (c > 0) r.entrou += c; else r.saiu -= c;
    });
    return r;
  }, [filtered]);

  // ─── Contagens dos chips (sobre baseList, exclui transferencia) ─
  const chipCounts = React.useMemo(function() {
    var nt = baseList.filter(function(t) { return !t.isTransfer; });
    return {
      todas: baseList.length,
      receitas: nt.filter(function(t) { return t.val > 0; }).length,
      despesas: nt.filter(function(t) { return t.val < 0; }).length,
      pendentes: nt.filter(function(t) { return t.val < 0 && (t.status === 'pendente' || t.status === 'agendado'); }).length,
      pagas: nt.filter(function(t) { return t.val < 0 && !(t.status === 'pendente' || t.status === 'agendado'); }).length,
      movimentacoes: baseList.length - nt.length,
    };
  }, [baseList]);

  // 24-A4: atalhos com soma (Contas fixas, Sem categoria).
  const atalhos = React.useMemo(function() {
    var nt = baseList.filter(function(t) { return !t.isTransfer; });
    var fixas = nt.filter(function(t) { return t.val < 0 && (!!t.commitmentId || !!t.recur); });
    var semcat = nt.filter(function(t) { return !t.cat || t.cat === 'outros' || !categories[t.cat]; });
    var somaFixas = fixas.reduce(function(s, t) { return s + Math.abs(t.val); }, 0);
    return { nFixas: fixas.length, somaFixas: somaFixas, nSemcat: semcat.length };
  }, [baseList, categories]);
  const pctRendaFixa = (!rangeMode && rendaBase > 0 && atalhos.somaFixas > 0) ? Math.round(atalhos.somaFixas / rendaBase * 100) : null;

  // 19-05: 2ª linha "Com o previsto do mês" = resumoMes.resultado (o mesmo
  // Resultado do Dashboard); só sem filtro/período, mês não passado e com previsto.
  const mostraPrevistoBase = !!(resumoMes && resumoMes.temPrevisto);
  // Phase 19: "Soma do filtro" quando há filtro/busca; sem filtro é o Resultado.
  // "Soma da seleção" = linhas marcadas (19-01b, D-C), sem movimentações.
  const Dica = window.FidesUI.Dica;
  const temFiltro = filterType !== 'todas' || !!search
    || advFilters.categoriasSelected.length > 0 || advFilters.contasSelected.length > 0
    || advFilters.recurring !== 'all';
  const mostraPrevisto = mostraPrevistoBase && !temFiltro && !rangeMode
    && Math.abs(resumoMes.resultado - totals.saldo) >= 0.005;
  const composicaoTxt = (function() {
    var p = [];
    if (chipCounts.receitas) p.push(chipCounts.receitas + (chipCounts.receitas === 1 ? ' receita' : ' receitas'));
    if (chipCounts.despesas) p.push(chipCounts.despesas + (chipCounts.despesas === 1 ? ' despesa' : ' despesas'));
    if (chipCounts.movimentacoes) p.push(chipCounts.movimentacoes + (chipCounts.movimentacoes === 1 ? ' movimentação' : ' movimentações'));
    if (!chipCounts.todas) return '';
    return chipCounts.todas + (chipCounts.todas === 1 ? ' lançamento' : ' lançamentos') + ' = ' + p.join(' + ');
  })();

  // ─── Selecao por tx._id (estavel a reordenacao) ───────────
  const toggleSelect = React.useCallback(function(txId) {
    setMarcados(function(prev) {
      var s = new Set(prev);
      if (s.has(txId)) s.delete(txId); else s.add(txId);
      return s;
    });
  }, []);

  function toggleSelectAll() {
    setMarcados(selectedIds.size === sorted.length ? new Set()
      : new Set(sorted.map(function(t) { return t._id; })));
  }

  const clearSel = React.useCallback(function() {
    setMarcados(new Set());
    setSelecionando(false);
    setBulkCatPicker(false);
  }, []);

  // Soma das linhas marcadas (19-01b). Calculada direto (sem hook novo).
  const somaSelecao = (function() {
    if (selectedIds.size === 0) return 0;
    var s = 0;
    sorted.forEach(function(t) { if (selectedIds.has(t._id) && !t.isTransfer) s += t.val; });
    return s;
  })();

  function selTxs() {
    var byId = {};
    sorted.forEach(function(t) { byId[t._id] = t; });
    var out = [];
    selectedIds.forEach(function(id) { if (byId[id]) out.push(byId[id]); });
    return out;
  }

  const bulkMarkPaid = async function() {
    var txs = selTxs();
    var n = txs.length;
    if (n === 0) return;
    clearSel();
    // H5: updateTransaction devolve true/false — o toast diz o que de fato salvou.
    var res = await Promise.all(txs.map(function(t) { return updateTransaction(t._id, { status: 'pago' }); }));
    var ok = res.filter(function(r) { return r !== false; }).length;
    if (ok === n) {
      window.FidesUI.toast.success(n > 1 ? (n + ' transações marcadas como pagas') : '1 transação marcada como paga');
    } else if (ok > 0) {
      window.FidesUI.toast.warn(ok + ' de ' + n + ' marcadas como pagas. As outras não foram salvas.');
    }
  };

  const bulkDelete = async function() {
    var txs = selTxs();
    var n = txs.length;
    if (n === 0) return;
    var plano = planejarExclusao(txs, cardInvoices);
    var pl = function(k, um, varios) { return k === 1 ? um : k + ' ' + varios; };
    var msgRestante = 'A linha "Restante" de uma fatura paga não sai sozinha. Para tirar, desfaça o pagamento da fatura.';
    if (plano.passos.length === 0) {
      window.FidesUI.toast.error(msgRestante);
      return;
    }
    // O que está marcado mas não aparece na tela agora.
    var naTela = {};
    if (grupos) {
      grupos.forEach(function(g) {
        if (grupoAberto(g)) g.txs.slice(0, limites[g.chave] || GRUPO_PASSO).forEach(function(t) { naTela[t._id] = true; });
      });
    } else visiveis.forEach(function(t) { naTela[t._id] = true; });
    var fora = txs.filter(function(t) { return !naTela[t._id]; }).length;
    var avisos = [];
    if (fora > 0) avisos.push(pl(fora, '1 selecionada não está aparecendo na tela agora', 'selecionadas não estão aparecendo na tela agora')
      + (grupos ? ' (grupo fechado ou mais abaixo).' : ' (mais abaixo na lista).'));
    if (plano.nTransfer > 0) avisos.push('Transferência entre contas: apaga a saída e a entrada, nas duas contas.');
    if (plano.nPagamento > 0) avisos.push('Pagamento de fatura: desfaz o pagamento e a fatura volta a ficar em aberto.');
    if (plano.nQuitada > 0) avisos.push('Compra de fatura já paga: o valor dela volta para o "Restante" da fatura.');
    if (plano.nBloqueada > 0) avisos.push(msgRestante);
    avisos.push('Esta ação não pode ser desfeita.');
    var ok = await confirmAction({
      title: plano.itens > 1 ? ('Excluir ' + plano.itens + ' transações?') : 'Excluir transação?',
      message: avisos.map(function(a, i) { return <p key={i} className="fds-tx-v2-confirma-p">{a}</p>; }),
      destructive: true,
      confirmLabel: 'Excluir'
    });
    if (!ok) return;
    clearSel();
    var res = await deleteTransactions(plano.passos.map(function(p) { return p.id; }));
    var feitas = plano.passos.reduce(function(k, p) { return k + (res.ok.indexOf(p.id) >= 0 ? p.itens : 0); }, 0);
    if (feitas === plano.itens) {
      window.FidesUI.toast.success(feitas > 1 ? (feitas + ' transações excluídas') : '1 transação excluída');
    } else if (feitas > 0) {
      window.FidesUI.toast.warn(feitas + ' de ' + plano.itens + ' excluídas. As outras continuam na lista.');
    } else {
      window.FidesUI.toast.error('Não foi possível excluir. Nada foi apagado.');
    }
  };

  const bulkCategorize = function(catKey) {
    var txs = selTxs();
    var n = txs.length;
    if (n === 0) return;
    txs.forEach(function(t) { updateTransaction(t._id, { cat: catKey }); });
    clearSel();
    var catLbl = (categories[catKey] && categories[catKey].label) || catKey;
    window.FidesUI.toast.success((n > 1 ? (n + ' transações movidas') : '1 transação movida') + ' para ' + catLbl);
  };

  const allCats = Object.entries(categories).sort(function(a, b) {
    return ((a[1].label || a[0])).localeCompare((b[1].label || b[0]), 'pt-BR');
  });

  // Folhas: o foco volta para o botão que abriu.
  function abrirFolha(nome, e) {
    quemAbriu.current = e.currentTarget;
    if (nome === 'filtros') setAdvFilterOpen(true); else setFolha(nome);
  }
  function fecharFolha() {
    setFolha(null);
    setAdvFilterOpen(false);
    if (quemAbriu.current && quemAbriu.current.focus) quemAbriu.current.focus({ preventScroll: true });
  }
  function organizar(by, ordem) {
    setSortBy(by);
    setSortOrder(ordem);
    fecharFolha();
  }
  function mostrarMeses(preset) {
    if (!preset) { setRangeMode(false); fecharFolha(); return; }
    setRangePreset(preset);
    setRangeMode(true);
    if (preset !== 'custom') fecharFolha();
  }

  function clearAllFilters() {
    setFilterType('todas');
    setSearch('');
    setAdvFilters({ categoriasSelected: [], contasSelected: [], recurring: 'all' });
  }

  const tipoExtra = TX_TIPO_EXTRA[filterType] || null;
  const nFiltros = advFilters.categoriasSelected.length + advFilters.contasSelected.length
                 + (advFilters.recurring !== 'all' ? 1 : 0) + (tipoExtra ? 1 : 0);
  const hasAnyFilter = temFiltro;

  // Etiquetas: todo filtro que não aparece nos botões fica escrito, com ✕.
  const etiquetas = [];
  if (tipoExtra) etiquetas.push({ k: 'tipo', l: tipoExtra.rotulo, tirar: function() { setFilterType(tipoExtra.volta); } });
  function etiquetaLista(campo, nomeDe, varios) {
    var ids = advFilters[campo];
    var tirar = function(fora) {
      return function() {
        setAdvFilters(function(p) {
          return Object.assign({}, p, { [campo]: p[campo].filter(function(id) { return fora.indexOf(id) < 0; }) });
        });
      };
    };
    if (ids.length > 2) etiquetas.push({ k: campo, l: ids.length + ' ' + varios, tirar: tirar(ids) });
    else ids.forEach(function(id) { etiquetas.push({ k: campo + id, l: nomeDe(id), tirar: tirar([id]) }); });
  }
  etiquetaLista('categoriasSelected', function(id) { return (categories[id] && categories[id].label) || id; }, 'categorias');
  etiquetaLista('contasSelected', function(id) {
    var o = origemPorId[id];
    return !o ? 'Conta apagada' : o.name + (o.kind === 'cartao' ? ' (cartão)' : '');
  }, 'contas e cartões');
  if (advFilters.recurring !== 'all') etiquetas.push({
    k: 'recur', l: advFilters.recurring === 'recurring' ? 'Só recorrentes' : 'Só únicas',
    tirar: function() { setAdvFilters(function(p) { return Object.assign({}, p, { recurring: 'all' }); }); },
  });

  const tiposExtras = [
    { k: 'pagas', l: 'Pagas · ' + chipCounts.pagas },
    { k: 'fixas', l: '📌 Contas fixas · ' + (atalhos.nFixas === 0 ? 'nenhuma'
      : fmtBRL(atalhos.somaFixas) + (pctRendaFixa != null ? ' · ' + pctRendaFixa + '% da renda fixa' : '')) },
    { k: 'movimentacoes', l: 'Movimentações · ' + chipCounts.movimentacoes },
    { k: 'semcat', l: 'Sem categoria · ' + atalhos.nSemcat },
  ];

  const nomeDoMes = window.FidesCalc.nomeMesLongo(selectedMonth);
  const rotuloMeses = rangeMode ? periodoCurto(fromYM, toYM, rangePreset) : window.FidesCalc.maiuscula(nomeDoMes);
  const rotuloOrdem = sortBy === 'conta' ? 'Banco' : sortBy === 'categoria' ? 'Categoria'
    : sortBy === 'valor' ? 'Valor' : sortOrder === 'asc' ? 'Antigos' : 'Recentes';
  // Botões da barra: "Pagas" e "Contas fixas" são parte das despesas.
  const botaoAceso = tipoExtra ? (tipoExtra.volta === 'despesas' ? 'despesas' : null) : filterType;
  const mesVazio = !rangeMode && monthTransactions.length === 0;

  // "Sem lançamentos em dezembro: X, Y": responde "cadê meu outro banco?".
  const semLancamentos = (porConta && !temFiltro)
    ? safeAccounts.filter(function(a) { return !grupos.some(function(g) { return g.chave === 'conta:' + a.id; }); })
        .map(function(a) { return a.name; })
        .concat(safeCards.filter(function(c) { return !grupos.some(function(g) { return g.chave === 'cartao:' + c.id; }); })
          .map(function(c) { return c.name + ' (cartão)'; }))
        .sort(function(a, b) { return a.localeCompare(b, 'pt-BR'); })
    : [];

  const cruzaAnos = rangeMode && fromYM.slice(0, 4) !== toYM.slice(0, 4);
  function linhaTx(t) {
    return (
      <TxLinha key={'tx-' + t._id} t={t}
               cat={categories[t.cat]}
               origem={origemPorId[t.acct]}
               marcada={selectedIds.has(t._id)}
               selecionando={selecionando}
               comAno={cruzaAnos}
               onMarcar={toggleSelect}
               onEditar={abrirEdicao}/>
    );
  }

  const previewImport = importPreview && (
    <ImportPreviewModal
      preview={importPreview}
      accounts={safeAccounts}
      cards={safeCards}
      onCancel={() => setImportPreview(null)}
      onConfirm={handleImportConfirm}
    />
  );

  const opcao = function(on, titulo, nota, onClick) {
    return (
      <button type="button" role="radio" aria-checked={on} className={'fds-tx-op' + (on ? ' on' : '')} onClick={onClick}>
        <span className="fds-tx-op-marca" aria-hidden="true"/>
        <span className="fds-tx-op-tit">{titulo}</span>
        {nota && <span className="fds-tx-op-nota">{nota}</span>}
      </button>
    );
  };
  const ondeVai = function(preset) {
    var x = rangeFromPreset(selectedMonth, preset);
    return ymShortLabel(x[0]) + ' a ' + ymShortLabel(x[1]);
  };
  const folhas = (<>
    <CmpModal open={folha === 'meses'} onClose={fecharFolha} titulo="Mostrar lançamentos de">
      <div className="fds-modal-body">
        <div role="radiogroup" aria-label="Mostrar lançamentos de">
          {opcao(!rangeMode, 'Só ' + nomeDoMes, 'segue o mês do topo', function() { mostrarMeses(null); })}
          {opcao(rangeMode && rangePreset === '3m', 'Últimos 3 meses', ondeVai('3m'), function() { mostrarMeses('3m'); })}
          {opcao(rangeMode && rangePreset === '6m', 'Últimos 6 meses', ondeVai('6m'), function() { mostrarMeses('6m'); })}
          {opcao(rangeMode && rangePreset === '12m', 'Últimos 12 meses', ondeVai('12m'), function() { mostrarMeses('12m'); })}
          {opcao(rangeMode && rangePreset === 'ano', 'Ano de ' + selectedMonth.slice(0, 4), null, function() { mostrarMeses('ano'); })}
          {opcao(rangeMode && rangePreset === 'custom', 'Escolher meses', null, function() { mostrarMeses('custom'); })}
        </div>
        {rangeMode && rangePreset === 'custom' && (<>
          <div className="fds-tx-v2-range-custom">
            <label className="fds-tx-v2-range-custom-field">
              <span>De</span>
              <input type="month" value={fromYM}
                     onChange={function(e) {
                       var v = e.target.value;
                       if (!v) return;
                       setFromYM(v);
                       if (v > toYM) setToYM(v);
                     }}/>
            </label>
            <label className="fds-tx-v2-range-custom-field">
              <span>Até</span>
              <input type="month" value={toYM}
                     onChange={function(e) {
                       var v = e.target.value;
                       if (!v) return;
                       setToYM(v);
                       if (v < fromYM) setFromYM(v);
                     }}/>
            </label>
          </div>
          <button type="button" className="fds-btn-primary fds-tx-op-ok" onClick={fecharFolha}>Pronto</button>
        </>)}
        <p className="cmp-sheet-sub">Vale para a lista, a busca, os totais e a exportação. Compra no cartão conta no mês da fatura.</p>
      </div>
    </CmpModal>

    <CmpModal open={folha === 'organizar'} onClose={fecharFolha} titulo="Organizar lançamentos">
      <div className="fds-modal-body">
        <div role="radiogroup" aria-label="Organizar lançamentos">
          {opcao(sortBy === 'data' && sortOrder === 'desc', 'Mais recentes', null, function() { organizar('data', 'desc'); })}
          {opcao(sortBy === 'data' && sortOrder === 'asc', 'Mais antigos', null, function() { organizar('data', 'asc'); })}
          {opcao(sortBy === 'valor', 'Maior valor', null, function() { organizar('valor', 'desc'); })}
          {opcao(sortBy === 'conta', 'Por banco ou cartão', 'de A a Z', function() { organizar('conta', 'desc'); })}
          {opcao(sortBy === 'categoria', 'Por categoria', 'maior gasto primeiro', function() { organizar('categoria', 'desc'); })}
        </div>
      </div>
    </CmpModal>

    <CmpModal open={folha === 'arquivos'} onClose={fecharFolha} titulo="Importar ou exportar">
      <div className="fds-modal-body">
        {/* O seletor de arquivo abre dentro do toque: exigência do iPhone. */}
        <button type="button" className="fds-tx-arq" onClick={function() { handleImport('csv'); fecharFolha(); }}>
          <Icon.Import size={20}/>
          <span><strong>Importar extrato (CSV)</strong><span>Você confere tudo antes de salvar.</span></span>
        </button>
        <button type="button" className="fds-tx-arq" disabled={filtered.length === 0}
                onClick={function() { handleExport('csv'); fecharFolha(); }}>
          <Icon.Export size={20}/>
          <span><strong>Exportar esta lista (CSV)</strong>
            <span>{exportaFiltrado
              ? filtered.length + ' de ' + baseList.length + ' lançamentos · ' + scopeLabel + ' · com os filtros de agora'
              : filtered.length + (filtered.length === 1 ? ' lançamento · ' : ' lançamentos · ') + scopeLabel}</span></span>
        </button>
      </div>
    </CmpModal>
  </>);

  return (
    <div className="fds-page fds-tx-v2" data-od-id="transacoes">
      <section className="fds-tx-barra" data-od-id="tx-barra">
        <div className="fds-tx-barra-topo">
          <h2 className="fds-tx-barra-tit">Transações</h2>
          <button type="button" className="fds-tx-bt fds-tx-bt-cel" onClick={function(e) { abrirFolha('arquivos', e); }}>
            Importar/Exportar
          </button>
          <button type="button" className="fds-tx-bt fds-tx-bt-pc" onClick={function() { handleImport('csv'); }}>
            <Icon.Import size={15}/> Importar
          </button>
          <button type="button" className="fds-tx-bt fds-tx-bt-pc" disabled={filtered.length === 0}
                  title={'Exporta ' + filtered.length + (exportaFiltrado ? ' de ' + baseList.length : '') + ' lançamentos (CSV)'}
                  onClick={function() { handleExport('csv'); }}>
            <Icon.Export size={15}/> Exportar
          </button>
        </div>
        <div className="fds-tx-barra-linhas">
          <div className="fds-tx-barra-busca">
          <div className="fds-tx-v2-search">
            <Icon.Search size={14} style={{ opacity: 0.5 }}/>
            <input className="fds-tx-v2-search-input"
                   placeholder="Buscar lançamento"
                   aria-label="Buscar por descrição, valor ou categoria"
                   value={search}
                   onChange={function(e) { setSearch(e.target.value); }}/>
            {search && (
              <button type="button" className="fds-tx-v2-search-clear"
                      aria-label="Limpar busca"
                      onClick={function() { setSearch(''); }}>
                <Icon.X size={13}/>
              </button>
            )}
          </div>
          <button type="button" className={'fds-tx-bt fds-tx-bt-filtros' + (nFiltros > 0 ? ' com' : '')}
                  onClick={function(e) { abrirFolha('filtros', e); }}>
            Filtros{nFiltros > 0 ? ' · ' + nFiltros : ''}
          </button>
          </div>
          <button type="button" className={'fds-tx-bt' + (rangeMode ? ' on' : '')}
                  aria-label={'Mostrar lançamentos de: ' + scopeLabel}
                  onClick={function(e) { abrirFolha('meses', e); }}>
            {rotuloMeses} <span aria-hidden="true">▾</span>
          </button>
          <button type="button" className="fds-tx-bt fds-tx-bt-org"
                  onClick={function(e) { abrirFolha('organizar', e); }}>
            Organizar: {rotuloOrdem} <span aria-hidden="true">▾</span>
          </button>
        </div>
        {!mesVazio && (
          <div className="fds-tx-seg" role="group" aria-label="Tipo de lançamento">
            {[
              { k: 'todas',     l: 'Todas',     c: chipCounts.todas },
              { k: 'receitas',  l: 'Receitas',  c: chipCounts.receitas },
              { k: 'despesas',  l: 'Despesas',  c: chipCounts.despesas },
              { k: 'pendentes', l: 'Em aberto', c: chipCounts.pendentes },
            ].map(function(f) {
              var on = botaoAceso === f.k;
              return (
                <button key={f.k} type="button" className={on ? 'on' : ''} aria-pressed={on}
                        onClick={function() { setFilterType(f.k); }}>
                  {f.l}<span>{f.c}</span>
                </button>
              );
            })}
          </div>
        )}
        {etiquetas.length > 0 && !mesVazio && (
          <div className="fds-tx-etiquetas">
            {etiquetas.map(function(x) {
              return (
                <button key={x.k} type="button" className="fds-tx-etiqueta"
                        aria-label={'Tirar filtro: ' + x.l} onClick={x.tirar}>
                  {x.l} <Icon.X size={12}/>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* ─── Analytics cross-month (TX-03) ─── */}
      {rangeMode && baseList.length > 0 && (
        <details className="fds-card fds-tx-v2-analytics" data-od-id="tx-analytics">
          <summary className="fds-tx-v2-analytics-head">
            <span>
              <span className="fds-tx-v2-analytics-title">Gasto por categoria</span>
              <span className="fds-muted">{rangeLabel}{temFiltro ? ' · sem os filtros' : ''}</span>
            </span>
            <span className="fds-tx-v2-analytics-total">{fmtBRL(totalGasto)}</span>
          </summary>

          {gastoPeriodo.length > 0 ? (
            <div className="fds-tx-v2-analytics-body">
              <div className="fds-donut-wrap">
                <Donut data={gastoPeriodo} size={160} thickness={20} onActiveSlice={setActiveSlice}/>
                <div className="fds-donut-center">
                  {activeSlice ? <>
                    <div className="fds-donut-label">{activeSlice.label}</div>
                    <div className="fds-donut-value">{fmtBRL(activeSlice.val, { compact: true })}</div>
                    <div className="fds-donut-label">{Math.round((activeSlice.val / totalGasto) * 100)}%</div>
                  </> : <>
                    <div className="fds-donut-label">Total</div>
                    <div className="fds-donut-value">{fmtBRL(totalGasto, { compact: true })}</div>
                  </>}
                </div>
              </div>
              {/* Lista em texto: no celular o gráfico de barras ficava ilegível. */}
              <ul className="fds-tx-gasto">
                {gastoPeriodo.slice(0, 7).map(function(d) {
                  return (
                    <li key={d.key || d.label}>
                      <i style={{ background: d.tint }} aria-hidden="true"/>
                      <span>{d.label}</span>
                      <strong>{fmtBRL(d.val)}</strong>
                      <em>{Math.round(d.val / totalGasto * 100)}%</em>
                    </li>
                  );
                })}
                {gastoPeriodo.length > 7 && (
                  <li>
                    <i aria-hidden="true"/>
                    <span>Outras ({gastoPeriodo.length - 7})</span>
                    <strong>{fmtBRL(gastoPeriodo.slice(7).reduce(function(s, d) { return s + d.val; }, 0))}</strong>
                    <em>{Math.round(gastoPeriodo.slice(7).reduce(function(s, d) { return s + d.val; }, 0) / totalGasto * 100)}%</em>
                  </li>
                )}
              </ul>
            </div>
          ) : (
            <p className="fds-muted">Nenhuma despesa no período.</p>
          )}
        </details>
      )}

      {/* ─── Lista ─── */}
      {mesVazio ? (
        <div className="fds-empty-state" data-od-id="tx-mes-vazio">
          <div className="fds-empty-state-icon">📋</div>
          <h3 className="fds-empty-state-title">Nenhuma transação em {lbl.long}</h3>
          <p className="fds-empty-state-lede">
            Registre uma receita ou despesa, ou traga o extrato do seu banco.
          </p>
          <button type="button" className="fds-empty-state-btn" onClick={onAdd}>
            + Adicionar lançamento
          </button>
          <button type="button" className="fds-btn-ghost fds-tx-v2-vazio-importar"
                  onClick={function() { handleImport('csv'); }}>
            <Icon.Import size={14}/> Importar extrato (CSV)
          </button>
        </div>
      ) : sorted.length === 0 ? (
        <section className="fds-card fds-tx-v2-empty" data-od-id="tx-vazio">
          <div className="fds-tx-v2-empty-icon" aria-hidden="true">📭</div>
          <h3 className="fds-tx-v2-empty-title">Nenhuma transação encontrada</h3>
          <p className="fds-tx-v2-empty-desc">
            {hasAnyFilter
              ? 'Ajuste seus filtros ou crie sua primeira transação.'
              : 'Lance sua primeira transação para começar a acompanhar o mês.'}
          </p>
          <div className="fds-tx-v2-empty-actions">
            {hasAnyFilter && (
              <button type="button" className="fds-btn-ghost" onClick={clearAllFilters}>
                Limpar filtros
              </button>
            )}
            <button type="button" className="fds-btn-primary" onClick={onAdd}>
              <Icon.Plus size={14}/> Nova transação
            </button>
          </div>
        </section>
      ) : (
        <section className={'fds-card fds-tx-v2-list' + (selecionando ? ' selecionando' : '') + (porConta ? ' por-conta' : '')}
                 style={{ '--tx-topo': topoPreso + 'px' }} data-od-id="tx-lista">
          <div className="fds-tx-v2-list-head">
            <div className="fds-tx-v2-list-head-left">
              <input type="checkbox" className="fds-cbx"
                     aria-label="Selecionar todas"
                     checked={selectedIds.size === sorted.length && sorted.length > 0}
                     onChange={toggleSelectAll}/>
              {selectedIds.size > 0 && <span className="fds-tx-todas" aria-hidden="true">Selecionar todas</span>}
              {selectedIds.size > 0 ? (
                <span className="fds-tx-v2-bulk">
                  <span className="fds-tx-v2-bulk-count">
                    {selectedIds.size} selecionada{selectedIds.size > 1 ? 's' : ''}
                    {' · '}Soma da seleção ({selectedIds.size}):{' '}
                    <strong style={{ color: somaSelecao >= 0 ? 'var(--ok)' : 'var(--bad)' }}>
                      {somaSelecao < 0 ? '−' : ''}{fmtBRL(Math.abs(somaSelecao))}
                    </strong>
                    <Dica titulo="Soma da seleção">
                      Soma das linhas que você marcou: receitas menos despesas. Movimentações entre contas ficam de fora.
                    </Dica>
                    {(isGroupedSort || sorted.length > limiteLista) && (
                      <span className="fds-tx-v2-bulk-scope">
                        {' '}— "selecionar todas" cobre o filtro inteiro ({sorted.length}), não só o que está na tela
                      </span>
                    )}
                  </span>
                  <button type="button" className="fds-tx-v2-bulk-act"
                          onPointerUp={bulkMarkPaid}>
                    <Icon.Check size={12}/> Marcar pago
                  </button>
                  <button type="button" className="fds-tx-v2-bulk-act"
                          onPointerUp={function(e) {
                            e.stopPropagation();
                            setBulkCatPicker(function(v) { return !v; });
                          }}>
                    <Icon.Tag size={12}/> Categorizar
                  </button>
                  <button type="button" className="fds-tx-v2-bulk-act fds-tx-v2-bulk-act-danger"
                          onPointerUp={bulkDelete}>
                    <Icon.X size={12}/> Excluir
                  </button>
                  <button type="button" className="fds-tx-v2-bulk-clear"
                          aria-label="Limpar seleção"
                          onPointerUp={clearSel}>×</button>
                </span>
              ) : (
                <span className="fds-tx-v2-list-count">
                  <strong>{sorted.length}</strong> lançamento{sorted.length === 1 ? '' : 's'}{rangeMode ? ' · ' + rangeLabel : ''}
                </span>
              )}
              {selectedIds.size === 0 && (
                <button type="button" className="fds-tx-v2-clear-link fds-tx-selecionar"
                        onClick={function() { if (selecionando) clearSel(); else { setSelecionando(true); if (porConta || sortBy === 'categoria') abrirTodos(true); } }}>
                  {selecionando ? 'Cancelar' : 'Selecionar'}
                </button>
              )}
            </div>
            <div className="fds-tx-v2-list-head-right">
              <span className="fds-tx-v2-res-row">
                <span className="fds-tx-v2-res-lbl">
                  {movs.so ? 'Movimentações:' : temFiltro ? 'Soma do filtro:' : (rangeMode ? 'Resultado do período:' : `Resultado dos lançamentos de ${window.FidesCalc.nomeMesLongo(selectedMonth)}:`)}
                  <Dica titulo={temFiltro ? 'Soma do filtro' : 'Resultado'}>
                    {!temFiltro && composicaoTxt ? composicaoTxt + '. ' : ''}
                    {temFiltro
                      ? 'Soma dos lançamentos que aparecem na lista com o filtro ou a busca de agora. Movimentações entre contas ficam de fora.'
                      : (mostraPrevisto
                          ? 'Resultado dos lançamentos: receitas menos despesas que já estão na lista, pagas ou em aberto, sem movimentações entre contas. Com o previsto do mês: soma também o que ainda vai entrar ou sair e não foi lançado, como salários e extras de Perfil › Minha renda, receitas recorrentes e contas fixas de Compromissos. É o mesmo Resultado do Dashboard.'
                          : 'Receitas menos despesas que já estão na lista, pagas ou em aberto. Movimentações entre contas (inclusive pagamento de fatura) ficam de fora.')}
                  </Dica>
                </span>
                {movs.so ? (
                  <strong className="fds-tx-v2-res-val">
                    entrou {fmtBRL(movs.entrou / 100)} · saiu {fmtBRL(movs.saiu / 100)}
                  </strong>
                ) : (
                  <strong className="fds-tx-v2-res-val" style={{ color: totals.saldo >= 0 ? 'var(--ok)' : 'var(--bad)' }}>
                    {window.FidesCalc.fmtSinal(totals.saldo)}
                  </strong>
                )}
              </span>
              {mostraPrevisto && (
                <span className="fds-tx-v2-res-row is-prev">
                  <span className="fds-tx-v2-res-lbl">Com o previsto do mês:</span>
                  <strong className="fds-tx-v2-res-val" style={{ color: resumoMes.resultado >= 0 ? 'var(--ok)' : 'var(--bad)' }}>
                    {window.FidesCalc.fmtSinal(resumoMes.resultado)}
                  </strong>
                </span>
              )}
            </div>
          </div>

          {isGroupedSort && (
            <div className="fds-tx-v2-grupos-bar">
              <span className="fds-tx-v2-grupos-txt">
                {porConta
                  ? grupos.length + (grupos.length === 1 ? ' banco ou cartão' : ' bancos e cartões') + ' · de A a Z'
                  : grupos.length + (grupos.length === 1 ? ' categoria' : ' categorias') + ' · maior gasto primeiro'}
                <Dica titulo={porConta ? 'Total de cada banco' : 'Total de cada categoria'}>
                  {porConta
                    ? 'Receitas menos despesas de cada conta ou cartão, só do que está na lista agora. Não é o saldo da conta nem o valor da fatura. Movimentações entre contas ficam fora da soma e aparecem ao abrir o banco.'
                    : 'Receitas menos despesas de cada categoria, só do que está na lista agora, com estornos já descontados. Movimentações entre contas ficam num grupo próprio, fora da soma.'}
                </Dica>
              </span>
              <button type="button" className="fds-tx-v2-clear-link"
                      onClick={function() { abrirTodos(!grupos.some(grupoAberto)); }}>
                {grupos.some(grupoAberto) ? 'Fechar todos' : 'Abrir todos'}
              </button>
            </div>
          )}

          {filterType === 'todas' && !temFiltro && atalhos.nSemcat > 0 && (
            <button type="button" className="fds-tx-semcat" onClick={function() { setFilterType('semcat'); }}>
              <span>{atalhos.nSemcat} sem categoria</span><span>Revisar ›</span>
            </button>
          )}

          {/* Picker de categoria do bulk (inline) */}
          {bulkCatPicker && selectedIds.size > 0 && (
            <React.Fragment>
              <div className="fds-tx-v2-bulk-cat-back"
                   {...makeTapHandler(function(e) {
                     if (e.target === e.currentTarget) setBulkCatPicker(false);
                   })}/>
              <div className="fds-tx-v2-bulk-cat" onPointerUp={function(e) { e.stopPropagation(); }}>
                <div className="fds-tx-v2-bulk-cat-head">Mover para categoria</div>
                <div className="fds-tx-v2-bulk-cat-list">
                  {allCats.map(function(entry) {
                    var k = entry[0], c = entry[1];
                    var tap = makeTapHandler(function() { bulkCategorize(k); });
                    return (
                      <button key={k} type="button" className="fds-tx-v2-bulk-cat-item" {...tap}>
                        <CategoryAvatar cat={k} size={20}/>
                        <span>{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </React.Fragment>
          )}

          <div className="fds-tx-v2-cards">
            {grupos ? grupos.map(function(g, i) {
              return (
                <TxGrupo key={g.chave} g={g} idx={i}
                         aberto={grupoAberto(g)}
                         limite={limites[g.chave] || GRUPO_PASSO}
                         nMarcados={g.txs.reduce(function(n, t) { return n + (selectedIds.has(t._id) ? 1 : 0); }, 0)}
                         soMov={movs.so}
                         onAlternar={function() {
                           var novo = !grupoAberto(g);
                           setAbertos(function(p) { return Object.assign({}, p, { [g.chave]: novo }); });
                         }}
                         onMais={function() {
                           setLimites(function(p) {
                             return Object.assign({}, p, { [g.chave]: (p[g.chave] || GRUPO_PASSO) + GRUPO_PASSO });
                           });
                         }}
                         linha={linhaTx}/>
              );
            }) : visiveis.map(linhaTx)}
            {!grupos && sorted.length > limiteLista && (
              <button type="button" className="fds-tx-v2-mais"
                      onClick={function() {
                        setLimites(function(p) { return Object.assign({}, p, { lista: (p.lista || LISTA_PASSO) + LISTA_PASSO }); });
                      }}>
                Mostrar mais {Math.min(LISTA_PASSO, sorted.length - limiteLista)} ({sorted.length - limiteLista === 1 ? 'falta 1' : 'faltam ' + (sorted.length - limiteLista)})
              </button>
            )}
          </div>

          {semLancamentos.length > 0 && (
            <div className="fds-tx-v2-sem-lanc">
              Sem lançamentos em {rangeMode ? rangeLabel : window.FidesCalc.nomeMesLongo(selectedMonth)}: {semLancamentos.join(', ')}
            </div>
          )}

          {hasAnyFilter && filtered.length < baseList.length && (
            <div className="fds-tx-v2-list-foot">
              <span className="fds-muted">
                Mostrando <strong>{filtered.length}</strong> de {baseList.length} em {scopeLabel}
              </span>
              <button type="button" className="fds-tx-v2-clear-link" onClick={clearAllFilters}>
                Limpar filtros
              </button>
            </div>
          )}

        </section>
      )}

      <TxAdvFiltersModal open={advFilterOpen}
                         onClose={fecharFolha}
                         filters={advFilters}
                         tipo={filterType}
                         tipos={tiposExtras}
                         onApply={function(f, t) { setAdvFilters(f); setFilterType(t); }}
                         categories={categories}
                         accounts={safeAccounts}
                         cards={safeCards}/>

      {folhas}

      <ConfirmHost />

      {editingTx && <EditTxModal tx={editingTx} onClose={function() { setEditingTx(null); }}/>}

      {previewImport}
    </div>
  );
}

// ─── Modal: Revisar importação (IMP-01/IMP-02, D-06/D-07/D-08) ────────────
// Preview + seleção + confirmação: nada é gravado até o usuário confirmar —
// Cancelar/fechar/backdrop não grava nada (D-06). Linhas novas vêm marcadas
// por default; duplicatas vêm desmarcadas + badge "já importada", nunca
// ocultas (D-07/D-08). TODOS os hooks ficam incondicionais no topo do
// componente (Pitfall 3 — Rules of Hooks, já causou bug real na Phase
// 07/MetasStudio) — nenhum useState dentro do .map() de linhas.
function ImportPreviewModal({ preview, accounts, cards, onCancel, onConfirm }) {
  const { categories } = useFides();
  const safeAccounts = accounts || [];
  const safeCards = cards || [];
  const rows = preview.rows || [];
  const existingKeys = preview.existingKeys || new Set();

  // Destino sugerido: casa acctNameRaw de alguma linha com uma conta/cartão
  // existente; senão, a primeira conta; senão, o primeiro cartão. Declarado
  // ANTES de `selected` (WR-03) para que a seleção inicial já resolva as
  // duplicatas contra a conta de destino.
  // Destino default = sentinel "Da origem do arquivo" (G3, DECISÃO 2): cada linha
  // resolve seu destino por acctNameRaw (resolveRowForImport). Escolher uma conta/
  // cartão específico no dropdown força TODAS as linhas para esse destino.
  const [destAcct, setDestAcct] = React.useState(IMPORT_DEST_ORIGEM);

  // Status das linhas novas (DECISÃO 1 — nunca auto-paga). Default 'arquivo'
  // respeita o status real de cada linha. Declarado ANTES de `selected` (Rules of
  // Hooks) — nenhum hook dentro do `.map` da lista.
  const [statusMode, setStatusMode] = React.useState('arquivo');

  // WR-03: duplicatas resolvidas contra o destino de cada linha. A chave de
  // dedupe inclui a conta e preserva o sinal, então o mesmo lançamento em cartões
  // diferentes (ou +estorno vs −compra) não colapsa nem é falsamente marcado como
  // "já importada". No default "origem", cada linha do reimport casa a tx
  // existente → entra no set de duplicatas → desmarcada. Recalcula quando o
  // destino muda.
  const dupKeys = React.useMemo(() => {
    const s = new Set();
    rows.forEach(r => {
      const resolved = resolveRowForImport(r, destAcct, safeAccounts, safeCards);
      if (existingKeys.has(dedupeKey(resolved))) s.add(r._key);
    });
    return s;
  }, [rows, destAcct, safeAccounts, safeCards, existingKeys]);

  // Set inicial calculado UMA vez na abertura (não recalculado por render):
  // linhas novas marcadas, duplicatas (contra o destino inicial) desmarcadas
  // (D-07/D-08).
  const [selected, setSelected] = React.useState(() => new Set(
    rows.filter(r => !dupKeys.has(r._key)).map(r => r._key)
  ));

  // WR-01: `selected` é semeado UMA vez contra o destino inicial. Ao trocar o
  // dropdown "Importar para", dupKeys recalcula mas selected não — deixando
  // duplicatas marcadas (→ reimport de duplicata pela UI). Reconcilia: remove da
  // seleção as linhas que passaram a ser duplicatas. Não re-marca (usuário pode
  // reativar manualmente se quiser).
  React.useEffect(() => {
    setSelected(prev => {
      const n = new Set(prev);
      dupKeys.forEach(k => n.delete(k));
      return n;
    });
  }, [dupKeys]);

  const toggle = (key) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  const toggleAll = () => {
    if (selected.size === rows.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(rows.map(r => r._key)));
    }
  };

  const allSelected = rows.length > 0 && selected.size === rows.length;
  const noneSelected = selected.size === 0;
  // semDestino = não há NENHUMA conta nem cartão (o sentinel é truthy, então não
  // serve como sinal de "sem destino").
  const semDestino = safeAccounts.length === 0 && safeCards.length === 0;

  return (
    <div className="fds-modal-backdrop" onClick={onCancel}
         style={{ position: 'fixed', inset: 0, zIndex: 200 }}>
      <div className="fds-modal" style={{ maxWidth: 480 }}
           onClick={e => e.stopPropagation()}>

        <div className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow">Importar {preview.fmt === 'ofx' ? 'OFX' : 'CSV'}</div>
            <div className="fds-modal-title">Revisar importação</div>
          </div>
          <button className="fds-icon-btn" onClick={onCancel}><Icon.X size={16}/></button>
        </div>

        <div className="fds-modal-body">
          {preview.errors > 0 && (
            <div className="fds-tag warn">{preview.errors} linha(s) inválida(s) ignorada(s)</div>
          )}

          {semDestino ? (
            <div style={{ color: 'var(--bad)', fontSize: 13 }}>
              Você não tem contas ou cartões cadastrados. Adicione uma conta primeiro.
            </div>
          ) : (
            <React.Fragment>
              <label className="fds-field">
                <span>Importar para</span>
                <select className="fds-select" value={destAcct} onChange={e => setDestAcct(e.target.value)}>
                  <option value={IMPORT_DEST_ORIGEM}>Da origem do arquivo</option>
                  {safeAccounts.length > 0 && (
                    <optgroup label="Contas">
                      {safeAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </optgroup>
                  )}
                  {safeCards.length > 0 && (
                    <optgroup label="Cartões">
                      {safeCards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </optgroup>
                  )}
                </select>
              </label>

              <label className="fds-field">
                <span>Status das linhas novas</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  {[
                    { v: 'arquivo', lbl: 'Do arquivo' },
                    { v: 'pendente', lbl: 'Pendente' },
                    { v: 'pago', lbl: 'Paga' },
                  ].map(opt => (
                    <button key={opt.v} type="button"
                            className={`fds-tx-bt ${statusMode === opt.v ? 'on' : ''}`}
                            aria-pressed={statusMode === opt.v}
                            onClick={() => setStatusMode(opt.v)}
                            style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', minHeight: 36 }}>
                      {opt.lbl}
                    </button>
                  ))}
                </div>
              </label>
            </React.Fragment>
          )}

          {/* Linha selecionar todos */}
          <div className="pfm-select-all">
            <button type="button" className="pfm-check-btn" onClick={toggleAll}>
              <span className={`pfm-checkbox ${allSelected ? 'checked' : ''}`}>
                {allSelected && <Icon.Check size={11}/>}
              </span>
              <span className="pfm-select-all-lbl">
                {allSelected ? 'Desmarcar todas' : 'Selecionar todas'}
              </span>
            </button>
            <span className="pfm-count">{selected.size} de {rows.length} serão importadas</span>
          </div>

          {/* Lista de linhas */}
          <div className="pfm-list">
            {rows.map(row => {
              const catLbl = (categories[row.cat] && categories[row.cat].label) || row.cat || '';
              const isSelected = selected.has(row._key);
              const sign = row.val >= 0 ? '+' : '−';
              return (
                <button key={row._key}
                        type="button"
                        className={`pfm-item ${isSelected ? 'selected' : ''}`}
                        onClick={() => toggle(row._key)}
                        style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', minHeight: 44 }}>
                  <span className={`pfm-checkbox ${isSelected ? 'checked' : ''}`}>
                    {isSelected && <Icon.Check size={11}/>}
                  </span>
                  <span className="pfm-item-desc">
                    {row.desc}
                    {dupKeys.has(row._key) && <span className="fds-tag warn" style={{ marginLeft: 6 }}>já importada</span>}
                  </span>
                  <span className="pfm-item-d">{row.d} · {catLbl}</span>
                  <span className="pfm-item-val">
                    {sign}R$ {Math.abs(row.val).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="fds-btn-ghost" onClick={onCancel}
                  style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', minHeight: 44 }}>
            Cancelar
          </button>
          <button className="fds-btn-primary"
                  disabled={noneSelected || semDestino}
                  onClick={() => { const picked = rows.filter(r => selected.has(r._key)); onConfirm(picked, destAcct, statusMode); }}
                  style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', minHeight: 44 }}>
            <Icon.Check size={13}/> Importar ({selected.size})
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── TX KPI tile (compact) ────────────────────────────────────
function TxKpi({ label, value, accent, delta, spark, kind, variant, pendingCount, onSeePending }) {
  return (
    <div className="fds-card fds-tx-kpi">
      <div className="fds-tx-kpi-head">
        <span className="fds-kpi-label">{label}</span>
        {delta != null && (
          <span className={`fds-kpi-delta ${delta >= 0 ? 'up' : 'down'}`}>
            {delta >= 0 ? <Icon.ArrowUp size={11}/> : <Icon.ArrowDown size={11}/>}
            {Math.abs(delta).toFixed(1)}%
          </span>
        )}
        {kind === 'pending' && <span className="fds-tag warn"><Icon.Clock size={11}/> {pendingCount ?? 0} {(pendingCount ?? 0) === 1 ? 'item' : 'itens'}</span>}
      </div>
      <div className="fds-tx-kpi-amt" style={{ color: value < 0 ? 'var(--bad)' : 'var(--ink)' }}>
        {fmtBRL(value)}
      </div>
      {spark && <Sparkline values={spark} width={180} height={26} accent={accent} glow={variant === 'v3'}/>}
      {kind === 'pending' && (
        <div className="fds-tx-kpi-pending">
          <span><Icon.Clock size={11}/> {pendingCount ?? 0} {(pendingCount ?? 0) === 1 ? 'item em aberto' : 'itens em aberto'}</span>
          <button type="button" className="fds-link-sm" onClick={onSeePending} style={{ background:'none', border:'none', padding:'8px 4px', minHeight:44, touchAction:'manipulation', WebkitTapHighlightColor:'transparent', color:'var(--accent)', cursor:'pointer' }}>Ver →</button>
        </div>
      )}
    </div>
  );
}

// ─── Modal: Editar Transação ──────────────────────────────────
// Salvar nunca fica mudo: o que falta aparece no campo, e descrição em branco
// vira pergunta. Usado em Lançar e em Editar.
var SEM_DESCRICAO = 'Sem descrição';
function perguntarSemDescricao(confirmar, botao) {
  return confirmar({
    title: 'Salvar sem descrição?',
    message: 'O lançamento vai aparecer como "' + SEM_DESCRICAO + '". Depois você pode tocar nele e escrever o nome.',
    confirmLabel: botao,
    cancelLabel: 'Escrever',
  });
}
// Leva a pessoa até o campo que falta.
function irParaCampo(ref) {
  var el = ref.current;
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'center' });
}
function ErroCampo({ children }) {
  return <span className="fds-tx-campo-erro" role="alert">{children}</span>;
}

function EditTxModal({ tx, onClose }) {
  const { categories, updateTransaction, deleteTransaction, accountsPicker: accounts, cards } = useFides();
  const { confirm: confirmDelete, ConfirmHost } = window.FidesUI.useConfirm();

  const parseVal = (s) => {
    const clean = String(s).replace(/\./g, '').replace(',', '.');
    return parseFloat(clean) || 0;
  };

  // Inferir pay da tx existente — cartão UUID → credito, conta → debito
  const _cardIds = new Set((cards || []).map(c => c.id));
  const [pay,    setPay]    = React.useState(_cardIds.has(tx.acct) ? 'credito' : 'debito');
  const [kind,   setKind]   = React.useState(tx.val >= 0 ? 'receita' : 'despesa');
  const [desc,   setDesc]   = React.useState(tx.desc  || '');
  const [val,    setVal]    = React.useState(Math.abs(tx.val).toLocaleString('pt-BR', { minimumFractionDigits: 2 }));
  const [date,   setDate]   = React.useState(tx.date  || '');
  const [cat,    setCat]    = React.useState(tx.cat   || '');
  const [acct,   setAcct]   = React.useState(tx.acct  || '');
  React.useEffect(() => {
    if (!acct && accounts.length > 0) setAcct(accounts[0].id);
  }, [accounts]);
  const [status, setStatus] = React.useState(tx.status || 'pago');
  const isCard = pay === 'credito';
  React.useEffect(function () {
    if (isCard) setStatus('pendente');
  }, [isCard]);

  const [erroValor, setErroValor] = React.useState(false);
  const refDesc = React.useRef(null), refValor = React.useRef(null);

  const handleSave = async () => {
    const numVal = parseVal(val);
    if (!(numVal > 0)) { setErroValor(true); irParaCampo(refValor); return; }
    if (!desc.trim() && !(await perguntarSemDescricao(confirmDelete, 'Salvar assim'))) { irParaCampo(refDesc); return; }
    // FIX-EDIT-MES: recalcular mes de fatura se for cartao de credito
    let mesFinal;
    if (pay === 'credito' && acct && date) {
      const card = (cards || []).find(c => c.id === acct);
      if (card) {
        const [yr, mm, dd] = String(date).split('-');
        const mesCalc = window.mesFaturaFor(dd + '/' + mm, card, parseInt(yr));
        if (mesCalc) mesFinal = mesCalc;
      }
    }
    updateTransaction(tx._id, {
      desc: desc.trim() ? desc : SEM_DESCRICAO,
      val:    kind === 'despesa' ? -numVal : numVal,
      cat,
      acct,
      status,
      date,
      ...(mesFinal !== undefined ? { month: mesFinal } : {}),
    });
    onClose();
  };

  const handleDelete = async () => {
    const ok = await confirmDelete({ title: `Excluir "${tx.desc}"?`, destructive: true });
    if (ok) {
      deleteTransaction(tx._id);
      onClose();
    }
  };

  const catEntries = Object.entries(categories);

  return (<>
    <div className="fds-modal-backdrop" onClick={onClose}>
      <div className="fds-modal" onClick={(e) => e.stopPropagation()}>
        <header className="fds-modal-head">
          <h2 className="fds-modal-title">Editar transação</h2>
          <button className="fds-modal-close" onClick={onClose}><Icon.X size={16}/></button>
        </header>

        <div className="fds-modal-body">
          {/* Tipo: Despesa / Receita */}
          <div className="fds-field">
            <label className="fds-label">Tipo</label>
            <div className="fds-seg">
              <button type="button" className={kind === 'despesa' ? 'on' : ''} onClick={() => setKind('despesa')}>Despesa</button>
              <button type="button" className={kind === 'receita' ? 'on' : ''} onClick={() => setKind('receita')}>Receita</button>
            </div>
          </div>

          {/* Pagamento: Débito / Crédito */}
          <div className="fds-field">
            <label className="fds-label">Forma de pagamento</label>
            <div className="fds-seg">
              <button type="button" className={pay === 'debito' ? 'on' : ''} onClick={() => {
                setPay('debito');
                setAcct(accounts[0]?.id || '');
              }}>Débito</button>
              <button type="button" className={pay === 'credito' ? 'on' : ''} onClick={() => {
                setPay('credito');
                setAcct(cards[0]?.id || '');
              }}>Crédito</button>
            </div>
          </div>

          {/* Descrição */}
          <div className="fds-field">
            <label className="fds-label">Descrição</label>
            <input className="fds-input" ref={refDesc} value={desc}
                   onChange={(e) => setDesc(e.target.value)}
                   placeholder="Ex: Supermercado"/>
          </div>

          {/* Valor */}
          <div className="fds-field">
            <label className="fds-label">Valor (R$)</label>
            <input className="fds-input" ref={refValor} value={val} aria-invalid={erroValor}
                   onChange={(e) => { setVal(e.target.value); setErroValor(false); }}
                   placeholder="0,00" inputMode="decimal"/>
            {erroValor && <ErroCampo>Digite um valor maior que zero.</ErroCampo>}
          </div>

          {/* Data */}
          <div className="fds-field">
            <label className="fds-label">Data</label>
            <input className="fds-input" type="date" value={date}
                   onChange={(e) => setDate(e.target.value)}/>
          </div>

          {/* Categoria */}
          <div className="fds-field">
            <label className="fds-label">Categoria</label>
            <select className="fds-select" value={cat} onChange={(e) => setCat(e.target.value)}>
              {catEntries.map(([k, v]) => (
                <option key={k} value={k}>{v.emoji} {v.label}</option>
              ))}
            </select>
          </div>

          {/* Conta / Cartão */}
          <div className="fds-field">
            <label className="fds-label">{pay === 'credito' ? 'Cartão' : 'Conta'}</label>
            <select className="fds-select" value={acct} onChange={(e) => setAcct(e.target.value)}>
              {pay === 'credito'
                ? cards.map(c => <option key={c.id} value={c.id}>{c.name} {c.tag}</option>)
                : accounts.map(a => <option key={a.id} value={a.id}>{a.name}{isReserva(a) ? ' (reserva)' : ''} ·· {a.tag}</option>)}
            </select>
          </div>

          {/* Status */}
          <div className="fds-field">
            <label className="fds-label">Status</label>
            <div className="fds-seg">
              <button type="button"
                      className={status === 'pago' ? 'on' : ''}
                      disabled={isCard}
                      onClick={() => !isCard && setStatus('pago')}>Pago</button>
              <button type="button"
                      className={status === 'pendente' ? 'on' : ''}
                      onClick={() => setStatus('pendente')}>Pendente</button>
            </div>
            {isCard && (
              <p className="tx-credit-notice">
                Compras no crédito são pagas ao quitar a fatura
              </p>
            )}
          </div>
        </div>

        <footer className="fds-modal-foot">
          <button className="fds-btn-ghost danger" onClick={handleDelete}>
            <Icon.X size={13}/> Excluir
          </button>
          <div className="fds-modal-foot-actions">
            <button className="fds-btn-ghost" onClick={onClose}>Cancelar</button>
            <button className="fds-btn-primary" onClick={handleSave}>
              <Icon.Check size={14}/> Salvar alterações
            </button>
          </div>
        </footer>
      </div>
    </div>
    {/* Fora do fundo: tocar na pergunta não pode fechar a janela. */}
    <ConfirmHost />
  </>);
}

// ─── Modal: Nova Transação ────────────────────────────────────
function NovaTransacaoModal({ open, onClose, onSave, variant, onIrRenda }) {
  const { categories, openCategoryModal, accountsPicker: accounts, cards, transferFunds, addTransaction, addTransactions, categoryUsage, temRendaPrevista, commitmentsReady } = useFides();
  const toast = window.FidesUI.useToast();
  const { confirm: perguntar, ConfirmHost } = window.FidesUI.useConfirm();
  const [erro, setErro] = React.useState(null); // 'valor' | 'origem' | 'destino' | null
  const refDesc = React.useRef(null), refValor = React.useRef(null), refOrigem = React.useRef(null), refDestino = React.useRef(null);
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onClose);
  const today = new Date();
  const todayStr = `${String(today.getDate()).padStart(2,'0')}/${String(today.getMonth()+1).padStart(2,'0')}/${today.getFullYear()}`;

  const [kind, setKind] = React.useState('despesa');
  const [pay, setPay] = React.useState('debito');
  const [acct, setAcct] = React.useState('');
  const [toAcct, setToAcct] = React.useState('');
  const [card, setCard] = React.useState('');
  React.useEffect(() => {
    if (!acct || !accounts.find(a => a.id === acct)) setAcct(accounts[0]?.id || '');
  }, [accounts]);
  React.useEffect(() => {
    if (!card || !cards.find(c => c.id === card)) setCard(cards[0]?.id || '');
  }, [cards]);
  const [cat, setCat] = React.useState('mercado');
  const [paid, setPaid] = React.useState(true);
  const [recur, setRecur] = React.useState(false);
  const [recurMode, setRecurMode] = React.useState('fixo'); // 'fixo' | number of months
  const [parcelas, setParcelas] = React.useState(1);
  const [desc, setDesc] = React.useState('');
  const [val, setVal] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [date, setDate] = React.useState(todayStr);

  // Parcelamento só faz sentido em despesas no crédito
  const canParcelar = pay === 'credito' && kind === 'despesa';
  React.useEffect(() => { if (!canParcelar) setParcelas(1); }, [canParcelar]);

  // derivado — true quando a conta selecionada for um cartão de crédito
  const isCard = pay === 'credito';
  React.useEffect(() => {
    if (isCard) setPaid(false);
  }, [isCard]);

  // When user switches kind, pick a sensible default category
  React.useEffect(() => {
    if (kind === 'receita' && categories[cat]?.group !== 'receita') {
      const first = Object.entries(categories).find(([, c]) => c.group === 'receita');
      if (first) setCat(first[0]);
    } else if (kind !== 'receita' && categories[cat]?.group === 'receita') {
      setCat('mercado');
    }
  }, [kind]);

  const resetForm = () => {
    setErro(null);
    setKind('despesa');
    setPay('debito');
    setCat('mercado');
    setPaid(true);
    setRecur(false);
    setRecurMode('fixo');
    setParcelas(1);
    setDesc('');
    setVal('');
    setDate(todayStr);
    setToAcct('');
  };

  // Lançou e fechou: limpa só depois que a janela some, para a próxima abrir
  // vazia. Quem fecha sem lançar não perde o que digitou.
  const limparAoFechar = React.useRef(false);
  React.useEffect(() => {
    if (!rendered && limparAoFechar.current) { limparAoFechar.current = false; resetForm(); }
  }, [rendered]);

  if (!rendered) return null;
  const accentByKind = kind === 'despesa' ? 'var(--bad)' : kind === 'receita' ? 'var(--ok)' : 'var(--info)';

  // Parse "1.234,56" or "1234.56" or "1234,56" into number
  const parseVal = (s) => {
    if (!s) return 0;
    const cleaned = String(s).replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
    return parseFloat(cleaned) || 0;
  };
  // Normalize date dd/mm/yyyy → dd/mm (matches existing TRANSACTIONS shape)
  const shortDate = (d) => {
    const parts = String(d).split('/');
    return parts[0] && parts[1] ? `${parts[0].padStart(2,'0')}/${parts[1].padStart(2,'0')}` : todayStr.slice(0,5);
  };

  // Preview de limite da categoria selecionada (TX-08) — variaveis derivadas
  // simples, sem hooks novos (Rules of Hooks). categoryUsage e' do mes
  // corrente (selectedMonth do store); parcelas futuras nao sao avaliadas
  // aqui (Pitfall 3 do 09-RESEARCH).
  const usage = categoryUsage.find((u) => u.cat_key === cat);
  const numVal = parseVal(val);
  const projectedSpent = (usage && usage.spent || 0) + (kind === 'despesa' ? numVal : 0);
  const projectedRemaining = (usage && usage.limit != null) ? usage.limit - projectedSpent : null;
  const projectedPct = (usage && usage.limit) ? (projectedSpent / usage.limit) * 100 : null;
  const projectedStatus = projectedRemaining == null ? null
    : projectedRemaining < 0 ? 'over'
    : (projectedPct != null && projectedPct >= 80) ? 'warn'
    : 'ok';

  // O que falta para lançar, na ordem da tela.
  const oQueFalta = () => {
    if (!(parseVal(val) > 0)) return ['valor', refValor];
    if (kind === 'transferencia' && !acct) return ['origem', refOrigem];
    if (kind === 'transferencia' && (!toAcct || toAcct === acct)) return ['destino', refDestino];
    return null;
  };

  // Build a list of transactions — one per parcela (crédito) ou por mês de recorrência (débito), ou apenas 1
  const buildTxs = () => {
    const numeric = parseVal(val);
    let N = 1;
    let modo = 'unica';
    if (canParcelar && parcelas > 1) { N = parcelas; modo = 'parcela'; }
    else if (recur && pay === 'debito' && typeof recurMode === 'number' && recurMode > 1) { N = recurMode; modo = 'recur'; }

    // Para parcelamento: divide o valor pelas parcelas; para recorrência débito: cada mês mantém o valor completo
    const each = modo === 'parcela' ? numeric / N : numeric;
    const signed = kind === 'receita' ? Math.abs(each)
                  : kind === 'despesa' ? -Math.abs(each)
                  : 0;
    const acctId = pay === 'debito' ? acct : (cards.find(c => c.id === card)?.id || acct);
    const groupId = N > 1 ? 'g' + Date.now() : null;
    // Parse date dd/mm[/yyyy]
    const parts = String(date).split('/').map(s => parseInt(s, 10));
    const baseDay = parts[0] || today.getDate();
    const baseMonth = (parts[1] || (today.getMonth() + 1)) - 1; // 0-indexed
    const baseYear = parts[2]
      ? (parts[2] < 100 ? 2000 + parts[2] : parts[2])
      : (parts[0] && parts[1] ? inferirAnoDDMM(parts[0], parts[1], 'proximo') : today.getFullYear());
    return Array.from({ length: N }, (_, i) => {
      const dt = new Date(baseYear, baseMonth + i, 1);
      const last = new Date(baseYear, baseMonth + i + 1, 0).getDate();
      dt.setDate(Math.min(baseDay, last));
      const dStr = `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}`;
      const mesStr = `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}`;
      return {
        d: dStr,
        mes: mesStr,
        desc: desc.trim() || SEM_DESCRICAO,
        cat,
        acct: acctId,
        val: signed,
        status: i === 0 && paid ? 'pago' : 'pendente',
        // Único caso "fixo" também marca recur, sem gerar mais transações
        ...((recur && (modo === 'unica' || modo === 'recur')) ? { recur: 'mensal' } : {}),
        ...(modo === 'parcela' ? { sub: `${i+1}/${N}`, grupo: groupId } : {}),
        ...(modo === 'recur' ? { sub: `${i+1}/${N}`, grupo: groupId } : {}),
      };
    });
  };

  const handleSave = async (keepOpen = false) => {
    if (saving) return; // evita lançamento duplicado por toque repetido
    const falta = oQueFalta();
    if (falta) { setErro(falta[0]); irParaCampo(falta[1]); return; }
    if (kind !== 'transferencia' && pay === 'debito' && accounts.length === 0) {
      toast.error('Adicione uma conta antes de lançar.');
      return;
    }
    if (kind !== 'transferencia' && !desc.trim()
        && !(await perguntarSemDescricao(perguntar, 'Lançar assim'))) { irParaCampo(refDesc); return; }
    if (kind === 'transferencia') {
      const originAcct = accounts.find(a => a.id === acct);
      if (originAcct && originAcct.balance <= 0) {
        const absVal = Math.abs(originAcct.balance).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
        const saldoLabel = originAcct.balance < 0 ? `−R$ ${absVal}` : `R$ 0,00`;
        const confirmed = window.confirm(
          `A conta "${originAcct.name}" está com saldo ${saldoLabel}.\n\nEsta transferência deixará o saldo ainda mais negativo. Deseja continuar mesmo assim?`
        );
        if (!confirmed) return;
      }
      const p = String(date).split('/');
      const iso = (p[0] && p[1])
        ? `${p[2] ? (p[2].length === 2 ? '20' + p[2] : p[2]) : inferirAnoDDMM(parseInt(p[0], 10), parseInt(p[1], 10), 'proximo')}-${p[1].padStart(2,'0')}-${p[0].padStart(2,'0')}`
        : null;
      const ok = await transferFunds({ from: acct, to: toAcct, val: parseVal(val), date: iso, desc: desc.trim() });
      if (ok) {
        toast.success('Transferência lançada');
        if (keepOpen) { resetForm(); } else { limparAoFechar.current = true; requestClose(); }
      }
      return;
    }
    const txs = buildTxs();
    setSaving(true);
    let ok = false;
    try {
      ok = txs.length === 1 ? await addTransaction(txs[0]) : await addTransactions(txs);
    } finally {
      setSaving(false);
    }
    if (!ok) return; // o erro já aparece no aviso; o modal fica aberto com os dados
    // Compra no cartão vai para a fatura (ex.: compra depois do fechamento cai
    // na fatura do mês seguinte) e some da lista do mês atual. Dizer onde foi
    // parar evita a impressão de que "nada aconteceu".
    const cardObj = pay !== 'debito' ? cards.find(c => c.id === txs[0].acct) : null;
    let msg = txs.length > 1 ? `${txs.length} transações lançadas` : 'Transação lançada';
    if (cardObj && window.mesFaturaFor) {
      const yr = parseInt(String(txs[0].mes).slice(0, 4), 10) || today.getFullYear();
      const fat = window.mesFaturaFor(txs[0].d, cardObj, yr);
      if (fat) {
        const MESES = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
        const [fy, fm] = fat.split('-').map(n => parseInt(n, 10));
        msg = (txs.length > 1 ? `Compra parcelada lançada no ${cardObj.name}, a partir da fatura de ` : `Compra lançada na fatura de `)
            + `${MESES[fm - 1]}/${fy}` + (txs.length > 1 ? '' : ` do ${cardObj.name}`);
      }
    }
    // Descoberta de Minha renda (PR-A): receita da categoria Salário (chave
    // 'salario'; uma categoria criada pelo usuário com outro id fica de fora)
    // sem renda ativa cadastrada → o aviso oferece informar a renda, 8 s.
    if (kind === 'receita' && txs[0].cat === 'salario' && commitmentsReady && !temRendaPrevista && onIrRenda) {
      toast.success(`${msg}. Esse salário cai todo mês?`, 8000, {
        label: 'Informar minha renda',
        onClick: () => { if (keepOpen) requestClose(); onIrRenda(); },
      });
    } else {
      toast.success(msg, 5000);
    }
    if (keepOpen) { resetForm(); } else { limparAoFechar.current = true; requestClose(); }
  };

  return (<>
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} onClick={(e) => e.stopPropagation()}>
        <header className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow">Lançar</div>
            <h2 className="fds-modal-title">Nova transação</h2>
          </div>
          <button className="fds-icon-btn" onClick={requestClose}><Icon.X size={16}/></button>
        </header>

        {/* Type segmented */}
        <div className="fds-seg fds-seg-3" data-accent={accentByKind}>
          {[
            ['despesa','Despesa', Icon.TrendDown],
            ['receita','Receita', Icon.TrendUp],
            ['transferencia','Transferência', Icon.Arrow],
          ].map(([k,l,Ic]) => (
            <button key={k} className={`${kind===k?'on':''}`} onClick={() => { setKind(k); setErro(null); if (k !== 'despesa') setPay('debito'); }}>
              <Ic size={14}/> {l}
            </button>
          ))}
        </div>

        <div className="fds-modal-body">
          <div className="fds-modal-row two">
            <label className="fds-field">
              <span>{kind === 'transferencia' ? 'Descrição (opcional)' : 'Descrição'}</span>
              <input className="fds-input" ref={refDesc} placeholder="ex: Mercado Atacadão"
                     value={desc} onChange={(e) => setDesc(e.target.value)}/>
            </label>
            <label className="fds-field">
              <span>Valor</span>
              <div className="fds-input-money">
                <span className="prefix">R$</span>
                <input className="fds-input" ref={refValor} placeholder="0,00" aria-invalid={erro === 'valor'}
                       value={val} onChange={(e) => { setVal(e.target.value); setErro(null); }}
                       style={{ color: kind === 'despesa' ? 'var(--bad)' : kind === 'receita' ? 'var(--ok)' : 'var(--ink)' }}/>
              </div>
              {erro === 'valor' && <ErroCampo>Digite um valor maior que zero.</ErroCampo>}
            </label>
          </div>

          <div className={`fds-modal-row${kind === 'transferencia' ? '' : ' two'}`}>
            <label className="fds-field">
              <span>Data</span>
              <div className="fds-input-icon">
                <Icon.Calendar size={14} style={{ opacity: 0.5 }}/>
                {/* 21/12: seletor de data do aparelho (igual ao Editar). O estado
                    segue em DD/MM/AAAA; o campo converte de/para AAAA-MM-DD. */}
                <input className="fds-input" type="date"
                       value={(() => { const p = String(date).split('/'); return p.length === 3 && p[2].length === 4 ? `${p[2]}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}` : ''; })()}
                       onChange={(e) => { const v = e.target.value; if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { const [y, m, d] = v.split('-'); setDate(`${d}/${m}/${y}`); } }}/>
              </div>
            </label>
            {kind !== 'transferencia' && (
            <label className="fds-field">
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                Categoria
                <button
                  type="button"
                  onClick={openCategoryModal}
                  style={{
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                    border: 'none',
                    borderRadius: 8,
                    padding: '0 10px',
                    minHeight: 44,
                    fontFamily: 'inherit',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    touchAction: 'manipulation',
                    WebkitTapHighlightColor: 'transparent',
                  }}
                >
                  <Icon.Plus size={12}/> Gerenciar
                </button>
              </span>
              <div className="fds-input-select">
                <CategoryAvatar cat={cat} size={20}/>
                <select className="fds-select" value={cat} onChange={(e) => setCat(e.target.value)}>
                  {kind === 'receita' ? (
                    <optgroup label="Receitas">
                      {Object.entries(categories).filter(([,c]) => c.group === 'receita').map(([k,c]) => (
                        <option key={k} value={k}>{c.emoji ? c.emoji + '  ' : ''}{c.label}</option>
                      ))}
                    </optgroup>
                  ) : (
                    <>
                      <optgroup label="Essencial">
                        {Object.entries(categories).filter(([,c]) => c.group === 'essencial').map(([k,c]) => (
                          <option key={k} value={k}>{c.emoji ? c.emoji + '  ' : ''}{c.label}</option>
                        ))}
                      </optgroup>
                      <optgroup label="Estilo de vida">
                        {Object.entries(categories).filter(([,c]) => c.group === 'estilo').map(([k,c]) => (
                          <option key={k} value={k}>{c.emoji ? c.emoji + '  ' : ''}{c.label}</option>
                        ))}
                      </optgroup>
                      <optgroup label="Futuro (guardar, investir, dívidas)">
                        {Object.entries(categories).filter(([,c]) => c.group === 'divida').map(([k,c]) => (
                          <option key={k} value={k}>{c.emoji ? c.emoji + '  ' : ''}{c.label}</option>
                        ))}
                      </optgroup>
                    </>
                  )}
                </select>
                <Icon.Down size={13} style={{ opacity: 0.5 }}/>
              </div>
            </label>
            )}
          </div>

          {/* Preview de limite da categoria selecionada (TX-08) */}
          {kind !== 'transferencia' && usage && usage.limit != null && (
            <div className={"fds-tx-limit-preview is-" + projectedStatus}>
              <div className="fds-tx-limit-preview-line">
                após esta transação: <strong>{fmtBRL(projectedRemaining)}</strong> restante de {fmtBRL(usage.limit)}
              </div>
              <div className="fds-tx-limit-preview-note">limite do mês atual — parcelas futuras não avaliadas</div>
            </div>
          )}

          {/* Transferência: contas de origem e destino */}
          {kind === 'transferencia' && (
            <>
              <label className="fds-field">
                <span>Conta de origem</span>
                <div className="fds-input-select">
                  <select className="fds-select" ref={refOrigem} aria-invalid={erro === 'origem'} value={acct} onChange={(e) => { setAcct(e.target.value); setErro(null); }} style={{ minHeight: 44, touchAction: 'manipulation' }}>
                    <option value="">Selecione</option>
                    {accounts.map(a => <option key={a.id} value={a.id}>{a.name}{isReserva(a) ? ' (reserva)' : ''} ·· {a.tag}</option>)}
                  </select>
                </div>
                {erro === 'origem' && <ErroCampo>Escolha de onde sai o dinheiro.</ErroCampo>}
              </label>
              <label className="fds-field">
                <span>Conta de destino</span>
                <div className="fds-input-select">
                  <select className="fds-select" ref={refDestino} aria-invalid={erro === 'destino'} value={toAcct} onChange={(e) => { setToAcct(e.target.value); setErro(null); }} style={{ minHeight: 44, touchAction: 'manipulation' }}>
                    <option value="">Selecione</option>
                    {accounts.filter(a => a.id !== acct).map(a => <option key={a.id} value={a.id}>{a.name}{isReserva(a) ? ' (reserva)' : ''} ·· {a.tag}</option>)}
                  </select>
                </div>
                {erro === 'destino' && <ErroCampo>Escolha para onde vai o dinheiro.</ErroCampo>}
              </label>
            </>
          )}

          {/* Pagamento segmented */}
          {kind === 'despesa' && (
          <div className="fds-field">
            <span>Forma de pagamento</span>
            <div className="fds-seg fds-seg-2">
              <button className={pay==='debito'?'on':''} onClick={() => setPay('debito')}>
                <Icon.Bank size={14}/> Débito
              </button>
              <button className={pay==='credito'?'on':''} onClick={() => setPay('credito')}>
                <Icon.Card size={14}/> Crédito
              </button>
            </div>
          </div>
          )}

          {kind !== 'transferencia' && (
          <div className="fds-modal-row two">
            <label className="fds-field">
              <span>{pay === 'debito' ? 'Conta' : 'Cartão'}</span>
              <div className="fds-input-select">
                {pay === 'debito' ? (
                  accounts.length === 0 ? (
                    <span style={{ color: 'var(--warn)', fontSize: 13, padding: '0 4px', minHeight: 44, display: 'flex', alignItems: 'center', touchAction: 'manipulation' }}>
                      Nenhuma conta cadastrada. Adicione uma conta primeiro.
                    </span>
                  ) : (
                    <>
                      <span className="fds-acct-mark-sm" style={{ background: accounts.find(a => a.id === acct)?.color }}/>
                      <select className="fds-select" value={acct} onChange={(e) => setAcct(e.target.value)}>
                        {accounts.map(a => <option key={a.id} value={a.id}>{a.name}{isReserva(a) ? ' (reserva)' : ''} ·· {a.tag}</option>)}
                      </select>
                    </>
                  )
                ) : (
                  <>
                    <Icon.Card size={14}/>
                    <select className="fds-select" value={card} onChange={(e) => setCard(e.target.value)}>
                      {cards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </>
                )}
                <Icon.Down size={13} style={{ opacity: 0.5 }}/>
              </div>
            </label>
            <label className="fds-field">
              <span>Etiqueta</span>
              <div className="fds-input-icon">
                <Icon.Tag size={14} style={{ opacity: 0.5 }}/>
                <input className="fds-input" placeholder="Opcional"/>
              </div>
            </label>
          </div>
          )}

          {/* Parcelamento — apenas para despesa no crédito */}
          {canParcelar && (
            <div className="fds-field parc-field">
              <span>
                Parcelamento
                {parcelas > 1 && <span className="parc-active-tag">{parcelas}×</span>}
              </span>
              <div className="parc-row">
                <div className="parc-chips">
                  {[1,2,3,6,10,12,18,24].map(n => (
                    <button key={n} type="button"
                            className={`parc-chip${parcelas === n ? ' on' : ''}`}
                            onClick={() => setParcelas(n)}>
                      {n}<span className="parc-chip-x">x</span>
                    </button>
                  ))}
                  <div className="parc-stepper">
                    <button type="button" className="parc-step-btn"
                            onClick={() => setParcelas(p => Math.max(1, p - 1))}
                            disabled={parcelas <= 1}>−</button>
                    <span className="parc-step-val">{parcelas}</span>
                    <button type="button" className="parc-step-btn"
                            onClick={() => setParcelas(p => Math.min(48, p + 1))}
                            disabled={parcelas >= 48}>+</button>
                  </div>
                </div>
                {parcelas > 1 ? (
                  <div className="parc-preview">
                    <div className="parc-preview-amt">
                      <span className="parc-preview-n">{parcelas}×</span>
                      <strong>{fmtBRL(parseVal(val) / parcelas)}</strong>
                    </div>
                    <div className="parc-preview-meta">
                      Total {fmtBRL(parseVal(val))} · 1ª em {shortDate(date)} · última em {(() => {
                        const parts = String(date).split('/').map(s => parseInt(s, 10));
                        const last = new Date(parts[2] || today.getFullYear(), (parts[1] || 1) - 1 + (parcelas - 1), 1);
                        const lastDay = new Date(last.getFullYear(), last.getMonth() + 1, 0).getDate();
                        last.setDate(Math.min(parts[0] || 1, lastDay));
                        return `${String(last.getDate()).padStart(2,'0')}/${String(last.getMonth()+1).padStart(2,'0')}/${last.getFullYear()}`;
                      })()}
                    </div>
                  </div>
                ) : (
                  <div className="parc-preview parc-preview-empty">
                    <span>À vista · cobrado integral na fatura</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {kind !== 'transferencia' && (
          <div className="fds-toggles">
            <label className={`fds-toggle${isCard ? ' toggle-disabled' : ''}`}>
              <input type="checkbox" checked={paid} disabled={isCard} onChange={(e) => setPaid(e.target.checked)}/>
              <span className="fds-toggle-sw"/>
              <span>Marcar como pago</span>
            </label>
            {isCard && (
              <p className="tx-credit-notice">
                Compras no crédito são pagas ao quitar a fatura
              </p>
            )}
            <label className="fds-toggle">
              <input type="checkbox" checked={recur} onChange={(e) => setRecur(e.target.checked)}/>
              <span className="fds-toggle-sw"/>
              <span>Transação recorrente</span>
              {recur && (
                <span className="fds-mini-tag soft">
                  {pay === 'debito'
                    ? (recurMode === 'fixo' ? 'gasto fixo' : `${recurMode} meses`)
                    : 'mensal'}
                </span>
              )}
            </label>
          </div>
          )}

          {/* Sub-controle de recorrência — só quando ligada e em débito */}
          {kind !== 'transferencia' && recur && pay === 'debito' && (
            <div className="fds-field parc-field">
              <span>
                Duração da recorrência
                <span className="parc-active-tag" style={{ background: 'var(--accent-2)' }}>
                  {recurMode === 'fixo' ? '∞' : `${recurMode}m`}
                </span>
              </span>
              <div className="parc-row">
                <div className="parc-chips">
                  <button type="button"
                          className={`parc-chip${recurMode === 'fixo' ? ' on' : ''}`}
                          onClick={() => setRecurMode('fixo')}>
                    Fixo <span className="parc-chip-x">∞</span>
                  </button>
                  {[3, 6, 12, 24, 48].map(n => (
                    <button key={n} type="button"
                            className={`parc-chip${recurMode === n ? ' on' : ''}`}
                            onClick={() => setRecurMode(n)}>
                      {n}<span className="parc-chip-x">m</span>
                    </button>
                  ))}
                  {typeof recurMode === 'number' && (
                    <div className="parc-stepper">
                      <button type="button" className="parc-step-btn"
                              onClick={() => setRecurMode(p => Math.max(2, p - 1))}
                              disabled={recurMode <= 2}>−</button>
                      <span className="parc-step-val">{recurMode}</span>
                      <button type="button" className="parc-step-btn"
                              onClick={() => setRecurMode(p => Math.min(120, p + 1))}
                              disabled={recurMode >= 120}>+</button>
                    </div>
                  )}
                </div>
                <div className={`parc-preview${recurMode === 'fixo' ? ' parc-preview-empty' : ''}`}>
                  {recurMode === 'fixo' ? (
                    <span>Renova todo mês até você cancelar · 1 lançamento por mês</span>
                  ) : (
                    <>
                      <div className="parc-preview-amt">
                        <span className="parc-preview-n">{recurMode}×</span>
                        <strong>{fmtBRL(parseVal(val))}/mês</strong>
                      </div>
                      <div className="parc-preview-meta">
                        Total {fmtBRL(parseVal(val) * recurMode)} · {recurMode} lançamentos a partir de {shortDate(date)}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Preview */}
          <div className="fds-modal-preview">
            <div className="fds-preview-eyebrow">
              Preview
              {parcelas > 1 && <span className="fds-mini-tag soft" style={{ marginLeft: 8 }}>1/{parcelas}</span>}
            </div>
            {kind === 'transferencia' ? (
              <div className="fds-preview-row">
                <span style={{ width:36,height:36,borderRadius:10,background:'color-mix(in oklab,var(--info) 15%,transparent)',border:'1px solid color-mix(in oklab,var(--info) 30%,transparent)',display:'inline-flex',alignItems:'center',justifyContent:'center',fontSize:18,lineHeight:1,flex:'none' }}>↔</span>
                <div className="fds-recent-meta">
                  <div className="fds-recent-desc">{desc || 'Transferência entre contas'}</div>
                  <div className="fds-recent-sub">
                    {shortDate(date)}
                    {acct && toAcct
                      ? <span> · {accounts.find(a => a.id === acct)?.name || '?'} → {accounts.find(a => a.id === toAcct)?.name || '?'}</span>
                      : <span style={{ color: 'var(--warn)' }}> · selecione as contas acima</span>}
                  </div>
                </div>
                <div className="fds-recent-amt">{val ? 'R$ ' + val : 'R$ 0,00'}</div>
              </div>
            ) : (
              <div className="fds-preview-row">
                <CategoryAvatar cat={cat} size={36}/>
                <div className="fds-recent-meta">
                  <div className="fds-recent-desc">{desc || 'Sua transação aparecerá aqui'}</div>
                  <div className="fds-recent-sub">
                    {shortDate(date)} <span className="fds-bullet">·</span> {categories[cat]?.label || cat}
                    {parcelas > 1 && <span className="fds-mini-tag soft">{parcelas}× parcelada</span>}
                    {!paid && <span className="fds-mini-tag warn">pendente</span>}
                  </div>
                </div>
                <div className={`fds-recent-amt ${kind==='receita'?'pos':kind==='despesa'?'neg':''}`}>
                  {kind === 'receita' ? '+' : kind === 'despesa' ? '−' : ''}R$&nbsp;{parcelas > 1 && parseVal(val) > 0
                    ? (parseVal(val) / parcelas).toLocaleString('pt-BR',{minimumFractionDigits:2})
                    : (val || '0,00')}
                </div>
              </div>
            )}
          </div>
        </div>

        <footer className="fds-modal-foot">
          <button className="fds-btn-ghost" onClick={requestClose}>Cancelar</button>
          <div className="fds-modal-foot-actions">
            <button className="fds-btn-secondary" onClick={() => handleSave(true)} disabled={saving}>Salvar e novo</button>
            <button className="fds-btn-primary" onClick={() => handleSave(false)} disabled={saving}>
              <Icon.Check size={14}/> Lançar transação
            </button>
          </div>
        </footer>
      </div>
    </div>
    <ConfirmHost />
  </>);
}

Object.assign(window, { Transacoes, EditTxModal, NovaTransacaoModal });
