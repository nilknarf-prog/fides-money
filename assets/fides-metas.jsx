// fides-metas.jsx — Studio "Metas" page (savings goals)

// ─── Ícones locais ────────────────────────────────────────────
const __metIco = (paths) => ({ size = 16, style, className }) =>
  React.createElement('svg', {
    width: size, height: size, viewBox: '0 0 24 24',
    fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round',
    style, className,
  }, paths);

const MetIcon = {
  Edit:  __metIco(React.createElement(React.Fragment, null,
    React.createElement('path', { d: 'M11 4H5a2 2 0 00-2 2v12a2 2 0 002 2h12a2 2 0 002-2v-6' }),
    React.createElement('path', { d: 'M17.5 2.5a2.12 2.12 0 013 3L12 14l-4 1 1-4 7.5-8.5z' }),
  )),
  Trash: __metIco(React.createElement(React.Fragment, null,
    React.createElement('polyline', { points: '3 6 5 6 21 6' }),
    React.createElement('path', { d: 'M19 6l-1 14H6L5 6M10 11v6M14 11v6M9 6V4h6v2' }),
  )),
  Trophy: __metIco(React.createElement(React.Fragment, null,
    React.createElement('path', { d: 'M6 2h12v6a6 6 0 01-12 0V2z' }),
    React.createElement('path', { d: 'M6 4H3a2 2 0 000 4h3M18 4h3a2 2 0 010 4h-3M12 14v4M8 22h8M12 14a6 6 0 000 0' }),
  )),
  Slider: __metIco(React.createElement(React.Fragment, null,
    React.createElement('line', { x1: '4', y1: '6', x2: '20', y2: '6' }),
    React.createElement('line', { x1: '4', y1: '12', x2: '20', y2: '12' }),
    React.createElement('line', { x1: '4', y1: '18', x2: '20', y2: '18' }),
    React.createElement('circle', { cx: '8', cy: '6', r: '2', fill: 'currentColor', stroke: 'none' }),
    React.createElement('circle', { cx: '16', cy: '12', r: '2', fill: 'currentColor', stroke: 'none' }),
    React.createElement('circle', { cx: '10', cy: '18', r: '2', fill: 'currentColor', stroke: 'none' }),
  )),
};

// ─── Capas (presets) ────────────────────────────────────────
// Mapa dos 16 ids bespoke (Plan 08-02) → SVG local. `cover` guardado no goal
// é `preset:<id>` (resolve aqui) OU URL pública do Storage (retorna direto).
const COVER_PRESETS = {
  viagem:        'assets/covers/viagem.svg',
  casa:          'assets/covers/casa.svg',
  carro:         'assets/covers/carro.svg',
  reserva:       'assets/covers/reserva.svg',
  educacao:      'assets/covers/educacao.svg',
  casamento:     'assets/covers/casamento.svg',
  bebe:          'assets/covers/bebe.svg',
  saude:         'assets/covers/saude.svg',
  aposentadoria: 'assets/covers/aposentadoria.svg',
  negocio:       'assets/covers/negocio.svg',
  tecnologia:    'assets/covers/tecnologia.svg',
  presente:      'assets/covers/presente.svg',
  natureza:      'assets/covers/natureza.svg',
  festa:         'assets/covers/festa.svg',
  investimento:  'assets/covers/investimento.svg',
  emergencia:    'assets/covers/emergencia.svg',
};

function resolveCoverUrl(cover) {
  if (!cover) return null;
  if (cover.startsWith('preset:')) return COVER_PRESETS[cover.slice('preset:'.length)] || null;
  return cover; // já é URL pública do Storage
}

// Guarda Infinity → 'sem prazo' em toda exibição textual derivada de mesesAteFim
// (meta sem prazo/aporte não tem mesesAteFim finito). Usado no hero, na strip
// "Maior meta" e na stat "Chega em" do vcard — a apresentação de meses nunca
// concatena a palavra sem passar por aqui.
function mesesLabel(mesesAteFim) {
  if (!Number.isFinite(mesesAteFim)) return 'sem prazo';
  const n = mesesAteFim;
  return `${n} ${n === 1 ? 'mês' : 'meses'}`;
}

// Auto-conclusão (D5): monta o patch de updateGoal a partir do novo saldo.
// Quando o saldo atinge/ultrapassa o alvo e a meta ainda não está concluída,
// soma completed+completed_at ao patch. NUNCA seta completed:false — conclusão
// é marco/evento, não estado derivado; queda de saldo depois de concluída não
// reabre a meta (decisão travada, ver 08-08-PLAN.md).
function patchComAutoConclusao(meta, novoAtual) {
  const patch = { current: novoAtual };
  if (novoAtual >= meta.alvo && !meta.completed) {
    patch.completed = true;
    patch.completed_at = new Date().toISOString();
  }
  return patch;
}

// Deriva o path (dentro do bucket goal-covers) a partir da URL pública, para
// permitir deleteGoalCover(path). Presets/null não têm objeto no Storage.
function coverStoragePath(url) {
  if (!url || typeof url !== 'string') return null;
  if (url.startsWith('preset:')) return null;
  const marker = '/goal-covers/';
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  return url.slice(idx + marker.length);
}

// ─── CoverPicker — seletor de capa (abas Galeria/Enviar foto) ────────
// Compartilhado por CriarMetaModal/AjustarPlanoModal. Estado (aba/valor/
// uploading) é controlado pelo modal pai (hooks-before-early-return); este
// componente é filho condicional (só existe enquanto o modal está `rendered`),
// então seu próprio useRef reseta naturalmente a cada abertura do modal.
function CoverPicker({ value, onChange, tab, onTabChange, uploading, onUploadingChange, userId, uploadGoalCover, deleteGoalCover, toast }) {
  const uploadedPathRef = React.useRef(null);

  const handleFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    onUploadingChange(true);
    try {
      const { url, path } = await uploadGoalCover(userId, file);
      const prevPath = uploadedPathRef.current;
      uploadedPathRef.current = path;
      onChange(url);
      if (prevPath) deleteGoalCover(prevPath); // limpa upload anterior desta mesma sessão (substituição antes de salvar)
    } catch (err) {
      toast.error(err?.message || 'Não foi possível enviar a imagem.');
    } finally {
      onUploadingChange(false);
    }
  };

  const removeSessionUpload = () => {
    if (uploadedPathRef.current) {
      deleteGoalCover(uploadedPathRef.current);
      uploadedPathRef.current = null;
    }
    onChange(null);
  };

  return (
    <div className="fds-field">
      <span>Capa</span>
      <div className="met-cover-picker">
        <div className="met-cover-picker-tabs">
          <button type="button" className={'met-cover-picker-tab' + (tab === 'galeria' ? ' on' : '')} onClick={() => onTabChange('galeria')}>Galeria</button>
          <button type="button" className={'met-cover-picker-tab' + (tab === 'foto' ? ' on' : '')} onClick={() => onTabChange('foto')}>Enviar foto</button>
        </div>

        {tab === 'galeria' ? (
          <div className="met-cover-picker-grid">
            {Object.keys(COVER_PRESETS).map(id => {
              const key = 'preset:' + id;
              const selected = value === key;
              return (
                <button
                  type="button"
                  key={id}
                  className={'met-cover-picker-opt' + (selected ? ' selected' : '')}
                  style={{ backgroundImage: `url(${COVER_PRESETS[id]})` }}
                  onClick={() => onChange(key)}
                  aria-label={id}
                  aria-pressed={selected}
                >
                  {selected && <span className="met-cover-picker-check"><Icon.Check size={12}/></span>}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="met-cover-picker-upload">
            {value && !value.startsWith('preset:') ? (
              <div className="met-cover-picker-preview" style={{ backgroundImage: `url(${value})` }}>
                {uploadedPathRef.current && (
                  <button type="button" className="met-cover-picker-remove" onClick={removeSessionUpload} aria-label="Remover foto enviada">
                    <Icon.X size={12}/>
                  </button>
                )}
              </div>
            ) : (
              <label className="met-cover-picker-dropzone">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFile}
                  disabled={uploading}
                  style={{ display: 'none' }}
                />
                {uploading ? 'Enviando…' : 'Escolher foto do dispositivo'}
              </label>
            )}
            <span className="met-cover-picker-hint">JPG, PNG ou WEBP · até 5MB</span>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── EmojiPicker — seletor visual de emoji (grid curado hand-rolled) ──
// SEM npm/<script> de terceiro — restrição Babel-standalone (sem build step).
// Controlado por value/onChange; usado por CriarMetaModal/AjustarPlanoModal.
// Componente isolado: seus próprios hooks (estado de aberto) ficam no seu
// próprio topo, sem early return — Rules of Hooks intactas.
const EMOJI_OPTIONS = [
  '🎯', '✈️', '🏠', '🚗', '💰', '🎓', '💍', '👶',
  '🏥', '🏖️', '🌴', '💻', '🎁', '🎉', '📈', '🚨',
  '🛟', '🏦', '💳', '🐷', '⛰️', '🏝️', '📱', '🎮',
  '📷', '🚲', '⛵', '🛋️', '🐶', '⚽', '🎸', '📚',
];

function EmojiPicker({ value, onChange }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);

  React.useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, [open]);

  return (
    <div className="fds-field met-emoji-select" ref={ref}>
      <span>Emoji</span>
      <button
        type="button"
        className="met-emoji-select-trigger"
        onClick={() => setOpen(v => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
      >
        {value || '🎯'}
      </button>
      {open && (
        <div className="met-emoji-select-grid" role="listbox">
          {EMOJI_OPTIONS.map(e => (
            <button
              type="button"
              key={e}
              className={'met-emoji-select-opt' + (value === e ? ' selected' : '')}
              onClick={() => { onChange(e); setOpen(false); }}
              aria-label={e}
              aria-pressed={value === e}
              style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
            >
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── MetDotsMenu — dropdown contextual das metas ──────────────
function MetDotsMenu({ items }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef(null);

  React.useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, [open]);

  return (
    <div className="met-dots-wrap" ref={ref}>
      <button
        className="fds-icon-btn"
        aria-label="Opções da meta"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(v => !v)}
        style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
      >
        <Icon.Dots size={16}/>
      </button>
      {open && (
        <div className="met-dots-dd" role="menu" onClick={e => e.stopPropagation()}>
          {items.map(item => {
            const Ic = item.icon ? (MetIcon[item.icon] || Icon[item.icon] || null) : null;
            return (
              <button
                key={item.id}
                role="menuitem"
                className={`met-dots-item${item.danger ? ' danger' : ''}`}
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

// ─── Modal: Aportar ───────────────────────────────────────────
function AportarModal({ open, meta, onConfirm, onClose }) {
  const [valor, setValor] = React.useState('');
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onClose);
  if (!rendered) return null;
  if (!meta) return null;
  const v = parseFloat(valor) || 0;
  const novoAtual = meta.atual + v;
  const novoPct = meta.alvo ? Math.min(1, novoAtual / meta.alvo) : 0;
  const faltamDepois = Math.max(0, meta.alvo - novoAtual);
  const novosMeses = meta.contribuicao > 0 ? Math.ceil(faltamDepois / meta.contribuicao) : Infinity;

  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow">Aporte</div>
            <div className="fds-modal-title">
              <span style={{ marginRight: 8 }}>{meta.emoji}</span>{meta.nome}
            </div>
          </div>
          <button className="fds-icon-btn" onClick={requestClose}><Icon.X size={16}/></button>
        </div>
        <div className="fds-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <label className="fds-field">
            <span>Valor a adicionar (R$)</span>
            <input
              className="fds-input"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="0,00"
              value={valor}
              onChange={e => setValor(e.target.value)}
              autoFocus
            />
          </label>

          {v > 0 && (
            <div className="met-aporte-preview">
              <div className="met-aporte-preview-bar">
                <div
                  className="met-aporte-preview-fill"
                  style={{
                    width: `${novoPct * 100}%`,
                    background: `linear-gradient(90deg, ${meta.tint}, color-mix(in oklab, ${meta.tint} 70%, black))`,
                    boxShadow: `0 0 10px ${meta.tint}66`,
                  }}
                />
                <div
                  className="met-aporte-preview-delta"
                  style={{ left: `${Math.min((meta.atual / meta.alvo) * 100, 98)}%` }}
                />
              </div>
              <div className="met-aporte-preview-stats">
                <div className="met-aporte-stat">
                  <span className="met-aporte-stat-lbl">Novo saldo</span>
                  <span className="met-aporte-stat-val" style={{ color: meta.tint }}>{fmtBRL(novoAtual)}</span>
                </div>
                <div className="met-aporte-stat">
                  <span className="met-aporte-stat-lbl">Progresso</span>
                  <span className="met-aporte-stat-val">{Math.round(novoPct * 100)}%</span>
                </div>
                <div className="met-aporte-stat">
                  <span className="met-aporte-stat-lbl">Chega em</span>
                  <span className="met-aporte-stat-val">
                    {novosMeses === Infinity ? '—' : `${novosMeses} ${novosMeses === 1 ? 'mês' : 'meses'}`}
                  </span>
                </div>
              </div>
              {novoPct >= 1 && (
                <div className="met-aporte-concluida">
                  🎉 Meta atingida com este aporte!
                </div>
              )}
            </div>
          )}
        </div>
        <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="fds-btn-ghost" onClick={requestClose}>Cancelar</button>
          <button
            className="fds-btn-primary"
            disabled={v <= 0}
            onClick={() => { if (v > 0) { onConfirm(v); requestClose(); } }}
            style={{ background: v > 0 ? meta.tint : undefined, opacity: v <= 0 ? 0.5 : 1 }}
          >
            <Icon.Check size={13}/> Confirmar aporte
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal: Criar meta (nova) ──────────────────────────────────
function CriarMetaModal({ open, onConfirm, onClose }) {
  const { userId, uploadGoalCover, deleteGoalCover } = useFides();
  const toast = window.FidesUI.useToast();

  // ─── Local state (declarado antes de qualquer early return — Rules of Hooks) ───
  const [coverTab,   setCoverTab]   = React.useState('galeria');
  const [coverValue, setCoverValue] = React.useState(null);
  const [uploading,  setUploading]  = React.useState(false);
  const [emojiValue, setEmojiValue] = React.useState('🎯');
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onClose);

  React.useEffect(() => {
    if (open) {
      setCoverTab('galeria');
      setCoverValue(null);
      setUploading(false);
      setEmojiValue('🎯');
    }
  }, [open]);

  if (!rendered) return null;
  const TINTS = ['#2D5A3D','#2C5282','#B45309','#7C3AED','#0F766E','#9B2C2C','#0891B2','#BE185D'];

  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow">Nova meta</div>
            <div className="fds-modal-title">Criar meta</div>
          </div>
          <button className="fds-icon-btn" onClick={requestClose}><Icon.X size={16}/></button>
        </div>
        <form
          className="fds-modal-body"
          onSubmit={e => {
            e.preventDefault();
            if (uploading) return;
            const fd = new FormData(e.target);
            onConfirm({
              nome:      fd.get('nome')      || '',
              descricao: fd.get('descricao') || '',
              emoji:     fd.get('emoji')     || '🎯',
              alvo:      parseFloat(fd.get('alvo')) || 0,
              prazo:     fd.get('prazo')     || null,
              tint:      fd.get('tint')      || '#00C37B',
              cover:     coverValue,
              atual:     parseFloat(fd.get('atual')) || 0,
            });
            requestClose();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '52px 1fr', gap: 12 }}>
            <EmojiPicker value={emojiValue} onChange={setEmojiValue}/>
            <input type="hidden" name="emoji" value={emojiValue}/>
            <label className="fds-field">
              <span>Nome da meta</span>
              <input className="fds-input" name="nome" required/>
            </label>
          </div>
          <label className="fds-field">
            <span>Descrição</span>
            <input className="fds-input" name="descricao" placeholder="Ex: Férias de julho 2027"/>
          </label>

          <CoverPicker
            value={coverValue} onChange={setCoverValue}
            tab={coverTab} onTabChange={setCoverTab}
            uploading={uploading} onUploadingChange={setUploading}
            userId={userId} uploadGoalCover={uploadGoalCover} deleteGoalCover={deleteGoalCover}
            toast={toast}
          />

          <div className="fds-modal-row two">
            <label className="fds-field">
              <span>Valor alvo (R$)</span>
              <input className="fds-input" name="alvo" type="number" step="0.01" min="0" required/>
            </label>
            <label className="fds-field">
              <span>Valor atual (R$)</span>
              <input className="fds-input" name="atual" type="number" step="0.01" min="0" defaultValue="0"/>
            </label>
          </div>
          <label className="fds-field">
            <span>Prazo</span>
            <input className="fds-input" name="prazo" type="date" min={new Date().toISOString().slice(0,10)}/>
          </label>
          <div className="fds-field">
            <span>Cor</span>
            <div className="met-tint-picker">
              {TINTS.map(t => (
                <label key={t} className="met-tint-opt">
                  <input type="radio" name="tint" value={t} defaultChecked={t === TINTS[0]} style={{ display: 'none' }}/>
                  <span className="met-tint-swatch" style={{ background: t }}>
                    {t === TINTS[0] && <Icon.Check size={12}/>}
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '12px 0 0' }}>
            <button type="button" className="fds-btn-ghost" onClick={requestClose} disabled={uploading}>Cancelar</button>
            <button type="submit" className="fds-btn-primary" disabled={uploading} style={{ opacity: uploading ? 0.6 : 1 }}>
              <Icon.Check size={13}/> Criar meta
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Modal: Ajustar plano (edição completa da meta) ───────────
function AjustarPlanoModal({ open, meta, onConfirm, onClose }) {
  const { userId, uploadGoalCover, deleteGoalCover } = useFides();
  const toast = window.FidesUI.useToast();

  // ─── Local state (declarado antes de qualquer early return — Rules of Hooks) ───
  const [coverTab,    setCoverTab]    = React.useState('galeria');
  const [coverValue,  setCoverValue]  = React.useState(null);
  const [uploading,   setUploading]   = React.useState(false);
  const [statusValue, setStatusValue] = React.useState(false);
  const [emojiValue,  setEmojiValue]  = React.useState('🎯');
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onClose);

  React.useEffect(() => {
    if (open && meta) {
      setCoverTab('galeria');
      setCoverValue(meta.cover || null);
      setUploading(false);
      setStatusValue(!!meta.completed);
      setEmojiValue(meta.emoji || '🎯');
    }
  }, [open, meta && meta.id]);

  if (!rendered) return null;
  if (!meta) return null;
  const TINTS = ['#2D5A3D','#2C5282','#B45309','#7C3AED','#0F766E','#9B2C2C','#0891B2','#BE185D'];

  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow">Editar</div>
            <div className="fds-modal-title">{meta.emoji} {meta.nome}</div>
          </div>
          <button className="fds-icon-btn" onClick={requestClose}><Icon.X size={16}/></button>
        </div>
        <form
          className="fds-modal-body"
          onSubmit={e => {
            e.preventDefault();
            if (uploading) return;
            const fd = new FormData(e.target);
            onConfirm({
              nome:      fd.get('nome')      || meta.nome,
              descricao: fd.get('descricao') ?? meta.descricao,
              emoji:     fd.get('emoji')     || meta.emoji,
              alvo:      parseFloat(fd.get('alvo')) || meta.alvo,
              prazo:     fd.get('prazo')     || null,
              tint:      fd.get('tint')      || meta.tint,
              cover:     coverValue,
              completed: statusValue,
            });
            requestClose();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '52px 1fr', gap: 12 }}>
            <EmojiPicker value={emojiValue} onChange={setEmojiValue}/>
            <input type="hidden" name="emoji" value={emojiValue}/>
            <label className="fds-field">
              <span>Nome da meta</span>
              <input className="fds-input" name="nome" defaultValue={meta.nome} required/>
            </label>
          </div>
          <label className="fds-field">
            <span>Descrição</span>
            <input className="fds-input" name="descricao" defaultValue={meta.descricao} placeholder="Ex: Férias de julho 2027"/>
          </label>

          <CoverPicker
            value={coverValue} onChange={setCoverValue}
            tab={coverTab} onTabChange={setCoverTab}
            uploading={uploading} onUploadingChange={setUploading}
            userId={userId} uploadGoalCover={uploadGoalCover} deleteGoalCover={deleteGoalCover}
            toast={toast}
          />

          <div className="fds-modal-row two">
            <label className="fds-field">
              <span>Valor alvo (R$)</span>
              <input className="fds-input" name="alvo" type="number" step="0.01" min="0" defaultValue={meta.alvo} required/>
            </label>
            <label className="fds-field">
              <span>Prazo</span>
              <input className="fds-input" name="prazo" type="date" min={new Date().toISOString().slice(0,10)} defaultValue={meta.prazo || ''}/>
            </label>
          </div>
          <div className="fds-field">
            <span>Status</span>
            <div className="fds-seg fds-seg-2">
              <button type="button" className={!statusValue ? 'on' : ''} onClick={() => setStatusValue(false)}>Ativa</button>
              <button type="button" className={statusValue ? 'on' : ''} onClick={() => setStatusValue(true)}>Concluída</button>
            </div>
          </div>
          <div className="fds-field">
            <span>Cor</span>
            <div className="met-tint-picker">
              {TINTS.map(t => (
                <label key={t} className="met-tint-opt">
                  <input type="radio" name="tint" value={t} defaultChecked={meta.tint === t} style={{ display: 'none' }}/>
                  <span className="met-tint-swatch" style={{ background: t }}>
                    {meta.tint === t && <Icon.Check size={12}/>}
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, padding: '12px 0 0' }}>
            <button type="button" className="fds-btn-ghost" onClick={requestClose} disabled={uploading}>Cancelar</button>
            <button type="submit" className="fds-btn-primary" disabled={uploading} style={{ opacity: uploading ? 0.6 : 1 }}>
              <Icon.Check size={13}/> Salvar alterações
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Modal: Confirmar exclusão ────────────────────────────────
function MetConfirmDeleteModal({ open, nome, onConfirm, onCancel }) {
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onCancel);
  if (!rendered) return null;
  const handleConfirm = () => { onConfirm(); requestClose(); };
  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} style={{ maxWidth: 400 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div className="fds-modal-title" style={{ color: 'var(--bad)' }}>
            <MetIcon.Trash size={16} style={{ marginRight: 8, verticalAlign: 'middle' }}/>
            Excluir meta
          </div>
          <button className="fds-icon-btn" onClick={requestClose}><Icon.X size={16}/></button>
        </div>
        <div className="fds-modal-body">
          <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.6, margin: 0 }}>
            Tem certeza que deseja excluir a meta <strong>"{nome}"</strong>? Esta ação não pode ser desfeita.
          </p>
        </div>
        <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="fds-btn-ghost" onClick={requestClose}>Cancelar</button>
          <button className="fds-btn-primary" style={{ background: 'var(--bad)' }} onClick={handleConfirm}>
            <MetIcon.Trash size={13}/> Excluir
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Painel: Simular renegociação ─────────────────────────────
function SimularPanel({ open, dívida, onClose }) {
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onClose);
  if (!rendered) return null;
  if (!dívida) return null;
  const parcelaAtual = Math.abs(dívida.val);
  const totalParcelas = parseInt(dívida.sub?.split('/')[1] || '12', 10);
  const parcelaAtualNum = parseInt(dívida.sub?.split('/')[0] || '1', 10);
  const restantes = totalParcelas - parcelaAtualNum + 1;
  const totalRestante = parcelaAtual * restantes;

  const [antecipacao, setAntecipacao] = React.useState(Math.round(totalRestante * 0.2));
  const reducaoJuros = 0.12;
  const economiaTotal = Math.round(antecipacao * reducaoJuros);
  const novoTotal = totalRestante - antecipacao - economiaTotal;
  const novaParcelaMensal = restantes > 1 ? Math.round((novoTotal) / (restantes - Math.ceil(antecipacao / parcelaAtual))) : 0;
  const reducaoMensal = Math.max(0, parcelaAtual - novaParcelaMensal);
  const mesesAntecipados = Math.ceil(antecipacao / parcelaAtual);

  const rows = [3, 6, 12].map(meses => ({
    meses,
    liberado: fmtBRL(reducaoMensal * meses),
    economia: fmtBRL(Math.round(antecipacao * reducaoJuros * (meses / restantes))),
  }));

  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} style={{ maxWidth: 500 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow">Calculadora</div>
            <div className="fds-modal-title">Simular antecipação</div>
          </div>
          <button className="fds-icon-btn" onClick={requestClose}><Icon.X size={16}/></button>
        </div>
        <div className="fds-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="met-simul-origem">
            <span className="met-simul-label">Dívida analisada</span>
            <span className="met-simul-nome">{dívida.desc}</span>
            <span className="met-simul-detalhe">
              {restantes} parcelas restantes de {fmtBRL(parcelaAtual)} · total {fmtBRL(totalRestante)}
            </span>
          </div>

          <div className="fds-field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
              <span className="fds-field-label">Quanto você anteciparia hoje</span>
              <strong style={{ fontFamily: 'var(--font-display)', fontSize: 18, letterSpacing: '-0.02em' }}>
                {fmtBRL(antecipacao)}
              </strong>
            </div>
            <input
              type="range"
              className="met-simul-slider"
              min={Math.round(parcelaAtual)}
              max={Math.round(totalRestante * 0.8)}
              step={Math.round(parcelaAtual / 2)}
              value={antecipacao}
              onChange={e => setAntecipacao(parseInt(e.target.value))}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
              <span>1 parcela</span>
              <span>80% da dívida</span>
            </div>
          </div>

          <div className="met-simul-resultado">
            <div className="met-simul-stat">
              <span className="met-simul-stat-lbl">Economia em juros</span>
              <span className="met-simul-stat-val ok">+{fmtBRL(economiaTotal)}</span>
            </div>
            <div className="met-simul-stat">
              <span className="met-simul-stat-lbl">Parcelas antecipadas</span>
              <span className="met-simul-stat-val">{mesesAntecipados} {mesesAntecipados === 1 ? 'mês' : 'meses'}</span>
            </div>
            <div className="met-simul-stat">
              <span className="met-simul-stat-lbl">Redução mensal</span>
              <span className="met-simul-stat-val ok">{fmtBRL(reducaoMensal)}/mês</span>
            </div>
          </div>

          <div className="met-simul-table">
            <div className="met-simul-table-head">
              <span>Horizonte</span><span>Dinheiro liberado</span><span>Economia acumulada</span>
            </div>
            {rows.map(r => (
              <div className="met-simul-table-row" key={r.meses}>
                <span>{r.meses} meses</span>
                <span className="ok">{r.liberado}</span>
                <span className="ok">{r.economia}</span>
              </div>
            ))}
          </div>

          <p className="met-simul-disclaimer">
            Simulação baseada em estimativa de 12% de economia sobre o valor antecipado. Consulte seu banco para condições exatas.
          </p>
        </div>
        <div className="fds-modal-foot" style={{ justifyContent: 'flex-end' }}>
          <button className="fds-btn-primary" onClick={requestClose}>Entendi</button>
        </div>
      </div>
    </div>
  );
}

// ─── Painel: Revisar assinaturas ──────────────────────────────
function RevisarPanel({ open, assinaturas, onClose }) {
  const [marcadas, setMarcadas] = React.useState([]);
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onClose);
  if (!rendered) return null;
  if (!assinaturas || assinaturas.length === 0) return null;
  const toggle = (id) => setMarcadas(prev =>
    prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
  );
  const economia = assinaturas
    .filter(t => marcadas.includes(t._id))
    .reduce((s, t) => s + Math.abs(t.val), 0);

  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow">Revisão</div>
            <div className="fds-modal-title">Assinaturas ativas</div>
          </div>
          <button className="fds-icon-btn" onClick={requestClose}><Icon.X size={16}/></button>
        </div>
        <div className="fds-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: 0, lineHeight: 1.5 }}>
            Marque os serviços que você considera cancelar. O valor que sobra vai direto para as suas metas.
          </p>
          <div className="met-revisar-list">
            {assinaturas.map(t => (
              <label key={t._id} className={`met-revisar-item${marcadas.includes(t._id) ? ' checked' : ''}`}>
                <input
                  type="checkbox"
                  checked={marcadas.includes(t._id)}
                  onChange={() => toggle(t._id)}
                  style={{ display: 'none' }}
                />
                <span className="met-revisar-check">
                  {marcadas.includes(t._id) && <Icon.Check size={12}/>}
                </span>
                <CategoryAvatar cat={t.cat} size={28}/>
                <span className="met-revisar-nome">{t.desc}</span>
                <div className="met-revisar-vals">
                  <span className="met-revisar-val-mes">{fmtBRL(Math.abs(t.val))}/mês</span>
                  <span className="met-revisar-val-ano">{fmtBRL(Math.abs(t.val) * 12)}/ano</span>
                </div>
              </label>
            ))}
          </div>
          {economia > 0 && (
            <div className="met-revisar-economia">
              <Icon.TrendUp size={14}/>
              <div className="met-revisar-economia-body">
                <span>Cancelando estes serviços, você libera</span>
                <div className="met-revisar-economia-nums">
                  <strong>{fmtBRL(economia)}/mês</strong>
                  <span className="met-revisar-economia-sep">·</span>
                  <strong className="met-revisar-economia-ano">{fmtBRL(economia * 12)}/ano</strong>
                </div>
                <span className="met-revisar-economia-sub">para as suas metas</span>
              </div>
            </div>
          )}
        </div>
        <div className="fds-modal-foot" style={{ justifyContent: 'flex-end' }}>
          <button className="fds-btn-ghost" onClick={requestClose}>Fechar</button>
          {economia > 0 && (
            <button className="fds-btn-primary" onClick={requestClose}>
              <Icon.Check size={13}/> Registrei, obrigado
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Painel: Aplicar (Tesouro Selic educativo) ────────────────
function AplicarPanel({ open, totalContas, onClose }) {
  const taxaMensal = 0.011;
  const meses = [3, 6, 12, 24];
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onClose);
  if (!rendered) return null;
  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow">Simulação</div>
            <div className="fds-modal-title">Tesouro Selic</div>
          </div>
          <button className="fds-icon-btn" onClick={requestClose}><Icon.X size={16}/></button>
        </div>
        <div className="fds-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: 0, lineHeight: 1.55 }}>
            Você tem <strong>{fmtBRL(totalContas)}</strong> parados nas contas do dia a dia (fora a reserva). O Tesouro Selic rende ~1,1% ao mês com liquidez diária — você resgata quando precisar.
          </p>
          <div className="met-aplicar-table">
            <div className="met-aplicar-head">
              <span>Prazo</span>
              <span>Rendimento estimado</span>
              <span>Total acumulado</span>
            </div>
            {meses.map(m => {
              const rendimento = totalContas * (Math.pow(1 + taxaMensal, m) - 1);
              return (
                <div className="met-aplicar-row" key={m}>
                  <span>{m < 12 ? `${m} meses` : m === 12 ? '1 ano' : '2 anos'}</span>
                  <span className="ok">+{fmtBRL(Math.round(rendimento))}</span>
                  <span>{fmtBRL(Math.round(totalContas + rendimento))}</span>
                </div>
              );
            })}
          </div>
          <div className="met-aplicar-aviso">
            <Icon.Sparkles size={13}/> Taxa baseada na Selic atual (~13% a.a.). Rentabilidade passada não garante retorno futuro.
          </div>
        </div>
        <div className="fds-modal-foot" style={{ justifyContent: 'flex-end' }}>
          <button className="fds-btn-primary" onClick={requestClose}>Entendi</button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal: Configurar distribuição de sobra ──────────────────
function ConfigurarModal({ open, sobra, metas, onConfirm, onClose }) {
  const [dist, setDist] = React.useState(() =>
    Object.fromEntries(metas.map(m => [m.id, '']))
  );
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onClose);
  if (!rendered) return null;
  const totalDistribuido = Object.values(dist).reduce((s, v) => s + (parseFloat(v) || 0), 0);
  const restante = sobra - totalDistribuido;

  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow">Distribuir sobra</div>
            <div className="fds-modal-title">Aumentar aportes</div>
          </div>
          <button className="fds-icon-btn" onClick={requestClose}><Icon.X size={16}/></button>
        </div>
        <div className="fds-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="met-config-sobra">
            <span>Sobra disponível</span>
            <strong style={{ color: restante >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{fmtBRL(restante)}</strong>
          </div>
          <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: 0, lineHeight: 1.5 }}>
            Distribua a sobra entre suas metas aumentando o aporte mensal de cada uma.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {metas.map(m => (
              <div key={m.id} className="met-config-row">
                <span className="met-config-emoji">{m.emoji}</span>
                <div className="met-config-meta">
                  <span className="met-config-nome">{m.nome}</span>
                  <span className="met-config-atual">aporte atual: {fmtBRL(m.contribuicao)}/mês</span>
                </div>
                <div className="met-config-input-wrap">
                  <span className="met-config-prefix">+R$</span>
                  <input
                    className="fds-input met-config-input"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0,00"
                    value={dist[m.id]}
                    onChange={e => setDist(prev => ({ ...prev, [m.id]: e.target.value }))}
                  />
                </div>
              </div>
            ))}
          </div>
          {restante < 0 && (
            <div className="met-config-aviso">
              <Icon.X size={12}/> Você distribuiu {fmtBRL(Math.abs(restante))} a mais do que a sobra disponível.
            </div>
          )}
        </div>
        <div className="fds-modal-foot" style={{ justifyContent: 'flex-end', gap: 8 }}>
          <button className="fds-btn-ghost" onClick={requestClose}>Cancelar</button>
          <button
            className="fds-btn-primary"
            disabled={restante < 0 || totalDistribuido === 0}
            onClick={() => { if (restante >= 0 && totalDistribuido > 0) { onConfirm(dist); requestClose(); } }}
            style={{ opacity: restante < 0 || totalDistribuido === 0 ? 0.5 : 1 }}
          >
            <Icon.Check size={13}/> Aplicar distribuição
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Modal: Em breve (placeholder de funcionalidades futuras) ─
function EmBreveModal({ open, onClose }) {
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onClose);
  if (!rendered) return null;
  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} style={{ maxWidth: 380 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div className="fds-modal-title">Em breve</div>
          <button className="fds-icon-btn" onClick={requestClose}><Icon.X size={16}/></button>
        </div>
        <div className="fds-modal-body">
          <p style={{ fontSize: 14, color: 'var(--ink-3)', lineHeight: 1.6, margin: 0 }}>
            Metas com salvamento chegam em breve. Por enquanto é só leitura.
          </p>
        </div>
        <div className="fds-modal-foot" style={{ justifyContent: 'flex-end' }}>
          <button
            className="fds-btn-primary"
            onClick={requestClose}
            style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
          >
            <Icon.Check size={13}/> Entendi
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── SaldoInlineEditor — quick "Atualizar saldo" inline no vcard (D6) ──
// ─── Fatia 5: meta ligada a cofres ─────────────────────────────
// "Cobre N meses" só em meses inteiros completos (2,86 → "2 meses"):
// arredonda para baixo, porque a reserva não cobre o 3º mês inteiro.
function fmtCobertura(x) {
  if (x == null || !isFinite(x)) return '—';
  const meses = Math.floor(x + 1e-9);
  if (meses < 1) return 'menos de 1 mês';
  return meses === 1 ? '1 mês' : `${meses} meses`;
}

// Dica "Otimizar": maior categoria do grupo Estilo de vida (supérfluos),
// pela média mensal nos mesmos meses fechados da base de essenciais.
// Lançamentos de fatura/cartão não são consumo real e ficam fora.
const CATS_NAO_CONSUMO = new Set(['cartao_de_credito', 'restante_cartao']);
function maiorSuperfluo(transactions, categories, meses) {
  if (!meses || !meses.length) return null;
  const alvo = new Set(meses);
  const soma = {};
  for (const t of transactions || []) {
    if (!t || t.isTransfer || !(Number(t.val) < 0)) continue;
    if (CATS_NAO_CONSUMO.has(t.cat)) continue;
    const c = (categories || {})[t.cat];
    if (!c || c.group !== 'estilo') continue;
    if (!alvo.has(txMonth(t))) continue;
    soma[t.cat] = (soma[t.cat] || 0) + Math.abs(Number(t.val));
  }
  const top = Object.entries(soma).sort((a, b) => b[1] - a[1])[0];
  if (!top) return null;
  const [cat, total] = top;
  return { cat, label: categories[cat].label || cat, media: total / meses.length, meses };
}

// Base de "despesas essenciais por mês" (alvo sugerido 6× e "cobre N meses").
// A regra vive em window.FidesCalc.essenciaisBase (fides-data.jsx), a mesma
// usada pelo assistente. O valor que o usuário digita vem do store
// (profiles.essenciais_mes; localStorage enquanto a coluna não existir).
function baseEssenciais(transactions, categories, manual, hoje) {
  return window.FidesCalc.essenciaisBase({ transactions, categories, hoje, manual });
}
// "Média de jul, set e out (ago ficou fora: poucos lançamentos)"
function textoBaseEss(b) {
  if (!b || b.media_calculada == null) return 'Ainda não há meses suficientes para calcular a média.';
  const fora = (b.meses_excluidos || []).filter(e => e.motivo === 'poucos_lancamentos').map(e => e.mes);
  const n = b.meses_da_media.length;
  return `Pelos lançamentos, a média de ${window.FidesCalc.listaMeses(b.meses_da_media)} é ${fmtBRL(b.media_calculada)}`
    + (n < 3 ? ` (com base em ${n} ${n === 1 ? 'mês' : 'meses'})` : '')
    + (fora.length ? `; ${window.FidesCalc.listaMeses(fora)} ficou fora por ter poucos lançamentos` : '')
    + '.';
}

function VincularCofresModal({ open, meta, onClose }) {
  const { accounts, goals, goalLinks, setGoalAccounts, updateGoal, transactions, categories, essenciaisManual, setEssenciaisManual } = useFides();
  const { rendered, closing, requestClose } = window.FidesUI.useModalClose(open, onClose);
  const lastRef = React.useRef(meta);
  if (meta) lastRef.current = meta;
  const m = lastRef.current;
  const [sel, setSel] = React.useState([]);
  const [busy, setBusy] = React.useState(false);
  const [essTxt, setEssTxt] = React.useState('');
  React.useEffect(() => {
    if (!open || !meta) return;
    setSel((goalLinks || []).filter(l => l.goal_id === meta.id).map(l => l.account_id));
    setBusy(false);
  }, [open, meta, goalLinks]);
  // Separado do efeito acima: um valor manual salvo (ex.: "Usar") atualiza o
  // campo sem desfazer a seleção de cofres ainda não salva.
  React.useEffect(() => {
    if (!open || !meta) return;
    const b = baseEssenciais(transactions, categories, essenciaisManual);
    setEssTxt(b && b.valor != null ? String(Math.round(b.valor)) : '');
  }, [open, meta, essenciaisManual]);
  if (!rendered || !m) return null;

  const nomeConta = (id) => { const a = (accounts || []).find(x => x.id === id); return a ? a.name : ''; };
  const donoDe = {};
  for (const l of goalLinks || []) if (l.goal_id !== m.id) donoDe[l.account_id] = l.goal_id;
  const nomeMeta = (id) => { const g = (goals || []).find(x => x.id === id); return g ? g.nome : 'outra meta'; };
  const candidatas = (accounts || []).filter(a => !isLivre(a));
  const total = sel.reduce((t, id) => t + (Number(((accounts || []).find(a => a.id === id) || {}).balance) || 0), 0);
  const base = baseEssenciais(transactions, categories, essenciaisManual);
  const media = base.media_calculada;
  const ess = parseFloat(String(essTxt).replace(/[^\d,]/g, '').replace(',', '.'));
  const alvoSugerido = ess > 0 ? Math.round(ess * 6) : null;
  // Vazio, zero ou igual à média (diferença < R$ 1) apaga o valor manual:
  // a base volta a seguir os lançamentos em vez de congelar a média.
  const gravarManual = async (v) => {
    const alvo = v > 0 && !(media != null && Math.abs(v - media) < 1) ? v : null;
    if ((alvo || null) === (essenciaisManual || null)) return true;
    const r = await setEssenciaisManual(alvo);
    if (r && r.ok === false) { window.FidesUI.toast.error('Não foi possível salvar as despesas essenciais.'); return false; }
    return true;
  };
  const toggle = (id) => setSel(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  async function salvar() {
    if (busy) return;
    setBusy(true);
    await gravarManual(ess);
    const res = await setGoalAccounts(m.id, sel);
    if (res && res.ok === false) {
      setBusy(false);
      window.FidesUI.toast.error(String(res.message || '').includes('goal_accounts_account_uk')
        ? 'Um desses cofres já alimenta outra meta.'
        : 'Não foi possível salvar. Nada foi alterado.');
      return;
    }
    window.FidesUI.toast.success(sel.length ? 'O valor da meta agora vem dos cofres' : 'A meta voltou a ser manual');
    requestClose();
  }

  return (
    <div className={"fds-modal-backdrop" + (closing ? " is-closing" : "")} onClick={requestClose}>
      <div className={"fds-modal" + (closing ? " is-closing" : "")} style={{ maxWidth: 440 }} onClick={e => e.stopPropagation()}>
        <div className="fds-modal-head">
          <div>
            <div className="fds-modal-eyebrow">De onde vem o valor</div>
            <div className="fds-modal-title">{m.emoji} {m.nome}</div>
          </div>
          <button className="fds-icon-btn" onClick={requestClose} aria-label="Fechar"><Icon.X size={16}/></button>
        </div>
        <div className="fds-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: 0, lineHeight: 1.5 }}>
            Marque os cofres que guardam o dinheiro desta meta. O valor passa a ser a soma dos saldos deles, sem precisar atualizar à mão.
            {' '}Sem nenhum marcado, a meta é manual{m.vinculada && m.atualManual != null ? ` e volta ao valor de ${fmtBRL(m.atualManual)}` : ''}.
          </p>
          {candidatas.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--muted)', padding: '8px 0' }}>
              Você ainda não tem cofre ou conta de reserva. Crie um em Contas, no menu ⋯ da conta, em "Criar cofre".
            </div>
          ) : (
            <div className="met-vinc-list">
              {candidatas.map(a => {
                const ocupado = donoDe[a.id];
                const pai = a.parentId ? nomeConta(a.parentId) : null;
                return (
                  <label key={a.id} className={'met-vinc-item' + (ocupado ? ' is-disabled' : '')}>
                    <input type="checkbox" checked={sel.includes(a.id)} disabled={!!ocupado} onChange={() => toggle(a.id)}/>
                    <span className="met-vinc-name">
                      {isReserva(a) ? '🔒 ' : '📈 '}{a.name}
                      <span className="met-vinc-sub">
                        {ocupado ? `já alimenta "${nomeMeta(ocupado)}"` : pai ? `dentro de ${pai}` : (isReserva(a) ? 'reserva' : 'investimento')}
                      </span>
                    </span>
                    <span className="met-vinc-bal">{fmtBRL(a.balance)}</span>
                  </label>
                );
              })}
            </div>
          )}
          {sel.length > 0 && (
            <div style={{ fontSize: 13, color: 'var(--ink)' }}>Valor da meta: <strong>{fmtBRL(total)}</strong> de {fmtBRL(m.alvo)}</div>
          )}
          <div className="met-vinc-sug" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
            <label className="fds-field" style={{ margin: 0 }}>
              <span>Despesas essenciais por mês (R$)</span>
              <input className="fds-input" inputMode="decimal" value={essTxt} placeholder="0"
                     onChange={e => setEssTxt(e.target.value)}/>
            </label>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.45 }}>
              {base.fonte === 'informado_pelo_usuario' ? 'Valor que você informou. ' : ''}
              {textoBaseEss(base)}{' '}
              Compras no cartão lançadas só como pagamento da fatura não entram nessa conta. Ajuste para o seu valor real; apagar o campo volta para a média.
            </div>
            {alvoSugerido != null && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>Alvo sugerido (6 meses): {fmtBRL(alvoSugerido)}</div>
                {Math.round(m.alvo) !== alvoSugerido && (
                  <button type="button" className="fds-btn-ghost"
                          onClick={() => { gravarManual(ess); updateGoal(m.id, { target: alvoSugerido }); }}>Usar</button>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="fds-modal-foot" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="fds-btn-ghost" onClick={requestClose}>Cancelar</button>
          <button className="fds-btn-primary" onClick={salvar} disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</button>
        </div>
      </div>
    </div>
  );
}

function SaldoInlineEditor({ meta, onConfirm }) {
  const [open, setOpen] = React.useState(false);
  const [valor, setValor] = React.useState('');

  const submit = () => {
    const v = parseFloat(valor);
    if (!isNaN(v) && v >= 0) onConfirm(v);
    setOpen(false);
  };

  if (!open) {
    return (
      <button
        type="button"
        className="vcard-saldo-toggle"
        onClick={(e) => { e.stopPropagation(); setValor(String(meta.atual)); setOpen(true); }}
        style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
      >
        <MetIcon.Slider size={12}/> Atualizar saldo
      </button>
    );
  }

  return (
    <div className="vcard-saldo-editor" onClick={(e) => e.stopPropagation()}>
      <span className="vcard-saldo-prefix">R$</span>
      <input
        className="fds-input vcard-saldo-input"
        type="number"
        step="0.01"
        min="0"
        autoFocus
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') setOpen(false); }}
      />
      <button type="button" className="vcard-saldo-confirm" onClick={submit} aria-label="Confirmar novo saldo">
        <Icon.Check size={12}/>
      </button>
      <button type="button" className="vcard-saldo-cancel" onClick={() => setOpen(false)} aria-label="Cancelar">
        <Icon.X size={12}/>
      </button>
    </div>
  );
}

// ─── MetasStudio ──────────────────────────────────────────────
function MetasStudio({ onAdd, onNav }) {
  const { transactions, monthTransactions, selectedMonth, monthLabel, isEmpty, goals, accounts, categories, essenciaisManual, addGoal, updateGoal, deleteGoal, deleteGoalCover, saldoLivre } = useFides();
  const today = new Date();

  // ─── Local state (declared unconditionally, before any early return — Rules of Hooks) ───
  const [emBreve,       setEmBreve]       = React.useState(false);
  const [simularDivida, setSimularDivida] = React.useState(null);
  const [revisarOpen,   setRevisarOpen]   = React.useState(false);
  const [aplicarOpen,   setAplicarOpen]   = React.useState(false);
  const [criarOpen,     setCriarOpen]     = React.useState(false);
  const [editTarget,    setEditTarget]    = React.useState(null);
  const [deleteTarget,  setDeleteTarget]  = React.useState(null);
  const [search,        setSearch]        = React.useState('');
  const [statusFilter,  setStatusFilter]  = React.useState('todas');
  const [aportarTarget, setAportarTarget] = React.useState(null);
  const [cofresTarget,  setCofresTarget]  = React.useState(null);   // fatia 5: ligar meta a cofres
  const [guardarModal,  setGuardarModal]  = React.useState(null);   // fatia 5: Aportar em meta ligada → Guardar no cofre

  if (isEmpty) return (
    <div className="fds-page stu-page">
      <CriarMetaModal open={criarOpen} onConfirm={(payload) => addGoal(payload)} onClose={() => setCriarOpen(false)}/>
      <div className="fds-empty-state">
        <div className="fds-empty-state-icon">🎯</div>
        <h2 className="fds-empty-state-title">Sem metas ainda</h2>
        <p className="fds-empty-state-lede">
          Crie sua primeira meta de poupança para acompanhar seu progresso financeiro.
        </p>
        <button className="fds-empty-state-btn" onClick={() => setCriarOpen(true)}>
          + Criar primeira meta
        </button>
      </div>
    </div>
  );
  const meses = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  const lbl = monthLabel(selectedMonth);

  // ─── Computed ──────────────────────────────────────────────
  const computed = goals.map(m => {
    const faltam = Math.max(0, m.alvo - m.atual);
    const pct = m.alvo ? Math.min(1, m.atual / m.alvo) : 0;
    const mesesAteFim = m.contribuicao > 0 ? Math.ceil(faltam / m.contribuicao) : Infinity;
    const fim = new Date(today.getFullYear(), today.getMonth() + mesesAteFim, 1);
    const fimLabel = mesesAteFim === Infinity ? '—' : `${meses[fim.getMonth()]} ${fim.getFullYear()}`;
    const [cmes, cano] = m.criadaEm.split('/').map(s => parseInt(s, 10));
    const mesesDesdeInicio = (today.getFullYear() - cano) * 12 + (today.getMonth() + 1 - cmes);
    const aporteEsperado = mesesDesdeInicio * m.contribuicao;
    return { ...m, faltam, pct, mesesAteFim, fimLabel, mesesDesdeInicio, aporteEsperado };
  });

  // ─── Filtro client-side (busca + status) — alimenta o grid do Capítulo I ───
  const termoBusca = search.trim().toLowerCase();
  const metasFiltradas = computed.filter(m => {
    const porStatus = statusFilter === 'todas' ? true
      : statusFilter === 'concluidas' ? !!m.completed
      : !m.completed; // 'ativas'
    if (!porStatus) return false;
    if (!termoBusca) return true;
    const alvo = `${m.nome || ''} ${m.descricao || ''}`.toLowerCase();
    return alvo.includes(termoBusca);
  });
  const metasConcluidas = computed.filter(m => !!m.completed);

  const totalGuardado = goals.reduce((s, m) => s + m.atual, 0);
  const totalAlvo     = goals.reduce((s, m) => s + m.alvo, 0);
  // 19-01b: "em curso" = não concluídas. O aporte é PLANEJADO (o app não move
  // dinheiro sozinho); conta só metas em curso com valor mensal > 0.
  const emCurso       = computed.filter(m => !m.completed);
  const comAporte     = emCurso.filter(m => (Number(m.contribuicao) || 0) > 0);
  const ligadasCofre  = emCurso.filter(m => m.vinculada);
  const totalAporte   = comAporte.reduce((s, m) => s + (Number(m.contribuicao) || 0), 0);
  const plMeta = (n) => `${n} ${n === 1 ? 'meta' : 'metas'}`;
  const captionEmCurso = `${plMeta(emCurso.length)} em curso`
    + (ligadasCofre.length ? ` · ${ligadasCofre.length} ${ligadasCofre.length === 1 ? 'ligada' : 'ligadas'} a cofres` : '')
    + (comAporte.length ? ` · ${comAporte.length} com aporte mensal` : '');
  const aporteTag = totalAporte > 0
    ? `planejado em ${plMeta(comAporte.length)} · você faz o aporte`
    : ligadasCofre.length
      ? `nenhuma meta com valor mensal · ${ligadasCofre.length === 1 ? ligadasCofre[0].nome + ' acompanha' : 'as metas ligadas acompanham'} o saldo dos cofres`
      : 'nenhum aporte definido';
  const pctMedio      = totalAlvo ? (totalGuardado / totalAlvo) : 0;
  const maior         = [...computed].sort((a, b) => b.alvo - a.alvo)[0];
  const proxima       = [...computed].sort((a, b) => a.mesesAteFim - b.mesesAteFim)[0];
  const { int, dec }  = splitBRL(totalGuardado);

  // Dados para os painéis "Como acelerar"
  const dividaParcelada  = transactions.find(t => t.sub && t.cat === 'divida' && t.status === 'pendente');
  const assinaturas      = monthTransactions.filter(t => t.cat === 'assinaturas');
  // Só o dinheiro livre: a dica "aplique no Tesouro" nunca deve sugerir mexer
  // na reserva de emergência (contas com finalidade 'reserva'/'investimento').
  const totalContas      = Number(saldoLivre) || 0;
  const baseEss          = baseEssenciais(transactions, categories, essenciaisManual, today);
  const mediaEssencial   = baseEss.valor;
  // Aportar numa meta ligada: o dinheiro vai para o cofre (transferência), não para goals.current.
  const aportarNaMeta = (m) => {
    if (!m.vinculada) { setAportarTarget(m); return; }
    const cofre = (accounts || []).find(a => (m.contasVinculadas || []).includes(a.id) && a.parentId);
    const pai = cofre && (accounts || []).find(a => a.id === cofre.parentId);
    if (cofre && pai && window.CofreModal) { setGuardarModal({ mode: 'guardar', parent: pai, cofre }); return; }
    window.FidesUI.toast.info('Para aportar, transfira para o cofre em Contas ou Transações.');
  };
  // Movimentação (transferência / pagamento de fatura, isTransfer) não é
  // receita nem despesa — senão a fatura conta em dobro e "transferencia"
  // vira "maior categoria". Mesmo critério dos KPIs do DashboardStudio.
  const txResultado      = monthTransactions.filter(t => !t.isTransfer);
  const receitas         = txResultado.filter(t => t.val > 0).reduce((s,t) => s + t.val, 0);
  const despesas         = txResultado.filter(t => t.val < 0).reduce((s,t) => s + Math.abs(t.val), 0);
  const sobra            = receitas - despesas - totalAporte;
  const mesesSuperfluo   = (baseEss.meses_da_media && baseEss.meses_da_media.length)
    ? baseEss.meses_da_media : window.FidesCalc.mesesFechados(today, 3).reverse();
  const superfluo        = maiorSuperfluo(transactions, categories, mesesSuperfluo);

  return (
    <div className="fds-page stu-page" data-od-id="metas">

      {/* ─── Em breve overlay ─── */}
      <EmBreveModal open={emBreve} onClose={() => setEmBreve(false)}/>

      {/* ─── Meta CRUD modals ─── */}
      <CriarMetaModal open={criarOpen} onConfirm={(payload) => addGoal(payload)} onClose={() => setCriarOpen(false)}/>
      <AjustarPlanoModal
        open={!!editTarget}
        meta={editTarget}
        onConfirm={(patch) => {
          const wasCompleted = !!editTarget.completed;
          const isCompleted  = !!patch.completed;
          let completedAt = editTarget.completedAt || null;
          if (isCompleted && !wasCompleted) completedAt = new Date().toISOString();
          if (!isCompleted) completedAt = null;

          updateGoal(editTarget.id, {
            name: patch.nome,
            target: Number(patch.alvo) || 0,
            target_date: patch.prazo || null,
            description: patch.descricao || '',
            emoji: patch.emoji,
            tint: patch.tint,
            image_url: patch.cover || null,
            completed: isCompleted,
            completed_at: completedAt,
          });

          // Capa antiga era um upload próprio (não preset) e foi trocada → limpa do Storage
          const oldPath = coverStoragePath(editTarget.cover);
          if (oldPath && patch.cover !== editTarget.cover) deleteGoalCover(oldPath);
        }}
        onClose={() => setEditTarget(null)}
      />
      <MetConfirmDeleteModal
        open={!!deleteTarget}
        nome={deleteTarget?.nome}
        onConfirm={() => {
          deleteGoal(deleteTarget.id);
          const path = coverStoragePath(deleteTarget.cover);
          if (path) deleteGoalCover(path);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
      <VincularCofresModal open={!!cofresTarget} meta={cofresTarget} onClose={() => setCofresTarget(null)}/>
      {window.CofreModal && <window.CofreModal modal={guardarModal} onClose={() => setGuardarModal(null)}/>}
      <AportarModal
        open={!!aportarTarget}
        meta={aportarTarget}
        onConfirm={(valor) => updateGoal(aportarTarget.id, patchComAutoConclusao(aportarTarget, aportarTarget.atual + valor))}
        onClose={() => setAportarTarget(null)}
      />

      {/* ─── Read-only panels ─── */}
      <SimularPanel open={!!simularDivida} dívida={simularDivida} onClose={() => setSimularDivida(null)}/>
      <RevisarPanel open={revisarOpen} assinaturas={assinaturas} onClose={() => setRevisarOpen(false)}/>
      <AplicarPanel open={aplicarOpen} totalContas={totalContas} onClose={() => setAplicarOpen(false)}/>

      {/* ─── Empty state when no goals ─── */}
      {goals.length === 0 ? (
        <div className="fds-empty-state">
          <div className="fds-empty-state-icon">🎯</div>
          <h2 className="fds-empty-state-title">Nenhuma meta ainda</h2>
          <p className="fds-empty-state-lede">
            Crie sua primeira meta de poupança e acompanhe o caminho até ela.
          </p>
          <button
            className="fds-empty-state-btn"
            onClick={() => setCriarOpen(true)}
            style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
          >
            + Nova meta
          </button>
        </div>
      ) : (
        <>
          {/* ─── Editorial hero (identidade própria — D3) ─── */}
          <section className="met-hero" data-od-id="met-hero">
            <div className="stu-hero-eyebrow">
              <Icon.Goal size={11}/>
              metas · {emCurso.length} em curso
            </div>
            <h2 className="stu-hero-headline">
              Você guardou{' '}
              <span className="stu-hero-amt">
                <span className="cur">R$</span>
                <span className="int">{int}</span>
                <span className="dec">,{dec}</span>
              </span>{' '}
              para os seus sonhos.
            </h2>
            <p className="stu-hero-lede">
              {emCurso.length === 1 ? 'É' : 'São'} <strong className="stu-num">{emCurso.length} {emCurso.length === 1 ? 'meta ativa' : 'metas ativas'}</strong> somando{' '}
              <strong className="stu-num">{fmtBRL(totalAlvo)}</strong> de alvo —{' '}
              <strong className="stu-num">{Math.round(pctMedio * 100)}% do caminho</strong> já foi.{' '}
              {totalAporte > 0 && <>Você planejou guardar <strong className="stu-num">{fmtBRL(totalAporte)}</strong> por mês para isso. </>}
              A próxima a chegar é <strong className="stu-num">{proxima?.nome}</strong>
              {Number.isFinite(proxima?.mesesAteFim)
                ? <>, em <span className="stu-pos">{mesesLabel(proxima?.mesesAteFim)}</span></>
                : <>, sem previsão de chegada</>}.
            </p>
            <div className="stu-hero-strip" data-od-id="met-hero-strip">
              <div className="stu-metric">
                <div className="stu-metric-lbl">Guardado</div>
                <div className="stu-metric-val pos">{fmtBRL(totalGuardado)}</div>
                <div className="stu-metric-tag" style={{ color: 'var(--muted)' }}>
                  <Icon.Sparkles size={11}/> {Math.round(pctMedio * 100)}% de {fmtBRL(totalAlvo, { compact: true })}
                </div>
              </div>
              <div className="stu-metric-sep"/>
              <div className="stu-metric">
                <div className="stu-metric-lbl">Aporte mensal planejado</div>
                <div className="stu-metric-val">{fmtBRL(totalAporte)}</div>
                <div className="stu-metric-tag" style={{ color: 'var(--muted)' }}>
                  {aporteTag}
                  <window.FidesUI.Dica titulo="Aporte mensal planejado">
                    É quanto você planejou guardar por mês nas metas. O app não move dinheiro sozinho: você registra cada aporte. Metas ligadas a cofres acompanham o saldo dos cofres.
                  </window.FidesUI.Dica>
                </div>
              </div>
              <div className="stu-metric-sep"/>
              <div className="stu-metric">
                <div className="stu-metric-lbl">Maior meta</div>
                <div className="stu-metric-val">{maior?.nome.split(' ').slice(0, 2).join(' ')}</div>
                <div className="stu-metric-tag">
                  <Icon.Goal size={11}/> {fmtBRL(maior?.alvo)} · {mesesLabel(maior?.mesesAteFim)}
                </div>
              </div>
              <div className="stu-metric-sep"/>
              <div className="stu-metric">
                <div className="stu-metric-lbl">Próxima a chegar</div>
                <div className="stu-metric-val pos">{proxima?.nome.split(' ').slice(0, 2).join(' ')}</div>
                <div className="stu-metric-tag" style={{ color: 'var(--accent-bright)' }}>
                  <Icon.Clock size={11}/> {proxima?.fimLabel}
                </div>
              </div>
            </div>
          </section>

          {/* ─── Barra de controles: busca + filtro de status + Nova meta ─── */}
          <div className="met-controls" data-od-id="met-controls" data-status-filter={statusFilter}>
            <div className="fds-tx-v2-search">
              <Icon.Search size={14} style={{ opacity: 0.5 }}/>
              <input className="fds-tx-v2-search-input"
                     placeholder="Buscar por nome ou descrição…"
                     value={search}
                     onChange={(e) => setSearch(e.target.value)}/>
              {search && (
                <button type="button" className="fds-tx-v2-search-clear" aria-label="Limpar busca"
                        onClick={() => setSearch('')}>
                  <Icon.X size={13}/>
                </button>
              )}
            </div>
            <div className="fds-seg fds-seg-3">
              {[['todas','Todas'], ['ativas','Ativas'], ['concluidas','Concluídas']].map(([k, l]) => (
                <button key={k} className={statusFilter === k ? 'on' : ''} onClick={() => setStatusFilter(k)}>
                  {l}
                </button>
              ))}
            </div>
            <button
              className="fds-btn-primary met-controls-nova"
              onClick={() => setCriarOpen(true)}
              style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
            >
              <Icon.Plus size={13}/> Nova meta
            </button>
          </div>

          {/* ─── Capítulo I · Em curso ─── */}
          <ChapterMark roman="I" title="Em curso"
                       caption={captionEmCurso}/>
          {metasFiltradas.length === 0 ? (
            <div className="stu-card met-done" data-od-id="met-grid-empty">
              <div className="met-done-empty">Nenhuma meta encontrada para essa busca.</div>
            </div>
          ) : (
          <div className="met-grid" data-od-id="met-grid">
            {metasFiltradas.map((m) => {
              const coverUrl = resolveCoverUrl(m.cover);
              const coberta = m.vinculada && m.alvo > 0 && m.atual >= m.alvo;
              const mesesCobertos = m.vinculada && mediaEssencial ? m.atual / mediaEssencial : null;
              const statsPair = m.vinculada
                ? [
                    { lbl: 'Cobre', val: fmtCobertura(mesesCobertos), sub: mesesCobertos != null ? 'de despesas essenciais' : null },
                    { lbl: 'Vem de', val: `${(m.contasVinculadas || []).length} ${(m.contasVinculadas || []).length > 1 ? 'cofres' : 'cofre'}` },
                  ]
                : m.completed
                ? [
                    { lbl: 'Guardado',      val: fmtBRL(m.atual) },
                    { lbl: 'Concluída em',  val: m.completedAt ? new Date(m.completedAt).toLocaleDateString('pt-BR') : '—' },
                  ]
                : [
                    { lbl: 'Aporte mensal', val: fmtBRL(m.contribuicao) },
                    { lbl: 'Chega em',      val: mesesLabel(m.mesesAteFim), sub: m.fimLabel },
                  ];
              return (
                <div className="vcard" key={m.id}>
                  <div
                    className="vcard-cover"
                    style={coverUrl
                      ? { backgroundImage: `url(${coverUrl})` }
                      : { background: `linear-gradient(135deg, ${m.tint}66, ${m.tint}14)` }}
                  >
                    <div className="vcard-cover-scrim"/>
                    <div className="vcard-overlay">
                      <div className="vcard-overlay-top">
                        <span className={`vcard-pill${(m.vinculada ? coberta : m.completed) ? ' done' : ''}`}>
                          {m.vinculada ? (coberta ? '🔒 Coberta' : '🔒 Cofres') : m.completed ? 'Concluída' : 'Ativa'}
                        </span>
                        <MetDotsMenu items={[
                          { id: 'editar',   label: 'Editar meta',           icon: 'Edit',   onClick: () => setEditTarget(m) },
                          { id: 'cofres',   label: m.vinculada ? 'Cofres desta meta' : 'Ligar a cofres', icon: 'Slider', onClick: () => setCofresTarget(m) },
                          // Meta ligada a cofres é permanente (reserva): status vem do saldo, não de "concluir".
                          ...(m.vinculada ? [] : [{ id: 'concluir', label: 'Marcar como concluída', icon: 'Trophy', onClick: () => updateGoal(m.id, { completed: true, completed_at: new Date().toISOString() }) }]),
                          { id: 'excluir',  label: 'Excluir meta',          icon: 'Trash',  danger: true, onClick: () => setDeleteTarget(m) },
                        ]}/>
                      </div>
                      <div className="vcard-overlay-bottom">
                        <span className="vcard-chip" style={{ background: m.tint + '33', borderColor: m.tint + '55' }}>
                          {m.emoji}
                        </span>
                        <div className="vcard-overlay-text">
                          <div className="vcard-name">{m.nome}</div>
                          <div className="vcard-desc">{m.descricao}</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="vcard-body">
                    <div className="met-card-amounts">
                      <div className="met-card-current">
                        <span className="met-card-cur">R$</span>
                        <span className="met-card-int">{Math.floor(m.atual).toLocaleString('pt-BR')}</span>
                      </div>
                      <div className="met-card-alvo">
                        de <strong>{fmtBRL(m.alvo)}</strong>
                      </div>
                    </div>

                    <div className="met-card-bar">
                      <div className="met-card-bar-track">
                        <div className="met-card-bar-fill"
                             style={{ width: `${m.pct * 100}%`,
                                      background: `linear-gradient(90deg, ${m.tint}, color-mix(in oklab, ${m.tint} 70%, black))`,
                                      boxShadow: `0 0 10px ${m.tint}66` }}/>
                      </div>
                      <div className="met-card-bar-foot">
                        <span className="met-card-pct" style={{ color: m.tint }}>{Math.round(m.pct * 100)}%</span>
                        <span className="met-card-faltam">faltam <strong>{fmtBRL(m.faltam)}</strong></span>
                      </div>
                    </div>

                    <div className="met-card-stats">
                      {statsPair.map(s => (
                        <div className="met-stat" key={s.lbl}>
                          <div className="met-stat-lbl">{s.lbl}</div>
                          <div className="met-stat-val">
                            {s.val}
                            {s.sub && <span className="met-stat-sub">{s.sub}</span>}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="vcard-actions">
                      {m.vinculada ? (
                        <button type="button" className="vcard-saldo-toggle" onClick={() => setCofresTarget(m)}
                                style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}>
                          🔒 O valor vem dos cofres
                        </button>
                      ) : (
                        <SaldoInlineEditor
                          meta={m}
                          onConfirm={(novoValor) => updateGoal(m.id, patchComAutoConclusao(m, novoValor))}
                        />
                      )}
                      <div className="vcard-actions-row">
                        <button
                          className="met-card-aportar"
                          style={{ background: m.tint, touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
                          onClick={() => aportarNaMeta(m)}
                        >
                          <Icon.Plus size={13}/> {m.vinculada ? 'Guardar' : 'Aportar'}
                        </button>
                        <button
                          className="fds-btn-ghost"
                          onClick={() => setEditTarget(m)}
                          style={{ touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent' }}
                        >
                          <Icon.Settings size={13}/> Ajustar plano
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}

          {/* ─── Capítulo II · Como acelerar ─── */}
          <ChapterMark roman="II" title="Como acelerar"
                       caption={`Sugestões inteligentes baseadas em ${lbl.long}`}/>
          <div className="met-tips" data-od-id="met-dicas">
            {(() => {
              const tips = [];

              if (dividaParcelada) {
                const parcelaTotal = parseInt(dividaParcelada.sub.split('/')[1], 10);
                const economia = Math.round(Math.abs(dividaParcelada.val) * parcelaTotal * 0.12);
                const liberar  = Math.round(Math.abs(dividaParcelada.val) * 0.33);
                tips.push({
                  id: 'reneg', icon: 'Refresh', color: 'var(--accent)', bg: 'var(--accent-soft)',
                  title: `Renegociar ${dividaParcelada.desc}`,
                  desc: <>Parcela atual <strong>{fmtBRL(Math.abs(dividaParcelada.val))}</strong> em <strong>{parcelaTotal} meses</strong>. Antecipando uma parte, economiza ~<strong>{fmtBRL(economia)}</strong> em juros e libera <strong>{fmtBRL(liberar)}/mês</strong>.</>,
                  amt: `+${fmtBRL(liberar)}/mês`,
                  cta: 'Simular',
                  onClick: () => setSimularDivida(dividaParcelada),
                });
              }

              if (assinaturas.length > 0) {
                const totalAssin = assinaturas.reduce((s, t) => s + Math.abs(t.val), 0);
                const maiorAssin = assinaturas.reduce((mx, t) => Math.abs(t.val) > Math.abs(mx.val) ? t : mx, assinaturas[0]);
                tips.push({
                  id: 'assin', icon: 'Sparkles', color: '#B45309', bg: '#FEF0D6',
                  title: 'Revisar assinaturas',
                  desc: <>Você gasta <strong>{fmtBRL(totalAssin)}/mês</strong> em <strong>{assinaturas.length} {assinaturas.length === 1 ? 'serviço' : 'serviços'}</strong>. Cortar <strong>{maiorAssin.desc}</strong> libera <strong>{fmtBRL(Math.abs(maiorAssin.val))}</strong> direto para suas metas.</>,
                  amt: `+${fmtBRL(Math.abs(maiorAssin.val))}/mês`,
                  cta: 'Revisar',
                  onClick: () => setRevisarOpen(true),
                });
              }

              if (totalContas > 3000) {
                const rendimento = Math.round(totalContas * 0.011);
                tips.push({
                  id: 'tesouro', icon: 'TrendUp', color: '#0F766E', bg: '#0F766E22',
                  title: 'Render dinheiro parado',
                  desc: <>Você tem <strong>{fmtBRL(totalContas)}</strong> nas contas do dia a dia (fora a reserva). Aplicando em Tesouro Selic, renderia <strong>~{fmtBRL(rendimento)}/mês</strong> sem perder liquidez.</>,
                  amt: `+${fmtBRL(rendimento)}/mês`,
                  cta: 'Aplicar',
                  onClick: () => setAplicarOpen(true),
                });
              }

              if (superfluo && tips.length < 3) {
                const corte = superfluo.media * 0.2;
                tips.push({
                  id: 'cat', icon: 'Goal', color: '#7C3AED', bg: '#7C3AED22',
                  title: `Otimizar ${superfluo.label}`,
                  desc: <>Entre os gastos de estilo de vida, <strong>{superfluo.label}</strong> é o que mais pesa: média de <strong>{fmtBRL(superfluo.media)}/mês</strong> em {window.FidesCalc.listaMeses(superfluo.meses)}. Cortar 20% libera <strong>{fmtBRL(corte)}/mês</strong> para as metas.</>,
                  amt: `+${fmtBRL(corte)}/mês`,
                  cta: 'Estudar',
                  onClick: () => onNav?.('orcamento'),
                });
              }

              if (sobra > 200 && tips.length < 3) {
                tips.push({
                  id: 'aporte', icon: 'TrendUp', color: 'var(--ok)', bg: 'var(--ok-soft)',
                  title: 'Aumentar aporte mensal',
                  desc: <>Depois das despesas e aportes atuais, sobram <strong>{fmtBRL(sobra)}</strong>. Redistribuir metade entre as metas antecipa a chegada de todas elas.</>,
                  amt: `+${fmtBRL(sobra * 0.5)}/mês`,
                  cta: 'Configurar',
                  onClick: () => setEmBreve(true),
                });
              }

              return tips.slice(0, 3).map(t => {
                const Ic = Icon[t.icon] || Icon.Sparkles;
                return (
                  <div className="met-tip" key={t.id}>
                    <div className="met-tip-icon" style={{ background: t.bg, color: t.color }}>
                      <Ic size={18}/>
                    </div>
                    <div className="met-tip-body">
                      <div className="met-tip-title">{t.title}</div>
                      <div className="met-tip-desc">{t.desc}</div>
                      <div className="met-tip-foot">
                        <span className="met-tip-amt">{t.amt}</span>
                        <button className="stu-link" onClick={t.onClick}>{t.cta} →</button>
                      </div>
                    </div>
                  </div>
                );
              });
            })()}
          </div>

          {/* ─── Capítulo III · Já atingidas ─── */}
          <ChapterMark roman="III" title="Já atingidas" caption="Suas conquistas — para lembrar"/>
          <div className="stu-card met-done" data-od-id="met-concluidas">
            {metasConcluidas.length === 0 ? (
              <div className="met-done-empty">Nenhuma meta concluída ainda. A primeira está chegando!</div>
            ) : (
              <div className="met-done-list">
                {metasConcluidas.map(m => (
                  <div className="met-done-row" key={m.id}>
                    <div className="met-done-emoji">{m.emoji}</div>
                    <div className="met-done-name">{m.nome}</div>
                    <div className="met-done-val">{fmtBRL(m.atual)}</div>
                    <div className="met-done-date">
                      {m.completedAt ? `Concluída em ${new Date(m.completedAt).toLocaleDateString('pt-BR')}` : '—'}
                    </div>
                    <div className="met-done-tag"><MetIcon.Trophy size={11}/> Concluída</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

Object.assign(window, { MetasStudio });
