// fides-contas.jsx — Studio "Contas & cartões" page

// Logos bancárias: BankLogo / BancoPicker / acharBanco vêm de fides-bancos.jsx (B1).

// ─── Ícones locais (não estão no Icon global) ─────────────────
const __ctnIco = (paths) => ({ size = 16, style, className }) =>
  React.createElement('svg', {
    width: size, height: size, viewBox: '0 0 24 24',
    fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
    style, className,
  }, paths);

const CtnIcon = {
  Edit:  __ctnIco(React.createElement(React.Fragment, null,
    React.createElement('path', { d: 'M11 4H5a2 2 0 00-2 2v12a2 2 0 002 2h12a2 2 0 002-2v-6' }),
    React.createElement('path', { d: 'M17.5 2.5a2.12 2.12 0 013 3L12 14l-4 1 1-4 7.5-8.5z' }),
  )),
  Trash: __ctnIco(React.createElement(React.Fragment, null,
    React.createElement('polyline', { points: '3 6 5 6 21 6' }),
    React.createElement('path', { d: 'M19 6l-1 14H6L5 6M10 11v6M14 11v6M9 6V4h6v2' }),
  )),
};

// ─── DotsMenu — dropdown contextual reutilizável ──────────────
// Props:
//   items: Array<{ id, label, icon, danger?, onClick }>
//   align: 'left' | 'right' (default 'right')
function DotsMenu({ items, align = 'right' }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);

  React.useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, [open]);

  return (
    <div className="ctn-dots-wrap" ref={ref}>
      <button
        className="fds-icon-btn"
        aria-label="Opções"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(v => !v)}
        style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
      >
        <Icon.Dots size={16}/>
      </button>

      {open && (
        <div
          className={`ctn-dots-dd ${align === 'left' ? 'ctn-dots-dd--left' : ''}`}
          role="menu"
          onClick={e => e.stopPropagation()}
        >
          {items.map(item => {
            const Ic = item.icon ? (CtnIcon[item.icon] || Icon[item.icon] || null) : null;
            return (
              <button
                key={item.id}
                role="menuitem"
                className={`ctn-dots-item${item.danger ? ' danger' : ''}`}
                onPointerUp={() => { item.onClick?.(); setOpen(false); }}
                style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
              >
                {Ic && <Ic size={14}/>}
                {item.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── ConfirmDeleteModal ────────────────────────────────────────
function ConfirmDeleteModal({ open, title, desc, onConfirm, onCancel }) {
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onCancel);
  if (!rendered) return null;
  const handleConfirm = () => { onConfirm(); requestClose(); };
  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} style={{ maxWidth: 400 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div className="fds-modal-title" style={{ color: 'var(--bad)' }}>
            <CtnIcon.Trash size={16} style={{ marginRight: 8, verticalAlign: 'middle' }}/>
            {title}
          </div>
          <button className="fds-icon-btn" onClick={requestClose}><Icon.X size={16}/></button>
        </div>
        <div className="fds-modal-body">
          <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.6, margin: 0 }}>{desc}</p>
        </div>
        <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="fds-btn-ghost" onClick={requestClose}>Cancelar</button>
          <button
            className="fds-btn-primary"
            style={{ background: 'var(--bad)' }}
            onClick={handleConfirm}
          >
            <CtnIcon.Trash size={13}/> Excluir
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Pagar fatura pelo valor pago (fatura real do banco) ─────
// Um campo só: "Valor que vou pagar". A conta é debitada uma vez por esse
// valor; todas as compras lançadas da fatura ficam pagas e a diferença
// (pago − lançado) vira "Restante do cartão" no cartão (RPC pay_card_invoice_real).
// Todos os hooks no topo, sem retorno antecipado antes deles (Rules of Hooks).
function parseValorBR(str) {
  let t = String(str == null ? '' : str).replace(/[R$\s]/g, '');
  if (!t) return NaN;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');  // "2.900" = dois mil e novecentos
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN;
  return Math.round(Number(t) * 100) / 100;
}
function hojeLocalISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
const PFR_ERROS = {
  FATURA_JA_PAGA: 'Esta fatura já foi paga. Para pagar de novo, desfaça o pagamento.',
  FATURA_PARCIAL: 'Parte desta fatura foi paga pelo jeito antigo. Desfaça esse pagamento antes.',
  VALOR_PAGO:     'Valor inválido. Use até 2 casas decimais.',
  VALOR_ALTO:     'Valor alto demais para este cartão. Confira a vírgula.',
  DATA:           'Data inválida. Use uma data dos últimos 120 dias.',
  CONTA:          'Conta inválida.',
  CARTAO:         'Cartão inválido.',
};

function PagarFaturaRealModal({ modal, accounts = [], onClose }) {
  const { payCartaoFaturaReal, undoCartaoFatura, incluirComprasTardias } = useFides();
  const refConfirm = window.FidesUI.useConfirm();
  const ConfirmHost = refConfirm.ConfirmHost;
  const toast = window.FidesUI.toast;

  const [idxFatura, setIdxFatura] = React.useState(() => {
    const i = modal.faturas.findIndex(f => !f.recibo && (f.status === 'vencida' || f.status === 'fechada'));
    return i !== -1 ? i : 0;
  });
  const activeFatura = modal.faturas[Math.min(idxFatura, modal.faturas.length - 1)];
  const mesFatura = activeFatura ? activeFatura.mesFatura : '';
  // Mesmo cálculo do servidor: estorno (valor positivo) abate.
  const lancado = activeFatura
    ? Math.round((activeFatura.txs || []).reduce((acc, t) => acc - Number(t.val || 0), 0) * 100) / 100
    : 0;
  const recibo = activeFatura ? activeFatura.recibo : null;

  const [valorStr, setValorStr] = React.useState('');
  const [dataPag, setDataPag] = React.useState(hojeLocalISO());
  const [selectedAccount, setSelectedAccount] = React.useState(accounts[0]?.id || '');
  const [verCompras, setVerCompras] = React.useState(false);
  const [enviando, setEnviando] = React.useState(false);

  // Troca de fatura (setas) limpa o valor. Depende só do mês, não dos dados,
  // para um refresh não apagar o que o usuário digitou.
  // 24-FIX1812b: com "valor no app do banco", o campo já vem com ele (editável).
  const valorBancoAtivo = activeFatura && activeFatura.valorBanco != null && activeFatura.valorBanco > 0 ? activeFatura.valorBanco : null;
  React.useEffect(() => {
    setValorStr(valorBancoAtivo != null ? valorBancoAtivo.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
    setVerCompras(false);
  }, [mesFatura]);

  if (!activeFatura) return null;

  const valor = parseValorBR(valorStr);
  const valorOk = Number.isFinite(valor) && valor > 0;
  const restante = valorOk ? Math.max(0, Math.round((valor - lancado) * 100) / 100) : 0;
  const excesso  = valorOk ? Math.max(0, Math.round((lancado - valor) * 100) / 100) : 0;
  const selectedAcct = accounts.find(a => a.id === selectedAccount);
  const semContas = accounts.length === 0;
  const saldoInsuficiente = valorOk && selectedAcct && selectedAcct.balance < valor;
  const nomeMes = new Date(mesFatura + '-01T00:00:00').toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' });
  const nomeMesCap = nomeMes.replace(/^\w/, c => c.toUpperCase());

  const pagar = async () => {
    if (enviando || !valorOk || !selectedAccount) return;
    setEnviando(true);
    const r = await payCartaoFaturaReal({ cartaoId: modal.cardId, accountId: selectedAccount, mesFatura, valor, date: dataPag });
    setEnviando(false);
    if (r.ok) {
      const rest = r.data && Number(r.data.restante) > 0 ? ` (${fmtBRL(Number(r.data.restante))} de restante do cartão)` : '';
      toast.success(`Fatura de ${nomeMes} paga: ${fmtBRL(valor)}${rest}`);
      onClose();
    } else {
      toast.error(PFR_ERROS[r.code] || 'Não deu para pagar. Nada foi debitado.');
    }
  };

  const incluir = async () => {
    if (enviando) return;
    setEnviando(true);
    const r = await incluirComprasTardias(modal.cardId, mesFatura);
    setEnviando(false);
    if (r.ok) { toast.success('Compras incluídas na fatura paga.'); onClose(); }
    else toast.error('Não deu para incluir as compras.');
  };

  const desfazer = async () => {
    if (enviando || !recibo) return;
    const ok = await refConfirm.confirm({
      title: 'Desfazer pagamento?',
      message: `Devolve ${fmtBRL(Number(recibo.paid_value))} à conta, apaga o restante do cartão e reabre a fatura de ${nomeMes}.`,
      confirmLabel: 'Desfazer',
      destructive: true,
    });
    if (!ok) return;
    setEnviando(true);
    const r = await undoCartaoFatura(modal.cardId, mesFatura);
    setEnviando(false);
    if (r.ok) { toast.success('Pagamento desfeito.'); onClose(); }
    else toast.error('Não deu para desfazer o pagamento.');
  };

  const txs = activeFatura.txs || [];
  const faltouRecibo = recibo && activeFatura.valorBancoSalvo > 0
    ? Math.round((activeFatura.valorBancoSalvo - Number(recibo.paid_value)) * 100) / 100 : 0;

  return (
    <div className="fds-modal-backdrop" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 200 }}>
      <div className="fds-modal" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {modal.cardName}
              <span className={`pfm-status-chip status-${recibo ? 'paga' : activeFatura.status}`}>{recibo ? 'paga' : activeFatura.status}</span>
            </div>
            <div className="fds-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <button className="fds-icon-btn pfm-nav-btn" onClick={() => setIdxFatura(i => Math.max(0, i - 1))} disabled={idxFatura === 0} style={{ minHeight: 44, touchAction: 'manipulation' }}>
                <Icon.Left size={20} />
              </button>
              <span style={{ fontSize: '1.25rem' }}>{nomeMesCap} · vence {activeFatura.dtVencimento.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span>
              <button className="fds-icon-btn pfm-nav-btn" onClick={() => setIdxFatura(i => Math.min(modal.faturas.length - 1, i + 1))} disabled={idxFatura >= modal.faturas.length - 1} style={{ minHeight: 44, touchAction: 'manipulation' }}>
                <Icon.Right size={20} />
              </button>
            </div>
          </div>
          <button className="fds-icon-btn" onClick={onClose} style={{ touchAction: 'manipulation', alignSelf: 'flex-start' }}>
            <Icon.X size={16}/>
          </button>
        </div>

        <div className="fds-modal-body" style={{ padding: '0 0 4px' }}>
          {recibo ? (
            <div style={{ padding: '12px 16px', display: 'grid', gap: 8 }}>
              <div>Fatura já paga: <strong>{fmtBRL(Number(recibo.paid_value))}</strong> em {new Date(recibo.paid_on + 'T00:00:00').toLocaleDateString('pt-BR')}.</div>
              {faltouRecibo > 0 && (
                <>
                  <div className="pfm-falta-grid">
                    <span>Valor no app do banco</span><strong>{fmtBRL(activeFatura.valorBancoSalvo)}</strong>
                    <span>Você pagou</span><strong>{fmtBRL(Number(recibo.paid_value))}</strong>
                    <span>Ficou faltando</span><strong className="is-warn">{fmtBRL(faltouRecibo)}</strong>
                  </div>
                  <div className="ctn-falta">
                    Pagamento abaixo do valor da fatura. O banco costuma levar o que faltou para a próxima fatura, com juros e IOF. Quando ela fechar, salve o valor do banco e pague por ele: o que passar das compras lançadas entra como "Restante do cartão".
                  </div>
                </>
              )}
              {txs.length > 0 && (
                <div style={{ fontSize: 13 }}>
                  {txs.length === 1 ? '1 compra foi lançada' : `${txs.length} compras foram lançadas`} depois do pagamento ({fmtBRL(lancado)}). Incluir na fatura paga tira esse valor do restante do cartão.
                </div>
              )}
            </div>
          ) : (
            <>
              {activeFatura.status === 'aberta' && (
                <div className="pfm-banner-aberta">Ainda não fechou: o valor do banco pode mudar.</div>
              )}
              <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
                <label className="fds-field">
                  <span>Valor que vou pagar</span>
                  <input type="text" inputMode="decimal" className="fds-input" placeholder="Ex: 2.900,00"
                         value={valorStr} onChange={e => setValorStr(e.target.value)} autoFocus
                         style={{ touchAction: 'manipulation', minHeight: 44, fontSize: 16, width: '100%', boxSizing: 'border-box' }} />
                </label>
                <div style={{ fontSize: 13, marginTop: 8, display: 'grid', gap: 4 }}>
                  <div>Lançado no app: <strong>{fmtBRL(lancado)}</strong>{txs.length > 0 && <> · <button className="fds-btn-ghost" style={{ padding: '0 4px', minHeight: 28 }} onClick={() => setVerCompras(v => !v)}>{verCompras ? 'esconder' : `ver ${txs.length} compra${txs.length > 1 ? 's' : ''}`}</button></>}</div>
                  {valorOk && restante > 0 && <div>Restante do cartão: <strong>{fmtBRL(restante)}</strong> (lançado no cartão, fora dos essenciais)</div>}
                  {valorOk && excesso > 0 && <div style={{ color: '#B45309' }}>O app tem {fmtBRL(excesso)} a mais que o valor pago. As compras ficam pagas mesmo assim.</div>}
                </div>
              </div>
              {verCompras && (
                <div className="pfm-list">
                  {txs.map(t => (
                    <div key={t._id} className="pfm-item" style={{ cursor: 'default' }}>
                      <CategoryAvatar cat={t.cat} size={28}/>
                      <span className="pfm-item-desc">{t.desc}</span>
                      <span className="pfm-item-d">{t.d}</span>
                      <span className="pfm-item-val">−R$ {Math.abs(t.val).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</span>
                    </div>
                  ))}
                </div>
              )}
              <div style={{ padding: '12px 16px 4px', display: 'grid', gap: 12 }}>
                {semContas ? (
                  <div style={{ color: 'var(--bad)', fontSize: 13 }}>Você não tem contas cadastradas. Adicione uma conta primeiro.</div>
                ) : (
                  <label className="fds-field">
                    <span>Pagar com</span>
                    <select className="fds-input" value={selectedAccount} onChange={e => setSelectedAccount(e.target.value)}
                            style={{ touchAction: 'manipulation', minHeight: 44, fontSize: 16 }}>
                      {accounts.map(a => <option key={a.id} value={a.id}>{a.name} · saldo {fmtBRL(a.balance)}</option>)}
                    </select>
                  </label>
                )}
                <label className="fds-field">
                  <span>Data do pagamento</span>
                  <input type="date" className="fds-input" value={dataPag} onChange={e => setDataPag(e.target.value)}
                         style={{ touchAction: 'manipulation', minHeight: 44, fontSize: 16, width: '100%', boxSizing: 'border-box' }} />
                </label>
                {saldoInsuficiente && (
                  <div style={{ color: 'var(--bad)', fontSize: 13 }}>Saldo insuficiente: faltam {fmtBRL(valor - (selectedAcct?.balance || 0))}.</div>
                )}
              </div>
            </>
          )}
        </div>

        <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          {recibo ? (
            <>
              <button className="fds-btn-ghost" onClick={desfazer} disabled={enviando} style={{ minHeight: 44, color: 'var(--bad)' }}>Desfazer pagamento</button>
              {txs.length > 0
                ? <button className="fds-btn-primary" onClick={incluir} disabled={enviando} style={{ minHeight: 44 }}><Icon.Check size={13}/> Incluir na fatura paga</button>
                : <button className="fds-btn-ghost" onClick={onClose} style={{ minHeight: 44 }}>Fechar</button>}
            </>
          ) : (
            <>
              <div className="pfm-total">
                <span className="pfm-total-lbl">Sai da conta (uma vez)</span>
                <span className="pfm-total-val">{valorOk ? fmtBRL(valor) : '—'}</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="fds-btn-ghost" onClick={onClose} style={{ minHeight: 44 }}>Cancelar</button>
                <button className="fds-btn-primary" onClick={pagar}
                        disabled={!valorOk || semContas || !selectedAccount || enviando}
                        style={{ touchAction: 'manipulation', minHeight: 44 }}>
                  <Icon.Check size={13}/> {enviando ? 'Pagando…' : 'Pagar'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      <ConfirmHost/>
    </div>
  );
}

function PagarFaturaModal({ modal, accounts = [], onClose, onConfirm }) {
  const { categories } = useFides();
  const [idxFatura, setIdxFatura] = React.useState(() => {
    const defaultIdx = modal.faturas.findIndex(f => f.status === 'vencida' || f.status === 'fechada');
    return defaultIdx !== -1 ? defaultIdx : 0;
  });

  const activeFatura = modal.faturas[idxFatura];
  const txs = activeFatura.txs;

  const [selected, setSelected] = React.useState(() => new Set(txs.map(t => t._id)));
  const [selectedAccount, setSelectedAccount] = React.useState(accounts[0]?.id || '');

  React.useEffect(() => {
    setSelected(new Set(txs.map(t => t._id)));
  }, [idxFatura, txs, activeFatura.mesFatura]);

  const toggle = (id) => setSelected(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const toggleAll = () => {
    if (selected.size === txs.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(txs.map(t => t._id)));
    }
  };

  const totalSelecionado = txs
    .filter(t => selected.has(t._id))
    .reduce((sum, t) => sum + Math.abs(t.val), 0);

  const allSelected = selected.size === txs.length;
  const noneSelected = selected.size === 0;

  const selectedAcct      = accounts.find(a => a.id === selectedAccount);
  const semContas         = accounts.length === 0;
  const saldoInsuficiente = selectedAcct && selectedAcct.balance < totalSelecionado;

  return (
    <div className="fds-modal-backdrop" onClick={onClose}
         style={{ position: 'fixed', inset: 0, zIndex: 200 }}>
      <div className="fds-modal" style={{ maxWidth: 480 }}
           onClick={e => e.stopPropagation()}>

        <div className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {modal.cardName}
              <span className={`pfm-status-chip status-${activeFatura.status}`}>{activeFatura.status}</span>
            </div>
            <div className="fds-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
              <button className="fds-icon-btn pfm-nav-btn" onClick={() => setIdxFatura(idx => Math.max(0, idx - 1))} disabled={idxFatura === 0} style={{ minHeight: 44, touchAction: 'manipulation' }}>
                <Icon.Left size={20} />
              </button>
              <span style={{ fontSize: '1.25rem' }}>{new Date(activeFatura.mesFatura + '-01T00:00:00').toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' }).replace(/^\w/, c => c.toUpperCase())} · vence {activeFatura.dtVencimento.toLocaleDateString('pt-BR', {day:'2-digit', month:'2-digit'})}</span>
              <button className="fds-icon-btn pfm-nav-btn" onClick={() => setIdxFatura(idx => Math.min(modal.faturas.length - 1, idx + 1))} disabled={idxFatura === modal.faturas.length - 1} style={{ minHeight: 44, touchAction: 'manipulation' }}>
                <Icon.Right size={20} />
              </button>
            </div>
          </div>
          <button className="fds-icon-btn" onClick={onClose}
                  style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', alignSelf: 'flex-start' }}>
            <Icon.X size={16}/>
          </button>
        </div>

        <div className="fds-modal-body" style={{ padding: '0 0 4px' }}>

          {activeFatura.status === 'aberta' && (
            <div className="pfm-banner-aberta">
              Ainda não fechou — ainda pode receber lançamentos.
            </div>
          )}

          {/* Linha selecionar todos */}
          <div className="pfm-select-all">
            <button className="pfm-check-btn" onClick={toggleAll}
                    style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', minHeight: 44 }}>
              <span className={`pfm-checkbox ${allSelected ? 'checked' : ''}`}>
                {allSelected && <Icon.Check size={11}/>}
              </span>
              <span className="pfm-select-all-lbl">
                {allSelected ? 'Desmarcar todos' : 'Selecionar todos'}
              </span>
            </button>
            <span className="pfm-count">{selected.size} de {txs.length}</span>
          </div>

          {/* Lista de transações */}
          <div className="pfm-list">
            {txs.map(t => {
              const cat = categories[t.cat] || { label: t.cat, emoji: '🏷️', tint: '#888' };
              const isSelected = selected.has(t._id);
              return (
                <button key={t._id}
                        className={`pfm-item ${isSelected ? 'selected' : ''}`}
                        onClick={() => toggle(t._id)}
                        onPointerUp={() => {}}
                        style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', minHeight: 44 }}>
                  <span className={`pfm-checkbox ${isSelected ? 'checked' : ''}`}>
                    {isSelected && <Icon.Check size={11}/>}
                  </span>
                  <CategoryAvatar cat={t.cat} size={28}/>
                  <span className="pfm-item-desc">{t.desc}</span>
                  <span className="pfm-item-d">{t.d}</span>
                  <span className="pfm-item-val">
                    −R$ {Math.abs(t.val).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Débitar da conta */}
          <div style={{ padding: '12px 16px 4px' }}>
            {semContas ? (
              <div style={{ color: 'var(--bad)', fontSize: 13 }}>
                Você não tem contas cadastradas. Adicione uma conta primeiro.
              </div>
            ) : (
              <>
                <label className="fds-field">
                  <span>Débitar da conta</span>
                  <select className="fds-input" value={selectedAccount}
                          onChange={e => setSelectedAccount(e.target.value)}
                          style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', minHeight: 44, fontSize: 16 }}>
                    {accounts.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name} · saldo {fmtBRL(a.balance)}
                      </option>
                    ))}
                  </select>
                </label>
                {saldoInsuficiente && (
                  <div style={{ color: 'var(--bad)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 }}>
                    <Icon.X size={13}/>
                    Saldo insuficiente — faltam {fmtBRL(totalSelecionado - (selectedAcct?.balance || 0))}.
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div className="pfm-total">
            <span className="pfm-total-lbl">Total selecionado</span>
            <span className="pfm-total-val">{fmtBRL(totalSelecionado)}</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="fds-btn-ghost" onClick={onClose}
                    style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', minHeight: 44 }}>
              Cancelar
            </button>
            <button className="fds-btn-primary"
                    disabled={noneSelected || semContas || saldoInsuficiente || !selectedAccount}
                    onClick={() => onConfirm({ txIds: [...selected], accountId: selectedAccount })}
                    style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent', minHeight: 44 }}>
              <Icon.Check size={13}/>
              Confirmar pagamento
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── ColorPicker ──────────────────────────────────────────────
const CTN_TINTS = (typeof CATEGORY_TINTS !== 'undefined' ? CATEGORY_TINTS : null) ||
  ['#F59E0B','#EF4444','#DC2626','#7C3AED','#0EA5E9','#16A34A','#F97316',
   '#0891B2','#CA8A04','#EC4899','#A855F7','#22C55E','#8B5CF6','#06B6D4',
   '#F43F5E','#B91C1C','#0F766E','#10B981','#84CC16','#3B82F6','#6366F1'];

// Finalidade da conta + "dentro de" (cofre dentro da carteira).
// Sem hooks: só leitura de props. A finalidade é o que decide se o saldo
// conta como dinheiro livre; o tipo (corrente/digital/poupança) é só rótulo.
function ContaFinalidadeFields({ accounts, conta }) {
  const selfId = conta ? conta.id : null;
  const temFilhos = !!selfId && (accounts || []).some(a => a.parentId === selfId);
  const pais = (accounts || []).filter(a => a.id !== selfId && !a.parentId);
  return (
    <div className="fds-modal-row two" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
      <label className="fds-field">
        <span>Finalidade</span>
        <select className="fds-input" name="purpose" defaultValue={(conta && conta.purpose) || 'livre'}>
          <option value="livre">Livre (dia a dia)</option>
          <option value="reserva">Reserva (fora do saldo livre)</option>
          <option value="investimento">Investimento</option>
        </select>
      </label>
      <label className="fds-field">
        <span>Dentro de</span>
        <select className="fds-input" name="parent" defaultValue={(conta && conta.parentId) || ''} disabled={temFilhos}
                title={temFilhos ? 'Esta conta já tem cofres dentro dela' : undefined}>
          <option value="">Nenhuma (conta principal)</option>
          {pais.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </label>
    </div>
  );
}

// ─── Cofre dentro da carteira (fatia 3b) ───────────────────────
// Guardar/resgatar é sempre transferência (transfer_funds): não vira despesa.
// Data da transferência pelo relógio do aparelho (fuso do usuário); o servidor
// usaria UTC e erraria o dia à noite (A0, comparativo PlannerFin 11/12).
function parseValBRL(s) {
  if (s == null || s === '') return 0;
  const t = String(s).trim();
  // "1.234,56" / "1234,56" → vírgula decimal; "1234.56" → ponto decimal
  const cleaned = t.includes(',')
    ? t.replace(/[^\d,-]/g, '').replace(',', '.')
    : t.replace(/[^\d.-]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

// Mensagem amigável para falha ao salvar conta (updateAccount devolve { ok, message, code }).
function msgErroConta(res) {
  const m = String((res && res.message) || '');
  if (m.includes('PARENT_DEPTH'))        return 'Um cofre não pode ficar dentro de outro cofre.';
  if (m.includes('PARENT_HAS_CHILDREN')) return 'Esta conta já tem cofres dentro dela, então não pode ficar dentro de outra.';
  // Detalhe técnico no fim: ajuda a diagnosticar pelo print do celular (sem console).
  const det = [res && res.code, m].filter(Boolean).join(' ').slice(0, 140);
  return 'Não foi possível salvar a conta. Nada foi alterado.' + (det ? ` (${det})` : '');
}

// modal: { mode: 'criar' | 'guardar' | 'resgatar', parent, cofre? }
function CofreModal({ modal, onClose }) {
  const { addAccount, transferFunds } = useFides();
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(!!modal, onClose);
  const lastRef = React.useRef(modal);
  if (modal) lastRef.current = modal;
  const m = lastRef.current;
  const [nome, setNome] = React.useState('');
  const [valor, setValor] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [erro, setErro] = React.useState('');
  React.useEffect(() => {
    if (!modal) return;
    setNome(modal.mode === 'criar' ? `Cofre ${modal.parent?.name || ''}`.trim() : '');
    setValor(''); setErro(''); setBusy(false);
  }, [modal]);
  if (!rendered || !m) return null;

  const { mode, parent, cofre } = m;
  const v = parseValBRL(valor);
  const titulo = mode === 'criar' ? 'Criar cofre' : mode === 'guardar' ? 'Guardar no cofre' : 'Resgatar do cofre';
  const sub = mode === 'criar'
    ? `Dentro de ${parent?.name}. O dinheiro do cofre fica fora do saldo livre.`
    : mode === 'guardar'
    ? `De ${parent?.name} para ${cofre?.name}.`
    : `De ${cofre?.name} para ${parent?.name}.`;
  const aviso = mode === 'resgatar' && cofre && v > (Number(cofre.balance) || 0)
    ? `O cofre tem ${fmtBRL(cofre.balance)}.`
    : (mode !== 'resgatar' && parent && v > (Number(parent.balance) || 0))
    ? `${parent.name} tem ${fmtBRL(parent.balance)} disponível. O saldo vai ficar negativo.`
    : '';
  const bloqueia = mode === 'resgatar' && !!aviso;

  async function submit(e) {
    e.preventDefault();
    if (busy) return;
    const toast = window.FidesUI.toast;
    if (mode !== 'criar' && !(v > 0)) { setErro('Informe um valor maior que zero.'); return; }
    if (mode === 'criar' && v < 0)    { setErro('O valor inicial não pode ser negativo.'); return; }
    if (bloqueia) return;
    setBusy(true); setErro('');
    if (mode === 'criar') {
      const nomeFinal = nome.trim() || `Cofre ${parent.name}`;
      const novoId = await addAccount({
        name: nomeFinal, type: 'poupança', purpose: 'reserva', parentId: parent.id,
        tag: parent.tag || '', balance: 0, color: parent.color, bank: parent.bank || parent.name,
      });
      if (!novoId) { setBusy(false); setErro('Não foi possível criar o cofre.'); return; }
      if (v > 0) {
        const ok = await transferFunds({ from: parent.id, to: novoId, val: v, date: hojeLocalISO(), desc: `Guardar em ${nomeFinal}` });
        if (!ok) { toast.error(`Cofre criado, mas a transferência de ${fmtBRL(v)} falhou. Use "Guardar".`); requestClose(); return; }
      }
      toast.success(v > 0 ? `Cofre criado com ${fmtBRL(v)}` : 'Cofre criado');
      requestClose();
      return;
    }
    const from = mode === 'guardar' ? parent.id : cofre.id;
    const to   = mode === 'guardar' ? cofre.id  : parent.id;
    const desc = mode === 'guardar' ? `Guardar em ${cofre.name}` : `Resgate de ${cofre.name}`;
    const ok = await transferFunds({ from, to, val: v, date: hojeLocalISO(), desc });
    if (!ok) { setBusy(false); setErro('A transferência falhou. Tente de novo.'); return; }
    toast.success(mode === 'guardar' ? `${fmtBRL(v)} guardados` : `${fmtBRL(v)} resgatados`);
    requestClose();
  }

  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow">🔒 Reserva</div>
            <div className="fds-modal-title">{titulo}</div>
          </div>
          <button className="fds-icon-btn" onClick={requestClose} aria-label="Fechar"><Icon.X size={16}/></button>
        </div>
        <form className="fds-modal-body" onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: 0, lineHeight: 1.5 }}>{sub}</p>
          {mode === 'criar' && (
            <label className="fds-field"><span>Nome do cofre</span>
              <input className="fds-input" value={nome} onChange={e => setNome(e.target.value)} maxLength={60}/>
            </label>
          )}
          <label className="fds-field"><span>{mode === 'criar' ? 'Valor para guardar agora (opcional)' : 'Valor (R$)'}</span>
            <input className="fds-input" inputMode="decimal" placeholder="0,00" value={valor}
                   onChange={e => { setValor(e.target.value); setErro(''); }} autoFocus={mode !== 'criar'}/>
          </label>
          {aviso && <div style={{ fontSize: 12.5, color: bloqueia ? 'var(--bad)' : 'var(--warn)' }}>{aviso}</div>}
          {erro && <div style={{ fontSize: 12.5, color: 'var(--bad)' }}>{erro}</div>}
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Fica registrado como transferência, não como despesa.</div>
          <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: 0 }}>
            <button type="button" className="fds-btn-ghost" onClick={requestClose}>Cancelar</button>
            <button type="submit" className="fds-btn-primary" disabled={busy || bloqueia}>
              {busy ? 'Salvando…' : mode === 'criar' ? 'Criar cofre' : mode === 'guardar' ? 'Guardar' : 'Resgatar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ColorPicker({ value, onChange }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
      {CTN_TINTS.map(t => (
        <button
          key={t}
          type="button"
          onClick={() => onChange(t)}
          style={{
            touchAction: 'manipulation',
            WebkitTapHighlightColor: 'transparent',
            minWidth: 44, minHeight: 44,
            padding: 10,
            background: 'none', border: 'none', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
          aria-label={`Cor ${t}`}
        >
          <span style={{
            display: 'block',
            width: 20, height: 20,
            borderRadius: '50%',
            background: t,
            boxSizing: 'border-box',
            boxShadow: value === t
              ? `0 0 0 2px var(--surface, #fff), 0 0 0 4px ${t}`
              : 'none',
          }}/>
        </button>
      ))}
    </div>
  );
}

// 24-FIX1812b (P4): "O banco mostra outro valor?" → campo "Valor no app do banco".
// O usuário nunca digita sinal de menos: crédito é a caixinha. Estado próprio
// no topo (Rules of Hooks); o pai remonta por cartão|mês (key).
function ValorBancoFatura({ valorBanco, aberto, onAbrir, onSalvar }) {
  const inicial = valorBanco != null ? Math.abs(valorBanco).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
  const [str, setStr] = React.useState(inicial);
  const [credito, setCredito] = React.useState(valorBanco != null && valorBanco < 0);
  const [enviando, setEnviando] = React.useState(false);
  React.useEffect(() => { if (aberto) { setStr(inicial); setCredito(valorBanco != null && valorBanco < 0); } }, [aberto]);
  const v = parseValorBR(str);
  const ok = Number.isFinite(v) && v >= 0;
  const salvar = async (valor) => { if (enviando) return; setEnviando(true); await onSalvar(valor); setEnviando(false); };
  if (!aberto) {
    return (
      <button type="button" className="fds-btn-ghost ctn-bv-btn" onClick={onAbrir}>
        <CtnIcon.Edit size={14}/> {valorBanco != null ? 'Mudar o valor do banco' : 'Ajustar valor da fatura'}
      </button>
    );
  }
  return (
    <div className="ctn-bv">
      <label className="fds-field">
        <span>Valor no app do banco</span>
        <input type="text" inputMode="decimal" className="fds-input" placeholder="Ex: 1.400,00" autoFocus
               value={str} onChange={e => setStr(e.target.value.replace(/-/g, ''))}
               style={{ touchAction: 'manipulation', minHeight: 44, fontSize: 16, width: '100%', boxSizing: 'border-box' }}/>
      </label>
      <div className="fds-muted" style={{ fontSize: 12, marginTop: 4 }}>Digite o valor da fatura do jeito que aparece no app do seu banco.</div>
      <label className="ctn-bv-check">
        <input type="checkbox" checked={credito} onChange={e => setCredito(e.target.checked)}/>
        <span>O banco mostra saldo a meu favor (crédito)</span>
      </label>
      {credito && <div className="fds-muted" style={{ fontSize: 12 }}>Marque só se a fatura aparecer como crédito. Aí o Fides entende que não há nada a pagar.</div>}
      <div className="ctn-bv-acoes">
        <button type="button" className="fds-btn-primary" disabled={!ok || enviando} onClick={() => salvar(credito ? -v : v)}>Salvar</button>
        <button type="button" className="fds-btn-ghost" onClick={onAbrir}>Cancelar</button>
        {valorBanco != null && <button type="button" className="fds-btn-ghost" disabled={enviando} onClick={() => salvar(null)}>Usar o lançado</button>}
      </div>
    </div>
  );
}

function ContasStudio({ onAdd }) {
  const {
    transactions, monthTransactions, categories, payCartaoFatura, updateTransaction,
    faturaAbertaPorCartao, faturasDoCartao, faturasDoCartaoCompleto, selectedMonth, monthLabel,
    accounts, cards,
    addAccount, addCard, updateAccount, deleteAccount, updateCard, deleteCard,
    saldoLivre, saldoReserva, saldoInvestido, accountsPicker, cardInvoicesReady,
    bankValuesReady, setValorBancoFatura,
  } = useFides();
  const toastBV = window.FidesUI && window.FidesUI.toast;
  const lbl = monthLabel(selectedMonth);

  const [addModal, setAddModal]         = React.useState(null);
  // Phase 19-02: estado da lista de compras por cartão { [cardId]: { mes, todas } }.
  // Um único useState no topo (Rules of Hooks: nada de hook dentro de cards.map).
  const [cardUi, setCardUi]             = React.useState({});
  const [editConta, setEditConta]       = React.useState(null);
  const [editCartao, setEditCartao]     = React.useState(null);
  const [deleteTarget, setDeleteTarget] = React.useState(null);
  const [payModal, setPayModal]         = React.useState(null);
  const [cofreModal, setCofreModal]     = React.useState(null);   // fatia 3b
  // Escopo das estatísticas do card de conta: 'mes' (padrão, mês selecionado) | 'total' (histórico).
  const [movScope, setMovScope]         = React.useState('mes');

  const BANK_COLORS = ['#2D5A3D','#2C5282','#B45309','#7C3AED','#0F766E','#9B2C2C'];
  const [addContaColor,   setAddContaColor]   = React.useState(BANK_COLORS[0]);
  const [addCartaoColor,  setAddCartaoColor]  = React.useState('#1A1A2E');
  const [editContaColor,  setEditContaColor]  = React.useState('#00C37B');
  const [editCartaoColor, setEditCartaoColor] = React.useState('#1A1A2E');
  // Lote 4E — preview do ciclo da fatura
  const [pvEditFechamento, setPvEditFechamento] = React.useState('');
  const [pvEditDue,        setPvEditDue       ] = React.useState('');
  const [pvAddFechamento,  setPvAddFechamento ] = React.useState('');
  const [pvAddDue,         setPvAddDue        ] = React.useState('');
  // B1: banco escolhido no seletor em grade (chave do catálogo; '' = outro).
  const [bancoForm, setBancoForm] = React.useState('');
  const bancosUsados = React.useMemo(() => {
    const ks = [];
    [...(accounts || []), ...(cards || [])].forEach(x => { const b = acharBanco(x.bank, x.name); if (b && !ks.includes(b.k)) ks.push(b.k); });
    return ks;
  }, [accounts, cards]);
  // Ao escolher um banco, preenche o nome se ainda estiver vazio.
  const pickBanco = (k, nome) => {
    setBancoForm(k);
    const el = document.querySelector('.fds-modal input[name="name"]');
    if (el && !el.value.trim() && nome) el.value = nome;
  };
  const bancoDe = (x) => { const b = x && acharBanco(x.bank, x.name); return b ? b.k : ''; };

  async function handleAddConta(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const novoId = await addAccount({
      name:    fd.get('name')    || 'Nova conta',
      type:    fd.get('type')    || 'corrente',
      purpose: fd.get('purpose') || 'livre',
      parentId: fd.get('parent') || null,
      tag:     fd.get('tag')     || '',
      balance: parseFloat(fd.get('balance') || '0'),
      color:   addContaColor,
      bank:    bancoForm || '',
    });
    if (!novoId) { window.FidesUI.toast.error('Não foi possível criar a conta. Tente de novo.'); return; }
    setAddModal(null);
  }

  async function handleAddCartao(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    await addCard({
      name:          fd.get('name')      || 'Novo cartão',
      tag:           fd.get('tag')       || '',
      limit:         parseFloat(fd.get('limit') || '0'),
      due:           fd.get('due')       || '10',
      diaFechamento: fd.get('fechamento') || '03',
      color:         addCartaoColor,
      bank:          bancoForm || '',
    });
    setAddModal(null);
  }

  async function handleEditConta(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const res = await updateAccount(editConta.id, {
      name:    fd.get('name')    || editConta.name,
      type:    fd.get('type')    || editConta.type,
      purpose: fd.get('purpose') || editConta.purpose || 'livre',
      // select desabilitado (conta com cofres) não entra no FormData → mantém
      ...(fd.has('parent') ? { parentId: fd.get('parent') || null } : {}),
      tag:     fd.get('tag')     || editConta.tag,
      balance: parseFloat(fd.get('balance') ?? editConta.balance),
      color:   editContaColor,
      bank:    bancoForm || fd.get('name') || editConta.name,
    });
    if (res && res.ok === false) {
      window.FidesUI.toast.error(msgErroConta(res));
      return;   // mantém o modal aberto: nada foi salvo
    }
    setEditConta(null);
  }

  async function handleEditCartao(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    await updateCard(editCartao.id, {
      name:          fd.get('name')       || editCartao.name,
      tag:           fd.get('tag')        || editCartao.tag,
      limit:         parseFloat(fd.get('limit') ?? editCartao.limit),
      due:           fd.get('due')        || editCartao.due,
      diaFechamento: fd.get('fechamento') || editCartao.diaFechamento,
      color:         editCartaoColor,
      bank:          bancoForm || fd.get('name') || editCartao.name,
    });
    setEditCartao(null);
  }

  const openAddContaModal  = () => { setAddModal('conta');  setBancoForm(''); setAddContaColor(BANK_COLORS[accounts.length % BANK_COLORS.length]); };
  const openAddCartaoModal = () => { setAddModal('cartao'); setBancoForm(''); setAddCartaoColor('#1A1A2E'); };

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    if (deleteTarget.type === 'conta') {
      await deleteAccount(deleteTarget.id);
    } else {
      await deleteCard(deleteTarget.id);
    }
    setDeleteTarget(null);
  }

  // ─── Totals use store accounts / cards ─────────────────────
  const totalContas         = accounts.reduce((s, a) => s + a.balance, 0);
  // Reserva/investimento (finalidade da conta) ficam fora do "Disponível".
  const contasForaDoLivre   = accounts.filter(a => !isLivre(a));
  const temForaDoLivre      = contasForaDoLivre.length > 0;
  const saldoForaDoLivre    = (saldoReserva || 0) + (saldoInvestido || 0);
  const rotuloForaDoLivre   = saldoInvestido && !saldoReserva ? 'Investimentos'
                            : saldoInvestido ? 'Reserva e investimentos' : 'Reserva';
  // Barra de distribuição: só saldos positivos (saldo negativo quebrava a largura).
  const totalPositivo       = accounts.reduce((s, a) => s + Math.max(0, a.balance || 0), 0);
  // c.used = limite comprometido derivado (store: cardsEff), não o contador antigo.
  const totalUsadoCartoes   = cards.reduce((s, c) => s + c.used, 0);
  const Dica = window.FidesUI.Dica;
  const nomeMesCurto = (ym) => new Date(ym + '-01T00:00:00').toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', '');
  const nomeMesLongoCard = (ym) => new Date(ym + '-01T00:00:00').toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' });
  const totalLimiteCartoes  = cards.reduce((s, c) => s + c.limit, 0);
  const proximaFatura       = cards.reduce((m, c) =>
    (!m || c.due < m.due) ? c : m, null);

  // Último lançamento já ocorrido (data <= hoje): ignora agendados futuros e
  // compara a data completa, com ano.
  const lastByAcct = id => {
    const hoje = hojeLocalISO();
    let best = null;
    for (const t of transactions) {
      if (t.acct !== id) continue;
      const dt = String(t.date || '').slice(0, 10);
      if (!dt || dt > hoje) continue;
      if (!best || dt > best._dt || (dt === best._dt && String(t.createdAt || '') > String(best.t.createdAt || ''))) {
        best = { t, _dt: dt };
      }
    }
    return best ? best.t : null;
  };
  // Fatia 3b: cofre (parent_account_id) aparece dentro do card da carteira.
  // Cofre cuja carteira não existe mais (excluída → set null, ou fora da lista) vira card solto.
  const acctIds           = new Set(accounts.map(a => a.id));
  const cofresPorConta    = {};
  for (const a of accounts) {
    if (a.parentId && acctIds.has(a.parentId)) (cofresPorConta[a.parentId] = cofresPorConta[a.parentId] || []).push(a);
  }
  const contasPrincipais  = accounts.filter(a => !(a.parentId && acctIds.has(a.parentId)));

  // ─── Hero ────────────────────────────────────────────────
  const { int, dec } = splitBRL(totalContas);
  // Estatísticas por conta em uma passada só. Modo 'mes' usa monthTransactions
  // (mesmo critério das telas Transações/Studio); 'total' usa o histórico completo.
  // Transferências e pagamentos de fatura contam: é fluxo de caixa da conta.
  const statsByAcct = React.useMemo(() => {
    const src = movScope === 'mes' ? (monthTransactions || []) : transactions;
    const m = {};
    for (const t of src) {
      if (!t || !t.acct) continue;
      const s = m[t.acct] || (m[t.acct] = { n: 0, inn: 0, out: 0 });
      const v = Number(t.val) || 0;
      s.n += 1;
      if (v > 0) s.inn += v; else s.out += v;
    }
    return m;
  }, [movScope, monthTransactions, transactions]);
  const EMPTY_STATS = { n: 0, inn: 0, out: 0 };

  return (
    <div className="fds-page stu-page" data-od-id="contas">
      {/* ─── Modals ─── */}
      <ConfirmDeleteModal
        open={!!deleteTarget}
        title={deleteTarget?.type === 'conta' ? 'Excluir conta' : 'Excluir cartão'}
        desc={deleteTarget?.type === 'conta'
          ? `Tem certeza que deseja excluir a conta "${deleteTarget?.name}"? Esta ação não pode ser desfeita.`
            + (deleteTarget?.cofres?.length
              ? ` ${deleteTarget.cofres.length > 1 ? 'Os cofres' : 'O cofre'} ${deleteTarget.cofres.map(c => `"${c.name}"`).join(', ')} não ${deleteTarget.cofres.length > 1 ? 'serão apagados: viram contas soltas' : 'será apagado: vira uma conta solta'}, com o saldo intacto.`
              : '')
          : `Tem certeza que deseja excluir o cartão "${deleteTarget?.name}"? Esta ação não pode ser desfeita.`}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
      <CofreModal modal={cofreModal} onClose={() => setCofreModal(null)}/>

      {editConta && (
        <div className="fds-modal-backdrop" onClick={() => setEditConta(null)}>
          <div className="fds-modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
            <div className="fds-modal-head">
              <div>
                <div className="fds-modal-eyebrow">Editar</div>
                <div className="fds-modal-title">{editConta.name}</div>
              </div>
              <button className="fds-icon-btn" onClick={() => setEditConta(null)}><Icon.X size={16}/></button>
            </div>
            <form className="fds-modal-body" onSubmit={handleEditConta} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="fds-field">
                <span className="fds-field-lbl" style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 2 }}>Banco</span>
                <BancoPicker value={bancoForm} onPick={pickBanco} usados={bancosUsados}/>
              </div>
              <div className="fds-modal-row two">
                <label className="fds-field"><span>Nome da conta</span><input className="fds-input" name="name" defaultValue={editConta.name} required/></label>
                <label className="fds-field"><span>Tipo</span><select className="fds-input" name="type" defaultValue={editConta.type}><option value="corrente">Corrente</option><option value="digital">Digital</option><option value="poupança">Poupança</option></select></label>
              </div>
              <ContaFinalidadeFields accounts={accounts} conta={editConta}/>
              <div className="fds-modal-row two">
                <label className="fds-field"><span>Últimos 4 dígitos</span><input className="fds-input" name="tag" defaultValue={editConta.tag} maxLength={4}/></label>
                <label className="fds-field"><span>Saldo atual (R$)</span><input className="fds-input" name="balance" type="number" step="0.01" defaultValue={editConta.balance}/></label>
              </div>
              <div className="fds-field">
                <span className="fds-field-lbl" style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 2 }}>Cor de identificação</span>
                <ColorPicker value={editContaColor} onChange={setEditContaColor}/>
              </div>
              <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '12px 0 0' }}>
                <button type="button" className="fds-btn-ghost" onClick={() => setEditConta(null)}>Cancelar</button>
                <button type="submit" className="fds-btn-primary"><Icon.Check size={13}/> Salvar alterações</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {editCartao && (
        <div className="fds-modal-backdrop" onClick={() => setEditCartao(null)}>
          <div className="fds-modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
            <div className="fds-modal-head">
              <div>
                <div className="fds-modal-eyebrow">Editar</div>
                <div className="fds-modal-title">{editCartao.name}</div>
              </div>
              <button className="fds-icon-btn" onClick={() => setEditCartao(null)}><Icon.X size={16}/></button>
            </div>
            <form className="fds-modal-body" onSubmit={handleEditCartao} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="fds-field">
                <span className="fds-field-lbl" style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 2 }}>Banco</span>
                <BancoPicker value={bancoForm} onPick={pickBanco} usados={bancosUsados}/>
              </div>
              <div className="fds-modal-row two">
                <label className="fds-field"><span>Nome do cartão</span><input className="fds-input" name="name" defaultValue={editCartao.name} required/></label>
                <label className="fds-field"><span>Últimos 4 dígitos</span><input className="fds-input" name="tag" defaultValue={editCartao.tag.replace(/[^\d]/g,'')} maxLength={4}/></label>
              </div>
              <div className="fds-modal-row two">
                <label className="fds-field"><span>Limite total (R$)</span><input className="fds-input" name="limit" type="number" step="0.01" defaultValue={editCartao.limit} required/></label>
                <label className="fds-field"><span>Vencimento da fatura (dia)</span><input className="fds-input" name="due" type="number" min={1} max={31} defaultValue={String(editCartao.diaVencimento || editCartao.due || '')} onChange={e => setPvEditDue(e.target.value)}/></label>
              </div>
              <label className="fds-field">
                <span>Melhor data de compra (dia)</span>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-3, #888)', display: 'block', marginBottom: 2 }}>Quando começa o próximo ciclo (ex: todo dia 19)</span>
                <input className="fds-input" name="fechamento" type="number" min={1} max={31} defaultValue={editCartao.diaFechamento} onChange={e => setPvEditFechamento(e.target.value)}/>
              </label>
              {(pvEditFechamento || pvEditDue) && (
                <div style={{ background: 'var(--surface-alt, #f5f0eb)', borderRadius: 8, padding: '10px 14px', fontSize: '0.78rem', color: 'var(--ink-3, #666)', lineHeight: 1.5 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4, color: 'var(--ink, #333)' }}>📅 Ciclo da fatura</div>
                  {pvEditFechamento && <div>• Compras até dia {parseInt(pvEditFechamento) - 1 || '—'} → fatura atual{pvEditDue ? ` (vence dia ${pvEditDue})` : ''}</div>}
                  {pvEditFechamento && <div>• Do dia {pvEditFechamento} em diante → próxima fatura</div>}
                  {pvEditFechamento && <div style={{ marginTop: 4, color: 'var(--ok, #2e7d32)', fontSize: '0.74rem' }}>💡 Melhor dia para parcelar: dia {pvEditFechamento}</div>}
                </div>
              )}
              <div className="fds-field">
                <span className="fds-field-lbl" style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 2 }}>Cor do cartão</span>
                <ColorPicker value={editCartaoColor} onChange={setEditCartaoColor}/>
              </div>
              <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '12px 0 0' }}>
                <button type="button" className="fds-btn-ghost" onClick={() => setEditCartao(null)}>Cancelar</button>
                <button type="submit" className="fds-btn-primary"><Icon.Check size={13}/> Salvar alterações</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {addModal === 'conta' && (
        <div className="fds-modal-backdrop" onClick={() => setAddModal(null)}>
          <div className="fds-modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
            <div className="fds-modal-head">
              <div className="fds-modal-title">Adicionar conta</div>
              <button className="fds-icon-btn" onClick={() => setAddModal(null)}><Icon.X size={16}/></button>
            </div>
            <form className="fds-modal-body" onSubmit={handleAddConta} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="fds-field">
                <span className="fds-field-lbl" style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 2 }}>Banco</span>
                <BancoPicker value={bancoForm} onPick={pickBanco} usados={bancosUsados}/>
              </div>
              <div className="fds-modal-row two" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="fds-field">
                  <span>Nome da conta</span>
                  <input className="fds-input" name="name" placeholder="Ex: Bradesco" required/>
                </label>
                <label className="fds-field">
                  <span>Tipo</span>
                  <select className="fds-input" name="type">
                    <option value="corrente">Corrente</option>
                    <option value="digital">Digital</option>
                    <option value="poupança">Poupança</option>
                  </select>
                </label>
              </div>
              <ContaFinalidadeFields accounts={accounts} conta={null}/>
              <div className="fds-modal-row two" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="fds-field">
                  <span>Últimos 4 dígitos</span>
                  <input className="fds-input" name="tag" placeholder="Opcional" maxLength={4}/>
                </label>
                <label className="fds-field">
                  <span>Saldo inicial (R$)</span>
                  <input className="fds-input" name="balance" type="number" step="0.01" placeholder="0,00"/>
                </label>
              </div>
              <div className="fds-field">
                <span className="fds-field-lbl" style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 2 }}>Cor de identificação</span>
                <ColorPicker value={addContaColor} onChange={setAddContaColor}/>
              </div>
              <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '12px 0 0' }}>
                <button type="button" className="fds-btn-ghost" onClick={() => setAddModal(null)}>Cancelar</button>
                <button type="submit" className="fds-btn-primary"><Icon.Check size={13}/> Adicionar</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {addModal === 'cartao' && (
        <div className="fds-modal-backdrop" onClick={() => setAddModal(null)}>
          <div className="fds-modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
            <div className="fds-modal-head">
              <div className="fds-modal-title">Adicionar cartão</div>
              <button className="fds-icon-btn" onClick={() => setAddModal(null)}><Icon.X size={16}/></button>
            </div>
            <form className="fds-modal-body" onSubmit={handleAddCartao} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="fds-field">
                <span className="fds-field-lbl" style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 2 }}>Banco</span>
                <BancoPicker value={bancoForm} onPick={pickBanco} usados={bancosUsados}/>
              </div>
              <div className="fds-modal-row two" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="fds-field">
                  <span>Nome do cartão</span>
                  <input className="fds-input" name="name" placeholder="Ex: Nubank Roxinho" required/>
                </label>
                <label className="fds-field">
                  <span>Últimos 4 dígitos</span>
                  <input className="fds-input" name="tag" placeholder="Opcional" maxLength={4}/>
                </label>
              </div>
              <div className="fds-modal-row two" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <label className="fds-field">
                  <span>Limite total (R$)</span>
                  <input className="fds-input" name="limit" type="number" step="0.01" placeholder="0,00" required/>
                </label>
                <label className="fds-field">
                  <span>Vencimento da fatura (dia)</span>
                  <input className="fds-input" name="due" type="number" min={1} max={31} placeholder="10" onChange={e => setPvAddDue(e.target.value)}/>
                </label>
              </div>
              <label className="fds-field">
                <span>Melhor data de compra (dia)</span>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-3, #888)', display: 'block', marginBottom: 2 }}>Quando começa o próximo ciclo (ex: todo dia 19)</span>
                <input className="fds-input" name="fechamento" type="number" min={1} max={31} placeholder="03" onChange={e => setPvAddFechamento(e.target.value)}/>
              </label>
              {(pvAddFechamento || pvAddDue) && (
                <div style={{ background: 'var(--surface-alt, #f5f0eb)', borderRadius: 8, padding: '10px 14px', fontSize: '0.78rem', color: 'var(--ink-3, #666)', lineHeight: 1.5 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4, color: 'var(--ink, #333)' }}>📅 Ciclo da fatura</div>
                  {pvAddFechamento && <div>• Compras até dia {parseInt(pvAddFechamento) - 1 || '—'} → fatura atual{pvAddDue ? ` (vence dia ${pvAddDue})` : ''}</div>}
                  {pvAddFechamento && <div>• Do dia {pvAddFechamento} em diante → próxima fatura</div>}
                  {pvAddFechamento && <div style={{ marginTop: 4, color: 'var(--ok, #2e7d32)', fontSize: '0.74rem' }}>💡 Melhor dia para parcelar: dia {pvAddFechamento}</div>}
                </div>
              )}
              <div className="fds-field">
                <span className="fds-field-lbl" style={{ fontSize: 12, color: 'var(--ink-3)', display: 'block', marginBottom: 2 }}>Cor do cartão</span>
                <ColorPicker value={addCartaoColor} onChange={setAddCartaoColor}/>
              </div>
              <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '12px 0 0' }}>
                <button type="button" className="fds-btn-ghost" onClick={() => setAddModal(null)}>Cancelar</button>
                <button type="submit" className="fds-btn-primary"><Icon.Check size={13}/> Adicionar</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <section className="stu-hero" data-od-id="ctn-hero">
        <div className="stu-hero-eyebrow">
          <Icon.Wallet size={11}/>
          patrimônio líquido · {lbl.short.toLowerCase()}
        </div>
        <h2 className="stu-hero-headline">
          Você tem{' '}
          <span className="stu-hero-amt">
            <span className="cur">R$</span>
            <span className="int">{int}</span>
            <span className="dec">,{dec}</span>
          </span>{' '}
          distribuídos.
        </h2>
        <p className="stu-hero-lede">
          <strong className="stu-num">{accounts.length} contas</strong> ativas e{' '}
          <strong className="stu-num">{cards.length} cartões</strong> abertos. Você comprometeu{' '}
          <strong className="stu-num">{fmtBRL(totalUsadoCartoes)}</strong> de{' '}
          <strong className="stu-num">{fmtBRL(totalLimiteCartoes)}</strong> do limite dos cartões ({totalLimiteCartoes ? ((totalUsadoCartoes/totalLimiteCartoes)*100).toFixed(0) : 0}%), somando a fatura atual e as parcelas futuras.
          {proximaFatura && <> Próxima fatura: <strong className="stu-num">{proximaFatura.name}</strong> vence em <em>{proximaFatura.due}</em>.</>}
          {temForaDoLivre && <> Disponível para o dia a dia: <strong className="stu-num">{fmtBRL(saldoLivre)}</strong>; {rotuloForaDoLivre.toLowerCase()}: <strong className="stu-num">{fmtBRL(saldoForaDoLivre)}</strong>.</>}
        </p>

        <div className={'stu-hero-strip' + (temForaDoLivre ? ' ctn-strip-5' : '')} data-od-id="ctn-hero-strip">
          <div className="stu-metric">
            <div className="stu-metric-lbl">{temForaDoLivre ? 'Disponível' : 'Saldo em contas'}</div>
            <div className="stu-metric-val pos">{fmtBRL(temForaDoLivre ? saldoLivre : totalContas)}</div>
            <div className="stu-metric-tag" style={{ color: 'var(--muted)' }}>
              <Icon.Bank size={11}/> {accounts.length - contasForaDoLivre.length} {accounts.length - contasForaDoLivre.length === 1 ? 'conta' : 'contas'}{temForaDoLivre ? ' do dia a dia' : ''}
            </div>
          </div>
          {temForaDoLivre && <>
            <div className="stu-metric-sep"/>
            <div className="stu-metric">
              <div className="stu-metric-lbl">{rotuloForaDoLivre}</div>
              <div className="stu-metric-val">{fmtBRL(saldoForaDoLivre)}</div>
              <div className="stu-metric-tag" style={{ color: 'var(--muted)' }}>
                🔒 fora do saldo livre
              </div>
            </div>
          </>}
          <div className="stu-metric-sep"/>
          <div className="stu-metric">
            <div className="stu-metric-lbl">Limite comprometido</div>
            <div className="stu-metric-val">−{fmtBRL(totalUsadoCartoes)}</div>
            <ProgressBar value={totalLimiteCartoes ? totalUsadoCartoes/totalLimiteCartoes : 0} tint="var(--accent)" glow/>
          </div>
          <div className="stu-metric-sep"/>
          <div className="stu-metric">
            <div className="stu-metric-lbl">Limite disponível</div>
            <div className="stu-metric-val pos">{fmtBRL(totalLimiteCartoes - totalUsadoCartoes)}</div>
            <div className="stu-metric-tag" style={{ color: 'var(--muted)' }}>
              <Icon.Card size={11}/> de {fmtBRL(totalLimiteCartoes)}
            </div>
          </div>
          <div className="stu-metric-sep"/>
          <div className="stu-metric">
            <div className="stu-metric-lbl">Patrimônio líquido</div>
            <div className="stu-metric-val">{fmtBRL(totalContas - totalUsadoCartoes)}</div>
            <div className="stu-metric-tag" style={{ color: 'var(--accent-bright)' }}>
              <Icon.TrendUp size={11}/> {temForaDoLivre ? 'disponível + reserva − cartões' : 'contas − cartões'}
            </div>
          </div>
        </div>
      </section>

      {/* ─── Capítulo I · Contas ─── */}
      <ChapterMark roman="I" title="Contas"
                   caption={acctTypeSummary(accounts)}
                   action={
                     <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end' }}>
                       <div className="fds-tabs" role="tablist" aria-label="Período das estatísticas das contas">
                         {[
                           { id: 'mes',   label: 'Mês'   },
                           { id: 'total', label: 'Total' },
                         ].map(o => (
                           <button key={o.id} type="button" role="tab"
                                   aria-selected={movScope === o.id}
                                   className={movScope === o.id ? 'on' : ''}
                                   onClick={() => setMovScope(o.id)}>
                             {o.label}
                           </button>
                         ))}
                       </div>
                       <button className="stu-link" onClick={openAddContaModal}><Icon.Plus size={12}/> Adicionar conta</button>
                     </div>
                   }/>
      <div className="ctn-accounts" data-od-id="ctn-lista-contas">
        {accounts.length === 0 ? (
          <div className="fds-empty-state">
            <div className="fds-empty-state-icon">🏦</div>
            <h2 className="fds-empty-state-title">Nenhuma conta cadastrada</h2>
            <p className="fds-empty-state-lede">
              Adicione sua primeira conta para acompanhar seu saldo e movimentações.
            </p>
            <button className="fds-empty-state-btn" onClick={openAddContaModal}
                    style={{ touchAction: 'manipulation', minHeight: 44 }}>
              + Adicionar primeira conta
            </button>
          </div>
        ) : contasPrincipais.map(a => {
          const s = statsByAcct[a.id] || EMPTY_STATS;
          const cofres = cofresPorConta[a.id] || [];
          const totalCofres = cofres.reduce((t, c) => t + (Number(c.balance) || 0), 0);
          const podeCriarCofre = !a.parentId && isLivre(a);
          const last = lastByAcct(a.id);
          // Sem histórico real disponível: linha plana no saldo atual.
          const last7 = [a.balance, a.balance];
          return (
            <div className="ctn-account" key={a.id}>
              <div className="ctn-account-head">
                <BankLogo bank={a.bank || ''} name={a.name || ''} size={40}/>
                <div className="ctn-account-meta">
                  <div className="ctn-account-name">{a.name}</div>
                  <div className="ctn-account-tag">
                    {acctTypeLabel(a)}{isReserva(a) ? ' · 🔒 Reserva' : acctPurpose(a) === 'investimento' ? ' · Investimento' : ''}{a.tag ? ' · ••' + a.tag : ''}
                  </div>
                </div>
                <DotsMenu
                  align="left"
                  items={[
                    { id: 'edit',   label: 'Editar conta',  icon: 'Edit',  onClick: () => { setEditConta(a); setBancoForm(bancoDe(a)); setEditContaColor(a.color || '#00C37B'); } },
                    ...(podeCriarCofre ? [{ id: 'cofre', label: 'Criar cofre', icon: 'Plus', onClick: () => setCofreModal({ mode: 'criar', parent: a }) }] : []),
                    { id: 'delete', label: 'Excluir conta', icon: 'Trash', danger: true, onClick: () => setDeleteTarget({ type: 'conta', id: a.id, name: a.name, cofres }) },
                  ]}
                />
              </div>

              <div className="ctn-account-bal-row">
                <div>
                  <div className="ctn-account-bal-lbl">{cofres.length ? 'Disponível' : 'Saldo atual'}</div>
                  <div className="ctn-account-bal">{fmtBRL(a.balance)}</div>
                </div>
                <div className="ctn-account-spark">
                  <Sparkline values={last7} width={180} height={56} accent={a.color} glow fill/>
                </div>
              </div>

              {cofres.length > 0 && (
                <div className="ctn-cofres" data-od-id="ctn-cofres">
                  {cofres.map(c => (
                    <div className="ctn-cofre" key={c.id}>
                      <div className="ctn-cofre-meta">
                        <div className="ctn-cofre-name">🔒 {c.name}</div>
                        <div className="ctn-cofre-sub">Reserva · fora do saldo livre</div>
                      </div>
                      <div className="ctn-cofre-bal">{fmtBRL(c.balance)}</div>
                      <div className="ctn-cofre-actions">
                        <button className="ctn-cofre-btn" onClick={() => setCofreModal({ mode: 'guardar', parent: a, cofre: c })}>Guardar</button>
                        <button className="ctn-cofre-btn" onClick={() => setCofreModal({ mode: 'resgatar', parent: a, cofre: c })}>Resgatar</button>
                        <DotsMenu
                          items={[
                            { id: 'edit',   label: 'Editar cofre',  icon: 'Edit',  onClick: () => { setEditConta(c); setBancoForm(bancoDe(c)); setEditContaColor(c.color || '#00C37B'); } },
                            { id: 'delete', label: 'Excluir cofre', icon: 'Trash', danger: true, onClick: () => setDeleteTarget({ type: 'conta', id: c.id, name: c.name }) },
                          ]}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="ctn-cofres-total">
                    <span>Total no banco</span>
                    <span className="ctn-cofres-total-val">{fmtBRL((Number(a.balance) || 0) + totalCofres)}</span>
                  </div>
                </div>
              )}

              <div className="ctn-account-stats">
                <div>
                  <div className="ctn-stat-lbl">{movScope === 'mes' ? `Movimentos em ${lbl.short}` : 'Movimentos (total)'}</div>
                  <div className="ctn-stat-val">{s.n}</div>
                </div>
                <div>
                  <div className="ctn-stat-lbl">{movScope === 'mes' ? 'Entradas' : 'Entradas (total)'}</div>
                  <div className="ctn-stat-val pos">+{fmtBRL(s.inn)}</div>
                </div>
                <div>
                  <div className="ctn-stat-lbl">{movScope === 'mes' ? 'Saídas' : 'Saídas (total)'}</div>
                  <div className="ctn-stat-val neg">−{fmtBRL(Math.abs(s.out))}</div>
                </div>
              </div>

              {last && (
                <div className="ctn-account-last">
                  <span className="ctn-stat-lbl">Último lançamento</span>
                  <div className="ctn-account-last-row">
                    <CategoryAvatar cat={last.cat} size={28}/>
                    <span className="ctn-account-last-desc">{last.desc}</span>
                    <span className="fds-muted" style={{ fontSize: 11 }}>
                      {last.d}{String(last.date || '').slice(0, 4) !== hojeLocalISO().slice(0, 4) ? '/' + String(last.date || '').slice(2, 4) : ''}
                    </span>
                    <span className={`ctn-account-last-val ${last.val < 0 ? 'neg' : 'pos'}`}>
                      {last.val < 0 ? '−' : '+'}R$ {Math.abs(last.val).toLocaleString('pt-BR',{minimumFractionDigits:2})}
                    </span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ─── Capítulo II · Cartões ─── */}
      <ChapterMark roman="II" title="Cartões de crédito"
                   caption={`${cards.length} ${cards.length === 1 ? 'cartão' : 'cartões'} · ${fmtBRL(totalUsadoCartoes)} de limite comprometido`}
                   action={<button className="stu-link" onClick={openAddCartaoModal}><Icon.Plus size={12}/> Adicionar cartão</button>}/>
      <div className="ctn-cards" data-od-id="ctn-lista-cartoes">
        {cards.length === 0 ? (
          <div className="fds-empty-state">
            <div className="fds-empty-state-icon">💳</div>
            <h2 className="fds-empty-state-title">Nenhum cartão cadastrado</h2>
            <p className="fds-empty-state-lede">
              Adicione um cartão de crédito para acompanhar faturas e limite disponível.
            </p>
            <button className="fds-empty-state-btn" onClick={openAddCartaoModal}
                    style={{ touchAction: 'manipulation', minHeight: 44 }}>
              + Adicionar cartão
            </button>
          </div>
        ) : cards.map(c => {
          const pct = c.used / c.limit;
          const over = pct > 0.85;
          // Faturas pagáveis (não-quitadas) → vão para o modal de pagamento.
          const faturasPagaveis = faturasDoCartao(c.id);
          // Faturas completas (inclui pagas) → exibição, escopada ao mês selecionado.
          const faturasMes = faturasDoCartaoCompleto(c.id);
          const faturaDestaque = faturasMes.find(f => f.mesFatura === selectedMonth) || null;
          const faturaPaga = !!faturaDestaque?.paga;
          // Fatura paga com recibo: o valor principal é o PAGO; o lançado vai em linha à parte.
          const reciboPago = faturaPaga && faturaDestaque?.recibo ? Number(faturaDestaque.recibo.paid_value) : null;
          const faturaLancada = faturaDestaque?.total || 0;
          // 24-FIX1812b: sem recibo, o valor informado do app do banco vira o principal.
          const valorBanco = !faturaPaga && faturaDestaque && faturaDestaque.valorBanco != null ? faturaDestaque.valorBanco : null;
          const lancadoAberto = faturaDestaque ? (faturaDestaque.totalAberto != null ? faturaDestaque.totalAberto : faturaLancada) : 0;
          const faturaValor = reciboPago != null ? reciboPago : valorBanco != null ? Math.max(0, valorBanco) : faturaLancada;
          const bancoCredito = valorBanco != null && valorBanco <= 0;
          // Pago a menos que o valor do banco: o resto o banco cobra na próxima fatura.
          const faltouPagar = reciboPago != null && faturaDestaque?.valorBancoSalvo > 0
            ? Math.round((faturaDestaque.valorBancoSalvo - reciboPago) * 100) / 100 : 0;
          // 18/12 (P5): outras faturas em 2 blocos, sempre olhando para HOJE.
          // "A pagar" = vencidas ou fechadas e sem recibo; "Próximas" = ainda não
          // fecharam (parcelas). Fatura com recibo (já paga) não entra em nenhum.
          const outrasFaturas = faturasPagaveis.filter(f => f.mesFatura !== selectedMonth && f.total > 0.005 && !f.recibo);
          const faturasAPagar = outrasFaturas.filter(f => f.status === 'vencida' || f.status === 'fechada');
          const faturasProximas = outrasFaturas.filter(f => f.status === 'aberta');
          // Pagar só o que existe no banco: vencidas, fechadas e a do ciclo aberto (a 1ª aberta).
          const primeiraAberta = faturasPagaveis.find(f => f.status === 'aberta');
          const podePagar = (f) => !!f && (f.status === 'vencida' || f.status === 'fechada'
            || (f.status === 'aberta' && primeiraAberta && f.mesFatura === primeiraAberta.mesFatura));
          const faturasModal = faturasPagaveis.filter(podePagar);
          const destaqueFutura = !!faturaDestaque && faturaDestaque.status === 'aberta'
            && !!primeiraAberta && faturaDestaque.mesFatura > primeiraAberta.mesFatura;
          // Lista de compras do card: mês escolhido nas pílulas (só no card) ou o do app.
          const ui = cardUi[c.id] || {};
          const mesLista = ui.mes && (ui.mes === selectedMonth || outrasFaturas.some(f => f.mesFatura === ui.mes)) ? ui.mes : selectedMonth;
          const faturaLista = mesLista === selectedMonth ? faturaDestaque : outrasFaturas.find(f => f.mesFatura === mesLista);
          const faturaTxs = faturaLista?.txs || [];
          const totalLista = faturaTxs.reduce((acc, t) => acc + (-Number(t.val) || 0), 0);
          const verTodas = !!ui.todas;
          const setUi = (patch) => setCardUi(prev => ({ ...prev, [c.id]: { ...(prev[c.id] || {}), ...patch } }));

          const handlePay = () => {
            if (faturasModal.length > 0) {
              setPayModal({ cardId: c.id, cardName: c.name, faturas: faturasModal });
            }
          };
          const fmtDiaMes = (dt) => dt ? dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '';

          const statusBadge = faturaDestaque?.status === 'vencida'
            ? <span style={{ color: '#EF4444', fontWeight: 600 }}>Vencida</span>
            : faturaDestaque?.status === 'fechada'
            ? <span style={{ color: '#F59E0B', fontWeight: 600 }}>Fechada</span>
            : faturaDestaque?.status === 'paga'
            ? <span style={{ color: '#10B981', fontWeight: 600 }}>Paga</span>
            : 'Aberta';

          return (
            <div className="ctn-card" key={c.id}>
              <div className="ctn-card-visual" style={{
                background: c.color
                  ? `linear-gradient(135deg, ${c.color} 0%, ${c.color}BB 100%)`
                  : 'linear-gradient(135deg, #1A1A2E 0%, #16213E 100%)',
              }}>
                <div className="ctn-card-visual-top">
                  <div className="ctn-card-visual-brand">
                    <BankLogo bank={c.bank || ''} name={c.name || ''} size={28}/>
                    <span>{c.name}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Icon.Wifi size={16}/>
                    <DotsMenu
                      align="left"
                      items={[
                        ...(faturasModal.length > 0 ? [
                          { id: 'pay', label: 'Pagar faturas', icon: 'Check', onClick: handlePay },
                        ] : []),
                        ...(bankValuesReady && faturaDestaque && !faturaPaga && !destaqueFutura ? [
                          { id: 'bank', label: 'Ajustar valor da fatura', icon: 'Edit', onClick: () => setUi({ editBanco: true }) },
                        ] : []),
                        { id: 'edit',   label: 'Editar cartão', icon: 'Edit',  onClick: () => { setEditCartao(c); setBancoForm(bancoDe(c)); setEditCartaoColor(c.color || '#1A1A2E'); setPvEditFechamento(String(c.diaFechamento || '')); setPvEditDue(String(c.diaVencimento || c.due || '')); } },
                        { id: 'delete', label: 'Excluir cartão',icon: 'Trash', danger: true, onClick: () => setDeleteTarget({ type: 'cartao', id: c.id, name: c.name }) },
                      ]}
                    />
                  </div>
                </div>
                {String(c.tag || '').replace(/[^\d]/g,'') ? <div className="ctn-card-visual-num">•••• {String(c.tag).replace(/[^\d]/g,'').slice(-4)}</div> : <div className="ctn-card-visual-num" aria-hidden="true"/>}
                <div className="ctn-card-visual-foot" style={{ justifyContent: 'flex-end' }}>
                  <div>
                    <div className="ctn-card-visual-lbl">Vence</div>
                    <div className="ctn-card-visual-val">{c.due}</div>
                  </div>
                </div>
              </div>

              <div className="ctn-card-info">
                <div className="ctn-card-fatura">
                  <div className="ctn-card-fatura-l">
                    <div className="ctn-stat-lbl">
                      {faturaDestaque
                        ? `Fatura de ${new Date(faturaDestaque.mesFatura + '-01T00:00:00').toLocaleDateString('pt-BR', { month: 'long', timeZone: 'UTC' })}`
                        : 'Sem fatura neste mês'}
                    </div>
                    <div className="ctn-card-fatura-val">{faturaDestaque ? fmtBRL(faturaValor) : '—'}</div>
                    <div className="ctn-card-fatura-meta">
                      {faturaDestaque
                        ? <span>
                            Status: {statusBadge}
                            {!faturaPaga && <> · Fecha {faturaDestaque.dtFechamento.toLocaleDateString('pt-BR', {day:'2-digit', month:'2-digit'})} · Vence {faturaDestaque.dtVencimento.toLocaleDateString('pt-BR', {day:'2-digit', month:'2-digit'})}</>}
                          </span>
                        : `Em dia neste mês · melhor compra: dia ${c.diaFechamento}`}
                    </div>
                    {faturaDestaque && !faturaPaga && valorBanco == null && (
                      <div className="ctn-card-fatura-meta">{faturaDestaque.txs.length} {faturaDestaque.txs.length === 1 ? 'compra' : 'compras'}</div>
                    )}
                    {valorBanco != null && (
                      <div className="ctn-card-fatura-meta">
                        {bancoCredito
                          ? <>O banco mostra crédito{valorBanco < 0 ? <> de {fmtBRL(-valorBanco)}</> : null}. Nada a pagar nesta fatura.</>
                          : 'Valor que o banco mostra'}
                        {' · '}Lançado no Fides: {fmtBRL(lancadoAberto)}
                        {Math.abs(lancadoAberto - valorBanco) > 0.005 && <> · diferença {fmtBRL(Math.abs(lancadoAberto - valorBanco))}</>}
                        <Dica titulo="Valor do banco × lançado">
                          A diferença costuma ser crédito na fatura (Pix antecipado, estorno) ou compra que o banco cobra em outra fatura. Se você lançou algo depois de salvar o valor do banco, confira e atualize o valor.
                        </Dica>
                      </div>
                    )}
                    {bankValuesReady && faturaDestaque && !faturaPaga && !destaqueFutura && (
                      <ValorBancoFatura
                        key={c.id + '|' + faturaDestaque.mesFatura}
                        valorBanco={valorBanco}
                        aberto={!!ui.editBanco}
                        onAbrir={() => setUi({ editBanco: !ui.editBanco })}
                        onSalvar={async (v) => {
                          const r = await setValorBancoFatura(c.id, faturaDestaque.mesFatura, v);
                          if (r.ok) { setUi({ editBanco: false }); toastBV && toastBV.success(v == null ? 'Valor do banco removido.' : 'Valor do banco salvo.'); }
                          else toastBV && toastBV.error('Não deu para salvar. Tente de novo.');
                          return r.ok;
                        }}/>
                    )}
                    {reciboPago != null && Math.abs(faturaLancada - reciboPago) > 0.005 && (
                      <div className="ctn-card-fatura-meta">
                        Lançado no app: {fmtBRL(faturaLancada)} · {fmtBRL(Math.abs(faturaLancada - reciboPago))} {faturaLancada > reciboPago ? 'a mais' : 'a menos'} que o valor pago
                        <Dica titulo="Pago × lançado">
                          O valor grande é o que você pagou. A diferença costuma ser crédito na fatura ou compra que o banco cobra em outra fatura.
                        </Dica>
                      </div>
                    )}
                    {faturaPaga && (
                      <div className="ctn-card-fatura-aviso" style={{ color: '#10B981', fontSize: '0.75rem', marginTop: 4 }}>
                        {faturaDestaque?.recibo
                          ? <>Paga {fmtBRL(Number(faturaDestaque.recibo.paid_value))}
                              {Number(faturaDestaque.recibo.gap) > 0 && <> · restante do cartão {fmtBRL(Number(faturaDestaque.recibo.gap))}</>}
                              {' · '}
                              <button className="fds-btn-ghost" style={{ padding: '0 4px', minHeight: 28, fontSize: '0.75rem' }}
                                      onClick={() => setPayModal({ cardId: c.id, cardName: c.name,
                                        faturas: [{ ...faturaDestaque, txs: faturaDestaque.txsAbertas || [], total: faturaDestaque.totalAberto || 0 }] })}>
                                {(faturaDestaque.txsAbertas || []).length > 0 ? 'incluir compras novas' : 'detalhes'}
                              </button></>
                          : 'Fatura paga.'}
                      </div>
                    )}
                    {faltouPagar > 0 && (
                      <div className="ctn-falta">
                        <strong>Faltou {fmtBRL(faltouPagar)}</strong> do valor do banco ({fmtBRL(faturaDestaque.valorBancoSalvo)}). O banco deve cobrar esse valor, com juros, na próxima fatura.
                      </div>
                    )}
                    {(faturaDestaque?.status === 'fechada' || faturaDestaque?.status === 'vencida') && (
                      <div className="ctn-card-fatura-aviso" style={{ color: faturaDestaque.status === 'vencida' ? '#EF4444' : '#F59E0B', fontSize: '0.75rem', marginTop: 4 }}>
                        {faturaDestaque.status === 'vencida' ? 'O vencimento já passou!' : `Fatura fechada. Vence dia ${faturaDestaque.dtVencimento.getDate()}.`}
                      </div>
                    )}
                  </div>
                  {faturaDestaque && !faturaPaga && !destaqueFutura && !bancoCredito ? (
                    <button className="fds-btn-primary" onClick={handlePay}>
                      <Icon.Check size={13}/> Pagar
                    </button>
                  ) : (
                    <span className="fds-status" style={{ padding: '7px 12px' }}>
                      {faturaPaga ? 'Paga' : destaqueFutura ? 'Ainda não fechou' : bancoCredito ? 'Nada a pagar' : 'Em dia'}
                    </span>
                  )}
                </div>

                <div className="ctn-card-limit">
                  <div className="ctn-card-limit-track">
                    <div className={`ctn-card-limit-fill ${over ? 'near' : ''}`}
                         style={{ width: `${Math.min(pct*100, 100)}%` }}/>
                  </div>
                  <div className="ctn-card-limit-meta">
                    <span>Limite comprometido <strong>{fmtBRL(c.used)}</strong>
                      <Dica titulo="Limite comprometido">
                        Soma das compras do cartão que ainda não foram pagas: a fatura atual e as parcelas das próximas faturas. É o que está ocupando o seu limite.
                      </Dica>
                    </span>
                    <span className="fds-muted">de {fmtBRL(c.limit)} · <strong>{fmtBRL(c.limit - c.used)}</strong> disponíveis</span>
                  </div>
                  <div className="fds-muted" style={{ fontSize: 12 }}>fatura atual + parcelas futuras</div>
                </div>

                {mesLista !== selectedMonth && (
                  <div className="ctn-card-outras-pills">
                    <button type="button" className="fds-chip" onClick={() => setUi({ mes: selectedMonth, todas: false })}>
                      Voltar para {nomeMesCurto(selectedMonth)}
                    </button>
                  </div>
                )}
                {faturasAPagar.length > 0 && (
                  <div className="ctn-card-outras">
                    <div className="ctn-card-outras-h">
                      <span>A pagar</span>
                      <strong>{fmtBRL(faturasAPagar.reduce((acc, f) => acc + (f.valorAPagar != null ? f.valorAPagar : f.total), 0))}</strong>
                    </div>
                    <div className="ctn-fat-lista" role="group" aria-label="Faturas a pagar">
                      {faturasAPagar.map(f => (
                        <button type="button" key={f.mesFatura}
                                className={'ctn-fat-linha' + (mesLista === f.mesFatura ? ' on' : '')}
                                aria-pressed={mesLista === f.mesFatura}
                                onClick={() => setUi({ mes: f.mesFatura, todas: false })}>
                          <span className={'ctn-fat-selo ' + (f.status === 'vencida' ? 'is-bad' : 'is-warn')}>{f.status === 'vencida' ? 'Atrasada' : 'Fechada'}</span>
                          <span className="ctn-fat-mes">{nomeMesLongoCard(f.mesFatura)} · {f.status === 'vencida' ? 'venceu' : 'vence'} {fmtDiaMes(f.dtVencimento)}</span>
                          <b>{fmtBRL(f.valorAPagar != null ? f.valorAPagar : f.total)}</b>
                        </button>
                      ))}
                    </div>
                    <button className="fds-btn-primary" style={{ marginTop: 8 }} onClick={handlePay}>
                      <Icon.Check size={13}/> Pagar
                    </button>
                  </div>
                )}
                {faturasProximas.length > 0 && (
                  <div className="ctn-card-outras">
                    <div className="ctn-card-outras-h">
                      <span>Próximas faturas</span>
                      <strong className="ctn-fat-neutro">{fmtBRL(faturasProximas.reduce((acc, f) => acc + f.total, 0))}</strong>
                    </div>
                    <div className="ctn-fat-lista" role="group" aria-label="Próximas faturas: ver as compras">
                      {faturasProximas.map(f => (
                        <button type="button" key={f.mesFatura}
                                className={'ctn-fat-linha' + (mesLista === f.mesFatura ? ' on' : '')}
                                aria-pressed={mesLista === f.mesFatura}
                                onClick={() => setUi({ mes: f.mesFatura, todas: false })}>
                          <span className="ctn-fat-selo is-info">{nomeMesCurto(f.mesFatura)}</span>
                          <span className="ctn-fat-mes">fecha {fmtDiaMes(f.dtFechamento)}</span>
                          <b>{fmtBRL(f.total)}</b>
                        </button>
                      ))}
                    </div>
                    <div className="fds-muted" style={{ fontSize: 12, marginTop: 4 }}>Ainda não fecharam: nada atrasado. São parcelas e compras já lançadas.</div>
                  </div>
                )}

                {faturaTxs.length > 0 && (
                  <details className="ctn-card-txs" open={mesLista !== selectedMonth || undefined}>
                    <summary>
                      Ver as {faturaTxs.length} {faturaTxs.length === 1 ? 'compra' : 'compras'} da fatura de {nomeMesLongoCard(mesLista)}
                    </summary>
                    <div className="ctn-card-txs-list">
                      {(verTodas ? faturaTxs : faturaTxs.slice(0, 8)).map((t, i) => (
                        <div className="ctn-card-tx" key={t._id || i}>
                          <CategoryAvatar cat={t.cat} size={22}/>
                          <span className="ctn-card-tx-desc">{t.desc}</span>
                          {t.sub && <span className="fds-mini-tag soft">{t.sub}</span>}
                          <span className="ctn-card-tx-d">{t.d}</span>
                          <span className="ctn-card-tx-val">{t.val > 0 ? '+' : '−'}R$ {Math.abs(t.val).toLocaleString('pt-BR',{minimumFractionDigits:2})}</span>
                        </div>
                      ))}
                      {faturaTxs.length > 8 && (
                        <button type="button" className="ctn-card-tx-more-btn" onClick={() => setUi({ todas: !verTodas })}>
                          {verTodas ? 'Mostrar menos' : `Ver todas as ${faturaTxs.length} compras`}
                        </button>
                      )}
                      {(verTodas || faturaTxs.length <= 8) && (
                        <div className="ctn-card-tx-total"><span>Total da fatura de {nomeMesLongoCard(mesLista)}</span><strong>{fmtBRL(totalLista)}</strong></div>
                      )}
                    </div>
                  </details>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* ─── Capítulo III · Distribuição ─── */}
      <ChapterMark roman="III" title="Distribuição"
                   caption="Como seu dinheiro está dividido entre as contas"/>
      <div className="stu-card ctn-dist" data-od-id="ctn-distribuicao">
        <div className="ctn-dist-bar">
          {accounts.map(a => {
            const w = totalPositivo > 0 ? (Math.max(0, a.balance || 0) / totalPositivo) * 100 : 0;
            return (
              <div key={a.id} className="ctn-dist-seg"
                   style={{ width: `${w}%`, background: a.color || '#888' }}
                   title={`${a.name}: ${w.toFixed(1)}%`}/>
            );
          })}
        </div>
        <div className="ctn-dist-rows">
          {accounts.map(a => {
            const pct = totalPositivo > 0 ? (Math.max(0, a.balance || 0) / totalPositivo) * 100 : 0;
            return (
              <div className="ctn-dist-row" key={a.id}>
                <span className="ctn-dist-dot" style={{ background: a.color || '#888' }}/>
                <span className="ctn-dist-name">{a.name}</span>
                <div className="ctn-dist-track">
                  <div className="ctn-dist-fill" style={{ width: `${pct}%`, background: a.color || '#888' }}/>
                </div>
                <span className="ctn-dist-pct">{pct.toFixed(1)}%</span>
                <span className="ctn-dist-val">{fmtBRL(a.balance)}</span>
              </div>
            );
          })}
        </div>
      </div>

      {payModal && cardInvoicesReady && (
        <PagarFaturaRealModal
          modal={payModal}
          accounts={accountsPicker}
          onClose={() => setPayModal(null)}
        />
      )}
      {payModal && !cardInvoicesReady && (
        <PagarFaturaModal
          modal={payModal}
          accounts={accountsPicker}
          onClose={() => setPayModal(null)}
          onConfirm={async ({ txIds, accountId }) => {
            const ok = await payCartaoFatura({ cartaoId: payModal.cardId, accountId, txIds });
            if (ok) setPayModal(null);
          }}
        />
      )}
    </div>
  );
}

Object.assign(window, { ContasStudio, CofreModal });
