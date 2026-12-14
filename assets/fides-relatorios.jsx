// ─── Relatórios (Phase 21 · C2a) ─────────────────────────────────────
// "Onde foi" e "O que vem aí". Os números saem de funções puras (topo do
// arquivo) para que a tela e, depois, o assistente deem o mesmo resultado.
//
// Onde foi: despesas LANÇADAS do mês (val < 0, sem movimentação, mês pelo
// txMonth: no cartão é o mês da fatura). A soma das linhas é igual às despesas
// lançadas do resumo do mês. Comparação com o "típico" = mediana dos meses
// anteriores (até 6, só a partir do primeiro mês com despesa; mês sem gasto
// na categoria conta como zero), a mesma ideia dos limites sugeridos (C1a).
//
// O que vem aí: os próximos 30 dias dos Compromissos (contas, faturas,
// reposições) e as parcelas do cartão já lançadas nas faturas dos próximos
// meses. Nada é estimado aqui: só o que já está cadastrado.

function __rel_mediana(vs) {
  const a = [...vs].sort((x, y) => x - y);
  const n = a.length;
  if (!n) return 0;
  return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
}
function __rel_mesAnterior(ym) {
  let [y, m] = ym.split('-').map(Number);
  m -= 1; if (m === 0) { m = 12; y -= 1; }
  return `${y}-${String(m).padStart(2, '0')}`;
}
function __rel_mesSeguinte(ym) {
  let [y, m] = ym.split('-').map(Number);
  m += 1; if (m === 13) { m = 1; y += 1; }
  return `${y}-${String(m).padStart(2, '0')}`;
}
const __rel_mesDe = (t) => (typeof txMonth === 'function' ? txMonth(t) : t.mes) || '';

// Top N categorias do mês + "Outras". `renda` = receitas do mês (com as
// previstas), só para o "% da renda"; sem renda, o % some.
function relatorioOndeFoi({ transactions = [], categories = {}, mes, mesAtual, renda = 0, top = 5, maxMeses = 6 }) {
  const desp = transactions.filter(t => t && !t.isTransfer && Number(t.val) < 0);
  const doMes = {};
  let primeiro = null;
  desp.forEach(t => {
    const m = __rel_mesDe(t);
    if (!m) return;
    if (primeiro == null || m < primeiro) primeiro = m;
    if (m === mes) doMes[t.cat] = (doMes[t.cat] || 0) + Math.abs(Number(t.val));
  });
  // Meses anteriores elegíveis (até maxMeses, desde o primeiro com despesa).
  const meses = [];
  let m = __rel_mesAnterior(mes);
  while (meses.length < maxMeses && primeiro && m >= primeiro) { meses.push(m); m = __rel_mesAnterior(m); }
  const porMesCat = {};
  if (meses.length) {
    const set = new Set(meses);
    desp.forEach(t => {
      const mm = __rel_mesDe(t);
      if (!set.has(mm)) return;
      const k = mm + '|' + t.cat;
      porMesCat[k] = (porMesCat[k] || 0) + Math.abs(Number(t.val));
    });
  }
  const comparar = meses.length >= 2;
  const emAndamento = !mesAtual || mes >= mesAtual;
  const total = Object.values(doMes).reduce((s, v) => s + v, 0);
  const linhas = Object.entries(doMes)
    .filter(([, v]) => v > 0)
    .map(([key, val]) => {
      const c = categories[key] || {};
      const mediana = comparar ? __rel_mediana(meses.map(mm => porMesCat[mm + '|' + key] || 0)) : null;
      const diff = mediana != null ? val - mediana : null;
      const folga = mediana != null ? Math.max(20, mediana * 0.1) : null;
      let tendencia = null;
      if (diff != null && diff > folga) tendencia = 'acima';
      // Mês em andamento ainda vai crescer: "abaixo do típico" só em mês fechado.
      else if (diff != null && !emAndamento && diff < -folga) tendencia = 'abaixo';
      return {
        key, label: c.label || key, emoji: c.emoji || '🏷️', tint: c.tint,
        val, pctRenda: renda > 0 ? val / renda : null, pctTotal: total > 0 ? val / total : 0,
        mediana, diff, tendencia,
      };
    })
    .sort((a, b) => b.val - a.val);
  const principais = linhas.slice(0, top);
  const resto = linhas.slice(top);
  const outras = resto.length ? {
    key: '__outras', label: resto.length === 1 ? resto[0].label : `Outras (${resto.length} categorias)`,
    emoji: resto.length === 1 ? resto[0].emoji : '…',
    val: resto.reduce((s, l) => s + l.val, 0),
    pctRenda: renda > 0 ? resto.reduce((s, l) => s + l.val, 0) / renda : null,
    pctTotal: total > 0 ? resto.reduce((s, l) => s + l.val, 0) / total : 0,
    mediana: null, diff: null, tendencia: null, categorias: resto,
  } : null;
  return { mes, total, renda, linhas: principais, outras, mesesComparados: meses.length, comparar };
}

// Próximos 30 dias (dos Compromissos) + parcelas do cartão nos próximos meses.
function relatorioOQueVem({ compromissos, transactions = [], cardIds = [], mesAtual, meses = 3, maxItens = 4 }) {
  const c = compromissos || {};
  const itens = c.itens || [];   // atrasados entram: também vão sair
  const cards = new Set(cardIds);
  const parcelas = [];
  let mm = mesAtual;
  for (let i = 0; i < meses; i++) {
    mm = __rel_mesSeguinte(mm);
    let total = 0, qtd = 0;
    transactions.forEach(t => {
      if (!t || t.isTransfer || !(Number(t.val) < 0) || !cards.has(t.acct)) return;
      if (__rel_mesDe(t) !== mm || t.status === 'pago') return;
      total += Math.abs(Number(t.val)); qtd += 1;
    });
    parcelas.push({ mes: mm, total, qtd });
  }
  return {
    ateISO: c.ateISO || null,
    qtd: itens.length,
    totalSai: c.totalSai != null ? c.totalSai : (c.total || 0),
    totalCofre: c.totalCofre || 0,
    itens: itens.slice(0, maxItens),
    parcelas,
    totalParcelas: parcelas.reduce((s, p) => s + p.total, 0),
  };
}

// ─── Tela ────────────────────────────────────────────────────────────
const REL_MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
function relMesCurto(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${REL_MESES_CURTOS[m - 1]}/${String(y).slice(2)}`;
}
function relDataCurta(iso) {
  if (!iso) return '';
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}
function relPct(p) {
  if (p == null) return null;
  const v = p * 100;
  return (v > 0 && v < 1) ? '<1%' : `${Math.round(v)}%`;
}

function RelLinha({ l, maior }) {
  const largura = maior > 0 ? Math.max(3, Math.round((l.val / maior) * 100)) : 0;
  return (
    <div className="rel-linha">
      <div className="rel-linha-top">
        <span className="rel-linha-ic" aria-hidden="true">{l.emoji}</span>
        <span className="rel-linha-nome">{l.label}</span>
        <span className="rel-linha-val">{fmtBRL(l.val)}</span>
      </div>
      <div className="rel-barra" aria-hidden="true"><i style={{ width: largura + '%' }}/></div>
      <div className="rel-linha-sub">
        {l.pctRenda != null
          ? <span>{relPct(l.pctRenda)} da renda</span>
          : <span>{relPct(l.pctTotal)} das despesas</span>}
        {l.tendencia === 'acima' && (
          <span className="rel-tend rel-tend-acima">▲ {fmtBRL(l.diff)} acima do típico</span>
        )}
        {l.tendencia === 'abaixo' && (
          <span className="rel-tend rel-tend-abaixo">▼ {fmtBRL(-l.diff)} abaixo do típico</span>
        )}
      </div>
    </div>
  );
}

function RelatoriosStudio({ onNav }) {
  const {
    transactions = [], categories = {}, selectedMonth, monthLabel, resumoMes,
    compromissos, cards = [],
  } = useFides();
  const Dica = (window.FidesUI && window.FidesUI.Dica) || (({ children }) => null);
  const mesAtual = (typeof hojeLocalISO === 'function' ? hojeLocalISO() : new Date().toISOString()).slice(0, 7);
  const r = resumoMes || {};
  const renda = Number(r.receitas) || 0;
  const despLancadas = Math.max(0, (Number(r.despesas) || 0) - (Number(r.despesasPrevistas) || 0));
  const despPrevistas = Number(r.despesasPrevistas) || 0;

  const onde = React.useMemo(() => relatorioOndeFoi({
    transactions, categories, mes: selectedMonth, mesAtual, renda,
  }), [transactions, categories, selectedMonth, mesAtual, renda]);
  const vem = React.useMemo(() => relatorioOQueVem({
    compromissos, transactions, cardIds: cards.map(c => c.id), mesAtual,
  }), [compromissos, transactions, cards, mesAtual]);

  const nomeMes = monthLabel ? monthLabel(selectedMonth).long.split(' de ')[0].toLowerCase() : selectedMonth;
  const maior = onde.linhas.length ? onde.linhas[0].val : 0;
  const temParcelas = vem.totalParcelas > 0;

  return (
    <div className="fds-page stu-page rel-page">
      <EditorialHero
        eyebrow={<><Icon.Bars size={11}/> relatórios · {monthLabel ? monthLabel(selectedMonth).long.toLowerCase() : selectedMonth}</>}
        headline="Relatórios"
        lede="Para onde foi o dinheiro no mês e o que já está marcado para sair."
      />

      <section className="stu-card rel-card" aria-labelledby="rel-onde-t">
        <div className="rel-card-head">
          <h3 id="rel-onde-t" className="rel-card-t">Onde foi em {nomeMes}</h3>
          <Dica titulo="Como lemos “Onde foi”">
            Somamos as despesas lançadas no mês (no cartão, o mês da fatura). Pagamento de fatura e transferências entre
            suas contas não entram. O % é sobre a renda do mês, com o que você espera receber.
            {onde.comparar
              ? ` “Típico” é a mediana dos últimos ${onde.mesesComparados} meses da categoria.`
              : ' A comparação com o típico aparece quando houver pelo menos 2 meses de histórico.'}
          </Dica>
        </div>
        {onde.total <= 0 ? (
          <p className="rel-vazio">Nenhuma despesa lançada em {nomeMes} ainda.</p>
        ) : (
          <>
            <div className="rel-lista">
              {onde.linhas.map(l => <RelLinha key={l.key} l={l} maior={maior}/>)}
              {onde.outras && <RelLinha l={onde.outras} maior={maior}/>}
            </div>
            <p className="rel-rodape">
              Total {fmtBRL(onde.total)}, igual às despesas lançadas no mês.
              {despPrevistas > 0 && <> Ainda previstos: {fmtBRL(despPrevistas)}.</>}
            </p>
            {Math.abs(onde.total - despLancadas) > 0.5 && (
              <p className="rel-rodape rel-aviso">A soma não bateu com o resumo do mês ({fmtBRL(despLancadas)}). Avise o suporte.</p>
            )}
          </>
        )}
      </section>

      <section className="stu-card rel-card" aria-labelledby="rel-vem-t">
        <div className="rel-card-head">
          <h3 id="rel-vem-t" className="rel-card-t">O que vem aí</h3>
          <Dica titulo="De onde vêm esses valores">
            Os próximos 30 dias são os mesmos de Compromissos: contas fixas, faturas e reposições ao cofre.
            As parcelas são compras no cartão já lançadas nas faturas dos próximos meses. Nada aqui é estimativa.
          </Dica>
        </div>
        <div className="rel-vem-resumo">
          <span>Até {relDataCurta(vem.ateISO)}</span>
          <b>{fmtBRL(vem.totalSai)}</b>
        </div>
        {vem.qtd === 0 ? (
          <p className="rel-vazio">Nada marcado para os próximos 30 dias.</p>
        ) : (
          <div className="rel-vem-lista">
            {vem.itens.map(i => (
              <div key={i.key} className="rel-vem-linha">
                <span className="rel-vem-data">{relDataCurta(i.vencISO)}</span>
                <span className="rel-vem-nome">{i.titulo}</span>
                <span className="rel-vem-val">{fmtBRL(i.valor)}</span>
              </div>
            ))}
            <button type="button" className="rel-link" onClick={() => onNav && onNav('compromissos')}>
              {vem.qtd > vem.itens.length ? `Ver todos os ${vem.qtd} em Compromissos` : 'Ver em Compromissos'}
              <Icon.Right size={13}/>
            </button>
          </div>
        )}
        {temParcelas && (
          <div className="rel-parcelas">
            <div className="rel-parcelas-t">Parcelas já no cartão</div>
            <div className="rel-parcelas-grade">
              {vem.parcelas.map(p => (
                <div key={p.mes} className="rel-parcela">
                  <span className="rel-parcela-mes">{relMesCurto(p.mes)}</span>
                  <b>{fmtBRL(p.total)}</b>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

Object.assign(window, { RelatoriosStudio, relatorioOndeFoi, relatorioOQueVem });
