// fides-studio.jsx — Evolved V3: gold/glow base + editorial signature
// Differentiates from PlannerFin template by:
//   • Icon-only slim sidebar (52px)
//   • Editorial hero (narrative headline, not KPI tile grid)
//   • Serif italic section headings ("Capítulo I · Fluxo")
//   • Monthly masthead at top instead of "Olá, [name]"


// Legenda "últimos 7 meses": mostra "2026–2027" quando a janela cruza o ano.
function anosDaSerie7(selectedMonth) {
  const [y, m] = String(selectedMonth || '').split('-').map(n => parseInt(n, 10));
  if (!y || !m) return '';
  const yIni = m - 6 < 1 ? y - 1 : y;
  return yIni === y ? String(y) : `${yIni}–${y}`;
}

function FidesStudio({ page = 'dashboard' }) {
  return (
    <FidesProvider>
      <FidesStudioGuard initialPage={page}/>
    </FidesProvider>
  );
}

function FidesStudioGuard({ initialPage }) {
  const { mode, isLoading, handleLoginSuccess } = useFides();

  if (isLoading) return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      minHeight: '100vh', flexDirection: 'column', gap: '16px',
    }}>
      <div style={{
        width: '32px', height: '32px',
        border: '2px solid var(--border)',
        borderTop: '2px solid var(--accent)',
        borderRadius: '50%',
        animation: 'spin 0.8s linear infinite',
      }}/>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );

  if (mode === 'mock') {
    return (
      <FidesAuth onAuthenticated={(session) => {
        if (typeof handleLoginSuccess === 'function') {
          handleLoginSuccess(session);
        }
        // Salvaguarda: se em 800ms o estado React não transicionar, recarrega
        setTimeout(() => {
          if (window.fidesAuth) {
            window.fidesAuth.getUser().then(({ data }) => {
              if (data?.user) window.location.reload();
            }).catch(() => {});
          }
        }, 800);
      }}/>
    );
  }

  return <FidesStudioShell initialPage={initialPage}/>;
}

function FidesStudioShell({ initialPage = 'dashboard' }) {
  const [active, setActive] = React.useState(initialPage);
  const [lastView, setLastView] = React.useState('dashboard');
  const [modalOpen, setModalOpen] = React.useState(false);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const { addTransaction, addTransactions, categoryModalOpen, closeCategoryModal } = useFides();

  React.useEffect(() => { setActive(initialPage); }, [initialPage]);

  // Atalho global Cmd/Ctrl+K — abre o palette de qualquer página do studio.
  React.useEffect(() => {
    function onKeyDown(e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (window.__fidesWriteConfirmPending) return;
        e.preventDefault();
        setPaletteOpen(true);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auto-fecha o palette em QUALQUER navegação (sidebar, masthead, back, ou o
  // próprio onNav do palette) — finding #4 do 09-REVIEWS.
  React.useEffect(() => { setPaletteOpen(false); }, [active]);

  const goPerfil = React.useCallback(() => {
    if (active === 'perfil') {
      setActive(lastView || 'dashboard');
    } else {
      setLastView(active);
      setActive('perfil');
    }
  }, [active, lastView]);

  // Descoberta de Minha renda (PR-A): nav(page, { foco }) troca de tela,
  // grava lastView ao entrar no Perfil (a engrenagem volta à tela certa) e
  // guarda um pedido de foco (contador). O MinhaRendaCard rola até ele e
  // limpa o pedido; abrir o Perfil pela engrenagem nunca rola.
  const [foco, setFoco] = React.useState(null);
  const nav = React.useCallback((page, opts) => {
    setActive(prev => {
      if (page === 'perfil' && prev !== 'perfil') setLastView(prev);
      return page;
    });
    if (opts && opts.foco) setFoco(f => ({ alvo: opts.foco, n: ((f && f.n) || 0) + 1 }));
  }, []);
  const limparFoco = React.useCallback(() => setFoco(null), []);
  const irRenda = React.useCallback(() => nav('perfil', { foco: 'minha-renda' }), [nav]);

  // Endereço #renda: abre o Perfil já em Minha renda (do zero ou com o app
  // aberto) e limpa o hash, para que digitar #renda de novo funcione.
  React.useEffect(() => {
    const verHash = () => {
      if ((location.hash || '').replace('#', '') !== 'renda') return;
      try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
      irRenda();
    };
    verHash();
    window.addEventListener('hashchange', verHash);
    return () => window.removeEventListener('hashchange', verHash);
  }, [irRenda]);

  return (
    <div className="fds-app fds-studio" data-variant="studio">
      <div className="fds-shell">
        <SidebarSlim active={active} onNav={nav} onGear={goPerfil}/>
        <main className="fds-main">
          <StudioMasthead onAdd={() => setModalOpen(true)} onGear={goPerfil} active={active}
                          onOpenSearch={() => setPaletteOpen(true)} onNav={nav}/>
          {active === 'dashboard'  && <DashboardStudio onAdd={() => setModalOpen(true)} onNav={nav}/>}
          {active === 'transacoes' && <TransacoesStudio onAdd={() => setModalOpen(true)}/>}
          {active === 'orcamento'  && <OrcamentoStudio onAdd={() => setModalOpen(true)}/>}
          {active === 'contas'     && <ContasStudio onAdd={() => setModalOpen(true)}/>}
          {active === 'metas'      && <MetasStudio onAdd={() => setModalOpen(true)} onNav={nav}/>}
          {active === 'perfil'     && <PerfilView onNav={nav} foco={foco} onFocoFeito={limparFoco}/>}
          {active === 'relatorios' && <RelatoriosStudio onNav={nav}/>}
          {active === 'compromissos' && <CompromissosStudio onNav={nav} onAdd={() => setModalOpen(true)}/>}
          {!['dashboard','transacoes','orcamento','relatorios','contas','metas','perfil','compromissos'].includes(active) && <StudioStub page={active}/>}
        </main>
      </div>
      <NovaTransacaoModal open={modalOpen}
                          onClose={() => setModalOpen(false)}
                          onIrRenda={irRenda}
                          variant="v3"/>
      <CategoriaModal open={categoryModalOpen} onClose={closeCategoryModal}/>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onNav={nav}/>
      <BarraCelular active={active} onNav={nav} onAdd={() => setModalOpen(true)} onIrRenda={irRenda}/>
      <FidesAssistant/>
      <FidesAssistantFAB/>
      <window.FidesUI.ToastViewport />
    </div>
  );
}

// ─── Transacoes wrapped with editorial insight banner + chapter ────
function TransacoesStudio({ onAdd }) {
  const { monthTransactions, prevMonthTransactions, selectedMonth, monthLabel, prevMonth, resumoMes, categories } = useFides();
  const lbl = monthLabel(selectedMonth);
  const prevLbl = monthLabel(prevMonth(selectedMonth));
  // Aggregations excluem movimentações (is_transfer): pagamento de fatura não conta como receita/despesa.
  const flow     = monthTransactions.filter(t => !t.isTransfer);
  const flowPrev = prevMonthTransactions.filter(t => !t.isTransfer);
  const rec = flow.filter(t => t.val > 0).length;
  const des = flow.filter(t => t.val < 0).length;
  const delta = flow.length - flowPrev.length;
  const maior = flow
    .filter(t => t.val < 0)
    .reduce((m, t) => Math.abs(t.val) > Math.abs(m.val) ? t : m, { val: 0, desc: '—' });
  // 19-01b: "Em aberto" do glossário (só despesas, pendente + agendado), via resumoMes.
  const R = resumoMes || {};
  const nAberto = R.qtdEmAberto || 0;
  const nAbertoCartao = R.qtdEmAbertoCartao || 0;
  const maiorCat = maior.val !== 0 ? ((categories || {})[maior.cat] || {}).label : null;
  const empty = monthTransactions.length === 0;
  return (
    <div className="fds-page stu-page">
      {/* Editorial hero (compact) — via EditorialHero */}
      <EditorialHero
        eyebrow={<><Icon.Receipt size={11}/> movimento · {lbl.long.toLowerCase()}</>}
        headline={empty
          ? `Nenhum lançamento em ${lbl.long.split(' de ')[0]}.`
          : <>{monthTransactions.length} lançamentos em {lbl.long.split(' de ')[0]}.</>
        }
        headlineStyle={{ fontSize: 24, maxWidth: 820 }}
        lede={empty
          ? <>Toque em <strong>+</strong> para lançar ou troque o mês no topo.</>
          : null}
        className="stu-hero-tx"
        style={{ paddingBottom: 16 }}
      />

      {/* Chapter mark + table — ou empty state se mês vazio */}
      {empty ? (
        <div className="fds-empty-state">
          <div className="fds-empty-state-icon">📋</div>
          <h2 className="fds-empty-state-title">
            Nenhuma transação em {lbl.long}
          </h2>
          <p className="fds-empty-state-lede">
            Comece registrando uma receita ou despesa.
          </p>
          <button className="fds-empty-state-btn" onClick={onAdd}>
            + Adicionar lançamento
          </button>
        </div>
      ) : (
        <>
          <div className="orc-tx-wrap">
            <Transacoes variant="v3" onAdd={onAdd}/>
          </div>
        </>
      )}
    </div>
  );
}

// ─── EditorialHero — card editorial compartilhado ──────────────
// Elimina duplicação da estrutura stu-hero entre Dashboard e Transações.
// Props:
//   eyebrow:        string | JSX   — linha de eyebrow acima do título
//   headline:       string | JSX   — manchete principal (renderizada em <h2>)
//   lede?:          string | JSX   — parágrafo explicativo (opcional)
//   headlineStyle?: object         — style extra para o <h2> (ex: fontSize, maxWidth)
//   metrics?:  Array<{             — strip horizontal de métricas (0–4 itens)
//     label:    string
//     value:    string | JSX       — conteúdo do valor (ex: "+R$ 9.948,66")
//     sub?:     string | JSX | null — terceira linha (tag, mini-chart, ProgressBar…)
//     accent?:  boolean            — aplica .stu-metric-val.pos (verde)
//     warn?:    boolean            — aplica .stu-metric-val.warn (laranja)
//   }>
//   style?:     object    — style extra para o <section>
//   className?: string    — classe extra para o <section>
function EditorialHero({ eyebrow, headline, lede, headlineStyle, metrics, notice, style, className }) {
  const hasMetrics = metrics && metrics.length > 0;
  return (
    <section className={`stu-hero${className ? ' ' + className : ''}`} style={style}>
      {eyebrow != null && (
        <div className="stu-hero-eyebrow">{eyebrow}</div>
      )}
      <h2 className="stu-hero-headline" style={headlineStyle}>{headline}</h2>
      {lede != null && (
        <p className="stu-hero-lede">{lede}</p>
      )}
      {notice != null && notice}
      {hasMetrics && (
        <div className="stu-hero-strip">
          {metrics.map((m, i) => (
            <React.Fragment key={i}>
              {i > 0 && <div className="stu-metric-sep"/>}
              <div className="stu-metric">
                <div className="stu-metric-lbl">{m.label}</div>
                <div className={`stu-metric-val${m.accent ? ' pos' : m.warn ? ' warn' : ''}`}>
                  {m.value}
                </div>
                {m.sub != null && m.sub}
              </div>
            </React.Fragment>
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Stubs for pages we haven't built yet ──────────────────────────
function StudioStub({ page }) {
  const titles = {
    contas:   ['Contas & cartões',  'Bradesco · Nubank · InfinityPay · Nubank Ultravioleta · Inter Black'],
    metas:    ['Metas',             'Suas reservas, sonhos e objetivos de longo prazo'],
    dividas:  ['Dívidas',           'Empréstimos, financiamentos e renegociações em andamento'],
    familia:  ['Família',           'Compartilhe contas e responsabilidades'],
  };
  const [title, caption] = titles[page] || ['Em construção', 'Esta tela está sendo desenhada'];
  return (
    <div className="fds-page stu-page">
      <section className="stu-hero">
        <div className="stu-hero-eyebrow">
          <span className="fds-pulse-dot"/>
          em construção
        </div>
        <h2 className="stu-hero-headline" style={{ maxWidth: 640 }}>{title}</h2>
        <p className="stu-hero-lede">{caption}. Esta página está sendo desenhada — em breve no idioma Studio.</p>
      </section>
    </div>
  );
}

// ─── Studio Logo ──────────────────────────────────────────────
// Rounded squircle in deep green with a soft "F" formed by pill strokes,
// plus a subtle upward tick at the base of the stem suggesting growth.
function StudioMark({ size = 32 }) {
  // useId gives a stable unique ID per instance — prevents the duplicate
  // gradient bug when both sidebar and masthead render StudioMark on the
  // same page (one hidden on mobile breaks fill="url(#...)" on the other).
  const uid = (React.useId ? React.useId() : Math.random().toString(36).slice(2)).replace(/:/g, '');
  const gradId = `smg-${uid}`;
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" style={{ display: 'block', flex: 'none' }}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%"  stopColor="#3B7350"/>
          <stop offset="100%" stopColor="#1F4029"/>
        </linearGradient>
      </defs>
      <path d="M 0 14 C 0 4, 4 0, 14 0 L 22 0 C 32 0, 36 4, 36 14 L 36 22 C 36 32, 32 36, 22 36 L 14 36 C 4 36, 0 32, 0 22 Z"
            fill={`url(#${gradId})`}/>
      <rect x="11" y="9" width="4" height="18" rx="2" fill="#FFFFFF"/>
      <rect x="11" y="9" width="15" height="4" rx="2" fill="#FFFFFF"/>
      <rect x="11" y="16" width="11" height="4" rx="2" fill="#FFFFFF"/>
      <path d="M 13 26.5 L 17 22.5" stroke="#86E0A0" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity="0.9"/>
    </svg>
  );
}

function StudioLogo({ size = 30 }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <StudioMark size={size}/>
      <span className="stu-logo-txt" style={{
        fontFamily: 'Manrope, ui-sans-serif, system-ui',
        fontWeight: 700,
        fontSize: size * 0.72,
        letterSpacing: '-0.035em',
        color: 'var(--ink)',
        lineHeight: 1,
      }}>
        Fides
      </span>
    </div>
  );
}
// ─── Slim icon-only sidebar ───────────────────────────────────
function SidebarSlim({ active, onNav, onGear }) {
  const { userName, firstName, compromissos } = useFides();
  const nAvisos = (compromissos && compromissos.nAvisos) || 0;
  const displayName = firstName || userName || 'Usuário';
  const initials = displayName.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase() || 'U';
  return (
    <aside className="fds-sb-slim">
      <div className="fds-sb-slim-head">
        <StudioMark size={30}/>
      </div>
      <nav className="fds-sb-slim-nav">
        {NAV.map((n) => {
          const Ic = n.icon;
          const on = active === n.id;
          return (
            <button key={n.id}
                    className={`fds-sb-slim-item${on ? ' on' : ''}`}
                    onClick={() => onNav?.(n.id)}
                    title={n.label}>
              <Ic size={18}/>
              <span className="fds-sb-slim-lbl">{n.label}</span>
              {n.id === 'compromissos'
                ? (nAvisos > 0 && <span className="fds-sb-slim-badge">{nAvisos > 99 ? '99+' : nAvisos}</span>)
                : (n.badge != null && <span className="fds-sb-slim-badge">{n.badge}</span>)}
              <span className="fds-sb-slim-tip">{n.label}</span>
            </button>
          );
        })}
      </nav>
      <div className="fds-sb-slim-foot">
        <button className="fds-sb-slim-item" title="Perfil e renda" aria-label="Perfil e renda" data-tour="nav-perfil" onClick={onGear}>
          <Icon.Settings size={18}/>
          <span className="fds-sb-slim-lbl">Perfil e renda</span>
          <span className="fds-sb-slim-tip">Perfil e renda</span>
        </button>
        <button className="fds-sb-slim-avatar" title={displayName}>
          {initials}
        </button>
      </div>
    </aside>
  );
}

// ─── 19-04 (A2): barra de baixo do celular ────────────────────
// Início · Transações · [+] · Compromissos · Mais. "Mais" abre uma folha com
// as outras telas. Só aparece até 768 px (CSS); no computador fica a lateral.
const MAIS_IDS = ['orcamento', 'relatorios', 'contas', 'metas', 'perfil'];
function BarraCelular({ active, onNav, onAdd, onIrRenda }) {
  const { compromissos, mode } = useFides();
  const nAvisos = (compromissos && compromissos.nAvisos) || 0;
  const [maisAberto, setMaisAberto] = React.useState(false);
  React.useEffect(() => { setMaisAberto(false); }, [active]);
  React.useEffect(() => {
    if (!maisAberto) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setMaisAberto(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [maisAberto]);
  const ir = (id) => { setMaisAberto(false); onNav?.(id); };
  const sair = async () => { setMaisAberto(false); if (window.fidesAuth) await window.fidesAuth.signOut(); };
  const Item = ({ id, label, Ic, badge }) => (
    <button type="button" className={`fds-tabbar-item${active === id ? ' on' : ''}`}
            aria-current={active === id ? 'page' : undefined} onClick={() => ir(id)}>
      <span className="fds-tabbar-ic"><Ic size={20}/>{badge > 0 && <span className="fds-tabbar-badge">{badge > 99 ? '99+' : badge}</span>}</span>
      <span className="fds-tabbar-lbl">{label}</span>
    </button>
  );
  const mais = [
    { id: 'orcamento', label: 'Planejamento', Ic: Icon.Pie },
    { id: 'relatorios', label: 'Relatórios', Ic: Icon.Bars },
    { id: 'contas', label: 'Contas & cartões', Ic: Icon.Wallet },
    { id: 'metas', label: 'Metas', Ic: Icon.Goal },
    { id: 'perfil', label: 'Perfil', Ic: Icon.User },
  ];
  return (
    <>
      <nav className="fds-tabbar" aria-label="Navegação principal">
        <Item id="dashboard" label="Início" Ic={Icon.Home}/>
        <Item id="transacoes" label="Transações" Ic={Icon.Receipt}/>
        <button type="button" className="fds-tabbar-add" onClick={onAdd} aria-label="Lançar">
          <span className="fds-tabbar-add-c"><Icon.Plus size={22}/></span>
        </button>
        <Item id="compromissos" label="Compromissos" Ic={Icon.Calendar} badge={nAvisos}/>
        <button type="button" className={`fds-tabbar-item${MAIS_IDS.includes(active) || maisAberto ? ' on' : ''}`}
                aria-expanded={maisAberto} aria-haspopup="dialog" onClick={() => setMaisAberto(v => !v)}>
          <span className="fds-tabbar-ic"><Icon.Menu size={20}/></span>
          <span className="fds-tabbar-lbl">Mais</span>
        </button>
      </nav>
      {maisAberto && (
        <div className="fds-mais-scrim" onClick={() => setMaisAberto(false)}>
          <div className="fds-mais-sheet" role="dialog" aria-label="Mais telas" onClick={e => e.stopPropagation()}>
            {mais.map(m => (
              <button type="button" key={m.id} className={`fds-mais-row${active === m.id ? ' on' : ''}`} onClick={() => ir(m.id)}>
                <m.Ic size={18}/><span>{m.label}</span>
              </button>
            ))}
            <button type="button" className="fds-mais-row" onClick={() => { setMaisAberto(false); onIrRenda?.(); }}>
              <Icon.TrendUp size={18}/><span>Minha renda</span>
            </button>
            {mode === 'live' && (
              <button type="button" className="fds-mais-row is-sair" onClick={sair}>
                <Icon.Export size={18}/><span>Sair da conta</span>
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// ─── Editorial masthead ───────────────────────────────────────
function StudioMasthead({ onAdd, onGear, active, onOpenSearch, onNav }) {
  const { selectedMonth, setSelectedMonth, prevMonth, monthLabel, openAssistant, mode } = useFides();

  async function handleLogout() {
    if (window.fidesAuth) await window.fidesAuth.signOut();
  }
  const lbl = monthLabel(selectedMonth);
  const [y, m] = selectedMonth.split('-').map(s => parseInt(s, 10));
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [pickerYear, setPickerYear] = React.useState(y);
  const pickerRef = React.useRef(null);
  const meses = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const monthsLong = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];

  // Fecha o picker ao clicar/tocar fora — corrige bug de touch no iPhone
  React.useEffect(() => {
    if (!pickerOpen) return;
    const handler = (e) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, [pickerOpen]);

  // Próximo mês (avançar)
  const nextOf = (ym) => {
    const [yy, mm] = ym.split('-').map(s => parseInt(s, 10));
    if (mm === 12) return `${yy + 1}-01`;
    return `${yy}-${String(mm + 1).padStart(2, '0')}`;
  };

  // Issue numero: posição do mês (Jan = 01)
  const issueN = String(m).padStart(2, '0');
  // Semana do ano reiniciando em Janeiro — evita "semana 53" confuso
  const semanaDoAno = (ano, mes) => {
    const primeiroDiaDoAno = new Date(ano, 0, 1);
    const primeiroDiaDoMes = new Date(ano, mes - 1, 1);
    const diasDecorridos = Math.floor((primeiroDiaDoMes - primeiroDiaDoAno) / 86400000);
    return Math.ceil((diasDecorridos + primeiroDiaDoAno.getDay() + 1) / 7);
  };
  const semanaOfMonth = semanaDoAno(y, m);

  return (
    <header className="stu-mast">
      <div className="stu-mast-l">
        <div className="stu-mast-brand">
          <StudioLogo size={30}/>
          <div className="stu-mast-divider"/>
          <div className="stu-mast-period">
            <div className="stu-mast-eyebrow">
              <span>Edição de {monthsLong[m - 1]}</span>
              <span className="stu-mast-sep"/>
              <span>{y} · semana {semanaOfMonth}</span>
              <span className="stu-mast-sep"/>
              <span className="stu-mast-issue">№ {issueN}</span>
            </div>
            <div className="stu-mast-picker">
              <button className="stu-mast-nav"
                      onClick={() => setSelectedMonth(prevMonth(selectedMonth))}
                      title="Mês anterior">
                <Icon.Left size={16}/>
              </button>
              <button className="stu-mast-title-btn" onClick={() => { setPickerYear(y); setPickerOpen(v => !v); }}>
                <h1 className="stu-mast-title">{monthsLong[m - 1]} · {y}</h1>
                <Icon.Down size={16} style={{ opacity: 0.45 }}/>
              </button>
              <button className="stu-mast-nav"
                      onClick={() => setSelectedMonth(nextOf(selectedMonth))}
                      title="Próximo mês">
                <Icon.Right size={16}/>
              </button>
              {pickerOpen && (
                <>
                  <div className="fds-picker-backdrop"
                       onMouseDown={() => setPickerOpen(false)}
                       onTouchStart={() => setPickerOpen(false)} />
                  <div className="stu-mast-picker-dd" ref={pickerRef}>
                    <div className="stu-mast-picker-yr">
                      <button
                        onMouseDown={e => e.stopPropagation()}
                        onTouchStart={e => { e.stopPropagation(); }}
                        onClick={e => { e.stopPropagation(); setPickerYear(v => v - 1); }}>
                        <Icon.Left size={14}/>
                      </button>
                      <span>{pickerYear}</span>
                      <button
                        onMouseDown={e => e.stopPropagation()}
                        onTouchStart={e => { e.stopPropagation(); }}
                        onClick={e => { e.stopPropagation(); setPickerYear(v => v + 1); }}>
                        <Icon.Right size={14}/>
                      </button>
                    </div>
                    <div className="stu-mast-picker-grid">
                      {meses.map((mn, i) => {
                        const target = `${pickerYear}-${String(i + 1).padStart(2,'0')}`;
                        return (
                          <button key={mn}
                                  className={`stu-mast-picker-cell${target === selectedMonth ? ' on' : ''}`}
                                  onClick={e => { e.stopPropagation(); setSelectedMonth(target); setPickerOpen(false); }}>
                            {mn}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="stu-mast-r">
        <div className="stu-mast-search" onClick={onOpenSearch} style={{ cursor: 'pointer' }}>
          <Icon.Search size={14} style={{ opacity: 0.5 }}/>
          <input placeholder="Buscar transações, contas, categorias…" readOnly/>
          <kbd className="fds-kbd">⌘K</kbd>
        </div>
        <button className="fds-icon-btn stu-mast-ai" title="Conversar com o Fides" onClick={openAssistant}>
          <Icon.Sparkles size={16}/>
        </button>
        <AvisosBell onNav={onNav}/>
        <button className="stu-mast-add" onClick={onAdd}>
          <Icon.Plus size={14}/> Lançar
        </button>
        {mode === 'live' && (
          <button
            className="stu-mast-logout"
            onClick={handleLogout}
            title="Sair da conta"
            style={{
              touchAction: 'manipulation',
              WebkitTapHighlightColor: 'transparent',
              minHeight: 44, minWidth: 44,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'transparent', border: 'none', cursor: 'pointer',
              color: 'var(--ink-2)', borderRadius: 8, padding: '0 8px',
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none"
                 stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/>
              <polyline points="16 17 21 12 16 7"/>
              <line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
          </button>
        )}
        <button
          className={`fds-icon-btn stu-mast-gear${active === 'perfil' ? ' on' : ''}`}
          onClick={onGear}
          title="Perfil e renda"
          aria-label="Perfil e renda"
          data-tour="nav-perfil"
          style={{
            touchAction: 'manipulation',
            WebkitTapHighlightColor: 'transparent',
            minHeight: 44, minWidth: 44,
          }}
        >
          <Icon.Settings size={16}/>
        </button>
      </div>
    </header>
  );
}

// ─── Command Palette (⌘K) ───────────────────────────────────────
// Busca em memória sobre transactions/accounts/cards/categories já
// disponíveis via useFides() — sem query nova (TX-07).
function CommandPalette({ open, onClose, onNav }) {
  const { transactions, accounts, cards, categories } = useFides();
  const [query, setQuery] = React.useState('');
  const [activeIdx, setActiveIdx] = React.useState(0);
  const inputRef = React.useRef(null);

  // Reset ao abrir + autofoco (hooks sempre antes do return condicional).
  React.useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const t = setTimeout(() => { if (inputRef.current) inputRef.current.focus(); }, 0);
    return () => clearTimeout(t);
  }, [open]);

  const results = React.useMemo(() => {
    if (!open) return [];
    const q = query.trim().toLowerCase();
    if (!q) return [];

    // Mesmo idioma de busca de fides-transacoes.jsx:213-222 (desc/val/categoria).
    const txResults = transactions
      .filter(t => {
        const inDesc = (t.desc || '').toLowerCase().indexOf(q) >= 0;
        const inVal = String(t.val).indexOf(q) >= 0;
        const catLbl = (categories[t.cat] && categories[t.cat].label) || t.cat || '';
        const inCat = catLbl.toLowerCase().indexOf(q) >= 0;
        return inDesc || inVal || inCat;
      })
      .slice(0, 6)
      .map(t => ({
        key: 'tx-' + (t._id || t.d + t.desc),
        label: t.desc || '(sem descrição)',
        hint: (categories[t.cat] && categories[t.cat].label) || 'Transação',
        page: 'transacoes',
      }));

    const acctResults = accounts
      .filter(a => (a.name || '').toLowerCase().indexOf(q) >= 0)
      .map(a => ({ key: 'acct-' + a.id, label: a.name, hint: 'Conta', page: 'contas' }));

    const cardResults = cards
      .filter(c => (c.name || '').toLowerCase().indexOf(q) >= 0)
      .map(c => ({ key: 'card-' + c.id, label: c.name, hint: 'Cartão', page: 'contas' }));

    const catResults = Object.keys(categories || {})
      .filter(catId => ((categories[catId].label || catId) + '').toLowerCase().indexOf(q) >= 0)
      .map(catId => ({ key: 'cat-' + catId, label: categories[catId].label || catId, hint: 'Categoria', page: 'orcamento' }));

    return [...txResults, ...acctResults, ...cardResults, ...catResults];
  }, [open, query, transactions, accounts, cards, categories]);

  React.useEffect(() => { setActiveIdx(0); }, [query]);

  React.useEffect(() => {
    if (!open) return;
    function onKey(e) {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx(i => (results.length ? Math.min(i + 1, results.length - 1) : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx(i => Math.max(i - 1, 0));
      } else if (e.key === 'Enter') {
        const r = results[activeIdx];
        if (r) { onNav(r.page); onClose(); }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, results, activeIdx, onNav, onClose]);

  if (!open) return null;

  const q = query.trim();

  return (
    <div className="fds-modal-backdrop stu-cmdk-backdrop" onClick={onClose}>
      <div className="fds-modal stu-cmdk" onClick={e => e.stopPropagation()}>
        <div className="stu-cmdk-input-row">
          <Icon.Search size={16} style={{ opacity: 0.5, flexShrink: 0 }}/>
          <input
            ref={inputRef}
            className="stu-cmdk-input"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Buscar transações, contas, categorias…"
          />
          <kbd className="fds-kbd">Esc</kbd>
        </div>
        <div className="stu-cmdk-list">
          {q === ''
            ? <div className="stu-cmdk-empty">Digite para buscar transações, contas ou categorias…</div>
            : results.length === 0
              ? <div className="stu-cmdk-empty">Nenhum resultado para "{q}"</div>
              : results.map((r, i) => (
                <button
                  key={r.key}
                  type="button"
                  className={`stu-cmdk-item${i === activeIdx ? ' on' : ''}`}
                  onMouseEnter={() => setActiveIdx(i)}
                  onClick={() => { onNav(r.page); onClose(); }}
                >
                  <span className="stu-cmdk-item-label">{r.label}</span>
                  {r.hint && <span className="stu-cmdk-item-hint">{r.hint}</span>}
                </button>
              ))
          }
        </div>
      </div>
    </div>
  );
}

// ─── Perfil View ──────────────────────────────────────────────
function PerfilView({ onNav, foco, onFocoFeito }) {
  var _s = window.useFides();
  var userName = _s.userName;
  var firstName = _s.firstName;
  var updateProfile = _s.updateProfile;
  var userPlan = _s.userPlan;
  var isPremium = _s.isPremium;
  var _st0 = React.useState(userName || '');
  var nameVal = _st0[0]; var setNameVal = _st0[1];
  var _st1 = React.useState(false);
  var saving = _st1[0]; var setSaving = _st1[1];
  var _st2 = React.useState(null);
  var msg = _st2[0]; var setMsg = _st2[1];
  var _st3 = React.useState(false);
  var upgradeOpen = _st3[0]; var setUpgradeOpen = _st3[1];
  // WA-OPTIN-01: hooks declarados incondicionalmente no topo (Rules of Hooks,
  // lição Phase 07) — o gate premium só decide o que é RENDERIZADO mais abaixo.
  var _st4 = React.useState(false);
  var waConnecting = _st4[0]; var setWaConnecting = _st4[1];
  var _st5 = React.useState(null);
  var waResult = _st5[0]; var setWaResult = _st5[1];

  React.useEffect(function () { setNameVal(userName || ''); }, [userName]);

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setMsg(null);
    var result = await updateProfile(nameVal);
    setSaving(false);
    if (result && result.error) {
      setMsg({ type: 'erro', text: result.error });
    } else {
      setMsg({ type: 'ok', text: 'Nome atualizado com sucesso!' });
      setTimeout(function () { setMsg(null); }, 3000);
    }
  }

  // WA-OPTIN-01: camada 1 do gating (UI) — este handler só é alcançável quando
  // isPremium (botão só renderiza nesse caso); a camada 2 (server-side,
  // fail-closed) vive em api/wa-link.js e é a defesa real (AC-01, T-14-10).
  async function handleConnectWhatsApp() {
    if (waConnecting) return;
    setWaConnecting(true);
    setMsg(null);
    try {
      var jwt = null;
      if (window.fidesAuth && typeof window.fidesAuth.getSession === 'function') {
        var sessionResult = await window.fidesAuth.getSession();
        jwt = (sessionResult && sessionResult.data && sessionResult.data.session)
          ? sessionResult.data.session.access_token
          : null;
      }
      if (!jwt) {
        setMsg({ type: 'erro', text: 'Sessão expirada. Recarregue a página e tente de novo.' });
        setWaConnecting(false);
        return;
      }
      // WR-03: token só no header Authorization Bearer, nunca no corpo.
      var res = await fetch('/api/wa-link', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + jwt }
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) {
        var errMap = {
          PREMIUM_REQUIRED: 'Conectar WhatsApp é um recurso Premium.',
          JWT_MISSING: 'Sessão expirada. Recarregue a página e tente de novo.',
          JWT_INVALID: 'Sessão expirada. Recarregue a página e tente de novo.',
          WA_CONFIG_MISSING: 'O WhatsApp está indisponível agora. Tente em instantes.',
        };
        setMsg({ type: 'erro', text: errMap[data.error] || 'Não foi possível conectar agora. Tente de novo em instantes.' });
        setWaConnecting(false);
        return;
      }
      setWaResult({ code: data.code, waLink: data.wa_link });
    } catch (err) {
      setMsg({ type: 'erro', text: 'Sem conexão. Verifique a internet.' });
    }
    setWaConnecting(false);
  }

  return React.createElement('div', { className: 'prf-view' },
    React.createElement('div', { className: 'prf-header' },
      React.createElement('button', {
        className: 'prf-back',
        type: 'button',
        onClick: function () { onNav && onNav('dashboard'); }
      }, '← Voltar'),
      React.createElement('h2', { className: 'prf-title' }, 'Perfil e renda')
    ),
    // F2 (18-04a): Minha renda (salários e extras previstos). Descoberta
    // (PR-A, D5): é o 1º card do Perfil; com foco, rola até ele e destaca.
    window.MinhaRendaCard ? React.createElement(window.MinhaRendaCard, { onNav: onNav, foco: foco, onFocoFeito: onFocoFeito }) : null,
    // D1a (Phase 22): Perfil em seções — Conta, App, Dados.
    React.createElement('h3', { className: 'prf-secao' }, 'Conta'),
    React.createElement('div', { className: 'prf-card' },
      React.createElement('div', { className: 'prf-avatar' },
        React.createElement('span', { className: 'prf-avatar-initials' },
          (firstName || '?').charAt(0).toUpperCase()
        )
      ),
      React.createElement('div', {
        className: 'prf-badge ' + (isPremium ? 'prf-badge--premium' : 'prf-badge--free')
      }, isPremium ? 'Premium' : 'Free'),
      !isPremium
        ? React.createElement('button', {
            type: 'button',
            className: 'fds-btn-primary prf-upgrade-btn',
            onClick: function () { setUpgradeOpen(true); }
          }, '✨ Seja Premium')
        : null,
      // WA-OPTIN-01 (AC-01, camada 1 do gating): só renderiza para premium — o
      // free segue vendo apenas o "Vire Premium" acima. Store ainda não expõe
      // waLinked/phone (14-PATTERNS.md) — botão fica sempre disponível, um novo
      // clique gera um novo código (não inventa campo de store fora do escopo).
      isPremium
        ? React.createElement('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' } },
            waResult
              ? React.createElement('div', { style: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', textAlign: 'center' } },
                  React.createElement('p', {
                    style: { fontSize: 13, color: 'var(--ink-3)', lineHeight: 1.5, margin: 0 }
                  }, 'Toque para abrir o WhatsApp e enviar o código — isso vincula seu número ao Fides.'),
                  React.createElement('a', {
                    href: waResult.waLink,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                    className: 'fds-btn-primary prf-upgrade-btn'
                  }, 'Abrir WhatsApp'),
                  React.createElement('p', {
                    style: { fontSize: 12, color: 'var(--ink-3)', margin: 0 }
                  }, 'Código: ', React.createElement('strong', null, waResult.code))
                )
              : React.createElement('button', {
                  type: 'button',
                  className: 'fds-btn-primary prf-upgrade-btn',
                  disabled: waConnecting,
                  onClick: handleConnectWhatsApp
                }, waConnecting ? 'Gerando código…' : 'Conectar WhatsApp')
          )
        : null,
      React.createElement('div', { className: 'fds-field' },
        React.createElement('label', { className: 'fds-label', htmlFor: 'prf-name-input' }, 'Nome completo'),
        React.createElement('input', {
          id: 'prf-name-input',
          type: 'text',
          className: 'fds-input',
          value: nameVal,
          maxLength: 60,
          autoComplete: 'name',
          onChange: function (e) {
            setNameVal(e.target.value);
            setMsg(null);
          }
        }),
        nameVal.trim().length > 0 && nameVal.trim().length < 2
          ? React.createElement('span', { className: 'prf-hint prf-hint--err' }, 'Mínimo 2 caracteres')
          : null
      ),
      msg
        ? React.createElement('p', {
            className: 'prf-msg prf-msg--' + msg.type
          }, msg.type === 'ok' ? '✓ ' + msg.text : '⚠ ' + msg.text)
        : null,
      React.createElement('button', {
        type: 'button',
        className: 'fds-btn fds-btn--primary prf-save-btn',
        disabled: saving || nameVal.trim().length < 2,
        onClick: handleSave
      }, saving ? 'Salvando…' : 'Salvar')
    ),
    React.createElement(PerfilAppDados, { onNav: onNav }),
    React.createElement(UpgradeModal, {
      open: upgradeOpen,
      onClose: function () { setUpgradeOpen(false); }
    })
  );
}

// ─── D1a (Phase 22): seções App e Dados do Perfil ───────────────
// App: instalar (usa o pedido guardado em window.__fidesInstall pelo
// index.html) e o fuso (D1b: salvo em profiles.timezone e usado pela
// fides_today() do banco; sem a coluna, mostra só o deste aparelho). Dados: exportar (em Transações) e sair da conta.
function plataformaInstalar() {
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalado = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  return { ios, instalado };
}
function nomeFuso(tz) {
  const nomes = {
    'America/Manaus': 'Manaus', 'America/Sao_Paulo': 'Brasília / São Paulo', 'America/Fortaleza': 'Fortaleza',
    'America/Recife': 'Recife', 'America/Bahia': 'Salvador', 'America/Belem': 'Belém', 'America/Cuiaba': 'Cuiabá',
    'America/Campo_Grande': 'Campo Grande', 'America/Porto_Velho': 'Porto Velho', 'America/Boa_Vista': 'Boa Vista',
    'America/Rio_Branco': 'Rio Branco', 'America/Noronha': 'Fernando de Noronha', 'America/Araguaina': 'Araguaína',
    'America/Maceio': 'Maceió', 'America/Santarem': 'Santarém',
  };
  return nomes[tz] || tz || 'desconhecido';
}
function PerfilAppDados({ onNav }) {
  const [pedido, setPedido] = React.useState(() => window.__fidesInstall || null);
  const [instalou, setInstalou] = React.useState(false);
  React.useEffect(() => {
    const pronto = () => setPedido(window.__fidesInstall || null);
    const feito = () => { setInstalou(true); setPedido(null); };
    window.addEventListener('fides:install-pronto', pronto);
    window.addEventListener('appinstalled', feito);
    return () => { window.removeEventListener('fides:install-pronto', pronto); window.removeEventListener('appinstalled', feito); };
  }, []);
  const { ios, instalado } = plataformaInstalar();
  let tz = '';
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) { tz = ''; }
  const agora = new Date();
  const hora = `${String(agora.getHours()).padStart(2, '0')}:${String(agora.getMinutes()).padStart(2, '0')}`;
  const instalar = async () => {
    const p = pedido; if (!p) return;
    try { p.prompt(); const r = await p.userChoice; if (r && r.outcome === 'accepted') setInstalou(true); } catch (_) {}
    window.__fidesInstall = null; setPedido(null);
  };
  const { fusoConta, salvarFuso } = window.useFides();
  const [salvandoFuso, setSalvandoFuso] = React.useState(false);
  const [erroFuso, setErroFuso] = React.useState(false);
  const trocarFuso = async () => {
    if (salvandoFuso || !salvarFuso) return;
    setSalvandoFuso(true); setErroFuso(false);
    const r = await salvarFuso(tz);
    setSalvandoFuso(false);
    if (!r || !r.ok) setErroFuso(true);
  };
  const sair = async () => { if (window.fidesAuth) await window.fidesAuth.signOut(); };
  return (
    <>
      <h3 className="prf-secao">App</h3>
      <div className="prf-card prf-lista">
        <div className="prf-item">
          <div className="prf-item-t">Instalar o Fides</div>
          {instalado || instalou ? (
            <p className="prf-item-s">Pronto: você está usando o Fides instalado.</p>
          ) : pedido ? (
            <>
              <p className="prf-item-s">Abre em tela cheia, com o ícone na tela inicial.</p>
              <button type="button" className="fds-btn-primary prf-item-btn" onClick={instalar}>Instalar agora</button>
            </>
          ) : ios ? (
            <p className="prf-item-s">No Safari, toque em <strong>Compartilhar</strong> e depois em <strong>Adicionar à Tela de Início</strong>.</p>
          ) : (
            <p className="prf-item-s">No Chrome, abra o menu <strong>⋮</strong> e toque em <strong>Instalar app</strong> (ou "Adicionar à tela inicial").</p>
          )}
        </div>
        <div className="prf-item">
          <div className="prf-item-t">Fuso horário</div>
          {fusoConta && tz && fusoConta !== tz ? (
            <>
              <p className="prf-item-s">Sua conta usa a hora de {nomeFuso(fusoConta)}, mas este aparelho está na hora de {nomeFuso(tz)} ({hora} agora). Ao pagar um compromisso, a data registrada segue a hora de {nomeFuso(fusoConta)}.</p>
              <button type="button" className="stu-link prf-item-link" disabled={salvandoFuso} onClick={trocarFuso}>{salvandoFuso ? 'Salvando…' : `Usar a hora de ${nomeFuso(tz)}`}</button>
              {erroFuso && <p className="prf-item-s prf-item-erro">Não deu para salvar agora. Tente de novo.</p>}
            </>
          ) : fusoConta ? (
            <p className="prf-item-s">Hora de {nomeFuso(fusoConta)} ({hora} agora). Salvo na sua conta: o que vence hoje e a data dos pagamentos seguem esta hora.</p>
          ) : (
            <p className="prf-item-s">Hora de {nomeFuso(tz)} ({hora} agora). O Fides usa a hora deste aparelho para saber o que vence hoje.</p>
          )}
        </div>
      </div>
      <h3 className="prf-secao">Dados</h3>
      <div className="prf-card prf-lista">
        <div className="prf-item">
          <div className="prf-item-t">Exportar lançamentos</div>
          <p className="prf-item-s">Baixe seus lançamentos em planilha (CSV) ou OFX pela tela de Transações.</p>
          <button type="button" className="stu-link prf-item-link" onClick={() => onNav && onNav('transacoes')}>Ir para Transações</button>
        </div>
        <div className="prf-item">
          <button type="button" className="prf-sair" onClick={sair}>Sair da conta</button>
        </div>
      </div>
    </>
  );
}

// ─── Modal: Vire Premium (placeholder de upgrade — checkout real chega no M6) ──
// React.createElement (não JSX) para casar com o estilo local de PerfilView.
function UpgradeModal({ open, onClose }) {
  var mc = window.FidesUI.useModalClose(open, onClose);
  var rendered = mc.rendered;
  var closing = mc.closing;
  var requestClose = mc.requestClose;
  if (!rendered) return null;
  return React.createElement('div', {
    className: 'fds-modal-backdrop' + (closing ? ' is-closing' : ''),
    onClick: requestClose
  },
    React.createElement('div', {
      className: 'fds-modal' + (closing ? ' is-closing' : ''),
      style: { maxWidth: 380 },
      onClick: function (e) { e.stopPropagation(); }
    },
      React.createElement('div', { className: 'fds-modal-head' },
        React.createElement('div', { className: 'fds-modal-title' }, 'Seja Premium'),
        React.createElement('button', { className: 'fds-icon-btn', onClick: requestClose },
          React.createElement(Icon.X, { size: 16 })
        )
      ),
      React.createElement('div', { className: 'fds-modal-body' },
        React.createElement('p', {
          style: { fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.6, margin: '0 0 10px' }
        }, 'O Premium libera uso amplo da IA (chat + Análise, com limite justo de uso), lançamentos via WhatsApp e análises avançadas.'),
        React.createElement('p', {
          style: { fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.6, margin: 0, fontWeight: 700 }
        }, 'R$ 89,90/ano — checkout em breve.')
      ),
      React.createElement('div', { className: 'fds-modal-foot', style: { justifyContent: 'flex-end' } },
        React.createElement('button', {
          className: 'fds-btn-primary',
          onClick: requestClose,
          style: { touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }
        },
          React.createElement(Icon.Check, { size: 13 }), ' Entendi'
        )
      )
    )
  );
}

// ─── Studio dashboard ─────────────────────────────────────────
// ─── Descoberta de Minha renda (PR-A) ─────────────────────────────
// Dica "Quanto você recebe por mês?": aparece sem renda ativa cadastrada,
// mesmo com receita lançada. "Agora não" esconde por 30 dias; depois da
// 2ª vez não volta (D3). Guardado por usuário no aparelho, sem banco.
function useDicaRenda() {
  const { userId, temRendaPrevista, commitmentsReady } = useFides();
  const chave = `fides:${userId || 'anon'}:dica_renda`;
  const ler = React.useCallback(() => {
    try { return JSON.parse(localStorage.getItem(chave) || '{}') || {}; } catch (_) { return {}; }
  }, [chave]);
  const [st, setSt] = React.useState(ler);
  React.useEffect(() => { setSt(ler()); }, [ler]);
  const dispensada = (st.vezes || 0) >= 2 || (st.ate && Date.now() < st.ate);
  const dispensar = React.useCallback(() => {
    const novo = { vezes: (st.vezes || 0) + 1, ate: Date.now() + 30 * 864e5 };
    try { localStorage.setItem(chave, JSON.stringify(novo)); } catch (_) {}
    setSt(novo);
  }, [st, chave]);
  return { mostrar: !!commitmentsReady && !temRendaPrevista && !dispensada, dispensar };
}

function DicaRenda({ onIr, onDispensar }) {
  return (
    <div className="pln-revenue-hint dica-renda" data-tour="dash-dica-renda">
      <p>
        💡 <strong>Quanto você recebe por mês?</strong> Informe seu salário e o Fides mostra quanto ainda vai entrar até o fim do mês.
      </p>
      <div className="dica-renda-acoes">
        <button type="button" className="fds-btn-primary dica-renda-btn" onClick={onIr}>Informar minha renda</button>
        <button type="button" className="stu-link" onClick={onDispensar}>Agora não</button>
      </div>
    </div>
  );
}

// ─── Primeiros passos (PR-C) ──────────────────────────────────────
// Card com 3 passos que se marcam sozinhos pelos dados: conta, renda e
// contas fixas. "Ocultar" esconde de vez; ao completar os 3 mostra
// "Tudo pronto" uma vez (só para quem viu a lista incompleta). Estado por
// usuário no aparelho (fides:<uid>:onb:checklist), sem banco. Porta de
// entrada do tour futuro (data-tour="checklist-inicio").
function usePrimeirosPassos() {
  const { userId, accounts, temRendaPrevista, commitments, commitmentsReady } = useFides();
  const chave = `fides:${userId || 'anon'}:onb:checklist`;
  const ler = React.useCallback(() => { try { return localStorage.getItem(chave) || ''; } catch (_) { return ''; } }, [chave]);
  const [estado, setEstado] = React.useState(ler);
  React.useEffect(() => { setEstado(ler()); }, [ler]);
  const gravar = React.useCallback((v) => { try { localStorage.setItem(chave, v); } catch (_) {} }, [chave]);
  const mesHoje = hojeLocalISO().slice(0, 7);
  const passos = [
    { id: 'conta', feito: (accounts || []).length > 0 },
    { id: 'renda', feito: !!temRendaPrevista },
    { id: 'fixas', feito: (commitments || []).some(c => c.kind === 'conta' && !c.paused && (!c.endMonth || c.endMonth >= mesHoje)) },
  ];
  const feitos = passos.filter(x => x.feito).length;
  const completo = feitos === passos.length;
  const pronto = !!commitmentsReady;
  // Grava em efeito (não durante o render): quem já tinha tudo pronto nunca
  // vê o card; quem viu incompleto vê "Tudo pronto" uma vez.
  React.useEffect(() => {
    if (!pronto) return;
    if (!completo && !estado) { gravar('visto'); setEstado('visto'); }
    else if (completo && !estado) { gravar('concluido'); setEstado('concluido'); }
    else if (completo && estado === 'visto') gravar('concluido');
  }, [pronto, completo, estado, gravar]);
  const ocultar = React.useCallback(() => { gravar('oculto'); setEstado('oculto'); }, [gravar]);
  const visivel = pronto && estado !== 'oculto' && estado !== 'concluido' && (!completo || estado === 'visto');
  return { visivel, completo, feitos, passos, ocultar };
}

function PrimeirosPassos({ pp, onNav, onIrRenda }) {
  if (!pp.visivel) return null;
  if (pp.completo) return (
    <div className="stu-card pp-card pp-pronto" data-tour="checklist-inicio">
      <span className="pp-dot pp-feito"><Icon.Check size={13}/></span>
      <p><strong>Tudo pronto.</strong> Agora o Fides já consegue prever o seu mês.</p>
      <button type="button" className="stu-link" onClick={pp.ocultar}>Fechar</button>
    </div>
  );
  const P = {
    conta: { t: 'Adicione sua conta', l: 'O banco ou carteira onde seu dinheiro fica.', b: 'Adicionar conta', ir: () => onNav?.('contas') },
    renda: { t: 'Informe sua renda', l: 'Seu salário e o dia em que cai. Com isso o Fides prevê o seu mês.', b: 'Informar minha renda', ir: onIrRenda },
    fixas: { t: 'Cadastre suas contas fixas', l: 'Luz, internet, aluguel… em Compromissos.', b: 'Cadastrar contas fixas', ir: () => onNav?.('compromissos') },
  };
  const atual = pp.passos.find(x => !x.feito);
  return (
    <div className="stu-card pp-card" data-tour="checklist-inicio">
      <div className="pp-head">
        <strong>Primeiros passos</strong>
        <span className="pp-meta">{pp.feitos} de {pp.passos.length} · <button type="button" className="stu-link" onClick={pp.ocultar}>Ocultar</button></span>
      </div>
      {pp.passos.map((x, i) => {
        const d = P[x.id];
        const eAtual = atual && atual.id === x.id;
        return (
          <div key={x.id} className={'pp-passo' + (x.feito ? ' is-feito' : '')}>
            <span className={'pp-dot' + (x.feito ? ' pp-feito' : eAtual ? ' pp-atual' : '')}>{x.feito ? <Icon.Check size={13}/> : i + 1}</span>
            <div className="pp-corpo">
              <span className="pp-t">{d.t}</span>
              {!x.feito && <span className="pp-l">{d.l}</span>}
              {eAtual && <button type="button" className="fds-btn-primary pp-btn" onClick={d.ir}>{d.b}</button>}
            </div>
            {!x.feito && !eAtual && <button type="button" className="stu-link pp-ir" onClick={d.ir} aria-label={d.b}>Ir</button>}
          </div>
        );
      })}
    </div>
  );
}

function DashboardStudio({ onAdd, onNav }) {
  const { transactions, accounts, cards, goals, monthTransactions, prevMonthTransactions, virtualRecurringRevenue, resumoMes, resumoDoMes, faturasDoCartaoCompleto, categories, spendByCategory, budgetGroups, openCategoryModal, selectedMonth, monthLabel, prevMonth, isEmpty, saldoLivre, saldoReserva, saldoInvestido,
          previsao, temRendaPrevista, linkCommitmentPayment, rendaBase, compromissos, porDiaSalario } = useFides();
  // F2-b: "Ligar?" em andamento (chave da sugestão) — hook antes dos returns.
  const [ligando, setLigando] = React.useState(null);
  // 19-06 (A3): a conta do topo fica recolhida; abre em "Ver a conta".
  const [verConta, setVerConta] = React.useState(false);
  // 18/12 (P7): explicação do "por dia" abre dentro do texto, em passos.
  const [dicaPorDia, setDicaPorDia] = React.useState(false);
  // Descoberta de Minha renda (PR-A): hook antes dos returns (Rules of Hooks).
  const dicaRenda = useDicaRenda();
  const irRenda = () => onNav?.('perfil', { foco: 'minha-renda' });
  // PR-C: card Primeiros passos; enquanto aparece, a dica de renda não
  // aparece (uma dica de renda por tela).
  const pp = usePrimeirosPassos();
  const mostrarDicaRenda = dicaRenda.mostrar && !pp.visivel;
  const ppCard = <PrimeirosPassos pp={pp} onNav={onNav} onIrRenda={irRenda}/>;

  // Rules of Hooks: todos os hooks ANTES de qualquer retorno antecipado
  // (isEmpty / empty). Antes ficavam depois do `if (isEmpty) return`, e a
  // troca de vazio → com dados mudava o número de hooks e quebrava a tela.
  // Modo do gráfico de fluxo
  const [flowMode, setFlowMode] = React.useState('fluxo');

  // Donut: fatia ativa (tooltip no centro)
  const [activeSlice, setActiveSlice] = React.useState(null);
  const donutWrapRef = React.useRef(null);
  React.useEffect(() => {
    if (!activeSlice) return;
    const handler = (e) => {
      if (donutWrapRef.current && !donutWrapRef.current.contains(e.target)) {
        setActiveSlice(null);
      }
    };
    document.addEventListener('pointerdown', handler);
    return () => document.removeEventListener('pointerdown', handler);
  }, [activeSlice]);

  if (isEmpty) return (
    <div className="fds-page stu-page">
      <div className="fds-empty-state">
        <div className="fds-empty-state-icon">👋</div>
        <h2 className="fds-empty-state-title">Bem-vindo ao Fides!</h2>
        <p className="fds-empty-state-lede">
          Comece adicionando sua primeira conta para ver o resumo financeiro.
        </p>
        <button className="fds-empty-state-btn" onClick={() => onNav?.('contas')}>
          + Adicionar primeira conta
        </button>
      </div>
    </div>
  );
  const lbl = monthLabel(selectedMonth);
  const prevLbl = monthLabel(prevMonth(selectedMonth));

  // Phase 19 (F0a-1): todos os números do mês vêm de resumoMes (glossário único).
  const R = resumoMes;
  const Rprev = resumoDoMes(prevMonth(selectedMonth));
  const C = window.FidesCalc;
  const Dica = window.FidesUI.Dica;
  const DicaPainel = window.FidesUI.DicaPainel;
  const nomeMes = C.nomeMesLongo(selectedMonth);
  const NomeMes = C.maiuscula(nomeMes);
  const nomePrev = C.nomeMesLongo(prevMonth(selectedMonth));
  const passado = R.tempo === 'passado';
  const receitas = R.receitas;
  const receitaTotal = R.receitas;
  const despesas = R.despesasPagas;
  const pendentes = R.emAberto;
  // Mês atual/futuro: saldo previsto. Mês passado: só o resultado.
  const saldoProjetado = passado ? R.resultado : R.saldoPrevisto;
  // F2-b (18-04b): Separado = contas do mês seguinte (até o dia N) que o
  // salário do fim do mês vai pagar. Livre = saldo previsto − separado.
  const sep = !passado ? R.separado : null;
  const livre = !passado ? (R.livrePrevisto != null ? R.livrePrevisto : saldoProjetado) : saldoProjetado;
  const Cp = R.composicao || {};
  const temPrevistoSaldo = !passado && ((Cp.recebePrevisto || 0) + (Cp.contasPrevistas || 0) + (Cp.cofrePrevisto || 0) > 0 || R.temEstimativa);
  const faltaParaContas = !passado && saldoProjetado >= 0 && sep && livre < 0;
  const ddmm = (mes, dia) => {
    const [yy, mm] = mes.split('-').map(Number);
    const d = Math.min(dia, new Date(yy, mm, 0).getDate());
    return `${String(d).padStart(2, '0')}/${mes.slice(5, 7)}`;
  };
  // C4: só no mês de hoje (a conta parte do caixa de hoje).
  const porDia = (!passado && selectedMonth === C.ym(new Date()) && porDiaSalario) ? porDiaSalario : null;
  const ddmmISO = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
  const valorHero = passado ? saldoProjetado : (saldoProjetado < 0 ? saldoProjetado : livre);
  const sgn = C.fmtSinal;
  const corSinal = (v) => (v < 0 ? 'var(--bad)' : 'var(--ok)');
  const temPrev = Rprev.lancamentos > 0;
  const deltaSaldo = R.resultado - Rprev.resultado;
  const baseRenda = rendaBase != null ? rendaBase : R.receitas;
  const deltaReceitas = R.receitas - Rprev.receitas;
  const prevReceitas = Rprev.receitas;
  const emAbertoOutros = R.qtdEmAberto - R.qtdEmAbertoCartao;
  const emAbertoTxt = R.qtdEmAbertoCartao > 0
    ? `${R.qtdEmAbertoCartao} ${R.qtdEmAbertoCartao === 1 ? 'compra' : 'compras'} na fatura${emAbertoOutros > 0 ? ` + ${emAbertoOutros} ${emAbertoOutros === 1 ? 'outra' : 'outras'}` : ''}`
    : `${R.qtdEmAberto} ${R.qtdEmAberto === 1 ? 'item' : 'itens'}`;

  const { int, dec } = splitBRL(Math.abs(valorHero));
  // 19-06 (A3 parte 2): fatura e próximo compromisso logo abaixo do topo.
  // Mesma lista do sininho e de Compromissos (computeCompromissos).
  const itensCmp = (compromissos && compromissos.itens) || [];
  const proxFatura = passado ? null : itensCmp.find(i => i.kind === 'fatura');
  const proxConta  = passado ? null : itensCmp.find(i => i.kind !== 'fatura');
  const quandoTxt = (i) => {
    const dm = `${i.vencISO.slice(8, 10)}/${i.vencISO.slice(5, 7)}`;
    if (i.dias < 0) return `venceu ${dm}`;
    if (i.dias === 0) return 'vence hoje';
    if (i.dias === 1) return 'vence amanhã';
    return `vence ${dm}`;
  };
  // 19-06 (A3/D1): o topo diz "Previsão" em palavras; o ⓘ explica a conta.
  const dicaPrevisao = passado ? null : (
    <Dica titulo="Como o Fides prevê">
      É o dinheiro livre que você tem hoje nas contas (sem os cofres), mais o que ainda vai receber até o fim de {nomeMes} (inclusive a renda de <button type="button" className="stu-link" onClick={irRenda}>Minha renda</button>), menos o que ainda falta pagar no mês{sep ? <> e o que fica separado para as contas de 1 a {ddmm(sep.mes, sep.ateDia)}</> : null}. Como parte disso ainda não aconteceu, é uma previsão. Toque em "Ver a conta" para ver cada parte.
    </Dica>
  );
  const top5 = spendByCategory.slice(0, 5);
  const totalSpend = spendByCategory.reduce((s,d) => s + d.val, 0);

  // Metas: derivadas de goals reais (sem literais hardcoded)
  const metaGuardado = goals.reduce((s, g) => s + (g.atual || 0), 0);
  const metaAlvo     = goals.reduce((s, g) => s + (g.alvo  || 0), 0);
  const temMetas     = goals.length > 0 && metaAlvo > 0;

  // Série mensal real (últimos 7 meses até o mês selecionado) para os gráficos
  const mesAtualYM = C.ym(new Date());
  const MONTH_LABELS = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const flowData = (() => {
    const [selY, selM] = selectedMonth.split('-').map(Number);
    return Array.from({ length: 7 }, (_, i) => {
      let mm = selM - (6 - i), yy = selY;
      while (mm <= 0) { mm += 12; yy -= 1; }
      const ym = `${yy}-${String(mm).padStart(2, '0')}`;
      // F2-b: mês de competência (salário ligado conta no mês previsto) e,
      // do mês atual em diante, as ocorrências previstas (D8).
      const monthTxs = transactions.filter(t => C.mesCompetencia(t) === ym);
      let rec = monthTxs.filter(t => t.val > 0 && !t.isTransfer).reduce((s, t) => s + t.val, 0);
      let des = monthTxs.filter(t => t.val < 0 && !t.isTransfer).reduce((s, t) => s + Math.abs(t.val), 0);
      if (ym >= mesAtualYM) {
        (previsao?.previstos || []).forEach(p => {
          if (p.fora || p.mes !== ym) return;
          if (p.tipo === 'receita') rec += p.valor; else if (p.tipo === 'despesa') des += p.valor;
        });
      }
      return { m: MONTH_LABELS[mm - 1], ym, rec, des, previsto: ym >= mesAtualYM };
    });
  })();

  // Salários do mês — destacar quando há vários (caso do usuário)
  const salarios = monthTransactions.filter(t => t.cat === 'salario');
  const salarioInfo = salarios.length > 1
    ? <>Você recebe <strong className="stu-num">{salarios.length} salários</strong> em {lbl.long.split(' de ')[0]} — um em {salarios[salarios.length-1].d.split('/')[0]} e outro em {salarios[0].d.split('/')[0]}.</>
    : null;

  // Recent list (sorted: new first, then by date desc — mocks are already date-desc)
  const recent = monthTransactions.slice(0, 8);
  // F2-b: vazio olha também o mês de competência (mesma regra do resumoMes).
  const empty = !(R.lancamentos > 0) && monthTransactions.length === 0;
  // F2-b: mês futuro sem lançamentos mostra a projeção quando há algo previsto.
  // 19-05: flag única do resumoMes (inclui receita recorrente ainda não lançada).
  const temPrevistoNoMes = !!R.temPrevisto;
  const nomeCurto = lbl.long.split(' de ')[0];

  // ── Empty state: mês sem lançamentos ──────────────────────────
  if (empty && !temPrevistoNoMes && !passado && R.tempo === 'futuro') return (
    <div className="fds-page stu-page">
      {ppCard}
      <div className="fds-empty-state">
        <div className="fds-empty-state-icon">📋</div>
        <h2 className="fds-empty-state-title">Sem renda prevista para {nomeCurto}</h2>
        <p className="fds-empty-state-lede">
          Informe seu salário em Minha renda para ver a previsão de {nomeCurto}.
        </p>
        <button className="fds-empty-state-btn" onClick={irRenda}>
          Informar minha renda
        </button>
      </div>
    </div>
  );
  if (empty && !temPrevistoNoMes) return (
    <div className="fds-page stu-page">
      {ppCard}
      <div className="fds-empty-state">
        <div className="fds-empty-state-icon">📋</div>
        <h2 className="fds-empty-state-title">
          {lbl.long.split(' de ')[0]} ainda não tem lançamentos
        </h2>
        <p className="fds-empty-state-lede">
          Adicione sua primeira receita ou despesa para ver o resumo do mês.
        </p>
        <button className="fds-empty-state-btn" onClick={onAdd}>
          + Adicionar lançamento
        </button>
        {mostrarDicaRenda && !passado && <DicaRenda onIr={irRenda} onDispensar={dicaRenda.dispensar}/>}
      </div>
    </div>
  );

  return (
    <div className="fds-page stu-page">
      {ppCard}
      {/* ─── Editorial hero — via EditorialHero ─── */}
      {/* mês vazio só chega aqui quando há previsão (F2-b) */}
      <EditorialHero
        className="stu-hero-3"
        eyebrow={<><span className="fds-pulse-dot"/> {empty ? 'Previsão' : `${monthTransactions.length} lançamentos`} · {lbl.long}</>}
        headline={passado ? <>
          {NomeMes} fechou com resultado de{' '}
          <span className={`stu-hero-amt${saldoProjetado < 0 ? ' is-neg' : ''}`} style={{ color: corSinal(saldoProjetado) }}>
            <span className="cur">{saldoProjetado < 0 ? '−R$' : '+R$'}</span>
            <span className="int">{int}</span>
            <span className="dec">,{dec}</span>
          </span>.
        </> : faltaParaContas ? <>
          Previsão: faltam{' '}
          <span className="stu-hero-amt is-neg" style={{ color: 'var(--warn, #B45309)' }}>
            <span className="cur">R$</span>
            <span className="int">{int}</span>
            <span className="dec">,{dec}</span>
          </span>{' '}
          para as contas de 1 a {ddmm(sep.mes, sep.ateDia)}.{' '}{dicaPrevisao}
        </> : <>
          Previsão: você termina {nomeMes} com{' '}
          <span className={`stu-hero-amt${saldoProjetado < 0 ? ' is-neg' : ''}`} style={{ color: saldoProjetado < 0 ? 'var(--bad)' : 'var(--accent)' }}>
            <span className="cur">R$</span>
            <span className="int">{int}</span>
            <span className="dec">,{dec}</span>
          </span>{' '}
          {saldoProjetado >= 0 ? 'livres' : 'no vermelho'}.{' '}{dicaPrevisao}
        </>}
        lede={passado ? <>
          Chegaram <strong className="stu-num">{fmtBRL(R.receitas)}</strong> em receitas e saíram <strong className="stu-num">{fmtBRL(R.despesas)}</strong> em despesas.
          {salarioInfo && <> {salarioInfo}</>}
          {temPrev && (
            <span className="stu-eq">
              {C.maiuscula(nomePrev)} teve resultado de <strong className="stu-num">{sgn(Rprev.resultado)}</strong>.{' '}
              {Math.abs(deltaSaldo) >= 0.005 && <>{NomeMes} ficou <strong className="stu-num" style={{ color: corSinal(deltaSaldo) }}>{fmtBRL(Math.abs(deltaSaldo))} {deltaSaldo < 0 ? 'pior' : 'melhor'}</strong>.</>}
            </span>
          )}
        </> : <>
          {porDia && (
            <span className="stu-pordia">
              {porDia.caixa > 0
                ? <>Dá para gastar <strong className="stu-num">R$ {porDia.porDia.toLocaleString('pt-BR')} por dia</strong> até o salário de {ddmmISO(porDia.salarioISO)}.</>
                : <>As contas que vencem antes do salário de {ddmmISO(porDia.salarioISO)} passam do que você tem livre hoje em <strong className="stu-num" style={{ color: 'var(--bad)' }}>{fmtBRL(-porDia.caixa)}</strong>.</>}
              <Dica inline titulo="Por dia até o salário" open={dicaPorDia} controls="stu-pordia-dica" onToggle={() => setDicaPorDia(v => !v)}/>
              {DicaPainel && (
                <DicaPainel id="stu-pordia-dica" titulo="Por dia até o salário" open={dicaPorDia} onFechar={() => setDicaPorDia(false)}>
                  <span className="fds-dica-p"><b>Fazemos assim:</b></span>
                  <span className="fds-dica-passo"><b>1.</b><span>Pegamos o que você tem livre hoje nas contas: {fmtBRL(porDia.livreHoje)}. O dinheiro dos cofres fica de fora.</span></span>
                  <span className="fds-dica-passo"><b>2.</b><span>{porDia.nContas > 0
                    ? <>Tiramos {porDia.nContas === 1 ? 'a conta que vence' : 'o que vence'} antes do salário: {fmtBRL(porDia.contas)}. {porDia.nContas === 1 ? 'Pode ser conta, fatura ou cofre a repor.' : 'São contas, faturas e cofres a repor.'}</>
                    : 'Nada vence antes do salário.'}</span></span>
                  <span className="fds-dica-passo"><b>3.</b><span>Dividimos {porDia.nContas > 0 ? 'o que sobra ' : ''}{porDia.dias === 1 ? 'pelo 1 dia que falta' : `pelos ${porDia.dias} dias que faltam`}.</span></span>
                  <span className="fds-dica-p">O salário e outros dinheiros que ainda não caíram não entram.</span>
                  <span className="fds-dica-p">O dia do salário você muda em <button type="button" className="stu-link" onClick={irRenda}>Minha renda</button>.</span>
                </DicaPainel>
              )}
            </span>
          )}
          <button type="button" className="stu-verconta" aria-expanded={verConta} onClick={() => setVerConta(v => !v)}>
            {verConta ? 'Esconder a conta' : 'Ver a conta'}
            <span className="stu-verconta-seta" aria-hidden="true">{verConta ? '▴' : '▾'}</span>
          </button>
          {verConta && <span className="stu-conta">
          <span className="stu-eq">Chegam <strong className="stu-num">{fmtBRL(R.receitas)}</strong> em receitas{(R.receitasPrevistas > 0 || R.receitaVirtual > 0) ? ' (com as previstas)' : ''} e saem <strong className="stu-num">{fmtBRL(R.despesas)}</strong> em despesas{R.despesasPrevistas > 0 ? ' (com as previstas)' : ''}{R.emAberto > 0 ? <>, <strong className="stu-num">{fmtBRL(R.emAberto)}</strong> delas ainda em aberto</> : null}.</span>
          {salarioInfo && <span className="stu-eq">{salarioInfo}</span>}
          {!passado && R.composicao && (
            <span className="stu-eq">
              Saldo previsto = {fmtBRL(R.composicao.livreHoje)} livres hoje
              {R.composicao.aReceber > 0 && <> + {fmtBRL(R.composicao.aReceber)} a receber</>}
              {Cp.recebePrevisto > 0 && <> + {fmtBRL(Cp.recebePrevisto)} de renda prevista</>}
              {R.composicao.emAberto.map(x => (
                <React.Fragment key={x.mes}> − {fmtBRL(x.valor)} em aberto {x.mes === selectedMonth ? 'em' : 'de'} {C.nomeMesLongo(x.mes)}</React.Fragment>
              ))}
              {Cp.contasPrevistas > 0 && <> − {fmtBRL(Cp.contasPrevistas)} de contas fixas</>}
              {Cp.cofrePrevisto > 0 && <> − {fmtBRL(Cp.cofrePrevisto)} para repor cofres</>}
              {' '}= <strong className="stu-num" style={{ color: corSinal(saldoProjetado) }}>{saldoProjetado < 0 ? '−' : ''}{fmtBRL(Math.abs(saldoProjetado))}</strong>.
              <Dica titulo="Saldo previsto">
                É o dinheiro livre que você tem hoje nas contas (sem os cofres), mais o que ainda vai receber (inclusive a renda cadastrada em <button type="button" className="stu-link" onClick={irRenda}>Minha renda</button>), menos o que ainda falta pagar até o fim de {nomeMes}: contas em aberto, contas fixas de Compromissos e as faturas do cartão. Compra no cartão conta no mês da fatura.
              </Dica>
            </span>
          )}
          {sep && saldoProjetado >= 0 && (
            <span className="stu-eq">
              Separado para as contas de 1 a {ddmm(sep.mes, sep.ateDia)}: <strong className="stu-num">− {fmtBRL(sep.valor)}</strong>{' '}
              ({sep.n} {sep.n === 1 ? 'conta' : 'contas'}).{' '}
              {livre >= 0
                ? <>Sobram <strong className="stu-num" style={{ color: 'var(--ok)' }}>{fmtBRL(livre)}</strong> livres.</>
                : <>Faltam <strong className="stu-num" style={{ color: 'var(--bad)' }}>{fmtBRL(-livre)}</strong> para essas contas.</>}
              <Dica titulo="Separado">
                O salário que cai no fim de {nomeMes} paga as contas do começo de {C.nomeMesLongo(sep.mes)}. Por isso o Fides separa o que vence de 1 a {ddmm(sep.mes, sep.ateDia)} (contas lançadas, contas fixas e faturas do cartão) e mostra como livre só o resto. Você escolhe até que dia separar em <button type="button" className="stu-link" onClick={irRenda}>Minha renda</button>.
              </Dica>
            </span>
          )}
          {!passado && (
            <span className="stu-eq">
              Resultado de {nomeMes} (receitas − despesas):{' '}
              <strong className="stu-num" style={{ color: corSinal(R.resultado) }}>{sgn(R.resultado)}</strong>
              <Dica titulo={`Resultado de ${nomeMes}`}>
                O resultado olha só o mês: tudo o que entrou menos tudo o que saiu em {nomeMes}, pago ou em aberto. O saldo previsto olha o seu dinheiro: parte do que você tem hoje nas contas. Por isso os dois podem ser diferentes.{R.temPrevisto ? ' Inclui o previsto do mês ainda não lançado (Minha renda, receitas recorrentes e contas fixas). Em Transações ele aparece como "Com o previsto do mês".' : ''}
              </Dica>
            </span>
          )}
          {temPrev && (
            <span className="stu-eq">
              {C.maiuscula(nomePrev)} teve resultado de <strong className="stu-num">{sgn(Rprev.resultado)}</strong>.{' '}
              {Math.abs(deltaSaldo) >= 0.005 && <>{NomeMes} está <strong className="stu-num" style={{ color: corSinal(deltaSaldo) }}>{fmtBRL(Math.abs(deltaSaldo))} {deltaSaldo < 0 ? 'pior' : 'melhor'}</strong>.</>}
            </span>
          )}
          {!passado && (saldoReserva > 0 || saldoInvestido > 0) && (
            <span className="stu-eq">
              {saldoReserva > 0 && <>Reserva de <strong className="stu-num">{fmtBRL(saldoReserva)}</strong></>}
              {saldoReserva > 0 && saldoInvestido > 0 && ' e '}
              {saldoInvestido > 0 && <><strong className="stu-num">{fmtBRL(saldoInvestido)}</strong> investidos</>}
              {' '}{saldoReserva > 0 && saldoInvestido === 0 ? 'fica' : 'ficam'} fora dessa conta.
            </span>
          )}
          </span>}
        </>}
        notice={(() => {
          const sugs = passado ? [] : (previsao?.sugestoes || []).filter(x => x.month <= selectedMonth);
          const atras = passado ? [] : (previsao?.atrasadas || []);
          const ligar = async (x) => {
            setLigando(x.key);
            const r = await linkCommitmentPayment({ txId: x.tx._id, id: x.commitmentId, month: x.month });
            setLigando(null);
            if (r && r.ok) window.FidesUI.toast.success(`Pronto: "${x.tx.desc || 'lançamento'}" ficou ligado a ${x.titulo}.`);
            else window.FidesUI.toast.error('Não consegui ligar agora. Tente em Compromissos.', 6000);
          };
          const blocos = [];
          sugs.forEach(x => blocos.push(
            <div key={x.key} className="pln-revenue-hint">
              <p>
                🔗 "{x.tx.desc || 'Lançamento'}" de {fmtBRL(Math.abs(x.tx.val))} parece ser {x.tipo === 'receita' ? 'o' : 'a'} {x.titulo} de {C.nomeMesLongo(x.month)}. Enquanto não ligar, a previsão não conta os dois.{' '}
                <button className="stu-link" disabled={ligando === x.key} onClick={() => ligar(x)}>{ligando === x.key ? 'Ligando…' : 'Ligar'}</button>
              </p>
            </div>
          ));
          atras.forEach(x => blocos.push(
            <div key={x.key} className="pln-revenue-hint">
              <p>
                ⏳ {x.titulo} de {C.nomeMesLongo(x.mes)} ({fmtBRL(x.valor)}) ainda não caiu e saiu da previsão.{' '}
                <button className="stu-link" onClick={() => onNav?.('compromissos')}>Ver em Compromissos</button>
              </p>
            </div>
          ));
          if (mostrarDicaRenda && !passado) blocos.push(
            <DicaRenda key="renda" onIr={irRenda} onDispensar={dicaRenda.dispensar}/>
          );
          return blocos.length ? <>{blocos}</> : null;
        })()}
        metrics={[
          {
            label: 'Receitas',
            value: `+${fmtBRL(receitaTotal)}`,
            accent: true,
            sub: (!passado && (R.receitasPrevistas > 0 || R.receitaVirtual > 0))
              ? <div className="stu-metric-tag">com as previstas</div>
              : null,
          },
          {
            label: 'Despesas',
            value: `−${fmtBRL(R.despesas)}`,
            sub: R.despesas > 0
              ? <div className="stu-metric-tag">{Math.round(Math.min(1, despesas / R.despesas) * 100)}% já pagas</div>
              : null,
          },
          {
            label: 'Em aberto',
            value: `−${fmtBRL(pendentes)}`,
            warn: true,
            sub: <div className="stu-metric-tag"><Icon.Clock size={11}/> {emAbertoTxt}</div>,
          },
        ]}
      />

      {(proxFatura || proxConta) && (
        <div className="stu-prox">
          {proxFatura && (
            <button type="button" className="stu-prox-row" onClick={() => onNav?.('compromissos')}>
              <span className="stu-prox-ic" aria-hidden="true"><Icon.Card size={14}/></span>
              <span className="stu-prox-txt">
                <span className="stu-prox-t">{proxFatura.titulo}</span>
                <span className={`stu-prox-s${proxFatura.dias < 0 ? ' is-late' : ''}`}>{quandoTxt(proxFatura)}</span>
              </span>
              <span className="stu-prox-v">{fmtBRL(proxFatura.valor)}</span>
            </button>
          )}
          {proxConta && (
            <button type="button" className="stu-prox-row" onClick={() => onNav?.('compromissos')}>
              <span className="stu-prox-ic" aria-hidden="true"><Icon.Clock size={14}/></span>
              <span className="stu-prox-txt">
                <span className="stu-prox-t">{proxConta.dias < 0 ? 'Compromisso atrasado' : 'Próximo compromisso'}</span>
                <span className={`stu-prox-s${proxConta.dias < 0 ? ' is-late' : ''}`}>{proxConta.titulo} · {quandoTxt(proxConta)}</span>
              </span>
              <span className="stu-prox-v">{fmtBRL(proxConta.valor)}</span>
            </button>
          )}
        </div>
      )}

      {/* ─── Capítulo I · Fluxo do mês ─── */}
      <ChapterMark title="Fluxo do mês" caption={`Receitas e despesas · últimos 7 meses · ${anosDaSerie7(selectedMonth)}`}/>
      <div className="stu-card stu-flow">
        <div className="stu-flow-head">
          <div className="fds-legend">
            <span className="lg"><span className="dot" style={{ background: 'var(--accent)' }}/>Receitas <span className="lg-v">{fmtBRL(receitas)}</span></span>
            <span className="lg"><span className="dot" style={{ background: '#0F172A', opacity: 0.55 }}/>Despesas <span className="lg-v">{fmtBRL(R.despesas)}</span> <span className="fds-muted">(pagas + em aberto)</span></span>
          </div>
          <div className="fds-tabs">
            {[
              { id: 'fluxo',     label: 'Fluxo'          },
              { id: 'acumulado', label: 'Resultado acumulado (7 meses)' },
              { id: 'categoria', label: 'Por categoria'   },
            ].map(t => (
              <button
                key={t.id}
                className={flowMode === t.id ? 'on' : ''}
                onClick={() => setFlowMode(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
        {flowMode === 'fluxo' && (
          <AreaChart data={flowData} height={240} accent="var(--accent)" glow/>
        )}
        {flowMode === 'acumulado' && (
          <AccumulatedChart data={flowData} height={240} accent="var(--accent)"/>
        )}
        {flowMode === 'categoria' && (
          <CategoryChart data={spendByCategory} height={240}/>
        )}
      </div>

      {/* ─── Capítulo II · Para onde foi ─── */}
      <ChapterMark title="Para onde foi"
                   caption={totalSpend > 0 ? `${fmtBRL(totalSpend)} distribuídos em ${nomeMes}` : `Nenhum gasto em ${nomeMes}`}
                   action={<button className="stu-link" onClick={openCategoryModal}><Icon.Settings size={12}/> Categorias</button>}/>
      <div className="stu-2col">
        <div className="stu-card stu-cats">
          <div className="stu-cats-body">
            <div className="fds-donut-wrap" ref={donutWrapRef}>
              <Donut data={spendByCategory} size={184} thickness={24} glow onActiveSlice={setActiveSlice}/>
              <div className="fds-donut-center">
                {activeSlice ? <>
                  <div className="fds-donut-label">{activeSlice.label}</div>
                  <div className="fds-donut-value">{fmtBRL(activeSlice.val, { compact: true })}</div>
                  <div className="fds-donut-label">{Math.round((activeSlice.val / totalSpend) * 100)}%</div>
                </> : <>
                  <div className="fds-donut-label">Total</div>
                  <div className="fds-donut-value">{fmtBRL(totalSpend, { compact: true })}</div>
                </>}
              </div>
            </div>
            <div className="fds-cats-list">
              {top5.map((c) => (
                <div className="fds-cat-row" key={c.key}>
                  <CategoryAvatar cat={c.key} size={22}/>
                  <span className="fds-cat-lbl">{c.label}</span>
                  <span className="fds-cat-pct">{((c.val/totalSpend)*100).toFixed(0)}%</span>
                  <span className="fds-cat-val">{fmtBRL(c.val)}</span>
                </div>
              ))}
              {spendByCategory.length > 5 && (
                <button className="stu-link">+ {spendByCategory.length - 5} categorias <Icon.Right size={12}/></button>
              )}
            </div>
          </div>
        </div>

        <div className="stu-card stu-budget">
          <div className="stu-budget-bar">
            <BudgetBar segments={budgetGroups.map(g => ({ target: g.target, spent: g.spent, limit: g.limit, tint: g.id === 'essencial' ? 'var(--ok)' : g.id === 'estilo' ? 'var(--info)' : 'var(--bad)' }))}/>
          </div>
          <div className="stu-budget-list">
            {!(baseRenda > 0) && (
              <div className="stu-budget-meta"><span className="fds-muted">Sem receitas em {nomeMes}: não dá para calcular % da renda.</span></div>
            )}
            {budgetGroups.map(g => {
              const hasLimit = g.limit != null;
              const tint = g.id === 'essencial' ? 'var(--ok)' : g.id === 'estilo' ? 'var(--info)' : 'var(--bad)';
              // Número principal na mesma unidade da meta: % da renda (P0-5).
              // F2-c (D14): renda base (Minha renda, sem extras) quando houver.
              const daRenda = baseRenda > 0 ? g.spent / baseRenda : null;
              const acima = daRenda != null && daRenda > g.target;
              return (
                <div className="stu-budget-row" key={g.id}>
                  <div className="stu-budget-row-h">
                    <span className="fds-cat-dot" style={{ background: tint }}/>
                    <span className="stu-budget-lbl">{g.label}</span>
                    {g.id === 'essencial' && (
                      <Dica titulo="Metas por grupo">
                        A regra 50/30/20 sugere gastar até 50% da renda com o essencial, 30% com estilo de vida e 20% com dívidas e investimentos. Você pode mudar essas metas no Planejamento.{rendaBase != null ? <> Aqui a renda é a sua renda fixa de {nomeMes} ({fmtBRL(rendaBase)}: salários e rendas fixas de <button type="button" className="stu-link" onClick={irRenda}>Minha renda</button>, sem os extras).</> : null}
                      </Dica>
                    )}
                    <span className={`fds-budget-pct ${daRenda == null ? '' : acima ? 'over' : 'ok'}`}>
                      {daRenda != null ? <>{Math.round(daRenda * 100)}% da renda {acima ? '▲' : ''}</> : '—'}
                    </span>
                    <span className="stu-budget-target">(meta {Math.round(g.target * 100)}%)</span>
                  </div>
                  <ProgressBar value={daRenda != null ? Math.min(daRenda, 1) : 0} tint={tint} glow/>
                  <div className="stu-budget-meta">
                    <span><strong>{fmtBRL(g.spent)}</strong></span>
                    <span className="fds-muted">
                      {hasLimit
                        ? <>{fmtBRL(g.spentLimited)} de {fmtBRL(g.limit)} nas categorias com limite ({Math.round((g.spentLimited / g.limit) * 100)}%){g.spentUnlimited > 0.005 ? <> · {fmtBRL(g.spentUnlimited)} sem limite</> : null}</>
                        : 'sem limite definido'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ─── Capítulo III · Recente ─── */}
      <ChapterMark title="Movimento recente"
                   caption={`Últimas ${recent.length} de ${monthTransactions.length} transações de ${lbl.long.split(' de ')[0]}`}
                   action={<button className="stu-link" onClick={() => onNav?.('transacoes')}>Ver todas <Icon.Right size={12}/></button>}/>
      <div className="stu-card stu-recent">
        <div className="stu-recent-list">
          {recent.map((t, i) => {
            const c = categories[t.cat] || { label: t.cat, tint: '#888', emoji: '🏷️' };
            const a = accounts.find(x => x.id === t.acct) || cards.find(x => x.id === t.acct);
            const neg = t.val < 0;
            return (
              <div className={`stu-tx${t._new ? ' stu-tx-new' : ''}`} key={t._id || i}>
                <div className="stu-tx-date">{t.d.split('/')[0]}</div>
                <CategoryAvatar cat={t.cat} size={36}/>
                <div className="stu-tx-meta">
                  <div className="stu-tx-desc">
                    {t.desc}
                    {t.recur && <span className="fds-mini-tag soft"><Icon.Refresh size={10}/> {t.recur}</span>}
                    {t.sub && <span className="fds-mini-tag soft">{t.sub}</span>}
                  </div>
                  <div className="stu-tx-sub">
                    <span className="fds-cat-pill">
                      <span className="fds-cat-dot" style={{ background: c.tint }}/>
                      {c.label}
                    </span>
                    <span className="fds-acct-pill">
                      <span className="fds-acct-mark-sm" style={{ background: a?.color }}/>
                      {a?.name || '—'}
                    </span>
                    {t.status === 'pendente'
                      ? <span className="fds-status pendente"><Icon.Clock size={11}/>Pendente</span>
                      : <span className="fds-status pago"><Icon.Check size={11}/>Pago</span>}
                  </div>
                </div>
                <div className={`stu-tx-amt ${neg ? 'neg' : 'pos'}`}>
                  {neg ? '−' : '+'}R$&nbsp;{Math.abs(t.val).toLocaleString('pt-BR', {minimumFractionDigits:2})}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ─── Capítulo IV · Contas & cartões ─── */}
      <ChapterMark title="Contas & cartões"
                   caption={`${accounts.length} ${accounts.length === 1 ? 'conta conectada' : 'contas conectadas'} · ${cards.length} ${cards.length === 1 ? 'cartão aberto' : 'cartões abertos'}`}
                   action={<button className="stu-link" onClick={() => onNav?.('contas')}>Ver tudo <Icon.Right size={12}/></button>}/>
      {accounts.length === 0 && cards.length === 0 ? (
        <div className="fds-empty-state">
          <div className="fds-empty-state-icon">🏦</div>
          <h2 className="fds-empty-state-title">Nenhuma conta ou cartão ainda</h2>
          <p className="fds-empty-state-lede">
            Adicione sua primeira conta para acompanhar saldos e faturas por aqui.
          </p>
          <button className="fds-empty-state-btn" onClick={() => onNav?.('contas')}>
            + Adicionar primeira conta
          </button>
        </div>
      ) : (
      <div className="stu-accounts-strip">
        {accounts.map(a => (
          <div className="stu-acct" key={a.id}>
            <div className="stu-acct-h">
              {acharBanco(a.bank, a.name)
                ? <BankLogo bank={a.bank} name={a.name} size={28}/>
                : <div className="stu-acct-mark" style={{ background: a.color }}>
                    <Icon.Bank size={14}/>
                  </div>}
              <div className="stu-acct-meta">
                <div className="stu-acct-name">{a.name}</div>
                {a.tag ? <div className="stu-acct-tag">•• {a.tag}</div> : null}
              </div>
            </div>
            <div className="stu-acct-bal">{fmtBRL(a.balance)}</div>
            <Sparkline values={[a.balance, a.balance]} width={180} height={32} accent="var(--accent)" glow fill={false}/>
          </div>
        ))}
        {cards.map(c => {
          const pct = c.limit ? c.used / c.limit : 0;
          // Phase 19-02: o card mostra a FATURA do mês; o comprometido vai na barra.
          const fat = (faturasDoCartaoCompleto ? faturasDoCartaoCompleto(c.id) : []).find(f => f.mesFatura === selectedMonth);
          const fatValor = fat ? (fat.recibo ? Number(fat.recibo.paid_value) : fat.total) : 0;
          return (
            <div className="stu-acct stu-cc" key={c.id}>
              <div className="stu-acct-h">
                {acharBanco(c.bank, c.name)
                  ? <BankLogo bank={c.bank} name={c.name} size={28}/>
                  : <div className="stu-acct-mark" style={{ background: 'var(--ink)' }}>
                      <Icon.Card size={14}/>
                    </div>}
                <div className="stu-acct-meta">
                  <div className="stu-acct-name">{c.name}</div>
                  {c.tag ? <div className="stu-acct-tag">{c.tag}</div> : null}
                </div>
              </div>
              <div className="fds-muted" style={{ fontSize: 12 }}>Fatura de {nomeMes}{fat?.paga ? ' · paga' : ''}</div>
              <div className="stu-acct-bal">{fmtBRL(fatValor)}</div>
              <ProgressBar value={pct} tint="var(--accent)" glow/>
              <div className="stu-cc-meta">
                <span>Comprometido {fmtBRL(c.used)} de {fmtBRL(c.limit)}</span>
                <span>vence {fat ? fat.dtVencimento.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : c.due}</span>
              </div>
            </div>
          );
        })}
      </div>
      )}
    </div>
  );
}

// ─── Chapter mark — editorial section header ──────────────────
function ChapterMark({ roman, title, caption, action }) {
  return (
    <div className="stu-chapter">
      <div className="stu-chapter-l">
        {roman && <span className="stu-chapter-roman">{roman}</span>}
        <div className="stu-chapter-text">
          <h3 className="stu-chapter-title">{title}</h3>
          {caption && <span className="stu-chapter-caption">{caption}</span>}
        </div>
      </div>
      {action && <div className="stu-chapter-r">{action}</div>}
    </div>
  );
}

Object.assign(window, { FidesStudio, DashboardStudio, TransacoesStudio, StudioStub, StudioMark, StudioLogo, ChapterMark, EditorialHero });
