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
      // 18/12 (P3): regra geral, por pessoa e por categoria, sem olhar o nome.
      // Se o normal DESTA pessoa nesta categoria é zero, gasto aqui é "fora do comum".
      if (mediana === 0 && val > 0) tendencia = 'fora';
      else if (diff != null && diff > folga) tendencia = 'acima';
      // Mês em andamento ainda vai crescer: "abaixo do típico" só em mês fechado.
      else if (diff != null && !emAndamento && diff < -folga) tendencia = 'abaixo';
      return {
        key, label: c.label || key, emoji: c.emoji || '🏷️', tint: c.tint,
        val, pctRenda: renda > 0 ? val / renda : null, pctTotal: total > 0 ? val / total : 0,
        mediana, diff, tendencia,
        // Mês anterior (para "2 meses seguidos acima do normal" nos vazamentos).
        anterior: meses.length ? (porMesCat[meses[0] + '|' + key] || 0) : null,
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

// ─── C3: maiores vazamentos ──────────────────────────────────────────
// Regras simples sobre as despesas do mês (nunca transferência nem pagamento
// de fatura). Cada lançamento entra em uma regra só, na ordem: assinaturas →
// juros e tarifas → pequenas recorrências. Depois, por categoria: acima do
// normal 2 meses seguidos (18/12). Regra geral: vazamento é gasto que se repete;
// tudo sai do histórico de cada pessoa em cada categoria, nunca do nome dela.
// Valor principal = por mês. "Em 12 meses" (ano) só para assinaturas e juros
// e tarifas, que se repetem com certeza. Ordenado por R$/mês; a tela mostra 3.
const VAZ_JUROS_RE = /\b(juros?|tarifas?|iof|anuidade|multas?|encargos?|mora|cesta de servi[cç]os?|rotativo)\b/i;
const VAZ_PEQUENO = 60;      // até R$ 60 por vez
const VAZ_VEZES = 4;         // 4+ vezes no mês
function __vaz_norm(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[0-9*#/\\-]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function detectarVazamentos({ transactions = [], categories = {}, mes, mesAtual, renda = 0 }) {
  const doMes = transactions.filter(t => t && !t.isTransfer && Number(t.val) < 0 && __rel_mesDe(t) === mes);
  const usados = new Set();
  const out = [];
  const nomeCat = (k) => (categories[k] && categories[k].label) || k;
  const abs = (t) => Math.abs(Number(t.val));

  // 1) Assinaturas (marcadas como assinatura ou na categoria Assinaturas).
  const ass = doMes.filter(t => t.subscription || t.cat === 'assinaturas');
  if (ass.length) {
    ass.forEach(t => usados.add(t));
    const v = ass.reduce((s, t) => s + abs(t), 0);
    const nomes = [...new Set(ass.map(t => String(t.desc || '').trim()).filter(Boolean))];
    out.push({ tipo: 'assinaturas', emoji: '📺', titulo: ass.length === 1 ? '1 assinatura' : `${ass.length} assinaturas`,
      detalhe: nomes.slice(0, 3).join(', ') + (nomes.length > 3 ? '…' : ''), mes: v, ano: v * 12, qtd: ass.length });
  }
  // 2) Juros e tarifas (pela descrição).
  const jur = doMes.filter(t => !usados.has(t) && VAZ_JUROS_RE.test(String(t.desc || '')));
  if (jur.length) {
    jur.forEach(t => usados.add(t));
    const v = jur.reduce((s, t) => s + abs(t), 0);
    out.push({ tipo: 'juros', emoji: '🏦', titulo: 'Juros e tarifas', detalhe: `${jur.length} ${jur.length === 1 ? 'cobrança' : 'cobranças'} no mês`,
      mes: v, ano: v * 12, qtd: jur.length });
  }
  // 3) Pequenas recorrências: mesma descrição, até R$ 60 cada, 4+ vezes no mês.
  const grupos = {};
  doMes.forEach(t => {
    if (usados.has(t) || t.commitmentId || abs(t) > VAZ_PEQUENO) return;
    const k = __vaz_norm(t.desc);
    if (!k) return;
    (grupos[k] = grupos[k] || []).push(t);
  });
  Object.values(grupos).forEach(g => {
    if (g.length < VAZ_VEZES) return;
    g.forEach(t => usados.add(t));
    const v = g.reduce((s, t) => s + abs(t), 0);
    const nome = String(g[0].desc || '').replace(/[0-9*#]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Mesmo gasto';
    out.push({ tipo: 'recorrente', emoji: '🔁', titulo: `${nome} ${g.length}× no mês`,
      detalhe: `média de ${fmtBRL(v / g.length)} por vez`, mes: v, ano: null, qtd: g.length });
  });
  // 4) Categoria que vem subindo: o normal desta pessoa nesta categoria é maior
  // que zero, há 3+ meses para comparar e ela ficou acima do normal neste mês E
  // no mês anterior. Um mês só é pico (aparece em "Onde foi"), não vazamento.
  const onde = relatorioOndeFoi({ transactions, categories, mes, mesAtual, renda, top: 99 });
  // O que já entrou nas regras 1–3 sai do excesso da categoria (não conta duas vezes).
  const jaContado = {};
  usados.forEach(t => { jaContado[t.cat] = (jaContado[t.cat] || 0) + abs(t); });
  onde.linhas.filter(l => l.tendencia === 'acima' && l.mediana > 0 && onde.mesesComparados >= 3
      && l.key !== 'outros' && l.key !== 'assinaturas').forEach(l => {
    const folga = Math.max(20, l.mediana * 0.1);
    const excesso = l.diff - (jaContado[l.key] || 0);
    if (excesso <= folga) return;
    if (!(l.anterior != null && l.anterior - l.mediana > folga)) return;
    out.push({ tipo: 'subindo', emoji: l.emoji || '📈', titulo: `${l.label} vem subindo`,
      detalhe: `2 meses seguidos acima do normal (${fmtBRL(l.mediana)})`, mes: excesso, ano: null, cat: l.key, aMais: true });
  });
  return out.filter(v => v.mes > 0).sort((a, b) => b.mes - a.mes);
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

function RelLinha({ l, maior, aberta, onAbrir }) {
  const largura = maior > 0 ? Math.max(3, Math.round((l.val / maior) * 100)) : 0;
  const grupo = l.key === '__outras' && Array.isArray(l.categorias) && l.categorias.length > 1;
  const idLista = 'rel-outras-lista';
  const corpo = (
    <>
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
          <span className="rel-tend rel-tend-acima">▲ {fmtBRL(l.diff)} acima do normal</span>
        )}
        {l.tendencia === 'abaixo' && (
          <span className="rel-tend rel-tend-abaixo">▼ {fmtBRL(-l.diff)} abaixo do normal</span>
        )}
        {l.tendencia === 'fora' && (
          <span className="rel-tend rel-tend-fora">● Fora do comum neste mês</span>
        )}
        {grupo && (
          <span className="rel-outras-mais">{aberta ? 'Esconder ▴' : `Ver as ${l.categorias.length} ▾`}</span>
        )}
      </div>
    </>
  );
  if (!grupo) return <div className="rel-linha">{corpo}</div>;
  return (
    <div className="rel-linha rel-linha-outras">
      <button type="button" className="rel-outras-btn" aria-expanded={!!aberta} aria-controls={idLista} onClick={onAbrir}>
        {corpo}
      </button>
      {aberta && (
        <div id={idLista} className="rel-outras-lista">
          {l.categorias.map(c => (
            <div key={c.key} className="rel-outras-item">
              <span className="rel-linha-ic" aria-hidden="true">{c.emoji}</span>
              <span className="rel-outras-nome">{c.label}</span>
              <span className="rel-outras-val">{fmtBRL(c.val)}</span>
              {c.tendencia === 'acima' && <span className="rel-tend rel-tend-acima">▲ {fmtBRL(c.diff)} acima do normal</span>}
            </div>
          ))}
        </div>
      )}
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

  const vaz = React.useMemo(() => detectarVazamentos({
    transactions, categories, mes: selectedMonth, mesAtual, renda,
  }), [transactions, categories, selectedMonth, mesAtual, renda]);
  const [vazTodos, setVazTodos] = React.useState(false);
  // 18/12: "Outras" aberta e explicações dentro do cartão. Estado aqui no topo
  // (nunca dentro de .map/if) e tudo fecha ao trocar de mês.
  const [outrasAberta, setOutrasAberta] = React.useState(false);
  const [dicaAberta, setDicaAberta] = React.useState(null);   // 'onde' | 'vaz' | 'vem' | null
  React.useEffect(() => { setVazTodos(false); setOutrasAberta(false); }, [selectedMonth]);
  const DicaPainel = (window.FidesUI && window.FidesUI.DicaPainel) || (() => null);
  const alternarDica = (k) => setDicaAberta(x => (x === k ? null : k));
  // "Outros" com mais de 10% dos gastos: vira dica no rodapé de "Onde foi" (não é vazamento).
  const linhaOutros = React.useMemo(() => {
    const todas = [...onde.linhas, ...((onde.outras && onde.outras.categorias) || [])];
    const o = todas.find(l => l.key === 'outros');
    return o && onde.total > 0 && o.val / onde.total > 0.10 ? Math.round(o.val / onde.total * 100) : null;
  }, [onde]);
  const vazVisiveis = vazTodos ? vaz : vaz.slice(0, 3);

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
          <Dica inline titulo="Como lemos “Onde foi”" open={dicaAberta === 'onde'} controls="rel-dica-onde" onToggle={() => alternarDica('onde')}/>
        </div>
        <DicaPainel id="rel-dica-onde" titulo="Como lemos “Onde foi”" open={dicaAberta === 'onde'} onFechar={() => setDicaAberta(null)}>
          <span className="fds-dica-p">Aqui estão os seus gastos do mês, por categoria.</span>
          <span className="fds-dica-p">Compras no cartão contam no mês da fatura em que caem. Pagar a fatura não conta de novo. Passar dinheiro entre suas contas também não.</span>
          {renda > 0 && <span className="fds-dica-p">O % é a parte do que você ganha no mês que foi para cada categoria. Exemplo: 18% quer dizer que, de cada R$ 100 que você ganha, R$ 18 foram para ela. O salário do mês entra na conta mesmo antes de cair.</span>}
          <span className="fds-dica-p">{onde.comparar
            ? `“Normal” é quanto você costuma gastar na categoria nos últimos ${onde.mesesComparados} meses. “Fora do comum” é gasto numa categoria em que você quase nunca gasta.`
            : 'Com 2 meses de uso, mostramos também quanto você costuma gastar em cada categoria.'}</span>
        </DicaPainel>
        {onde.total <= 0 ? (
          <p className="rel-vazio">Nenhuma despesa lançada em {nomeMes} ainda.</p>
        ) : (
          <>
            <div className="rel-lista">
              {onde.linhas.map(l => <RelLinha key={l.key} l={l} maior={maior}/>)}
              {onde.outras && <RelLinha l={onde.outras} maior={maior} aberta={outrasAberta} onAbrir={() => setOutrasAberta(x => !x)}/>}
            </div>
            {linhaOutros != null && (
              <p className="rel-rodape">📦 {linhaOutros}% dos gastos estão em Outros. Dar uma categoria a eles mostra para onde vão.</p>
            )}
            <p className="rel-rodape">
              Total {fmtBRL(onde.total)}, igual aos gastos lançados no mês.
              {despPrevistas > 0 && <> Ainda previstos: {fmtBRL(despPrevistas)}.</>}
            </p>
            {Math.abs(onde.total - despLancadas) > 0.5 && (
              <p className="rel-rodape rel-aviso">A soma não bateu com o resumo do mês ({fmtBRL(despLancadas)}). Avise o suporte.</p>
            )}
          </>
        )}
      </section>

      <div className="rel-col">
      <section className="stu-card rel-card" aria-labelledby="rel-vaz-t">
        <div className="rel-card-head">
          <h3 id="rel-vaz-t" className="rel-card-t">Maiores vazamentos</h3>
          <Dica inline titulo="Como achamos os vazamentos" open={dicaAberta === 'vaz'} controls="rel-dica-vaz" onToggle={() => alternarDica('vaz')}/>
        </div>
        <DicaPainel id="rel-dica-vaz" titulo="Como achamos os vazamentos" open={dicaAberta === 'vaz'} onFechar={() => setDicaAberta(null)}>
          <span className="fds-dica-p">Vazamento é gasto que se repete e vai somando sem você perceber.</span>
          <span className="fds-dica-p">Olhamos assinaturas, juros e tarifas, gastos pequenos que aparecem 4 vezes ou mais no mês (até R$ 60 cada) e categorias que ficaram acima do seu normal 2 meses seguidos.</span>
          <span className="fds-dica-p">Um gasto grande de uma vez só não é vazamento. Ele aparece em “Onde foi” como fora do comum.</span>
          <span className="fds-dica-p">Pagar a fatura e passar dinheiro entre suas contas nunca entram.</span>
        </DicaPainel>
        {vaz.length === 0 ? (
          <p className="rel-vazio">Nenhum vazamento em {nomeMes}. Bom sinal.</p>
        ) : (
          <div className="rel-vaz-lista">
            {vazVisiveis.map((v, i) => (
              <div key={v.tipo + i} className="rel-vaz">
                <span className="rel-vaz-ic" aria-hidden="true">{v.emoji}</span>
                <span className="rel-vaz-body">
                  <span className="rel-vaz-t">{v.titulo}</span>
                  {v.detalhe && <span className="rel-vaz-s">{v.detalhe}</span>}
                  {v.ano != null && <span className="rel-vaz-s">≈ {fmtBRL(v.ano)} em 12 meses</span>}
                </span>
                <span className="rel-vaz-r">
                  <b>{fmtBRL(v.mes)}</b>
                  <span>{v.aMais ? 'a mais por mês' : 'por mês'}</span>
                </span>
              </div>
            ))}
            {vaz.length > 3 && (
              <button type="button" className="rel-link" aria-expanded={vazTodos} onClick={() => setVazTodos(x => !x)}>
                {vazTodos ? 'Mostrar só os 3 maiores' : `Ver todos os ${vaz.length}`}
              </button>
            )}
          </div>
        )}
      </section>

      <section className="stu-card rel-card" aria-labelledby="rel-vem-t">
        <div className="rel-card-head">
          <h3 id="rel-vem-t" className="rel-card-t">O que vem aí</h3>
          <Dica inline titulo="De onde vêm esses valores" open={dicaAberta === 'vem'} controls="rel-dica-vem" onToggle={() => alternarDica('vem')}/>
        </div>
        <DicaPainel id="rel-dica-vem" titulo="De onde vêm esses valores" open={dicaAberta === 'vem'} onFechar={() => setDicaAberta(null)}>
          <span className="fds-dica-p">Os próximos 30 dias são os mesmos de Compromissos: contas fixas, faturas e reposições ao cofre.</span>
          <span className="fds-dica-p">As parcelas são compras no cartão já lançadas nas faturas dos próximos meses. Nada aqui é estimativa.</span>
        </DicaPainel>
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
    </div>
  );
}

Object.assign(window, { RelatoriosStudio, relatorioOndeFoi, relatorioOQueVem, detectarVazamentos });
