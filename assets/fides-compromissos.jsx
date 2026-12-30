// ─── Compromissos · Fatias 1 e 2 ─────────────────────────────────────
// Plano: /mnt/project-files/analises/compromissos-lembretes (aprovado 9,53).
// - AvisosBell: o sininho do masthead olha para a frente (atrasados de
//   qualquer mês + o que vence nos próximos 7 dias), não só o mês aberto.
// - CompromissosStudio: aba no lugar de "Dívidas", com as despesas pendentes
//   e as faturas em aberto agrupadas por prazo.
// - Fatia 2: contas fixas e reposições ao cofre (tabela commitments) com
//   Pagar/Repor/Completar, "Já fiz", "Editar a partir de agora" e Encerrar.
// Os dados vêm de useFides().compromissos (computeCompromissos, fides-store).
// Rules of Hooks: cada componente chama todos os hooks no topo, antes de
// qualquer retorno antecipado.

const CMP_GRUPOS = [
  { id: 'atrasado', label: 'Atrasados',        tone: 'bad'  },
  { id: 'hoje',     label: 'Hoje',             tone: 'warn' },
  { id: 'semana',   label: 'Próximos 7 dias',  tone: 'info' },
  { id: 'adiante',  label: 'Mais adiante',     tone: 'mute' },
];

function cmpDataCurta(iso) {
  if (!iso) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

function cmpPrazo(item) {
  const d = item.dias;
  // F2: receita prevista nunca fica vermelha: âmbar "Ainda não caiu".
  if (item.kind === 'receber') {
    if (d < 0) return { tone: 'warn', icon: 'Clock', text: 'Ainda não caiu' };
    if (d === 0) return { tone: 'warn', icon: 'Clock', text: 'Cai hoje' };
    if (d === 1) return { tone: 'info', icon: 'Calendar', text: 'Amanhã' };
    if (d <= 7)  return { tone: 'info', icon: 'Calendar', text: `Em ${d} dias` };
    return { tone: 'mute', icon: 'Calendar', text: cmpDataCurta(item.vencISO) };
  }
  // Reposição ao cofre nunca fica vermelha (plano §4.5): âmbar, sem "atrasada".
  if (item.kind === 'reposicao' && item.parcial) return { tone: 'warn', icon: 'Clock', text: `Parcial · faltam ${fmtBRL(item.valor)}` };
  if (item.kind === 'reposicao' && d < 0) return { tone: 'warn', icon: 'Clock', text: 'Ainda não feita' };
  if (d < 0) {
    const n = -d;
    return { tone: 'bad', icon: 'Clock', text: n === 1 ? 'Atrasada 1 dia' : `Atrasada ${n} dias` };
  }
  if (d === 0) return { tone: 'warn', icon: 'Clock', text: 'Vence hoje' };
  if (d === 1) return { tone: 'info', icon: 'Calendar', text: 'Amanhã' };
  if (d <= 7)  return { tone: 'info', icon: 'Calendar', text: `Em ${d} dias` };
  return { tone: 'mute', icon: 'Calendar', text: cmpDataCurta(item.vencISO) };
}

function CmpSelo({ item }) {
  const p = cmpPrazo(item);
  const Ic = Icon[p.icon];
  return (
    <span className={`cmp-selo cmp-selo-${p.tone}`}>
      <Ic size={11}/>{p.text}
    </span>
  );
}

function cmpSerieTxt(item) {
  return item.nParcelas ? `${item.parcela}/${item.nParcelas}` : '↻ sempre';
}

function cmpSubtitulo(item, nomeConta) {
  if (item.kind === 'reposicao') {
    const partes = [`Dia ${cmpDataCurta(item.vencISO)}`];
    const de = nomeConta(item.acct), para = nomeConta(item.toAcct);
    if (de || para) partes.push(`${de || '?'} → ${para || '?'}`);
    partes.push(cmpSerieTxt(item));
    return partes.join(' · ');
  }
  if (item.kind === 'receber') {
    const partes = [`Previsto ${cmpDataCurta(item.vencISO)}`];
    const conta = nomeConta(item.acct);
    if (conta) partes.push(conta);
    partes.push(item.classe === 'extra' ? 'extra' : cmpSerieTxt(item));
    return partes.join(' · ');
  }
  if (item.kind === 'conta') {
    const partes = [`Vence ${cmpDataCurta(item.vencISO)}`];
    const conta = nomeConta(item.acct);
    partes.push(conta || 'sem conta');
    partes.push(cmpSerieTxt(item));
    return partes.join(' · ');
  }
  if (item.kind === 'fatura') {
    const partes = ['Cartão'];
    if (item.nCompras) partes.push(item.nCompras === 1 ? '1 compra' : `${item.nCompras} compras`);
    if (item.fechISO) partes.push(`fecha ${cmpDataCurta(item.fechISO)}`);
    return partes.join(' · ');
  }
  const partes = [`Vence ${cmpDataCurta(item.vencISO)}`];
  const conta = nomeConta(item.acct);
  if (conta) partes.push(conta);
  if (item.recorrente) partes.push('↻ mensal');
  return partes.join(' · ');
}

function CmpAvatar({ item, size = 34 }) {
  const { cards } = useFides();
  if (item.kind === 'fatura') {
    // B1: fatura do cartão mostra o logo do banco quando ele está no catálogo.
    const card = (cards || []).find(c => c.id === item.cardId);
    if (card && acharBanco(card.bank, card.name)) {
      return <BankLogo bank={card.bank} name={card.name} size={size} radius={Math.round(size * 0.3)}/>;
    }
    return (
      <span className="cmp-av cmp-av-fatura" style={{ width: size, height: size }} aria-hidden="true">
        <Icon.Card size={Math.round(size * 0.48)}/>
      </span>
    );
  }
  if (item.kind === 'reposicao') {
    return (
      <span className="cmp-av cmp-av-cofre" style={{ width: size, height: size }} aria-hidden="true">
        <Icon.Bank size={Math.round(size * 0.48)}/>
      </span>
    );
  }
  return <CategoryAvatar cat={item.cat} size={size}/>;
}

function useNomeConta() {
  const { accounts, cards } = useFides();
  return React.useCallback((id) => {
    if (!id) return '';
    const a = (accounts || []).find(x => x.id === id) || (cards || []).find(x => x.id === id);
    return a ? a.name : '';
  }, [accounts, cards]);
}

// ─── Sininho ─────────────────────────────────────────────────────────
// C1c: um aviso de limite vira linha do sininho.
const LIM_NIVEL = {
  estourou: { tone: 'bad',  selo: 'Passou' },
  quase:    { tone: 'warn', selo: 'Quase' },
  ritmo:    { tone: 'info', selo: 'Atenção' },
};
function limSubtitulo(a) {
  if (a.nivel === 'estourou') return `Passou ${fmtBRL(a.spent - a.limit)} do limite de ${fmtBRL(a.limit)}`;
  if (a.nivel === 'quase') return `${a.pct}% do limite de ${fmtBRL(a.limit)}`;
  return `Se continuar gastando como nos últimos dias, pode chegar a ${fmtBRL(a.projetado)}. O limite é ${fmtBRL(a.limit)}.`;
}

function AvisosBell({ onNav }) {
  const { compromissos, alertasLimite, setSelectedMonth } = useFides();
  const nomeConta = useNomeConta();
  const [open, setOpen] = React.useState(false);
  const panelRef = React.useRef(null);
  const btnRef = React.useRef(null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (panelRef.current && panelRef.current.contains(e.target)) return;
      if (btnRef.current && btnRef.current.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); btnRef.current && btnRef.current.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const c = compromissos || { itens: [], avisos: [], nAvisos: 0 };
  const lims = alertasLimite || [];
  const nCmp = c.nAvisos || 0;
  const n = nCmp + lims.length;
  // No painel: tudo o que acende o sino, agrupado; o resto da janela de 30 dias vira uma linha.
  const avisos = c.avisos || [];
  const resto = (c.itens || []).filter(i => i.dias > i.lembrar);
  const restoTotal = resto.reduce((s, i) => s + i.valor, 0);
  const grupos = CMP_GRUPOS.slice(0, 3)
    .map(g => ({ ...g, itens: avisos.filter(i => i.grupo === g.id) }))
    .filter(g => g.itens.length > 0);
  const irPara = () => { setOpen(false); onNav && onNav('compromissos'); };
  const irLimites = () => {
    setOpen(false);
    if (lims[0] && setSelectedMonth) setSelectedMonth(lims[0].mes);
    onNav && onNav('orcamento');
  };
  const titulo = n === 0 ? 'Avisos: tudo em dia' : `Avisos: ${n} ${n > 1 ? 'itens pedindo' : 'item pedindo'} atenção`;

  return (
    <div style={{ position: 'relative' }}>
      <button ref={btnRef} type="button" className="fds-icon-btn cmp-bell-btn"
              title={titulo} aria-label={titulo}
              aria-haspopup="dialog" aria-expanded={open}
              onClick={() => setOpen(v => !v)}>
        <Icon.Bell size={16}/>
        {n > 0 && <span className="fds-sb-slim-badge cmp-bell-badge">{n > 99 ? '99+' : n}</span>}
      </button>
      {open && (
        <>
          <div className="fds-notif-backdrop" aria-hidden="true"/>
          <div className="fds-notif-panel cmp-panel" ref={panelRef} role="dialog" aria-label="Avisos">
            <div className="fds-notif-header">
              <span className="fds-notif-title">Avisos</span>
              <span className="cmp-panel-cap">próximos 30 dias</span>
              <button type="button" className="fds-notif-close cmp-close" aria-label="Fechar avisos"
                      onClick={() => setOpen(false)}>
                <Icon.X size={14}/>
              </button>
            </div>
            {n === 0 ? (
              <div className="cmp-vazio">
                <span className="cmp-vazio-ic"><Icon.Check size={16}/></span>
                <div>
                  <p className="cmp-vazio-t">Tudo em dia</p>
                  <p className="cmp-vazio-l">Nada atrasado, nada vencendo nos próximos 7 dias e nenhum limite apertado.</p>
                </div>
              </div>
            ) : (
              <div className="cmp-panel-list">
                {grupos.map(g => (
                  <div key={g.id}>
                    <div className={`cmp-grupo cmp-tone-${g.tone}`}>{g.label}</div>
                    {g.itens.map(item => (
                      <button key={item.key} type="button" className="cmp-nrow" onClick={irPara}>
                        <CmpAvatar item={item} size={32}/>
                        <span className="cmp-nrow-body">
                          <span className="cmp-nrow-t">{item.titulo}</span>
                          <span className="cmp-nrow-s">{cmpSubtitulo(item, nomeConta)}</span>
                        </span>
                        <span className="cmp-nrow-r">
                          <span className="cmp-valor">{fmtBRL(item.valor)}</span>
                          <CmpSelo item={item}/>
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
                {lims.length > 0 && (
                  <div>
                    <div className="cmp-grupo cmp-tone-warn">Limites do mês</div>
                    {lims.map(a => {
                      const nv = LIM_NIVEL[a.nivel];
                      return (
                        <button key={'lim-' + a.key} type="button" className="cmp-nrow" onClick={irLimites}>
                          <span className="cmp-lim-av" aria-hidden="true">{a.emoji || '🏷️'}</span>
                          <span className="cmp-nrow-body">
                            <span className="cmp-nrow-t">{a.label}</span>
                            <span className="cmp-nrow-s cmp-nrow-s-quebra">{limSubtitulo(a)}</span>
                          </span>
                          <span className="cmp-nrow-r">
                            <span className="cmp-valor">{fmtBRL(a.spent)}</span>
                            <span className={`cmp-selo cmp-selo-${nv.tone}`}>{nv.selo}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {resto.length > 0 && (
              <button type="button" className="cmp-mais" onClick={irPara}>
                <span>Mais {resto.length} até {cmpDataCurta(c.ateISO)} · {fmtBRL(restoTotal)}</span>
                <Icon.Right size={14}/>
              </button>
            )}
            <button type="button" className="cmp-ver-todos" onClick={irPara}>Ver todos os compromissos</button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Fatia 2: utilidades das telas ───────────────────────────────────
const CMP_ERROS = {
  SEM_SQL: 'Os compromissos ainda não estão ativos no banco. Rode o SQL da Fatia 2 no Supabase.',
  JA_PAGA: 'Este mês já está feito.',
  JA_LIGADA: 'Essa transação já está ligada a um compromisso.',
  ADIANTADO: 'Dá para adiantar só até o mês que vem.',
  FORA_DO_PERIODO: 'Esse mês está fora do período do compromisso.',
  CONTA: 'Escolha uma conta sua.',
  COFRE: 'Escolha o cofre de destino (diferente da conta de origem).',
  VALOR: 'Informe um valor maior que zero.',
  TIPO: 'Essa transação não combina com este compromisso.',
  COMPLEMENTO: 'Não há reposição parcial para completar neste mês.',
  CONCLUIDO: 'Todas as parcelas já foram feitas. Não há o que editar.',
  FIM_ANTES_DO_INICIO: 'O fim ficou antes do próximo mês em aberto.',
  PAUSADO: 'Este compromisso está pausado.',
  COMPROMISSO: 'Compromisso não encontrado. Atualize a página.',
  TRANSACAO: 'Transação não encontrada. Atualize a página.',
  AUTH: 'Sua sessão expirou. Entre de novo.',
};
function cmpErro(code, generico) {
  return CMP_ERROS[code] || generico || 'Não foi possível salvar. Tente de novo.';
}
// F2: mensagens próprias da receita prevista
const CMP_ERROS_RECEITA = {
  SEM_SQL: 'Falta atualizar o banco para a Minha renda (SQL da renda prevista no SQL Editor).',
  ADIANTADO: 'Só dá para marcar como recebido a partir do mês previsto.',
};
function cmpErroReceita(code, generico) {
  return CMP_ERROS_RECEITA[code] || cmpErro(code, generico);
}
const CMP_VAZIO = {};
function cmpParseValor(s) {
  if (s == null || s === '') return 0;
  const t = String(s).trim();
  const cleaned = t.includes(',') ? t.replace(/[^\d,-]/g, '').replace(',', '.') : t.replace(/[^\d.-]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}
function cmpValorStr(n) {
  return n > 0 ? Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
}
const CMP_MESES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
function cmpMesLabel(ym) {
  if (!ym) return '';
  return `${CMP_MESES[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;
}
function cmpDataLonga(iso) {
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '';
}
const CMP_LEMBRAR = [{ v: 0, l: 'No dia' }, { v: 3, l: '3 dias' }, { v: 7, l: '7 dias' }, { v: 15, l: '15 dias' }];
const cmpInput = { touchAction: 'manipulation', minHeight: 44, fontSize: 16, width: '100%', boxSizing: 'border-box' };

function CmpModal({ open, onClose, eyebrow, titulo, children, largura = 440 }) {
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(!!open, onClose);
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') requestClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, requestClose]);
  // Trocar de folha (menu ⋯ → Já fiz) fecha esta sem animação.
  if (!rendered || (!open && !closing)) return null;
  return (
    <div className={'fds-modal-backdrop' + (closing ? ' is-closing' : '')} onClick={requestClose}>
      <div className={'fds-modal cmp-modal' + (closing ? ' is-closing' : '')} style={{ maxWidth: largura }}
           role="dialog" aria-modal="true" aria-label={titulo} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div>
            {eyebrow && <div className="fds-modal-eyebrow">{eyebrow}</div>}
            <div className="fds-modal-title">{titulo}</div>
          </div>
          <button type="button" className="fds-icon-btn" onClick={requestClose} aria-label="Fechar"><Icon.X size={16}/></button>
        </div>
        {typeof children === 'function' ? children(requestClose) : children}
      </div>
    </div>
  );
}

// ─── Novo compromisso / Editar a partir de agora ────────────────────
function CmpFormSheet({ sheet, onClose }) {
  const { accountsPicker, accounts, categories, addCommitment, editCommitmentFrom, compromissos } = useFides();
  const editando = sheet && sheet.tipo === 'editar' ? sheet.commitment : null;
  const hoje = hojeLocalISO();
  const mesHoje = hoje.slice(0, 7);
  const [kind, setKind] = React.useState('despesa');
  const [titulo, setTitulo] = React.useState('');
  const [valor, setValor] = React.useState('');
  const [dia, setDia] = React.useState('10');
  const [repetir, setRepetir] = React.useState('sempre');
  const [nMeses, setNMeses] = React.useState('5');
  const [inicio, setInicio] = React.useState(mesHoje);
  const [conta, setConta] = React.useState('');
  const [cofre, setCofre] = React.useState('');
  const [cat, setCat] = React.useState('');
  const [lembrar, setLembrar] = React.useState(7);
  const [atrasadas, setAtrasadas] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [erro, setErro] = React.useState('');
  // F2 (18-04a): receita prevista
  const [varia, setVaria] = React.useState(false);
  const [separa, setSepara] = React.useState(false);
  const [separaDia, setSeparaDia] = React.useState('15');
  const [classe, setClasse] = React.useState('base');   // base | extra (vem do botão; não do "Repetir")

  const lista = accountsPicker && accountsPicker.length ? accountsPicker : (accounts || []);
  const cofres = lista.filter(a => a.purpose === 'reserva');

  React.useEffect(() => {
    if (!sheet) return;
    setErro(''); setBusy(false); setAtrasadas(false);
    if (editando) {
      const c = editando;
      setKind(c.kind); setTitulo(c.title); setValor(cmpValorStr(c.amount)); setDia(String(c.dueDay));
      setConta(c.accountId || ''); setCofre(c.toAccountId || ''); setCat(c.category || '');
      setLembrar(c.remindDays); setInicio(c.startMonth);
      setVaria(!!c.isEstimate); setSepara(c.reserveUntilDay != null); setSeparaDia(String(c.reserveUntilDay || 15));
      setClasse(c.incomeClass === 'extra' ? 'extra' : 'base');
      if (c.kind === 'receita' && c.incomeClass === 'extra' && c.endMonth && mesesEntre(sheet.resumo.inicio, c.endMonth) === 0) { setRepetir('uma'); setNMeses('1'); }
      else if (c.endMonth) { setRepetir('meses'); setNMeses(String(mesesEntre(sheet.resumo.inicio, c.endMonth) + 1)); }
      else { setRepetir('sempre'); setNMeses('5'); }
    } else {
      const k = sheet.kind || 'despesa';
      setKind(k); setTitulo(''); setValor(''); setDia(String(Math.min(28, Number(hoje.slice(8, 10)))));
      setRepetir('sempre'); setNMeses('5'); setInicio(mesHoje);
      const livre = lista.find(a => a.purpose !== 'reserva') || lista[0];
      setConta(livre ? livre.id : '');
      const filho = livre ? cofres.find(a => a.parentId === livre.id) : null;
      setCofre((filho || cofres[0] || {}).id || '');
      setCat(k === 'receita' ? 'salario' : ''); setLembrar(k === 'reposicao' ? 3 : k === 'receita' ? 0 : 7);
      const extra = k === 'receita' && sheet.classe === 'extra';
      setClasse(extra ? 'extra' : 'base');
      setVaria(extra); setSepara(k === 'receita' && !extra); setSeparaDia('15');
      if (extra) { setRepetir('uma'); setNMeses('1'); }
      if (k === 'receita') setDia(String(sheet.dia || 28));
    }
  }, [sheet]); // eslint-disable-line react-hooks/exhaustive-deps

  const repor = kind === 'reposicao';
  const receita = kind === 'receita';
  const v = cmpParseValor(valor);
  const diaN = Math.max(1, Math.min(31, parseInt(dia, 10) || 0));
  const sepN = parseInt(separaDia, 10);
  const n = Math.max(1, Math.min(120, parseInt(nMeses, 10) || 0));
  // Na edição, "N meses" conta desde o início da série (o fim não muda à toa).
  const baseInicio = editando ? sheet.resumo.inicio : inicio;
  const fim = repetir === 'meses' ? somarMeses(baseInicio, n - 1) : repetir === 'uma' ? baseInicio : null;
  const atrasadasAbertas = editando ? [...((compromissos && compromissos.itens) || []), ...((compromissos && compromissos.aReceber) || [])]
    .filter(i => i.commitmentId === editando.id && i.dias < 0).length : 0;
  const catOpts = Object.entries(categories || {})
    .filter(([k, c]) => k !== 'transferencia' && c && c.group !== 'sistema' && (receita ? c.group === 'receita' : c.group !== 'receita'))
    .sort((a, b) => String(a[1].label).localeCompare(String(b[1].label), 'pt-BR'));
  const destinos = (cofres.length ? cofres : lista).filter(a => a.id !== conta);
  const aprox = receita && varia ? '≈ ' : '';
  const previa = receita && v > 0 && diaN
    ? (repetir === 'uma'
        ? `${aprox}${fmtBRL(v)} previstos para ${cmpDataLonga(vencimentoDoMes(baseInicio, diaN))}. Conta como extra e entra na previsão do Dashboard.`
        : fim
          ? `${n}× ${aprox}${fmtBRL(v)} · ${cmpMesLabel(baseInicio)} a ${cmpMesLabel(fim)}, todo dia ${diaN}`
          : `${aprox}${fmtBRL(v)} todo mês, previsto para o dia ${diaN}${diaN > 28 ? ' (ou o último dia do mês)' : ''}, e entra na previsão do Dashboard`)
    : v > 0 && diaN
    ? (fim
        ? `${n}× ${fmtBRL(v)} · total ${fmtBRL(v * n)} · ${cmpDataLonga(vencimentoDoMes(baseInicio, diaN))} a ${cmpDataLonga(vencimentoDoMes(fim, diaN))}`
        : `${fmtBRL(v)} todo mês, todo dia ${diaN}${diaN > 28 ? ' (ou o último dia do mês)' : ''}`)
    : '';
  const ehExtra = receita && classe === 'extra';
  const mesesInicio = Array.from({ length: ehExtra ? 25 : 3 }, (_, k) => somarMeses(mesHoje, k));

  async function salvar(e, fechar) {
    e.preventDefault();
    if (busy) return;
    if (!titulo.trim()) { setErro(receita ? 'Dê um nome à receita.' : 'Dê um nome ao compromisso.'); return; }
    if (!(v > 0)) { setErro('Informe um valor maior que zero.'); return; }
    if (!(parseInt(dia, 10) >= 1 && parseInt(dia, 10) <= 31)) { setErro('O dia vai de 1 a 31.'); return; }
    if (!conta) { setErro(repor ? 'Escolha a conta de onde sai o dinheiro.' : receita ? 'Escolha a conta onde o dinheiro cai.' : 'Escolha a conta que paga.'); return; }
    if (receita && separa && classe === 'base' && !(sepN >= 1 && sepN <= 31)) { setErro('O dia das contas separadas vai de 1 a 31.'); return; }
    if (repor && (!cofre || cofre === conta)) { setErro('Escolha o cofre de destino.'); return; }
    if (repetir === 'meses' && !(parseInt(nMeses, 10) >= 1)) { setErro('Informe quantos meses.'); return; }
    if (editando && fim && fim < mesHoje && !atrasadas) { setErro('Com esse número de meses a série já terminou. Use "Encerrar".'); return; }
    const dados = {
      kind, title: titulo.trim(), amount: v, category: repor ? null : (cat || null),
      accountId: conta, toAccountId: repor ? cofre : null, dueDay: diaN,
      startMonth: editando ? editando.startMonth : inicio, endMonth: fim, remindDays: receita ? 0 : lembrar,
      isEstimate: receita ? varia : false,
      incomeClass: receita ? classe : null,
      reserveUntilDay: receita && classe === 'base' && separa ? sepN : null,
    };
    setBusy(true); setErro('');
    const r = editando ? await editCommitmentFrom(editando.id, dados, atrasadas) : await addCommitment(dados);
    if (!r.ok) { setBusy(false); setErro(receita ? cmpErroReceita(r.code) : cmpErro(r.code)); return; }
    const desde = r.data && r.data.desde;
    window.FidesUI.toast.success(editando
      ? (desde ? `Alterado a partir de ${cmpMesLabel(desde)}` : (receita ? 'Receita alterada' : 'Compromisso alterado'))
      : (receita ? `${dados.title} cadastrada` : `${dados.title} criado`));
    if (r.avisoRenda) window.FidesUI.toast.error('Salvei o valor e o dia, mas não "base/extra", o "≈" e as contas separadas. Abra e salve de novo.', 8000);
    fechar();
  }

  return (
    <CmpModal open={!!sheet} onClose={onClose} eyebrow={editando ? 'Editar a partir de agora' : receita ? 'Minha renda' : 'Compromissos'}
              titulo={editando ? editando.title : receita ? (ehExtra ? 'Novo extra previsto' : 'Nova receita prevista') : 'Novo compromisso'}>
      {(fechar) => (
        <form className="fds-modal-body" onSubmit={e => salvar(e, fechar)}>
          {receita && !editando && (
            <p className="cmp-sheet-sub">Usada para prever o seu mês. Não lança nada sozinha: quando o dinheiro cair, toque em "Recebi".</p>
          )}
          {!editando && !receita && (
            <div className="fds-field"><span>Tipo</span>
              <div className="fds-seg fds-seg-2" role="radiogroup" aria-label="Tipo">
                <button type="button" role="radio" aria-checked={!repor} className={!repor ? 'on' : ''}
                        onClick={() => { setKind('despesa'); setLembrar(7); }}>Pagar conta</button>
                <button type="button" role="radio" aria-checked={repor} className={repor ? 'on' : ''}
                        onClick={() => { setKind('reposicao'); setLembrar(3); }}>Repor cofre</button>
              </div>
            </div>
          )}
          <label className="fds-field"><span>Descrição</span>
            <input className="fds-input" style={cmpInput} maxLength={80} value={titulo}
                   placeholder={repor ? 'Ex: Viagem de julho' : receita ? (ehExtra ? 'Ex: 13º, Férias, Venda' : 'Ex: Salário da empresa') : 'Ex: Luz, Internet, Aluguel'}
                   onChange={e => { setTitulo(e.target.value); setErro(''); }}/>
          </label>
          <div className="fds-modal-row two">
            <label className="fds-field"><span>Valor (R$)</span>
              <input className="fds-input" style={cmpInput} inputMode="decimal" placeholder="0,00" value={valor}
                     onChange={e => { setValor(e.target.value); setErro(''); }}/>
            </label>
            <label className="fds-field"><span>{receita ? 'Dia previsto' : 'Todo dia'}</span>
              <input className="fds-input" style={cmpInput} inputMode="numeric" value={dia} maxLength={2}
                     onChange={e => { setDia(e.target.value.replace(/\D/g, '')); setErro(''); }}/>
            </label>
          </div>
          {receita && !ehExtra && (
            <p className="cmp-separa-l cmp-dica-dia">Se cair em dia diferente todo mês, use o mais comum.</p>
          )}
          {receita && (
            <label className="cmp-check" data-tour="renda-form-varia">
              <input type="checkbox" checked={varia} onChange={e => setVaria(e.target.checked)}/>
              <span>O valor muda um pouco todo mês {window.FidesUI && window.FidesUI.Dica ? React.createElement(window.FidesUI.Dica, { titulo: 'Valor que muda' }, 'Ex.: salário com horas extras ou comissão. Use uma média; o Fides mostra "≈" na frente do valor para lembrar que é aproximado.') : null}</span>
            </label>
          )}
          <div className="fds-field"><span>Repetir</span>
            <div className="fds-seg fds-seg-2" role="radiogroup" aria-label="Repetir">
              {!ehExtra && (
              <button type="button" role="radio" aria-checked={repetir === 'sempre'} className={repetir === 'sempre' ? 'on' : ''}
                      onClick={() => setRepetir('sempre')}>{receita ? 'Todo mês' : 'Sempre'}</button>
              )}
              <button type="button" role="radio" aria-checked={repetir === 'meses'} className={repetir === 'meses' ? 'on' : ''}
                      onClick={() => setRepetir('meses')}>{ehExtra ? 'Em parcelas' : 'Por N meses'}</button>
              {ehExtra && (
                <button type="button" role="radio" aria-checked={repetir === 'uma'} className={repetir === 'uma' ? 'on' : ''}
                        onClick={() => setRepetir('uma')}>Só uma vez</button>
              )}
            </div>
          </div>
          <div className="fds-modal-row two">
            {repetir === 'meses' ? (
              <label className="fds-field"><span>{editando ? 'Meses no total' : 'Quantos meses'}</span>
                <input className="fds-input" style={cmpInput} inputMode="numeric" value={nMeses} maxLength={3}
                       onChange={e => setNMeses(e.target.value.replace(/\D/g, ''))}/>
              </label>
            ) : <span/>}
            {!editando && (
              <label className="fds-field"><span>{ehExtra && repetir === 'uma' ? 'Mês previsto' : 'Começa em'}</span>
                <select className="fds-input" style={cmpInput} value={inicio} onChange={e => setInicio(e.target.value)}>
                  {mesesInicio.map(m => <option key={m} value={m}>{cmpMesLabel(m)}</option>)}
                </select>
              </label>
            )}
          </div>
          {previa && <div className="cmp-previa">{previa}</div>}
          <label className="fds-field"><span>{repor ? 'Sai de' : receita ? 'Cai na conta' : 'Pagar com'}</span>
            <select className="fds-input" style={cmpInput} value={conta} onChange={e => setConta(e.target.value)}>
              <option value="">Escolha a conta</option>
              {lista.filter(a => !repor || a.purpose !== 'reserva').map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          {receita && classe === 'base' && (
            <div className="cmp-separa" data-tour="renda-form-separa">
              <label className="cmp-check">
                <input type="checkbox" checked={separa} onChange={e => setSepara(e.target.checked)}/>
                <span>Esse dinheiro paga contas do mês seguinte {window.FidesUI && window.FidesUI.Dica ? React.createElement(window.FidesUI.Dica, { titulo: 'Contas do mês seguinte' }, 'Ex.: você recebe dia 28 e usa esse dinheiro para pagar aluguel e luz do dia 5. Marque e escolha até que dia: o Fides não chama de livre o que já tem destino.') : null}</span>
              </label>
              {separa && (
                <label className="cmp-separa-dia">
                  Paga contas até o dia
                  <input className="fds-input" style={{ ...cmpInput, width: 64, textAlign: 'center' }} inputMode="numeric" maxLength={2}
                         value={separaDia} aria-label="Dia limite das contas separadas"
                         onChange={e => { setSeparaDia(e.target.value.replace(/\D/g, '')); setErro(''); }}/>
                  do mês seguinte.
                </label>
              )}
              <p className="cmp-separa-l">{separa
                ? 'Assim o Fides não chama de livre o dinheiro que já vai para essas contas.'
                : 'Marque se este dinheiro cai no fim do mês e paga as contas do começo do mês seguinte.'}</p>
            </div>
          )}
          {repor ? (
            <label className="fds-field"><span>Vai para o cofre</span>
              <select className="fds-input" style={cmpInput} value={cofre} onChange={e => setCofre(e.target.value)}>
                <option value="">Escolha o cofre</option>
                {destinos.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </label>
          ) : (
            <label className="fds-field"><span>Categoria</span>
              <select className="fds-input" style={cmpInput} value={cat} onChange={e => setCat(e.target.value)}>
                {!receita && <option value="">Outros</option>}
                {catOpts.map(([k, c]) => <option key={k} value={k}>{c.emoji ? c.emoji + ' ' : ''}{c.label}</option>)}
              </select>
            </label>
          )}
          {!receita && <div className="fds-field"><span>Lembrar</span>
            <div className="fds-seg cmp-seg-4" role="radiogroup" aria-label="Lembrar">
              {CMP_LEMBRAR.map(o => (
                <button key={o.v} type="button" role="radio" aria-checked={lembrar === o.v}
                        className={lembrar === o.v ? 'on' : ''} onClick={() => setLembrar(o.v)}>{o.l}</button>
              ))}
            </div>
          </div>}
          {editando && (
            <div className="cmp-nota-form">
              {sheet.resumo.temPagamento
                ? (receita ? 'Vale do próximo mês em aberto em diante. O que já foi recebido fica como está.' : 'Vale do próximo mês em aberto em diante. O que já foi pago fica como está.')
                : 'Ainda não há nada pago: a mudança vale para a série inteira.'}
              {atrasadasAbertas > 0 && sheet.resumo.temPagamento && (
                <label className="cmp-check">
                  <input type="checkbox" checked={atrasadas} onChange={e => setAtrasadas(e.target.checked)}/>
                  Incluir {atrasadasAbertas === 1 ? 'o mês atrasado' : `os ${atrasadasAbertas} meses atrasados`} em aberto
                </label>
              )}
            </div>
          )}
          {!editando && repor && (
            <div className="cmp-nota-form">Repor fica registrado como transferência para o cofre, nunca como despesa.</div>
          )}
          {erro && <div className="cmp-erro" role="alert">{erro}</div>}
          <div className="fds-modal-foot cmp-foot">
            <button type="button" className="fds-btn-ghost" onClick={fechar}>Cancelar</button>
            <button type="submit" className="fds-btn-primary" disabled={busy}>
              {busy ? 'Salvando…' : editando || receita ? 'Salvar' : 'Criar compromisso'}
            </button>
          </div>
        </form>
      )}
    </CmpModal>
  );
}

// ─── Pagar / Repor / Completar ──────────────────────────────────────
function CmpPagarSheet({ sheet, onClose }) {
  const { accountsPicker, accounts, payCommitment, undoCommitmentPayment } = useFides();
  const nomeConta = useNomeConta();
  const item = sheet ? sheet.item : null;
  const [valor, setValor] = React.useState('');
  const [conta, setConta] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [erro, setErro] = React.useState('');
  React.useEffect(() => {
    if (!item) return;
    setValor(cmpValorStr(item.valor)); setConta(item.acct || ''); setErro(''); setBusy(false);
  }, [sheet]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!item) return <CmpModal open={false} onClose={onClose} titulo=""/>;

  const repor = item.kind === 'reposicao';
  const completar = repor && item.parcial;
  const receita = item.kind === 'receber';
  const lista = (accountsPicker && accountsPicker.length ? accountsPicker : (accounts || []))
    .filter(a => !repor || (a.id !== item.toAcct && a.purpose !== 'reserva'));
  const v = cmpParseValor(valor);
  const contaObj = (accounts || []).find(a => a.id === conta);
  const fica = repor && completar ? item.soma + v : v;
  const titulo = completar ? 'Completar reposição' : repor ? 'Repor cofre' : receita ? 'Recebi' : 'Pagar conta';
  const hojeISO = hojeLocalISO();
  const dataReceita = item.vencISO && item.vencISO < hojeISO ? item.vencISO : hojeISO;

  async function confirmar(e, fechar) {
    e.preventDefault();
    if (busy) return;
    if (!(v > 0)) { setErro('Informe um valor maior que zero.'); return; }
    if (!conta) { setErro('Escolha a conta.'); return; }
    setBusy(true); setErro('');
    const r = await payCommitment({ id: item.commitmentId, month: item.month, valor: v, accountId: conta, complemento: completar });
    if (!r.ok) { setBusy(false); setErro(receita ? cmpErroReceita(r.code) : cmpErro(r.code)); return; }
    const txId = r.data && r.data.tx;
    const falta = repor ? item.valorCheio - fica : 0;
    const msg = repor
      ? (falta > 0.004 ? `${fmtBRL(v)} no cofre · faltam ${fmtBRL(falta)}` : `${item.titulo}: ${cmpMesLabel(item.month)} reposto`)
      : receita ? `${item.titulo} de ${cmpMesLabel(item.month)} recebido`
      : `${item.titulo} de ${cmpMesLabel(item.month)} paga`;
    window.FidesUI.toast.success(msg, 6000, txId ? {
      label: 'Desfazer',
      onClick: async () => {
        const u = await undoCommitmentPayment(txId);
        if (u.ok) window.FidesUI.toast.info(receita ? 'Desfeito: a receita foi apagada.' : 'Desfeito: o valor voltou para a conta.');
        else window.FidesUI.toast.error(cmpErro(u.code, 'Não foi possível desfazer. Apague o lançamento em Transações.'));
      },
    } : undefined);
    fechar();
  }

  return (
    <CmpModal open={!!sheet} onClose={onClose} eyebrow={`${item.titulo} · ${cmpMesLabel(item.month)}`} titulo={titulo} largura={420}>
      {(fechar) => (
        <form className="fds-modal-body" onSubmit={e => confirmar(e, fechar)}>
          <p className="cmp-sheet-sub">
            {repor
              ? <>Transfere hoje para <strong>{nomeConta(item.toAcct) || 'o cofre'}</strong>. Fica como movimentação, não como despesa.</>
              : receita
              ? <>Lança a receita com data de <strong>{cmpDataLonga(dataReceita)}</strong> e soma o valor na conta agora. Se o valor veio diferente, corrija abaixo.</>
              : <>Lança a despesa com data de vencimento <strong>{cmpDataLonga(item.vencISO)}</strong> e tira o valor da conta agora.</>}
          </p>
          {completar && <p className="cmp-sheet-sub">Já foram {fmtBRL(item.soma)} de {fmtBRL(item.valorCheio)} neste mês.</p>}
          <label className="fds-field"><span>Valor (R$)</span>
            <input className="fds-input" style={cmpInput} inputMode="decimal" value={valor} autoFocus
                   onChange={e => { setValor(e.target.value); setErro(''); }}/>
          </label>
          {repor && v > 0 && fica < item.valorCheio - 0.004 && (
            <div className="cmp-nota-form">Fica parcial: faltam {fmtBRL(item.valorCheio - fica)}. Dá para completar depois.</div>
          )}
          {!repor && v > 0 && Math.abs(v - item.valorCheio) > 0.004 && (
            <div className="cmp-nota-form">{receita
              ? <>Fica registrado com o valor que caiu. O previsto continua {fmtBRL(item.valorCheio)}.</>
              : <>Conta como paga com o valor real. O valor do compromisso continua {fmtBRL(item.valorCheio)}.</>}</div>
          )}
          <label className="fds-field"><span>{repor ? 'Sai de' : receita ? 'Caiu na conta' : 'Pagar com'}</span>
            <select className="fds-input" style={cmpInput} value={conta} onChange={e => setConta(e.target.value)}>
              <option value="">Escolha a conta</option>
              {lista.map(a => <option key={a.id} value={a.id}>{a.name} · saldo {fmtBRL(a.balance)}</option>)}
            </select>
          </label>
          {!receita && contaObj && v > (Number(contaObj.balance) || 0) && (
            <div className="cmp-nota-form cmp-tone-warn">{contaObj.name} tem {fmtBRL(contaObj.balance)}. O saldo vai ficar negativo.</div>
          )}
          {erro && <div className="cmp-erro" role="alert">{erro}</div>}
          <div className="fds-modal-foot cmp-foot">
            <button type="button" className="fds-btn-ghost" onClick={fechar}>Cancelar</button>
            <button type="submit" className="fds-btn-primary" disabled={busy}>
              {busy ? 'Salvando…' : completar ? 'Completar' : repor ? 'Repor' : receita ? 'Confirmar' : 'Pagar'}
            </button>
          </div>
        </form>
      )}
    </CmpModal>
  );
}

// ─── "Já fiz": ligar uma transação lançada à mão ──────────────────────
function cmpCandidatas(item, transactions, cardIds) {
  const c = item.commitment;
  const limite = somarDiasISO(hojeLocalISO(), -75);
  const porGrupo = {};
  (transactions || []).forEach(t => { if (t.transferGroup) (porGrupo[t.transferGroup] = porGrupo[t.transferGroup] || []).push(t); });
  return (transactions || []).filter(t => {
    if (t.commitmentId || t._isVirtual) return false;
    if (!t.date || t.date < limite) return false;
    if (c.kind === 'reposicao') {
      if (!t.isTransfer || !(t.val < 0) || !t.transferGroup || t.acct === c.toAccountId) return false;
      return (porGrupo[t.transferGroup] || []).some(o => o._id !== t._id && o.acct === c.toAccountId && o.val > 0);
    }
    if (c.kind === 'receita') return !t.isTransfer && t.val > 0 && t.status === 'pago';
    return !t.isTransfer && t.val < 0 && t.status === 'pago' && !cardIds.has(t.acct);
  }).sort((a, b) => {
    // parecidas primeiro: mesmo valor, depois mais recentes
    const da = Math.abs(Math.abs(a.val) - c.amount), db = Math.abs(Math.abs(b.val) - c.amount);
    return (da < 0.01 ? 0 : 1) - (db < 0.01 ? 0 : 1) || String(b.date).localeCompare(String(a.date));
  }).slice(0, 30);
}

function CmpJaFizSheet({ sheet, onClose }) {
  const { transactions, cards, linkCommitmentPayment, unlinkCommitmentPayment } = useFides();
  const nomeConta = useNomeConta();
  const item = sheet ? sheet.item : null;
  const [sel, setSel] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [erro, setErro] = React.useState('');
  React.useEffect(() => { setSel(null); setBusy(false); setErro(''); }, [sheet]);
  const cardIds = React.useMemo(() => new Set((cards || []).map(c => c.id)), [cards]);
  const candidatas = React.useMemo(() => item ? cmpCandidatas(item, transactions, cardIds) : [], [item, transactions, cardIds]);
  if (!item) return <CmpModal open={false} onClose={onClose} titulo=""/>;
  const repor = item.kind === 'reposicao';
  const receita = item.kind === 'receber';

  async function ligar(e, fechar) {
    e.preventDefault();
    if (busy) return;
    if (!sel) { setErro('Escolha a transação.'); return; }
    setBusy(true); setErro('');
    const r = await linkCommitmentPayment({ txId: sel, id: item.commitmentId, month: item.month, complemento: item.parcial });
    if (!r.ok) { setBusy(false); setErro(receita ? cmpErroReceita(r.code) : cmpErro(r.code)); return; }
    window.FidesUI.toast.success(`Ligado a ${item.titulo} de ${cmpMesLabel(item.month)}`, 6000, {
      label: 'Desfazer',
      onClick: async () => {
        const u = await unlinkCommitmentPayment(sel);
        if (!u.ok) window.FidesUI.toast.error(cmpErro(u.code));
      },
    });
    fechar();
  }

  return (
    <CmpModal open={!!sheet} onClose={onClose} eyebrow={`${item.titulo} · ${cmpMesLabel(item.month)}`} titulo={receita ? 'Já recebi' : 'Já fiz'} largura={460}>
      {(fechar) => (
        <form className="fds-modal-body" onSubmit={e => ligar(e, fechar)}>
          <p className="cmp-sheet-sub">
            {repor
              ? 'Escolha a transferência que você já fez para o cofre. Nada é lançado de novo.'
              : receita
              ? `Escolha a receita que você já lançou. Ela passa a contar como ${item.titulo} de ${cmpMesLabel(item.month)}, mesmo que tenha caído em outro mês. Nada é lançado de novo.`
              : 'Escolha a despesa que você já lançou. Nada é lançado de novo.'}
          </p>
          {candidatas.length === 0 ? (
            <div className="cmp-vazio" style={{ padding: '8px 0' }}>
              <div>
                <p className="cmp-vazio-t">Nada para ligar</p>
                <p className="cmp-vazio-l">{repor
                  ? `Não achei transferências para ${nomeConta(item.toAcct) || 'o cofre'} nos últimos 75 dias.`
                  : receita ? 'Não achei receitas recebidas nos últimos 75 dias.'
                  : 'Não achei despesas pagas (fora do cartão) nos últimos 75 dias.'}</p>
              </div>
            </div>
          ) : (
            <div className="cmp-cands" role="radiogroup" aria-label="Transações">
              {candidatas.map(t => (
                <label key={t._id} className={'cmp-cand' + (sel === t._id ? ' on' : '')}>
                  <input type="radio" name="cmp-cand" checked={sel === t._id} onChange={() => { setSel(t._id); setErro(''); }}/>
                  <span className="cmp-cand-body">
                    <span className="cmp-cand-t">{t.desc || 'Sem descrição'}</span>
                    <span className="cmp-cand-s">{cmpDataLonga(t.date)} · {nomeConta(t.acct) || 'conta'}</span>
                  </span>
                  <span className="cmp-valor">{fmtBRL(Math.abs(t.val))}</span>
                </label>
              ))}
            </div>
          )}
          {erro && <div className="cmp-erro" role="alert">{erro}</div>}
          <div className="fds-modal-foot cmp-foot">
            <button type="button" className="fds-btn-ghost" onClick={fechar}>Cancelar</button>
            <button type="submit" className="fds-btn-primary" disabled={busy || candidatas.length === 0}>
              {busy ? 'Salvando…' : 'Ligar'}
            </button>
          </div>
        </form>
      )}
    </CmpModal>
  );
}

// ─── Menu ⋯ e Encerrar ──────────────────────────────────────────────
function CmpAcoesSheet({ sheet, onClose, onEscolher }) {
  const { updateCommitment, deleteCommitment } = useFides();
  const [modo, setModo] = React.useState('menu');
  const [busy, setBusy] = React.useState(false);
  const [erro, setErro] = React.useState('');
  React.useEffect(() => { setModo('menu'); setBusy(false); setErro(''); }, [sheet]);
  if (!sheet) return <CmpModal open={false} onClose={onClose} titulo=""/>;
  const { commitment: c, item, resumo } = sheet;
  const mesHoje = hojeLocalISO().slice(0, 7);
  const mesAnt = somarMeses(mesHoje, -1);
  const podeAnterior = mesAnt >= c.startMonth;
  const jaTermina = c.endMonth && c.endMonth <= mesHoje;

  async function encerrar(fim, fechar) {
    if (busy) return;
    setBusy(true); setErro('');
    const r = await updateCommitment(c.id, { endMonth: fim });
    if (!r.ok) { setBusy(false); setErro(cmpErro(r.code)); return; }
    window.FidesUI.toast.success(`${c.title} encerrado em ${cmpMesLabel(fim)}`);
    fechar();
  }
  async function excluir(fechar) {
    if (busy) return;
    setBusy(true); setErro('');
    const r = await deleteCommitment(c.id);
    if (!r.ok) { setBusy(false); setErro(cmpErro(r.code)); return; }
    window.FidesUI.toast.success(`${c.title} excluído`);
    fechar();
  }

  return (
    <CmpModal open={!!sheet} onClose={onClose} eyebrow={item ? `${c.title} · ${cmpMesLabel(item.month)}` : 'Compromisso'}
              titulo={modo === 'encerrar' ? 'Encerrar' : c.title} largura={400}>
      {(fechar) => modo === 'menu' ? (
        <div className="fds-modal-body cmp-menu">
          {item && (
            <button type="button" className="cmp-menu-item" onClick={() => onEscolher({ tipo: 'jafiz', item })}>
              <Icon.Check size={16}/><span><b>{item.kind === 'receber' ? 'Já recebi' : 'Já fiz'}</b><small>Ligar a uma transação que você já lançou</small></span>
            </button>
          )}
          <button type="button" className="cmp-menu-item" onClick={() => onEscolher({ tipo: 'editar', commitment: c, resumo })}>
            <Icon.Refresh size={16}/><span><b>Editar a partir de agora</b><small>{c.kind === 'receita' ? 'Valor, dia, conta ou contas separadas' : 'Valor, dia, conta ou número de meses'}</small></span>
          </button>
          {!jaTermina && (
            <button type="button" className="cmp-menu-item" onClick={() => setModo('encerrar')}>
              <Icon.X size={16}/><span><b>Encerrar</b><small>Para de aparecer depois do mês escolhido. Nada é apagado.</small></span>
            </button>
          )}
          {!resumo.temPagamento && (
            <button type="button" className="cmp-menu-item cmp-menu-bad" onClick={() => setModo('excluir')}>
              <Icon.X size={16}/><span><b>Excluir</b><small>{c.kind === 'receita' ? 'Ainda não há nada recebido: apaga a receita prevista' : 'Ainda não há nada pago: apaga o compromisso'}</small></span>
            </button>
          )}
        </div>
      ) : modo === 'encerrar' ? (
        <div className="fds-modal-body">
          <p className="cmp-sheet-sub">O compromisso para de aparecer depois do mês escolhido. Pagamentos feitos continuam nas transações.</p>
          <button type="button" className="cmp-menu-item" disabled={busy} onClick={() => encerrar(mesHoje, fechar)}>
            <span><b>Termina em {cmpMesLabel(mesHoje)}</b><small>Este mês ainda aparece</small></span>
          </button>
          <button type="button" className="cmp-menu-item" disabled={busy || !podeAnterior} onClick={() => encerrar(mesAnt, fechar)}>
            <span><b>Termina em {cmpMesLabel(mesAnt)}</b><small>{podeAnterior ? 'Este mês já não aparece' : 'Começou este mês: use Excluir se não houver pagamento'}</small></span>
          </button>
          {erro && <div className="cmp-erro" role="alert">{erro}</div>}
          <div className="fds-modal-foot cmp-foot">
            <button type="button" className="fds-btn-ghost" onClick={() => setModo('menu')}>Voltar</button>
          </div>
        </div>
      ) : (
        <div className="fds-modal-body">
          <p className="cmp-sheet-sub">Excluir <strong>{c.title}</strong>? {c.kind === 'receita' ? 'Não há recebimento ligado a ela.' : 'Não há pagamento ligado a ele.'}</p>
          {erro && <div className="cmp-erro" role="alert">{erro}</div>}
          <div className="fds-modal-foot cmp-foot">
            <button type="button" className="fds-btn-ghost" onClick={() => setModo('menu')}>Voltar</button>
            <button type="button" className="fds-btn-primary cmp-btn-bad" disabled={busy} onClick={() => excluir(fechar)}>
              {busy ? 'Excluindo…' : 'Excluir'}
            </button>
          </div>
        </div>
      )}
    </CmpModal>
  );
}

// ─── Aba Compromissos ────────────────────────────────────────────────
function CompromissosStudio({ onNav, onAdd }) {
  const { compromissos, updateTransaction, commitments, commitmentsReady, temRendaPrevista } = useFides();
  const nomeConta = useNomeConta();
  const [adianteAberto, setAdianteAberto] = React.useState(false);
  const [antigosAbertos, setAntigosAbertos] = React.useState(false);
  const [pagando, setPagando] = React.useState(null);
  const [sheet, setSheet] = React.useState(null);

  const c = compromissos || { itens: [], total: 0, totalAtrasado: 0, totalSemana: 0, nAtrasados: 0 };
  const itens = c.itens || [];
  const hoje = c.hojeISO || hojeLocalISO();
  const mesHoje = hoje.slice(0, 7);
  const fechar = React.useCallback(() => setSheet(null), []);

  // Séries ativas (só a ponta da cadeia "Editar a partir de agora").
  const series = React.useMemo(() => {
    const lista = commitments || [];
    const anteriores = new Set(lista.map(x => x.previousId).filter(Boolean));
    return lista
      .filter(x => !anteriores.has(x.id) && x.kind !== 'receita')   // receitas ficam em Perfil > Minha renda
      .map(x => ({ c: x, r: resumoSerie(x, { commitments: lista, pagos: c.pagos || {}, hojeISO: hoje }) }))
      .filter(({ c: x, r }) => !r.concluida || !x.endMonth || x.endMonth >= mesHoje)
      .sort((a, b) => String(a.r.proximaVenc || '9').localeCompare(String(b.r.proximaVenc || '9')));
  }, [commitments, c.pagos, hoje, mesHoje]);
  const resumoDe = (id) => {
    const lista = commitments || [];
    const x = lista.find(k => k.id === id);
    return x ? resumoSerie(x, { commitments: lista, pagos: c.pagos || {}, hojeISO: hoje }) : { temPagamento: true, inicio: mesHoje };
  };

  const pagar = async (item) => {
    if (pagando) return;
    if (item.kind === 'fatura') {
      window.FidesUI.toast.info('Pague a fatura no cartão, em Contas.', 4000);
      onNav && onNav('contas');
      return;
    }
    if (item.kind === 'conta' || item.kind === 'reposicao' || item.kind === 'receber') { setSheet({ tipo: 'pagar', item }); return; }
    setPagando(item.key);
    const antes = item.tx.status;
    const ok = await updateTransaction(item.txId, { status: 'pago' });
    setPagando(null);
    if (ok === false) return;  // updateTransaction já mostrou o erro
    window.FidesUI.toast.success(`${item.titulo} marcada como paga`, 6000, {
      label: 'Desfazer',
      onClick: () => { updateTransaction(item.txId, { status: antes }); },
    });
  };

  const rotuloAcao = (item) => item.kind === 'fatura' ? 'Pagar fatura' : item.kind === 'receber' ? 'Recebi'
    : item.kind === 'reposicao' ? (item.parcial ? 'Completar' : 'Repor') : 'Pagar';

  const linha = (item) => {
    const busy = pagando === item.key;
    const ehCmt = item.kind === 'conta' || item.kind === 'reposicao' || item.kind === 'receber';
    return (
      <div key={item.key} className={'cmp-row' + (ehCmt ? ' cmp-row-cmt' : '')}>
        <span className="cmp-row-av"><CmpAvatar item={item}/></span>
        <div className="cmp-row-body">
          <span className="cmp-row-t">{item.titulo}</span>
          <span className="cmp-row-s">{cmpSubtitulo(item, nomeConta)}</span>
        </div>
        <div className="cmp-row-r">
          <span className={'cmp-valor' + (item.kind === 'receber' ? ' cmp-valor-ok' : '')}>{item.estimado ? '≈ ' : ''}{fmtBRL(item.valor)}</span>
          <CmpSelo item={item}/>
        </div>
        <div className="cmp-row-acoes">
          <button type="button" className={`cmp-acao${item.kind === 'fatura' ? ' cmp-acao-fatura' : ''}${item.kind === 'reposicao' ? ' cmp-acao-cofre' : ''}${item.kind === 'receber' ? ' cmp-acao-receber' : ''}`}
                  disabled={busy} onClick={() => pagar(item)}
                  aria-label={item.kind === 'fatura' ? `Pagar ${item.titulo} em Contas` : `${rotuloAcao(item)} ${item.titulo}`}>
            {busy ? 'Salvando…' : rotuloAcao(item)}
          </button>
          {ehCmt && (
            <button type="button" className="cmp-mais-btn" aria-label={`Mais opções de ${item.titulo}`}
                    onClick={() => setSheet({ tipo: 'acoes', commitment: item.commitment, item, resumo: resumoDe(item.commitmentId) })}>
              <Icon.Dots size={16}/>
            </button>
          )}
        </div>
      </div>
    );
  };

  const umAnoAtras = -365;
  const metrics = [
    { label: 'Atrasado', value: fmtBRL(c.totalAtrasado || 0), warn: (c.totalAtrasado || 0) > 0 },
    { label: 'Próximos 7 dias', value: fmtBRL(c.totalSemana || 0) },
    { label: `Sai das contas até ${cmpDataCurta(c.ateISO)}`, value: fmtBRL(c.totalSai != null ? c.totalSai : (c.total || 0)) },
  ];
  if ((c.totalCofre || 0) > 0) metrics.push({ label: 'Vai para o cofre', value: fmtBRL(c.totalCofre) });

  const podeCriar = !!commitmentsReady;

  return (
    <div className="fds-page stu-page cmp-page">
      <EditorialHero
        eyebrow={<><Icon.Calendar size={11}/> compromissos · de qualquer mês</>}
        headline="Compromissos"
        lede={itens.length === 0
          ? 'Nada em aberto nos próximos 30 dias. Contas fixas, reposições ao cofre, pendentes e faturas aparecem aqui.'
          : <>O que vence até {cmpDataCurta(c.ateISO)}, de qualquer mês. O sininho avisa antes: contas 7 dias, cofre 3 dias.</>}
        metrics={metrics}
      />

      {podeCriar && (
        <div className="cmp-topo">
          <button type="button" className="fds-btn-primary cmp-novo" onClick={() => setSheet({ tipo: 'novo' })}>
            <Icon.Plus size={14}/> Novo compromisso
          </button>
        </div>
      )}

      {itens.length === 0 ? (
        <div className="stu-card cmp-card cmp-vazio cmp-vazio-page">
          <span className="cmp-vazio-ic"><Icon.Check size={18}/></span>
          <div>
            <p className="cmp-vazio-t">Tudo em dia</p>
            <p className="cmp-vazio-l">Quando houver uma conta, uma reposição ou uma fatura para pagar, ela aparece aqui.</p>
          </div>
        </div>
      ) : (
        <div className="stu-card cmp-card">
          {CMP_GRUPOS.map(g => {
            let doGrupo = itens.filter(i => i.grupo === g.id);
            if (doGrupo.length === 0) return null;
            const total = doGrupo.reduce((s, i) => s + i.valor, 0);
            let antigos = [];
            if (g.id === 'atrasado' && !antigosAbertos) {
              antigos = doGrupo.filter(i => i.dias < umAnoAtras);
              doGrupo = doGrupo.filter(i => i.dias >= umAnoAtras);
            }
            const recolhido = g.id === 'adiante' && !adianteAberto;
            return (
              <section key={g.id} className="cmp-sec" aria-label={g.label}>
                {g.id === 'adiante' ? (
                  <button type="button" className="cmp-sec-h cmp-sec-btn" aria-expanded={adianteAberto}
                          onClick={() => setAdianteAberto(v => !v)}>
                    <span className={`cmp-sec-l cmp-tone-${g.tone}`}>{g.label}</span>
                    <span className="cmp-sec-tot">{doGrupo.length} · {fmtBRL(total)}</span>
                    {adianteAberto ? <Icon.Up size={14}/> : <Icon.Down size={14}/>}
                  </button>
                ) : (
                  <div className="cmp-sec-h">
                    <span className={`cmp-sec-l cmp-tone-${g.tone}`}>{g.label}</span>
                    <span className="cmp-sec-tot">{fmtBRL(total)}</span>
                  </div>
                )}
                {!recolhido && doGrupo.map(linha)}
                {antigos.length > 0 && (
                  <button type="button" className="cmp-antigos" onClick={() => setAntigosAbertos(true)}>
                    E mais {antigos.length} com mais de 1 ano · {fmtBRL(antigos.reduce((s, i) => s + i.valor, 0))} · ver
                  </button>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Descoberta (PR-A): "A receber" aparece sempre; vazio e sem renda
          ativa, convida a informar a renda (uma fonte só: Minha renda). */}
      <div className="stu-card cmp-card cmp-receber" data-tour="compromissos-a-receber">
        <div className="cmp-sec-h">
          <span className="cmp-sec-l cmp-tone-ok">A receber</span>
          {(c.aReceber || []).length > 0 && (
            <span className="cmp-sec-tot">{(c.aReceber || []).some(i => i.estimado) ? '≈ ' : ''}{fmtBRL(c.totalReceber || 0)}</span>
          )}
        </div>
        {(c.aReceber || []).length > 0 ? (
          <>
            {c.aReceber.map(linha)}
            <button type="button" className="cmp-antigos" onClick={() => onNav && onNav('perfil', { foco: 'minha-renda' })}>
              Salários e extras previstos ficam em Minha renda
            </button>
          </>
        ) : (commitmentsReady && !temRendaPrevista) ? (
          <div className="cmp-receber-vazio">
            <p>Nada a receber ainda. Seu salário e seus extras aparecem aqui no dia certo.</p>
            <button type="button" className="fds-btn-primary cmp-receber-btn" onClick={() => onNav && onNav('perfil', { foco: 'minha-renda' })}>
              Informar minha renda
            </button>
          </div>
        ) : (
          <p className="cmp-receber-vazio">Nada a receber agora.</p>
        )}
      </div>

      {podeCriar && series.length > 0 && (
        <div className="stu-card cmp-card cmp-series">
          <div className="cmp-sec-h"><span className="cmp-sec-l cmp-tone-mute">Seus compromissos</span>
            <span className="cmp-sec-tot">{series.length}</span></div>
          {series.map(({ c: x, r }) => {
            const repor = x.kind === 'reposicao';
            const det = [repor ? 'Repor cofre' : 'Pagar conta', `todo dia ${x.dueDay}`];
            if (r.nParcelas) det.push(`${r.feitas}/${r.nParcelas}`); else det.push('↻ sempre');
            return (
              <div key={x.id} className="cmp-row cmp-row-cmt">
                <span className="cmp-row-av"><CmpAvatar item={{ kind: repor ? 'reposicao' : 'conta', cat: x.category || 'outros' }}/></span>
                <div className="cmp-row-body">
                  <span className="cmp-row-t">{x.title}</span>
                  <span className="cmp-row-s">{det.join(' · ')}</span>
                  {r.nParcelas && repor && (
                    <span className="cmp-row-s">{fmtBRL(r.somaPaga)} de {fmtBRL(r.totalPrevisto)}</span>
                  )}
                </div>
                <div className="cmp-row-r">
                  <span className="cmp-valor">{fmtBRL(x.amount)}</span>
                  <span className="cmp-row-s">{r.concluida ? 'Concluído' : `próx. ${cmpDataCurta(r.proximaVenc)}`}</span>
                </div>
                <div className="cmp-row-acoes">
                  <button type="button" className="cmp-mais-btn" aria-label={`Opções de ${x.title}`}
                          onClick={() => setSheet({ tipo: 'acoes', commitment: x, item: null, resumo: r })}>
                    <Icon.Dots size={16}/>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <p className="cmp-nota">
        {podeCriar
          ? 'Compras no cartão entram pela fatura. Repor o cofre conta como transferência, nunca como despesa.'
          : 'Compras no cartão entram pela fatura. Contas fixas e reposição ao cofre como compromisso chegam assim que o banco for atualizado.'}
      </p>

      <CmpFormSheet sheet={sheet && (sheet.tipo === 'novo' || sheet.tipo === 'editar') ? sheet : null} onClose={fechar}/>
      <CmpPagarSheet sheet={sheet && sheet.tipo === 'pagar' ? sheet : null} onClose={fechar}/>
      <CmpJaFizSheet sheet={sheet && sheet.tipo === 'jafiz' ? sheet : null} onClose={fechar}/>
      <CmpAcoesSheet sheet={sheet && sheet.tipo === 'acoes' ? sheet : null} onClose={fechar} onEscolher={setSheet}/>
    </div>
  );
}


// ─── Perfil › Minha renda (F2 / 18-04a) ──────────────────────────────
// Tela dedicada aos salários e extras previstos (decisão do dono, 10/12).
// Os dados são commitments kind='receita': uma fonte só, ligada ao
// lançamento real pelo "Recebi" / "Já recebi" (aba Compromissos › A receber).
function MinhaRendaCard({ onNav, foco, onFocoFeito }) {
  const { commitments, commitmentsReady, compromissos } = useFides();
  const nomeConta = useNomeConta();
  const [sheet, setSheet] = React.useState(null);
  const fechar = React.useCallback(() => setSheet(null), []);
  // Descoberta (PR-A): vindo de um "Informar minha renda", rola até o card,
  // destaca ~2 s e limpa o pedido (a engrenagem depois abre no topo).
  const cardRef = React.useRef(null);
  const [destaque, setDestaque] = React.useState(false);
  const focoN = foco && foco.alvo === 'minha-renda' ? foco.n : 0;
  React.useEffect(() => {
    if (!focoN) return undefined;
    const el = cardRef.current;
    const raf = requestAnimationFrame(() => {
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setDestaque(true);
      if (onFocoFeito) onFocoFeito();
    });
    return () => cancelAnimationFrame(raf);
  }, [focoN]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!destaque) return undefined;
    const t = setTimeout(() => setDestaque(false), 2200);
    return () => clearTimeout(t);
  }, [destaque]);
  const hoje = hojeLocalISO();
  const mesHoje = hoje.slice(0, 7);
  const pagos = (compromissos && compromissos.pagos) || CMP_VAZIO;

  const series = React.useMemo(() => {
    const lista = commitments || [];
    const anteriores = new Set(lista.map(x => x.previousId).filter(Boolean));
    return lista
      .filter(x => x.kind === 'receita' && !anteriores.has(x.id))
      .map(x => ({ c: x, r: resumoSerie(x, { commitments: lista, pagos, hojeISO: hoje }) }))
      .filter(({ c: x }) => !x.endMonth || x.endMonth >= mesHoje)
      .sort((a, b) => String(a.r.proximaVenc || '9').localeCompare(String(b.r.proximaVenc || '9')));
  }, [commitments, pagos, hoje, mesHoje]);
  const base = series.filter(({ c: x }) => x.incomeClass !== 'extra');
  const extras = series.filter(({ c: x }) => x.incomeClass === 'extra');
  const totalBase = base.filter(({ c: x }) => !x.paused).reduce((s, { c: x }) => s + x.amount, 0);
  const algumaEstimada = base.some(({ c: x }) => x.isEstimate);

  const linha = ({ c: x, r }) => {
    const det = [];
    if (x.incomeClass === 'extra') det.push(r.proximaVenc ? `previsto ${cmpDataCurta(r.proximaVenc)}/${r.proximaVenc.slice(2, 4)}` : 'recebido');
    if (x.incomeClass === 'extra') {
      if (r.nParcelas > 1) det.push(`${r.feitas}/${r.nParcelas} parcelas`);
      else if (r.nParcelas == null) det.push(`todo dia ${x.dueDay}`);   // extra "sempre"
    }
    else det.push(`todo dia ${x.dueDay}`);
    const conta = nomeConta(x.accountId);
    if (conta) det.push(conta);
    if (x.reserveUntilDay) det.push(`paga contas até dia ${x.reserveUntilDay} do mês seguinte`);
    if (x.endMonth && x.incomeClass !== 'extra') det.push(`até ${cmpMesLabel(x.endMonth)}`);
    return (
      <div key={x.id} className="cmp-row cmp-row-cmt">
        <span className="cmp-row-av"><CmpAvatar item={{ kind: 'receber', cat: x.category || 'salario' }}/></span>
        <div className="cmp-row-body">
          <span className="cmp-row-t">{x.title} <span className={'cmp-pill ' + (x.incomeClass === 'extra' ? 'cmp-pill-extra' : 'cmp-pill-base')}>{x.incomeClass === 'extra' ? 'extra' : 'fixa'}</span></span>
          <span className="cmp-row-s">{det.join(' · ')}</span>
        </div>
        <div className="cmp-row-r">
          <span className="cmp-valor cmp-valor-ok">{x.isEstimate ? '≈ ' : ''}{fmtBRL(x.amount)}</span>
        </div>
        <div className="cmp-row-acoes">
          <button type="button" className="cmp-mais-btn" aria-label={`Opções de ${x.title}`}
                  onClick={() => setSheet({ tipo: 'acoes', commitment: x, item: null, resumo: r })}>
            <Icon.Dots size={16}/>
          </button>
        </div>
      </div>
    );
  };

  return (
    <div ref={cardRef} id="minha-renda" data-tour="minha-renda" className={'prf-card mr-card' + (destaque ? ' mr-destaque' : '')}>
      <div className="mr-head">
        <h3 className="mr-title">Minha renda</h3>
        {base.length > 0 && <span className="mr-total">{algumaEstimada ? '≈ ' : ''}{fmtBRL(totalBase)}/mês</span>}
      </div>
      <p className="mr-lede">Seu salário e outras rendas que você espera receber. Com isso, o Fides mostra quanto vai sobrar no mês antes de o dinheiro cair. Ele não lança nada sozinho: quando o dinheiro cair, toque em "Recebi".</p>
      {!commitmentsReady ? (
        <p className="mr-lede">Disponível assim que o banco for atualizado.</p>
      ) : (
        <>
          <div className="mr-sec">
            <div className="cmp-sec-h"><span className="cmp-sec-l cmp-tone-ok">Salários e rendas fixas</span><span className="cmp-sec-tot">{base.length}</span></div>
            {base.length === 0
              ? <p className="mr-vazio">Você ainda não informou seu salário. Ex.: salário, aposentadoria, pensão, aluguel que você recebe.</p>
              : base.map(linha)}
            <button type="button" className="fds-btn-primary mr-add" data-tour="minha-renda-add-fixa" onClick={() => setSheet({ tipo: 'novo', kind: 'receita', classe: 'base' })}>
              <Icon.Plus size={14}/> Salário ou renda fixa
            </button>
          </div>
          <div className="mr-sec">
            <div className="cmp-sec-h"><span className="cmp-sec-l cmp-tone-info">Extras previstos</span><span className="cmp-sec-tot">{extras.length}</span></div>
            {extras.length === 0
              ? <p className="mr-vazio">13º, férias, uma venda… Você cria os seus, com o mês em que espera receber.</p>
              : extras.map(linha)}
            <button type="button" className="fds-btn-ghost mr-add" data-tour="minha-renda-add-extra" onClick={() => setSheet({ tipo: 'novo', kind: 'receita', classe: 'extra' })}>
              <Icon.Plus size={14}/> Extra previsto
            </button>
          </div>
          {(compromissos && (compromissos.aReceber || []).length > 0) && (
            <button type="button" className="cmp-antigos" onClick={() => onNav && onNav('compromissos')}>
              {compromissos.aReceber.length === 1 ? '1 receita a receber' : `${compromissos.aReceber.length} receitas a receber`} · marcar "Recebi" em Compromissos
            </button>
          )}
        </>
      )}
      <CmpFormSheet sheet={sheet && (sheet.tipo === 'novo' || sheet.tipo === 'editar') ? sheet : null} onClose={fechar}/>
      <CmpAcoesSheet sheet={sheet && sheet.tipo === 'acoes' ? sheet : null} onClose={fechar} onEscolher={setSheet}/>
    </div>
  );
}

Object.assign(window, { CmpModal, AvisosBell, CompromissosStudio, MinhaRendaCard });
