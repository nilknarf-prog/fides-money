// fides-charts.jsx — Reusable SVG charts with optional gradient + glow.
// All charts accept `accent` (CSS color) and an optional `glow` flag.

// ─── Helpers ──────────────────────────────────────────────────
function smoothPath(points) {
  if (points.length < 2) return '';
  let d = `M ${points[0][0]},${points[0][1]}`;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const cx = (x0 + x1) / 2;
    d += ` C ${cx},${y0} ${cx},${y1} ${x1},${y1}`;
  }
  return d;
}

// ─── Eixo e medida real (19-03b / A1) ────────────────────────
// Os gráficos de linha desenham em pixels reais (largura medida do contêiner),
// para o texto não encolher no celular como acontecia com o viewBox de 1000.
function useLarguraGrafico(ref, inicial = 600) {
  const [w, setW] = React.useState(inicial);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const medir = () => { const x = el.clientWidth; if (x > 0) setW(x); };
    medir();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', medir);
      return () => window.removeEventListener('resize', medir);
    }
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

// Altura do gráfico: 180 px no celular, a altura pedida (até 280) no desktop.
function useAlturaGrafico(desktop) {
  const q = '(max-width: 768px)';
  const [mob, setMob] = React.useState(() => !!(window.matchMedia && window.matchMedia(q).matches));
  React.useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(q);
    const on = () => setMob(mq.matches);
    if (mq.addEventListener) mq.addEventListener('change', on); else mq.addListener(on);
    return () => { if (mq.removeEventListener) mq.removeEventListener('change', on); else mq.removeListener(on); };
  }, []);
  return mob ? 180 : Math.min(280, Math.max(200, desktop || 240));
}

// Marcas redondas do eixo (passo 1, 2 ou 5 × 10^k), sempre incluindo o zero.
function marcasEixo(min, max, alvo = 4) {
  let lo = Math.min(0, min), hi = Math.max(0, max);
  if (hi - lo < 1) hi = lo + 1;
  const bruto = (hi - lo) / alvo;
  const pot = Math.pow(10, Math.floor(Math.log10(bruto)));
  const passo = [1, 2, 2.5, 5, 10].map(f => f * pot).find(p => p >= bruto) || 10 * pot;
  const ini = Math.floor(lo / passo) * passo, fim = Math.ceil(hi / passo) * passo;
  const out = [];
  for (let v = ini; v <= fim + passo / 2; v += passo) out.push(Math.round(v * 100) / 100);
  return out;
}

// "R$ 0", "R$ 500", "R$ 5 mil", "R$ 1,5 mil", "−R$ 2 mil"
function fmtEixo(v) {
  const neg = v < 0, a = Math.abs(v);
  let t;
  if (a >= 1000) {
    const k = a / 1000;
    t = `${k.toLocaleString('pt-BR', { maximumFractionDigits: k < 10 ? 1 : 0 })} mil`;
  } else t = a.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  return `${neg ? '−' : ''}R$ ${t}`;
}
function fmtReal(v) {
  const neg = v < 0;
  const t = Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${neg ? '−' : ''}R$ ${t}`;
}

// Índice do mês mais perto do ponteiro (toque ou mouse).
function indiceNoPonteiro(e, svg, xs) {
  const r = svg.getBoundingClientRect();
  const x = e.clientX - r.left;
  let best = 0;
  xs.forEach((xi, i) => { if (Math.abs(xi - x) < Math.abs(xs[best] - x)) best = i; });
  return best;
}

const FONTE_EIXO = 12; // px reais (≥ 12 px no celular)
// Espaço à esquerda para o maior rótulo do eixo (≈ 6,9 px por caractere a 12 px).
function larguraEixo(ticks) {
  const maior = Math.max(...ticks.map(t => fmtEixo(t).length));
  return Math.ceil(maior * 6.9) + 14;
}

// ─── AreaChart — Receitas e despesas por mês ─────────────────
// data: [{ m: 'NOV', ym?: '2026-11', rec, des, future?, previsto? }]
function AreaChart({ data, height = 240, accent = '#B45309', glow = false }) {
  const boxRef = React.useRef(null);
  const svgRef = React.useRef(null);
  const W = useLarguraGrafico(boxRef);
  const H = useAlturaGrafico(height);
  const lista = data || [];
  const n = lista.length;
  const curIdx0 = lista.findIndex(d => d.future) - 1;
  const cur = curIdx0 >= 0 ? curIdx0 : n - 1;
  const [sel, setSel] = React.useState(null);
  const uid = React.useId().replace(/[:]/g, '');
  if (n < 2) return <div ref={boxRef}/>;
  const ativo = sel == null ? cur : Math.min(sel, n - 1);

  const ticks = marcasEixo(0, Math.max(...lista.flatMap(d => [d.rec, d.des])));
  const maxT = ticks[ticks.length - 1], minT = ticks[0];
  const padL = larguraEixo(ticks), padR = 14, padTop = 12, padBot = 26;
  const plotH = H - padTop - padBot;
  const y = (v) => padTop + (1 - (v - minT) / (maxT - minT || 1)) * plotH;
  const xs = lista.map((_, i) => padL + i * (W - padL - padR) / (n - 1));
  const ptsRec = xs.map((x, i) => [x, y(lista[i].rec)]);
  const ptsDes = xs.map((x, i) => [x, y(lista[i].des)]);
  const recPath = smoothPath(ptsRec);
  const desPath = smoothPath(ptsDes);
  const y0 = y(0);
  const recArea = recPath + ` L ${xs[n - 1]},${y0} L ${xs[0]},${y0} Z`;
  const desArea = desPath + ` L ${xs[n - 1]},${y0} L ${xs[0]},${y0} Z`;
  const firstFuture = lista.findIndex(d => d.future);
  const onPtr = (e) => { if (svgRef.current) setSel(indiceNoPonteiro(e, svgRef.current, xs)); };
  const d = lista[ativo];
  const res = d.rec - d.des;

  return (
    <div ref={boxRef} className="fds-chart">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} width={W} height={H}
           style={{ display: 'block', touchAction: 'pan-y' }}
           role="img" aria-label="Gráfico de receitas e despesas por mês"
           onPointerDown={onPtr} onPointerMove={onPtr}>
        <defs>
          <linearGradient id={`g-rec-${uid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%"  stopColor={accent} stopOpacity="0.28"/>
            <stop offset="100%" stopColor={accent} stopOpacity="0"/>
          </linearGradient>
          <linearGradient id={`g-des-${uid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%"  stopColor="#0F172A" stopOpacity="0.08"/>
            <stop offset="100%" stopColor="#0F172A" stopOpacity="0"/>
          </linearGradient>
          {glow && (
            <filter id={`glow-${uid}`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="4" result="b"/>
              <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
          )}
        </defs>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)}
                  stroke="currentColor" strokeOpacity={t === 0 ? 0.45 : 0.08} strokeWidth={t === 0 ? 1.4 : 1}/>
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize={FONTE_EIXO}
                  fill="var(--muted-strong, #5F6B61)" fontFamily="var(--font-sans)">{fmtEixo(t)}</text>
          </g>
        ))}
        {firstFuture > 0 && (() => {
          const x0 = (xs[firstFuture - 1] + xs[firstFuture]) / 2;
          return <rect x={x0} y={padTop} width={W - padR - x0} height={plotH} fill="currentColor" fillOpacity="0.03"/>;
        })()}
        <path d={desArea} fill={`url(#g-des-${uid})`}/>
        <path d={desPath} fill="none" stroke="#0F172A" strokeOpacity="0.55" strokeWidth="1.6" strokeDasharray="4 3"/>
        <path d={recArea} fill={`url(#g-rec-${uid})`}/>
        <path d={recPath} fill="none" stroke={accent} strokeWidth="2.4" strokeLinecap="round" filter={glow ? `url(#glow-${uid})` : undefined}/>
        <line x1={xs[ativo]} x2={xs[ativo]} y1={padTop} y2={padTop + plotH} stroke="currentColor" strokeOpacity="0.25"/>
        <circle cx={xs[ativo]} cy={y(d.rec)} r="5" fill="#fff" stroke={accent} strokeWidth="2.4"/>
        <circle cx={xs[ativo]} cy={y(d.des)} r="4.5" fill="#fff" stroke="#0F172A" strokeOpacity="0.7" strokeWidth="2"/>
        {lista.map((m, i) => (
          <text key={i} x={xs[i]} y={H - 7} textAnchor="middle"
                fontSize={FONTE_EIXO} fontWeight={i === ativo ? 700 : 500}
                fill={i === ativo ? 'var(--ink, #0F1A14)' : 'var(--muted-strong, #5F6B61)'}
                fontFamily="var(--font-sans)" style={{ textTransform: 'uppercase' }}>{m.m}</text>
        ))}
      </svg>
      <div className="fds-chart-linha" aria-live="polite">
        <b>{d.m}{d.ym ? ` ${d.ym.slice(0, 4)}` : ''}{d.previsto ? ' (com o previsto)' : ''}</b>
        <span>Receitas <b className="v">{fmtReal(d.rec)}</b></span>
        <span>Despesas <b className="v">{fmtReal(d.des)}</b></span>
        <span>Resultado <b className={'v ' + (res < 0 ? 'neg' : 'pos')}>{fmtReal(res)}</b></span>
      </div>
      <table className="sr-only">
        <caption>Receitas e despesas por mês</caption>
        <thead><tr><th>Mês</th><th>Receitas</th><th>Despesas</th><th>Resultado</th></tr></thead>
        <tbody>{lista.map((m, i) => (
          <tr key={i}><td>{m.m}{m.ym ? ` ${m.ym.slice(0, 4)}` : ''}</td><td>{fmtReal(m.rec)}</td><td>{fmtReal(m.des)}</td><td>{fmtReal(m.rec - m.des)}</td></tr>
        ))}</tbody>
      </table>
    </div>
  );
}

// ─── Sparkline — small inline trend line ──────────────────────
function Sparkline({ values, height = 36, width = 110, accent = '#B45309', glow = false, fill = true }) {
  const min = Math.min(...values), max = Math.max(...values);
  const range = (max - min) || 1;
  const padY = 4;
  const xs = values.map((_, i) => (i / (values.length - 1)) * width);
  const ys = values.map(v => padY + (1 - (v - min) / range) * (height - padY * 2));
  const pts = xs.map((x, i) => [x, ys[i]]);
  const path = smoothPath(pts);
  const area = path + ` L ${width},${height} L 0,${height} Z`;
  const uid = React.useId().replace(/[:]/g, '');
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <linearGradient id={`sp-${uid}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={accent} stopOpacity="0.32"/>
          <stop offset="100%" stopColor={accent} stopOpacity="0"/>
        </linearGradient>
        {glow && (
          <filter id={`spg-${uid}`} x="-20%" y="-50%" width="140%" height="200%">
            <feGaussianBlur stdDeviation="2.4" result="b"/>
            <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        )}
      </defs>
      {fill && <path d={area} fill={`url(#sp-${uid})`}/>}
      <path d={path} fill="none" stroke={accent} strokeWidth="1.8" strokeLinecap="round"
            filter={glow ? `url(#spg-${uid})` : undefined}/>
      <circle cx={xs[xs.length - 1]} cy={ys[ys.length - 1]} r="2.6" fill={accent}/>
    </svg>
  );
}

// ─── Donut — Gastos por categoria ─────────────────────────────
function Donut({ data, size = 200, thickness = 22, gap = 0.012, accent = '#B45309', glow = false, onActiveSlice }) {
  const [activeIdx, setActiveIdx] = React.useState(null);
  const total = data.reduce((s, d) => s + d.val, 0);
  const R = size / 2 - 4;
  const r = R - thickness;
  const cx = size / 2, cy = size / 2;
  let acc = -Math.PI / 2;
  const uid = React.useId().replace(/[:]/g, '');
  const arcs = data.map((d) => {
    const a = (d.val / total) * Math.PI * 2;
    const a0 = acc + gap / 2;
    const a1 = acc + a - gap / 2;
    acc += a;
    const large = a > Math.PI ? 1 : 0;
    const x0 = cx + R * Math.cos(a0), y0 = cy + R * Math.sin(a0);
    const x1 = cx + R * Math.cos(a1), y1 = cy + R * Math.sin(a1);
    const xi1 = cx + r * Math.cos(a1), yi1 = cy + r * Math.sin(a1);
    const xi0 = cx + r * Math.cos(a0), yi0 = cy + r * Math.sin(a0);
    const d_ = `M ${x0} ${y0} A ${R} ${R} 0 ${large} 1 ${x1} ${y1} L ${xi1} ${yi1} A ${r} ${r} 0 ${large} 0 ${xi0} ${yi0} Z`;
    return { d: d_, tint: d.tint, label: d.label, val: d.val };
  });
  const handleEnter = (i) => { setActiveIdx(i); onActiveSlice?.(arcs[i]); };
  const handleLeave = () => { setActiveIdx(null); onActiveSlice?.(null); };
  const handleTap = (i, e) => {
    e.stopPropagation();
    if (i === activeIdx) { setActiveIdx(null); onActiveSlice?.(null); }
    else { setActiveIdx(i); onActiveSlice?.(arcs[i]); }
  };
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        {glow && (
          <filter id={`donut-${uid}`} x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="3" result="b"/>
            <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        )}
      </defs>
      <g filter={glow ? `url(#donut-${uid})` : undefined}>
        {arcs.map((a, i) => <path key={i} d={a.d} fill={a.tint}
          onMouseEnter={() => handleEnter(i)}
          onMouseLeave={handleLeave}
          onPointerDown={(e) => handleTap(i, e)}
          style={{ cursor: 'pointer', opacity: activeIdx != null && activeIdx !== i ? 0.55 : 1, transition: 'opacity 0.15s' }}
        />)}
      </g>
    </svg>
  );
}

// ─── BudgetBar — multi-segment progress for budget groups ─────
function BudgetBar({ segments, height = 8, radius = 6 }) {
  const total = segments.reduce((s, d) => s + d.target, 0) || 1;
  return (
    <div style={{ display: 'flex', width: '100%', height, gap: 2, borderRadius: radius, overflow: 'hidden' }}>
      {segments.map((s, i) => (
        <div key={i} style={{ flex: s.target / total, background: s.tint, position: 'relative' }}>
          <div style={{ position: 'absolute', inset: 0, background: s.tint, opacity: 0.25 }}/>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0,
                        width: `${Math.min(100, (s.spent / s.limit) * 100)}%`, background: s.tint }}/>
        </div>
      ))}
    </div>
  );
}

// ─── ProgressBar ──────────────────────────────────────────────
function ProgressBar({ value, height = 6, tint = '#B45309', track = 'currentColor', trackOpacity = 0.08, glow = false }) {
  const pct = Math.max(0, Math.min(1, value));
  const over = pct > 1 || value > 1;
  return (
    <div style={{ width: '100%', height, background: track, borderRadius: 999, position: 'relative',
                  ['--track-op']: trackOpacity, opacity: 1 }}>
      <div style={{ position: 'absolute', inset: 0, background: track, opacity: trackOpacity, borderRadius: 999 }}/>
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0,
                    width: `${Math.min(100, pct * 100)}%`,
                    background: tint, borderRadius: 999,
                    boxShadow: glow ? `0 0 12px ${tint}66` : 'none',
                    transition: 'width 600ms cubic-bezier(.2,.7,.2,1)' }}/>
    </div>
  );
}

// ─── Saldo acumulado ──────────────────────────────────────────
function AccumulatedChart({ data, height = 240, accent = 'var(--accent)' }) {
  const boxRef = React.useRef(null);
  const svgRef = React.useRef(null);
  const W = useLarguraGrafico(boxRef);
  const H = useAlturaGrafico(height);
  const [sel, setSel] = React.useState(null);
  const uid = React.useId().replace(/[:]/g, '');
  const lista = data || [];
  const n = lista.length;
  if (n < 2) return <div ref={boxRef}/>;
  let soma = 0;
  const accData = lista.map(d => { soma += (d.rec - d.des); return { m: d.m, ym: d.ym, val: soma, future: d.future, previsto: d.previsto }; });
  const ativo = sel == null ? n - 1 : Math.min(sel, n - 1);
  // Bug G: com todos os meses negativos a escala era max(...)*1.1 (negativo) e
  // distorcia. Agora a escala vai de min(0, …) a max(0, …) com marcas redondas.
  const vals = accData.map(d => d.val);
  const ticks = marcasEixo(Math.min(...vals), Math.max(...vals));
  const minT = ticks[0], maxT = ticks[ticks.length - 1];
  const padL = larguraEixo(ticks), padR = 14, padTop = 12, padBot = 26;
  const plotH = H - padTop - padBot;
  const y = (v) => padTop + (1 - (v - minT) / (maxT - minT || 1)) * plotH;
  const xs = accData.map((_, i) => padL + i * (W - padL - padR) / (n - 1));
  const pts = xs.map((x, i) => [x, y(accData[i].val)]);
  const linePath = smoothPath(pts);
  const zeroY = y(0);
  const onPtr = (e) => { if (svgRef.current) setSel(indiceNoPonteiro(e, svgRef.current, xs)); };
  const d = accData[ativo];
  return (
    <div ref={boxRef} className="fds-chart">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} width={W} height={H}
           style={{ display: 'block', touchAction: 'pan-y' }}
           role="img" aria-label="Gráfico do resultado acumulado"
           onPointerDown={onPtr} onPointerMove={onPtr}>
        <defs>
          <linearGradient id={`g-acc-${uid}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%"   stopColor={accent} stopOpacity="0.24"/>
            <stop offset="100%" stopColor={accent} stopOpacity="0"/>
          </linearGradient>
        </defs>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)}
                  stroke={t === 0 ? 'var(--ink, #0F1A14)' : 'currentColor'}
                  strokeOpacity={t === 0 ? 0.55 : 0.08} strokeWidth={t === 0 ? 1.4 : 1}/>
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize={FONTE_EIXO}
                  fill="var(--muted-strong, #5F6B61)" fontFamily="var(--font-sans)">{fmtEixo(t)}</text>
          </g>
        ))}
        <path d={linePath + ` L ${xs[n - 1]},${zeroY} L ${xs[0]},${zeroY} Z`} fill={`url(#g-acc-${uid})`}/>
        <path d={linePath} fill="none" stroke={accent} strokeWidth="2.4" strokeLinecap="round"/>
        <line x1={xs[ativo]} x2={xs[ativo]} y1={padTop} y2={padTop + plotH} stroke="currentColor" strokeOpacity="0.25"/>
        {accData.map((m, i) => (
          <circle key={i} cx={xs[i]} cy={y(m.val)} r={i === ativo ? 5 : 3.5}
                  fill={m.val < 0 ? '#9B2C2C' : '#fff'} stroke={m.val < 0 ? '#9B2C2C' : accent} strokeWidth="2"/>
        ))}
        {accData.map((m, i) => (
          <text key={i} x={xs[i]} y={H - 7} textAnchor="middle"
                fontSize={FONTE_EIXO} fontWeight={i === ativo ? 700 : 500}
                fill={i === ativo ? 'var(--ink, #0F1A14)' : 'var(--muted-strong, #5F6B61)'}
                fontFamily="var(--font-sans)" style={{ textTransform: 'uppercase' }}>{m.m}</text>
        ))}
      </svg>
      <div className="fds-chart-linha" aria-live="polite">
        <b>Acumulado até {d.m}{d.ym ? ` ${d.ym.slice(0, 4)}` : ''}</b>
        <span><b className={'v ' + (d.val < 0 ? 'neg' : 'pos')}>{fmtReal(d.val)}</b></span>
        <span className="fds-muted">soma de receitas − despesas desde {accData[0].m}</span>
      </div>
      <table className="sr-only">
        <caption>Resultado acumulado por mês</caption>
        <thead><tr><th>Mês</th><th>Acumulado</th></tr></thead>
        <tbody>{accData.map((m, i) => (<tr key={i}><td>{m.m}{m.ym ? ` ${m.ym.slice(0, 4)}` : ''}</td><td>{fmtReal(m.val)}</td></tr>))}</tbody>
      </table>
    </div>
  );
}

// ─── Por categoria (barras horizontais) ───────────────────────
function CategoryChart({ data, height = 240 }) {
  if (!data || data.length === 0) return null;
  const total = data.reduce((s, d) => s + d.val, 0);
  const sorted = [...data].sort((a, b) => b.val - a.val).slice(0, 7);
  const barMax = sorted[0].val;
  const W = 1000, padX = 24, padTop = 16, padBot = 8;
  const itemH = Math.floor((height - padTop - padBot) / sorted.length);
  const barH = Math.max(12, itemH - 10);
  return (
    <svg viewBox={`0 0 ${W} ${height}`} width="100%" height={height}
         style={{ display: 'block', overflow: 'visible' }}>
      {sorted.map((d, i) => {
        const y = padTop + i * itemH;
        const maxBarW = W - padX * 2 - 200;
        const barW = Math.max(8, (d.val / barMax) * maxBarW);
        const pct = ((d.val / total) * 100).toFixed(0);
        const valFmt = d.val.toLocaleString('pt-BR', {
          minimumFractionDigits: 0, maximumFractionDigits: 0
        });
        return (
          <g key={d.key || i}>
            <text x={padX} y={y + barH / 2 + 4}
                  fontSize="12" fill="currentColor" fillOpacity="0.65"
                  fontFamily="var(--font-sans)">
              {d.label}
            </text>
            <rect x={padX + 160} y={y} width={barW} height={barH}
                  rx={barH / 2} fill={d.tint || 'var(--accent)'} opacity="0.85"/>
            <text x={padX + 160 + barW + 10} y={y + barH / 2 + 4}
                  fontSize="11" fill="currentColor" fillOpacity="0.55"
                  fontFamily="var(--font-sans)">
              R${valFmt} · {pct}%
            </text>
          </g>
        );
      })}
    </svg>
  );
}

Object.assign(window, { marcasEixo, fmtEixo, AreaChart, Sparkline, Donut, BudgetBar, ProgressBar, smoothPath, AccumulatedChart, CategoryChart });
