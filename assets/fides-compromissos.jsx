// ─── Compromissos · Fatia 1 (sem banco) ──────────────────────────────
// Plano: /mnt/project-files/analises/compromissos-lembretes (aprovado 9,53).
// - AvisosBell: o sininho do masthead olha para a frente (atrasados de
//   qualquer mês + o que vence nos próximos 7 dias), não só o mês aberto.
// - CompromissosStudio: aba no lugar de "Dívidas", com as despesas pendentes
//   e as faturas em aberto agrupadas por prazo.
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

function cmpSubtitulo(item, nomeConta) {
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
  if (item.kind === 'fatura') {
    return (
      <span className="cmp-av cmp-av-fatura" style={{ width: size, height: size }} aria-hidden="true">
        <Icon.Card size={Math.round(size * 0.48)}/>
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
function AvisosBell({ onNav }) {
  const { compromissos } = useFides();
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
  const n = c.nAvisos || 0;
  // No painel: tudo o que acende o sino, agrupado; o resto da janela de 30 dias vira uma linha.
  const avisos = c.avisos || [];
  const resto = (c.itens || []).filter(i => i.dias > i.lembrar);
  const restoTotal = resto.reduce((s, i) => s + i.valor, 0);
  const grupos = CMP_GRUPOS.slice(0, 3)
    .map(g => ({ ...g, itens: avisos.filter(i => i.grupo === g.id) }))
    .filter(g => g.itens.length > 0);
  const irPara = () => { setOpen(false); onNav && onNav('compromissos'); };
  const titulo = n === 0 ? 'Avisos: tudo em dia' : `Avisos: ${n} compromisso${n > 1 ? 's' : ''} pedindo atenção`;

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
                  <p className="cmp-vazio-l">Nada atrasado e nada vencendo nos próximos 7 dias.</p>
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

// ─── Aba Compromissos ────────────────────────────────────────────────
function CompromissosStudio({ onNav, onAdd }) {
  const { compromissos, updateTransaction } = useFides();
  const nomeConta = useNomeConta();
  const [adianteAberto, setAdianteAberto] = React.useState(false);
  const [antigosAbertos, setAntigosAbertos] = React.useState(false);
  const [pagando, setPagando] = React.useState(null);

  const c = compromissos || { itens: [], total: 0, totalAtrasado: 0, totalSemana: 0, nAtrasados: 0 };
  const itens = c.itens || [];

  const pagar = async (item) => {
    if (pagando) return;
    if (item.kind === 'fatura') {
      // Fatia 1: a fatura é paga no cartão (Contas), pelo fluxo que já existe.
      window.FidesUI.toast.info('Pague a fatura no cartão, em Contas.', 4000);
      onNav && onNav('contas');
      return;
    }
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

  const linha = (item) => {
    const busy = pagando === item.key;
    return (
      <div key={item.key} className="cmp-row">
        <span className="cmp-row-av"><CmpAvatar item={item}/></span>
        <div className="cmp-row-body">
          <span className="cmp-row-t">{item.titulo}</span>
          <span className="cmp-row-s">{cmpSubtitulo(item, nomeConta)}</span>
        </div>
        <div className="cmp-row-r">
          <span className="cmp-valor">{fmtBRL(item.valor)}</span>
          <CmpSelo item={item}/>
        </div>
        <button type="button" className={`cmp-acao${item.kind === 'fatura' ? ' cmp-acao-fatura' : ''}`}
                disabled={busy} onClick={() => pagar(item)}
                aria-label={item.kind === 'fatura' ? `Pagar ${item.titulo} em Contas` : `Marcar ${item.titulo} como paga`}>
          {busy ? 'Salvando…' : item.kind === 'fatura' ? 'Pagar fatura' : 'Pagar'}
        </button>
      </div>
    );
  };

  const umAnoAtras = -365;
  const metrics = [
    { label: 'Atrasado', value: fmtBRL(c.totalAtrasado || 0), warn: (c.totalAtrasado || 0) > 0 },
    { label: 'Próximos 7 dias', value: fmtBRL(c.totalSemana || 0) },
    { label: `Até ${cmpDataCurta(c.ateISO)}`, value: fmtBRL(c.total || 0) },
  ];

  return (
    <div className="fds-page stu-page cmp-page">
      <EditorialHero
        eyebrow={<><Icon.Calendar size={11}/> compromissos · de qualquer mês</>}
        headline="Compromissos"
        lede={itens.length === 0
          ? 'Nada em aberto nos próximos 30 dias. Contas pendentes e faturas aparecem aqui sozinhas.'
          : <>Contas pendentes e faturas em aberto até {cmpDataCurta(c.ateISO)}, de qualquer mês. O sininho avisa 7 dias antes.</>}
        metrics={metrics}
      />

      {itens.length === 0 ? (
        <div className="stu-card cmp-card cmp-vazio cmp-vazio-page">
          <span className="cmp-vazio-ic"><Icon.Check size={18}/></span>
          <div>
            <p className="cmp-vazio-t">Tudo em dia</p>
            <p className="cmp-vazio-l">Quando houver uma despesa pendente ou uma fatura para pagar, ela aparece aqui.</p>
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

      <p className="cmp-nota">
        Compras no cartão entram pela fatura. Contas fixas e reposição ao cofre como compromisso chegam na próxima etapa.
      </p>
    </div>
  );
}

Object.assign(window, { AvisosBell, CompromissosStudio });
