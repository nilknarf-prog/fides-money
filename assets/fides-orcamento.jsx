// fides-orcamento.jsx — Planejamento (Lote 4A — redesign)
//
// Mobile-first: insights agregados + secoes de grupos colapsaveis + cards de
// categoria com limites, edicao inline e modal de 3 escopos.

(function () {
  'use strict';

  var PLN_MONTHS = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  var PLN_MONTHS_LONG = [
    'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
    'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'
  ];

  var GROUP_META = {
    essencial: { label: 'Essencial',                tint: 'var(--g-essencial)', target: 50 },
    estilo:    { label: 'Estilo de vida',           tint: 'var(--g-estilo)',    target: 30 },
    divida:    { label: 'Futuro',                   tint: 'var(--g-divida)',    target: 20, sub: 'guardar, investir e quitar dívidas' }
  };

  // C1b: o grupo `divida` aparece como "Futuro", com duas partes (sem migrar
  // dados: o id continua `divida`). "Guardar e investir" = categoria de
  // investimento/reserva; o resto é "Quitar dívidas".
  function subFuturo(c) {
    var k = String(c.cat_key || c.cat || '');
    if (k === 'investimento') return 'investir';
    var t = String(c.label || k).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return /invest|reserva|poupan|previd|guard|cofre|aplica/.test(t) ? 'investir' : 'divida';
  }

  // Cooldown do botao "Analise da IA" (WR-01) — mesmos nomes/valores do chat (fides-claude.jsx:9-10)
  var COOLDOWN_NORMAL_SEC = 4;
  var COOLDOWN_RATELIMIT_SEC = 60;

  // ─── Helpers ───────────────────────────────────────────────
  function goMonth(ym, delta) {
    var p = ym.split('-').map(Number);
    var m = p[1] + delta;
    var y = p[0];
    if (m < 1) { m = 12; y--; }
    if (m > 12) { m = 1; y++; }
    return y + '-' + String(m).padStart(2, '0');
  }
  function fmtMesLongo(ym) {
    var p = ym.split('-').map(Number);
    return PLN_MONTHS_LONG[p[1] - 1] + ' de ' + p[0];
  }
  function fmtVal(v) {
    if (typeof window.fmtBRL === 'function') {
      return window.fmtBRL(v).replace(',00', '');
    }
    return 'R$ ' + Number(v || 0).toLocaleString('pt-BR', {
      minimumFractionDigits: 0, maximumFractionDigits: 0
    });
  }
  function parseBR(raw) {
    var s = String(raw || '').trim();
    if (!s) return 0;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    return parseFloat(s) || 0;
  }
  function plnStatus(pct) {
    if (pct > 1)    return { cls: 'bad',   label: 'Estourou'   };
    if (pct === 1)  return { cls: 'nolim', label: 'No limite'  };
    if (pct >= 0.8) return { cls: 'warn',  label: 'Atencao'    };
    return { cls: 'ok', label: 'Em dia' };
  }

  // ─── Header ────────────────────────────────────────────────
  function PlnHeader(props) {
    return React.createElement('header', { className: 'pln-head' },
      React.createElement('div', { className: 'pln-head-top' },
        React.createElement('h1', { className: 'pln-title' },
          React.createElement('span', { className: 'pln-title-mark' },
            React.createElement(window.Icon.Pie, { size: 16 })
          ),
          'Planejamento'
        ),
        React.createElement('button', { className: 'pln-copy-btn', onClick: props.onCopy },
          React.createElement(window.Icon.Import, { size: 15 }),
          React.createElement('span', { className: 'lbl-long' }, 'Copiar limites'),
          React.createElement('span', { className: 'lbl-short' }, 'Copiar')
        )
      ),
      // 24-A4b: o mês se troca só no topo do app (um seletor de mês só).
      React.createElement('label', {
        className: 'pln-toggle',
        onClick: function (e) { e.preventDefault(); props.onToggleIncPend(); }
      },
        React.createElement('span', {
          className: 'pln-toggle-sw' + (props.incPend ? ' on' : '')
        }),
        'Incluir pendentes no realizado',
        React.createElement('span', { className: 'pln-toggle-hint' },
          props.incPend ? '· somando previstos' : '· so pagos'
        )
      )
    );
  }

  // ─── Resumo aggregate ─────────────────────────────────────
  function PlnResumo(props) {
    var groups = props.groups;
    var totals = props.totals;
    var dayElapsed = props.dayElapsed;
    var daysInMonth = props.daysInMonth;
    var isCurrentMonth = props.isCurrentMonth;

    var allCats = [];
    (groups || []).forEach(function(g) {
      (g.cats || []).forEach(function(c) {
        if (c.limit > 0) allCats.push({ name: c.label || c.cat_key, spent: c.spent, limit: c.limit });
      });
    });

    var overCats = allCats.filter(function(c) { return c.spent > c.limit; });

    var sobra = (totals.planned || 0) - (totals.realized || 0);
    // P0-4: rótulo pelo sinal + decomposição sempre visível.
    var acima = sobra < 0;
    var gastoComLimite = (groups || []).reduce(function (s, g) { return s + (g.spentLimited || 0); }, 0);
    var gastoSemLimite = Math.max(0, (totals.realized || 0) - gastoComLimite);
    var nComLimite = totals.catsWithLimit || 0;
    // Categorias que contam: com limite ou com gasto no mês.
    var nCats = (groups || []).reduce(function (s, g) {
      return s + (g.cats || []).filter(function (c) { return c.limit > 0 || c.spent > 0; }).length;
    }, 0);

    var stConta = React.useState(false);
    var verConta = stConta[0]; var setVerConta = stConta[1];
    return React.createElement('div', { className: 'pln-resumo' },
      React.createElement('div', { className: 'pln-resumo-head' },
        React.createElement('span', { className: 'pln-resumo-title' }, '📊 Resumo do mês'),
        isCurrentMonth
          ? React.createElement('span', { className: 'pln-resumo-badge' },
              'dia ' + dayElapsed + ' de ' + daysInMonth)
          : null
      ),
      React.createElement('div', { className: 'pln-resumo-kpis' },
        React.createElement('div', { className: 'pln-resumo-kpi' },
          React.createElement('span', { className: 'pln-resumo-kpi-lbl' }, 'Realizado'),
          React.createElement('span', { className: 'pln-resumo-kpi-val' }, fmtVal(totals.realized || 0))
        ),
        React.createElement('div', { className: 'pln-resumo-kpi' },
          React.createElement('span', { className: 'pln-resumo-kpi-lbl' }, 'Planejado'),
          React.createElement('span', { className: 'pln-resumo-kpi-val' }, fmtVal(totals.planned || 0)),
          React.createElement('span', { className: 'pln-resumo-kpi-sub' },
            'limites de ' + nComLimite + ' de ' + nCats + ' categorias')
        ),
        React.createElement('div', { className: 'pln-resumo-kpi' + (acima ? ' pln-resumo-kpi--acima' : '') },
          React.createElement('span', { className: 'pln-resumo-kpi-lbl' }, acima ? '⚠ Acima do planejado' : 'Sobra'),
          React.createElement('span', {
            className: 'pln-resumo-kpi-val' + (acima ? ' pln-resumo-neg' : ' pln-resumo-pos')
          }, fmtVal(Math.abs(sobra)))
        )
      ),
      // 24-A4b: a explicação fica recolhida em "Ver a conta".
      React.createElement('button', {
        type: 'button', className: 'stu-verconta pln-resumo-verconta',
        'aria-expanded': verConta,
        onClick: function () { setVerConta(function (v) { return !v; }); }
      }, verConta ? 'Esconder a conta' : 'Ver a conta',
        React.createElement('span', { className: 'stu-verconta-seta', 'aria-hidden': 'true' }, verConta ? '▴' : '▾')),
      !verConta ? null : React.createElement('p', { className: 'pln-resumo-decomp' },
        nComLimite > 0
          ? 'Nas ' + nComLimite + (nComLimite === 1 ? ' categoria' : ' categorias') + ' com limite você gastou '
            + fmtVal(gastoComLimite) + ' de ' + fmtVal(totals.planned || 0) + '. '
          : 'Nenhuma categoria tem limite neste mês. ',
        'As categorias sem limite somam ' + fmtVal(gastoSemLimite) + '.',
        props.onSuggest
          ? React.createElement('button', { type: 'button', className: 'pln-resumo-sugerir', onClick: props.onSuggest }, 'Sugerir limites ›')
          : null
      ),
      overCats.length > 0
        ? React.createElement('div', { className: 'pln-resumo-alert pln-resumo-alert--danger' },
            React.createElement('span', { className: 'pln-resumo-alert-ico' }, '⚠'),
            React.createElement('span', { className: 'pln-resumo-alert-txt' },
              React.createElement('strong', null,
                overCats.length === 1
                  ? '1 categoria acima do limite'
                  : overCats.length + ' categorias acima do limite'
              ),
              React.createElement('br', null),
              overCats.map(function(c) { return c.name; }).join(' · ')
            )
          )
        : null
    );
  }

  // ─── Category card ─────────────────────────────────────────
  function PlnCategoryCard(props) {
    var c = props.c;
    var ctx = props.ctx;
    var isOpen = ctx.expanded === c.cat_key;
    var isEditing = ctx.editing === c.cat_key;
    var pct = c.limit ? c.spent / c.limit : 0;
    var st = plnStatus(pct);
    var overWidth = Math.min((pct - 1) / 0.5, 1) * 100;

    return React.createElement('div', { className: 'pln-cat' + (isOpen ? ' open' : '') },
      React.createElement('div', {
        className: 'pln-cat-main',
        onClick: function () { if (!isEditing) ctx.onToggle(c.cat_key); },
        role: 'button', tabIndex: 0
      },
        React.createElement('div', { className: 'pln-cat-row1' },
          React.createElement(window.CategoryAvatar, { cat: c.cat_key, size: 30 }),
          React.createElement('span', { className: 'pln-cat-name' }, c.label),
          React.createElement('span', { className: 'pln-status ' + st.cls },
            React.createElement('span', { className: 'pln-status-dot' }),
            st.label
          ),
          React.createElement(window.Icon.Down, { size: 16, className: 'pln-cat-chev' })
        ),
        React.createElement('div', { className: 'pln-cat-row2' },
          React.createElement('div', { className: 'pln-cat-vals' },
            React.createElement('span', { className: 'pln-cat-spent' }, fmtVal(c.spent)),
            React.createElement('span', { className: 'pln-cat-of' }, '/'),
            isEditing
              ? React.createElement('span', {
                  className: 'pln-cat-edit-wrap',
                  onClick: function (e) { e.stopPropagation(); }
                },
                  React.createElement('span', { className: 'cur' }, 'R$'),
                  React.createElement('input', {
                    autoFocus: true, inputMode: 'numeric',
                    className: 'pln-cat-edit-input',
                    defaultValue: String(c.limit || ''),
                    onBlur: function (e) { ctx.onEditSave(c.cat_key, e.target.value); },
                    onKeyDown: function (e) {
                      if (e.key === 'Enter') e.target.blur();
                      if (e.key === 'Escape') ctx.onEditSave(c.cat_key, null);
                    }
                  })
                )
              : React.createElement('span', {
                  className: 'pln-cat-limit-tap',
                  onClick: function (e) { e.stopPropagation(); ctx.onEditStart(c.cat_key); },
                  title: 'Toque para editar o limite'
                },
                  React.createElement('span', { className: 'pln-cat-limit' }, fmtVal(c.limit))
                )
          ),
          React.createElement('span', { className: 'pln-cat-pct ' + st.cls, title: '% do limite definido' },
            Math.round(pct * 100) + '%'
          ),
          React.createElement('button', {
            className: 'pln-cat-pencil',
            onClick: function (e) { e.stopPropagation(); ctx.onOpenLimit(c.cat_key); },
            title: 'Editar limite (opcoes)'
          },
            React.createElement(window.Icon.Settings, { size: 15 })
          )
        ),
        React.createElement('div', { className: 'pln-bar' + (pct > 1 ? ' over' : '') },
          React.createElement('div', {
            className: 'pln-bar-fill ' + st.cls,
            style: { width: (Math.min(pct, 1) * 100) + '%' }
          }),
          pct > 1
            ? React.createElement('div', {
                className: 'pln-bar-over-hatch',
                style: { width: Math.max(overWidth, 12) + '%' }
              })
            : null
        ),
      ),
      isOpen
        ? React.createElement('div', { className: 'pln-cat-detail' },
            ctx.receita > 0
              ? React.createElement('div', { className: 'pln-detail-row' },
                  React.createElement(window.Icon.Pie, { size: 14, className: 'pln-detail-ic' }),
                  React.createElement('span', null,
                    'Representa ',
                    React.createElement('b', { className: 'pln-num' },
                      ((c.spent / ctx.receita) * 100).toFixed(1) + '%'
                    ),
                    ctx.receitaFonte === 'base'
                      ? ' da renda fixa do mês · salários de Minha renda, sem extras'
                      : ' da receita do mês · base: receitas registradas'
                  )
                )
              : null
          )
        : null
    );
  }

  // ─── Category WITHOUT a defined limit ──────────────────────
  function PlnNoLimitCard(props) {
    var c = props.c;
    return React.createElement('div', { className: 'pln-cat nolimit' },
      React.createElement('div', { className: 'pln-cat-nolimit-main' },
        React.createElement(window.CategoryAvatar, { cat: c.cat_key, size: 30 }),
        React.createElement('div', { className: 'pln-nolimit-meta' },
          React.createElement('div', { className: 'pln-nolimit-name' }, c.label),
          React.createElement('div', { className: 'pln-nolimit-sub' },
            'sem limite definido',
            c.spent > 0
              ? React.createElement(React.Fragment, null,
                  ' · gastou ',
                  React.createElement('span', { className: 'pln-num' }, fmtVal(c.spent))
                )
              : null
          )
        ),
        React.createElement('button', {
          className: 'pln-define-btn',
          onClick: function () { props.onDefine(c.cat_key); }
        },
          React.createElement(window.Icon.Plus, { size: 13 }),
          'Definir limite'
        )
      )
    );
  }

  // ─── Group section ─────────────────────────────────────────
  function PlnFuturoBody(props) {
    var g = props.g; var ctx = props.ctx;
    var partes = [
      { id: 'investir', titulo: 'Guardar e investir' },
      { id: 'divida',   titulo: 'Quitar dívidas' }
    ];
    var fmt = function (v) { return window.fmtBRL(v); };
    return React.createElement(React.Fragment, null, partes.map(function (p) {
      var comLim = g.withLimit.filter(function (c) { return subFuturo(c) === p.id; });
      var semLim = g.noLimit.filter(function (c) { return subFuturo(c) === p.id; });
      var guardado = p.id === 'investir' ? (ctx.guardadoCofres || 0) : 0;
      if (!comLim.length && !semLim.length && !(guardado > 0)) return null;
      return React.createElement('div', { key: p.id, className: 'pln-futuro-parte' },
        React.createElement('div', { className: 'pln-group-nolimit-hd pln-futuro-hd' }, p.titulo),
        guardado > 0 ? React.createElement('div', { className: 'pln-futuro-cofre' },
          'Guardado nos cofres este mês: ', React.createElement('b', { className: 'pln-num' }, fmt(guardado)),
          React.createElement('span', null, ' · transferência, não conta como despesa')
        ) : null,
        comLim.length ? React.createElement('div', { className: 'pln-group-cats' },
          comLim.map(function (c) { return React.createElement(PlnCategoryCard, { key: c.cat_key, c: c, ctx: ctx }); })
        ) : null,
        semLim.length ? React.createElement('div', { className: 'pln-group-cats' },
          semLim.map(function (c) { return React.createElement(PlnNoLimitCard, { key: c.cat_key, c: c, onDefine: ctx.onOpenLimit }); })
        ) : null
      );
    }));
  }

  function PlnGroupSection(props) {
    var g = props.g;
    var ctx = props.ctx;
    var collapsed = props.collapsed;
    var gm = GROUP_META[g.id] || { label: g.label, tint: 'var(--ink)', target: 0 };
    // P0-4: o total do grupo soma todas as categorias; o % do limite usa só as
    // categorias com limite (D3) e o "sem limite" fica visível ao lado.
    var gSpent = g.spent;
    var gLimited = (g.spentLimited != null ? g.spentLimited : g.spent);
    var gUnlimited = Math.max(0, gSpent - gLimited);
    var pct = g.limit ? gLimited / g.limit : 0;
    var pctColor = pct >= 1 ? 'var(--bad)'
                 : pct >= 0.8 ? 'var(--warn)'
                 : gm.tint;

    return React.createElement('section', {
      className: 'pln-group' + (collapsed ? ' collapsed' : '')
    },
      React.createElement('div', {
        className: 'pln-group-head',
        onClick: props.onToggleCollapse,
        role: 'button', tabIndex: 0
      },
        React.createElement('span', { className: 'pln-group-toggle' },
          React.createElement(window.Icon.Down, { size: 16 })
        ),
        React.createElement('span', { className: 'pln-group-bar', style: { background: gm.tint } }),
        React.createElement('div', { className: 'pln-group-meta' },
          React.createElement('div', { className: 'pln-group-name' },
            gm.label,
            gm.sub ? React.createElement('span', { className: 'pln-group-subname' }, gm.sub) : null,
            React.createElement('span', { className: 'pln-group-target' },
              'meta ',
              React.createElement('b', { style: { fontWeight: 700 } }, g.target != null ? g.target : gm.target),
              '%'
            )
          ),
          React.createElement('div', { className: 'pln-group-sub' },
            React.createElement('span', { className: 'pln-num' }, fmtVal(gSpent)),
            ' gastos',
            g.limit > 0 ? React.createElement(React.Fragment, null,
              ' · ',
              React.createElement('span', { className: 'pln-num' }, fmtVal(gLimited)),
              ' de ',
              React.createElement('span', { className: 'pln-num' }, fmtVal(g.limit)),
              ' nas categorias com limite (',
              React.createElement('span', { className: pct > 1 ? 'over' : '' }, Math.round(pct * 100) + '%'),
              ')'
            ) : ' · sem limite definido',
            g.limit > 0 && gUnlimited > 0.005 ? ' · ' + fmtVal(gUnlimited) + ' sem limite' : null
          )
        ),
        React.createElement('span', {
          className: 'pln-group-pct',
          style: { color: pctColor }
        }, g.limit > 0 ? Math.round(pct * 100) + '%' : '')
      ),
      g.id === 'divida' ? React.createElement(PlnFuturoBody, { g: g, ctx: ctx }) : null,
      g.id === 'divida' ? null : React.createElement('div', { className: 'pln-group-cats' },
        g.withLimit.map(function (c) {
          return React.createElement(PlnCategoryCard, { key: c.cat_key, c: c, ctx: ctx });
        })
      ),
      g.id !== 'divida' && g.noLimit.length > 0
        ? React.createElement(React.Fragment, null,
            React.createElement('div', { className: 'pln-group-nolimit-hd' }, 'Sem limite'),
            React.createElement('div', { className: 'pln-group-cats' },
              g.noLimit.map(function (c) {
                return React.createElement(PlnNoLimitCard, {
                  key: c.cat_key, c: c, onDefine: ctx.onOpenLimit
                });
              })
            )
          )
        : null
    );
  }

  // ─── Limit edit sheet (bottom sheet) ───────────────────────
  // Seletor de ano (‹ 2026 ›) das grades de meses: deixa escolher meses de
  // outro ano (virada de ano: em janeiro, copiar de dezembro do ano anterior).
  function YearStepper(props) {
    return React.createElement('div', { className: 'pln-year-step', role: 'group', 'aria-label': 'Ano' },
      React.createElement('button', {
        type: 'button', 'aria-label': 'Ano anterior',
        onClick: function () { props.onChange(props.year - 1); }
      }, React.createElement(window.Icon.Left, { size: 14 })),
      React.createElement('span', null, props.year),
      React.createElement('button', {
        type: 'button', 'aria-label': 'Próximo ano',
        onClick: function () { props.onChange(props.year + 1); }
      }, React.createElement(window.Icon.Right, { size: 14 }))
    );
  }

  function LimitSheet(props) {
    var cat = props.cat;
    var lbl = props.lbl;
    var currentLimit = props.currentLimit || 0;
    var categories = (window.useFides && window.useFides.categories) || {};
    var catInfo = (window.CATEGORIES && window.CATEGORIES[cat]) || { label: cat, tint: '#888', emoji: '🏷️' };

    var stVal = React.useState(currentLimit ? String(currentLimit).replace('.', ',') : '');
    var val = stVal[0]; var setVal = stVal[1];
    var stMode = React.useState(props.initialMode || 'this');
    var mode = stMode[0]; var setMode = stMode[1];

    var monthName = (lbl && lbl.long) ? lbl.long.split(' de ')[0] : 'este mes';
    var year = (lbl && lbl.long) ? lbl.long.split(' de ')[1] || '' : '';
    var selectedIdx = (lbl && lbl.long) ? (function () {
      for (var i = 0; i < PLN_MONTHS_LONG.length; i++) {
        if (PLN_MONTHS_LONG[i].toLowerCase() === monthName.toLowerCase()) return i;
      }
      return null;
    })() : null;

    // Meses escolhidos como 'AAAA-MM' (podem ser de anos diferentes).
    var selYear = parseInt(String(props.selectedMonth || '').slice(0, 4), 10) || new Date().getFullYear();
    var stGridYear = React.useState(selYear);
    var gridYear = stGridYear[0]; var setGridYear = stGridYear[1];
    var ymOf = function (ano, i) { return ano + '-' + String(i + 1).padStart(2, '0'); };
    var stPicked = React.useState(function () {
      var s = new Set();
      if (selectedIdx != null) s.add(ymOf(selYear, selectedIdx));
      return s;
    });
    var picked = stPicked[0]; var setPicked = stPicked[1];

    function togglePick(i) {
      var ym = ymOf(gridYear, i);
      setPicked(function (p) {
        var n = new Set(p);
        if (n.has(ym)) n.delete(ym); else n.add(ym);
        return n;
      });
    }

    var numericVal = parseBR(val);

    var options = [
      { id: 'this', main: ('Apenas ' + monthName + (year ? ' ' + year : '')).trim(), sub: 'Vale so para este mes' },
      { id: 'all',  main: 'Todos os meses', sub: 'Padrao — aplica daqui em diante' },
      { id: 'specific', main: 'Meses especificos...', sub: 'Escolha quais meses recebem este limite' }
    ];

    return React.createElement('div', {
      className: 'pln-sheet-backdrop', onClick: props.onClose
    },
      React.createElement('div', {
        className: 'pln-sheet', onClick: function (e) { e.stopPropagation(); }
      },
        React.createElement('div', { className: 'pln-sheet-grip' }),
        React.createElement('div', { className: 'pln-sheet-head' },
          React.createElement('span', {
            className: 'pln-sheet-emoji',
            style: {
              background: catInfo.tint + '1A',
              border: '1px solid ' + catInfo.tint + '33'
            }
          }, catInfo.emoji || '🏷️'),
          React.createElement('div', { className: 'pln-sheet-titles' },
            React.createElement('div', { className: 'pln-sheet-eyebrow' },
              currentLimit > 0 ? 'Editar limite' : 'Novo limite'
            ),
            React.createElement('div', { className: 'pln-sheet-title' },
              catInfo.label + ' — Limite mensal'
            )
          ),
          React.createElement('button', {
            className: 'pln-sheet-x', onClick: props.onClose
          }, React.createElement(window.Icon.X, { size: 16 }))
        ),
        React.createElement('div', { className: 'pln-sheet-body' },
          React.createElement('div', null,
            React.createElement('div', { className: 'pln-field-lbl' }, 'Limite'),
            React.createElement('div', { className: 'pln-value-input' },
              React.createElement('span', { className: 'cur' }, 'R$'),
              React.createElement('input', {
                autoFocus: true, inputMode: 'numeric',
                placeholder: '0', value: val,
                onChange: function (e) { setVal(e.target.value); }
              })
            )
          ),
          React.createElement('div', null,
            React.createElement('div', { className: 'pln-field-lbl' }, 'Aplicar a'),
            React.createElement('div', { className: 'pln-radio-list' },
              options.map(function (o) {
                return React.createElement('button', {
                  key: o.id,
                  className: 'pln-radio' + (mode === o.id ? ' on' : ''),
                  onClick: function () { setMode(o.id); }
                },
                  React.createElement('span', { className: 'pln-radio-mark' }),
                  React.createElement('span', { className: 'pln-radio-txt' },
                    React.createElement('span', { className: 'pln-radio-main' }, o.main),
                    React.createElement('span', { className: 'pln-radio-sub' }, o.sub)
                  )
                );
              })
            ),
            mode === 'specific'
              ? React.createElement(YearStepper, { year: gridYear, onChange: setGridYear })
              : null,
            mode === 'specific'
              ? React.createElement('div', { className: 'pln-months-grid' },
                  PLN_MONTHS.map(function (m, i) {
                    return React.createElement('button', {
                      key: m,
                      className: 'pln-month-cell' + (picked.has(ymOf(gridYear, i)) ? ' on' : ''),
                      onClick: function () { togglePick(i); }
                    }, m);
                  })
                )
              : null
          )
        ),
        React.createElement('div', { className: 'pln-sheet-foot' },
          currentLimit > 0
            ? React.createElement('button', {
                className: 'pln-btn pln-btn-danger',
                onClick: function () { props.onRemove(cat); }
              },
                React.createElement(window.Icon.X, { size: 15 }),
                'Remover'
              )
            : null,
          React.createElement('button', {
            className: 'pln-btn pln-btn-ghost', onClick: props.onClose
          }, 'Cancelar'),
          React.createElement('button', {
            className: 'pln-btn pln-btn-primary',
            disabled: numericVal <= 0,
            onClick: function () { props.onSave(cat, numericVal, mode, picked); }
          },
            React.createElement(window.Icon.Check, { size: 16 }),
            'Salvar'
          )
        )
      )
    );
  }

  // ─── Group targets sheet (Lote 4B) ──────────────────────────
  function GroupTargetsSheet(props) {
    var current = props.current || { essencial: 0.50, estilo: 0.30, divida: 0.20 };
    var stEss = React.useState(String(Math.round((current.essencial || 0) * 100)));
    var ess = stEss[0]; var setEss = stEss[1];
    var stEst = React.useState(String(Math.round((current.estilo || 0) * 100)));
    var est = stEst[0]; var setEst = stEst[1];
    var stDiv = React.useState(String(Math.round((current.divida || 0) * 100)));
    var div = stDiv[0]; var setDiv = stDiv[1];
    var stBusy = React.useState(false);
    var busy = stBusy[0]; var setBusy = stBusy[1];

    function parsePct(s) {
      var n = parseInt(String(s).replace(/[^0-9]/g, ''), 10);
      if (isNaN(n)) return 0;
      return Math.max(0, Math.min(100, n));
    }

    var nEss = parsePct(ess);
    var nEst = parsePct(est);
    var nDiv = parsePct(div);
    var sum  = nEss + nEst + nDiv;
    var sumWarn = sum !== 100;

    function handleSave() {
      if (busy) return;
      setBusy(true);
      props.onSave({
        essencial: nEss / 100,
        estilo:    nEst / 100,
        divida:    nDiv / 100,
      }).finally(function () { setBusy(false); });
    }

    function handleReset() {
      if (busy) return;
      setBusy(true);
      props.onReset().finally(function () { setBusy(false); });
    }

    return React.createElement('div', { className: 'pln-sheet-backdrop', onClick: props.onClose },
      React.createElement('div', { className: 'pln-sheet pln-tgt-sheet', onClick: function (e) { e.stopPropagation(); } },
        React.createElement('div', { className: 'pln-sheet-head' },
          React.createElement('h3', { className: 'pln-sheet-title' }, 'Editar metas dos grupos'),
          React.createElement('button', { className: 'pln-sheet-close', type: 'button', onClick: props.onClose },
            React.createElement(window.Icon.X, { size: 14 })
          )
        ),
        React.createElement('p', { className: 'pln-tgt-help' },
          'Defina a porcentagem alvo da sua renda para cada grupo. Os valores ideais sao 50/30/20, mas voce pode ajustar.'
        ),
        React.createElement('div', { className: 'pln-tgt-rows' },
          [
            { id: 'essencial', label: 'Essencial', tint: 'var(--g-essencial)', val: ess, set: setEss },
            { id: 'estilo',    label: 'Estilo de vida', tint: 'var(--g-estilo)', val: est, set: setEst },
            { id: 'divida',    label: 'Futuro', tint: 'var(--g-divida)', val: div, set: setDiv },
          ].map(function (r) {
            return React.createElement('div', { key: r.id, className: 'pln-tgt-row' },
              React.createElement('span', { className: 'pln-tgt-dot', style: { background: r.tint } }),
              React.createElement('span', { className: 'pln-tgt-lbl' }, r.label),
              React.createElement('div', { className: 'pln-tgt-input-wrap' },
                React.createElement('input', {
                  className: 'pln-tgt-input',
                  type: 'tel',
                  inputMode: 'numeric',
                  maxLength: 3,
                  value: r.val,
                  onChange: function (e) { r.set(e.target.value.replace(/[^0-9]/g, '').slice(0, 3)); }
                }),
                React.createElement('span', { className: 'pln-tgt-pct' }, '%')
              )
            );
          })
        ),
        React.createElement('div', { className: 'pln-tgt-sum' + (sumWarn ? ' warn' : '') },
          'Soma: ', React.createElement('b', null, sum + '%'),
          sumWarn ? React.createElement('span', { className: 'pln-tgt-sum-note' }, ' (ideal 100%)') : null
        ),
        React.createElement('div', { className: 'pln-sheet-foot' },
          React.createElement('button', {
            className: 'pln-btn-ghost', type: 'button', onClick: handleReset, disabled: busy
          }, 'Resetar 50/30/20'),
          React.createElement('button', {
            className: 'pln-btn-primary', type: 'button', onClick: handleSave, disabled: busy
          }, 'Salvar')
        )
      )
    );
  }

  // ─── Copy-limits sheet (placeholder visual) ────────────────
  function CopySheet(props) {
    var stPicking = React.useState(false);
    var picking = stPicking[0]; var setPicking = stPicking[1];
    var stYear = React.useState(parseInt(String(props.selectedMonth || '').slice(0, 4), 10) || new Date().getFullYear());
    var pickYear = stYear[0]; var setPickYear = stYear[1];

    return React.createElement('div', {
      className: 'pln-sheet-backdrop', onClick: props.onClose
    },
      React.createElement('div', {
        className: 'pln-sheet', onClick: function (e) { e.stopPropagation(); }
      },
        React.createElement('div', { className: 'pln-sheet-grip' }),
        React.createElement('div', { className: 'pln-sheet-head' },
          React.createElement('span', {
            className: 'pln-sheet-emoji',
            style: { background: 'var(--accent-soft)', color: 'var(--accent)' }
          }, React.createElement(window.Icon.Import, { size: 20 })),
          React.createElement('div', { className: 'pln-sheet-titles' },
            React.createElement('div', { className: 'pln-sheet-eyebrow' }, 'Atalho'),
            React.createElement('div', { className: 'pln-sheet-title' }, 'Copiar limites')
          ),
          React.createElement('button', {
            className: 'pln-sheet-x', onClick: props.onClose
          }, React.createElement(window.Icon.X, { size: 16 }))
        ),
        React.createElement('div', { className: 'pln-sheet-body' },
          React.createElement('button', {
            className: 'pln-copy-opt', onClick: props.onCopyPrevMonth
          },
            React.createElement('span', { className: 'pln-copy-opt-ic' },
              React.createElement(window.Icon.Left, { size: 17 })
            ),
            React.createElement('span', { className: 'pln-copy-opt-txt' },
              React.createElement('span', { className: 'pln-copy-opt-main' }, 'Copiar do mes anterior'),
              React.createElement('span', { className: 'pln-copy-opt-sub' }, 'Traz os limites do mes anterior para ca')
            ),
            React.createElement(window.Icon.Right, { size: 16, style: { color: 'var(--muted-2)' } })
          ),
          React.createElement('button', {
            className: 'pln-copy-opt',
            onClick: function () { setPicking(function (v) { return !v; }); }
          },
            React.createElement('span', { className: 'pln-copy-opt-ic' },
              React.createElement(window.Icon.Calendar, { size: 17 })
            ),
            React.createElement('span', { className: 'pln-copy-opt-txt' },
              React.createElement('span', { className: 'pln-copy-opt-main' }, 'Copiar de um mes especifico'),
              React.createElement('span', { className: 'pln-copy-opt-sub' }, 'Escolha qualquer mes do historico')
            ),
            React.createElement(window.Icon.Down, {
              size: 16,
              style: {
                color: 'var(--muted-2)',
                transform: picking ? 'rotate(180deg)' : 'none',
                transition: 'transform .18s'
              }
            })
          ),
          picking
            ? React.createElement(YearStepper, { year: pickYear, onChange: setPickYear })
            : null,
          picking
            ? React.createElement('div', { className: 'pln-months-grid', style: { marginTop: 0 } },
                PLN_MONTHS.map(function (m, idx) {
                  return React.createElement('button', {
                    key: m, className: 'pln-month-cell',
                    onClick: function () { props.onCopySpecificMonth(idx, pickYear); }
                  }, m);
                })
              )
            : null,
          React.createElement('button', {
            className: 'pln-copy-opt', onClick: props.onSuggestAverage
          },
            React.createElement('span', { className: 'pln-copy-opt-ic' },
              React.createElement(window.Icon.TrendUp, { size: 17 })
            ),
            React.createElement('span', { className: 'pln-copy-opt-txt' },
              React.createElement('span', { className: 'pln-copy-opt-main' }, 'Sugerir pelo gasto típico'),
              React.createElement('span', { className: 'pln-copy-opt-sub' }, 'Mediana dos últimos meses, sem você perder o que já definiu')
            ),
            React.createElement(window.Icon.Right, { size: 16, style: { color: 'var(--muted-2)' } })
          )
        )
      )
    );
  }

  // ─── Limites sugeridos pela mediana (C1 · Phase 20) ─────────
  // Cada linha: valor sugerido + "mediana · média · meses"; −10% / = / +10% em
  // 1 toque, nunca abaixo do que já está assumido no mês (piso). Categoria que
  // já tem limite vem DESMARCADA e avisa que substitui. Esporádica não tem
  // limite mensal: sugere compromisso anual.
  function SuggestPreviewSheet(props) {
    var suggestions = props.suggestions || [];
    var fmt = function (v) { return window.fmtBRL(v).replace(',00', ''); };
    var stPicked = React.useState(function () {
      var s = new Set();
      suggestions.forEach(function (sug, i) { if (!sug.esporadica && sug.atual == null) s.add(i); });
      return s;
    });
    var picked = stPicked[0]; var setPicked = stPicked[1];
    var stAj = React.useState({});
    var aj = stAj[0]; var setAj = stAj[1];
    var stInfo = React.useState(false);
    var info = stInfo[0]; var setInfo = stInfo[1];

    function valorDe(s, i) {
      var f = aj[i] || 0;
      var v = Math.round((s.monthly_limit || 0) * (1 + 0.1 * f));
      return Math.max(v, s.piso || 0);
    }
    function toggle(i) {
      setPicked(function (p) {
        var n = new Set(p);
        if (n.has(i)) n.delete(i); else n.add(i);
        return n;
      });
    }
    function ajustar(i, f) {
      setAj(function (a) { var n = Object.assign({}, a); n[i] = f; return n; });
      setPicked(function (p) { var n = new Set(p); n.add(i); return n; });
    }

    var pickedCount = picked.size;
    var nMeses = suggestions.reduce(function (m, s) { return Math.max(m, s.meses || 0); }, 0);

    return React.createElement('div', {
      className: 'pln-sheet-backdrop', onClick: props.onClose
    },
      React.createElement('div', {
        className: 'pln-sheet', onClick: function (e) { e.stopPropagation(); }
      },
        React.createElement('div', { className: 'pln-sheet-grip' }),
        React.createElement('div', { className: 'pln-sheet-head' },
          React.createElement('span', {
            className: 'pln-sheet-emoji',
            style: { background: 'var(--accent-soft)', color: 'var(--accent)' }
          }, React.createElement(window.Icon.TrendUp, { size: 20 })),
          React.createElement('div', { className: 'pln-sheet-titles' },
            React.createElement('div', { className: 'pln-sheet-eyebrow' }, 'Sugestão'),
            React.createElement('div', { className: 'pln-sheet-title' }, 'Limites pelo seu gasto típico')
          ),
          React.createElement('button', {
            className: 'pln-sheet-x', onClick: props.onClose, 'aria-label': 'Fechar'
          }, React.createElement(window.Icon.X, { size: 16 }))
        ),
        React.createElement('div', { className: 'pln-sheet-body' },
          React.createElement('div', { className: 'pln-field-lbl pln-sug-intro' },
            'Baseado nos últimos ' + nMeses + ' ' + (nMeses === 1 ? 'mês' : 'meses') + '. ',
            React.createElement('button', {
              type: 'button', className: 'pln-sug-info', 'aria-expanded': info,
              onClick: function () { setInfo(!info); }
            }, info ? 'Fechar ▴' : 'Como calculamos ⓘ')
          ),
          info ? React.createElement('div', { className: 'pln-sug-explica' },
            'Usamos a mediana: o valor do meio dos seus meses, contando mês sem gasto como zero. ',
            'Assim um mês fora da curva não puxa o limite para cima. ',
            'O limite nunca fica abaixo do que já está assumido no mês (lançamentos, parcelas do cartão e compromissos da categoria). ',
            'Gasto que aparece só de vez em quando não ganha limite mensal: vale mais como compromisso anual.'
          ) : null,
          React.createElement('div', { className: 'pln-suggest-list' },
            suggestions.map(function (s, i) {
              if (s.esporadica) {
                return React.createElement('div', { key: s.cat_key, className: 'pln-suggest-row pln-sug-esp' },
                  React.createElement('span', { className: 'pln-suggest-emoji' }, s.emoji),
                  React.createElement('span', { className: 'pln-suggest-info' },
                    React.createElement('span', { className: 'pln-suggest-label' }, s.label),
                    React.createElement('span', { className: 'pln-suggest-source' },
                      'Gasto de vez em quando (' + fmt(s.total) + ' em ' + s.meses + ' meses). Sem limite mensal: cadastre como compromisso anual em Compromissos.')
                  )
                );
              }
              var on = picked.has(i);
              var f = aj[i] || 0;
              var v = valorDe(s, i);
              return React.createElement('div', {
                key: s.cat_key, className: 'pln-suggest-row pln-sug-row' + (on ? ' on' : '')
              },
                React.createElement('button', {
                  type: 'button', className: 'pln-sug-pick', role: 'checkbox', 'aria-checked': on,
                  onClick: function () { toggle(i); }
                },
                  React.createElement('span', { className: 'pln-suggest-check' },
                    on ? React.createElement(window.Icon.Check, { size: 14 }) : null
                  ),
                  React.createElement('span', { className: 'pln-suggest-emoji' }, s.emoji),
                  React.createElement('span', { className: 'pln-suggest-info' },
                    React.createElement('span', { className: 'pln-suggest-label' }, s.label),
                    React.createElement('span', { className: 'pln-suggest-source' },
                      'mediana ' + fmt(s.mediana) + ' · média ' + fmt(s.media) + ' · ' + s.meses + (s.meses === 1 ? ' mês' : ' meses')
                      + ((s.piso || 0) > 0 && s.piso >= s.mediana ? ' · já assumido ' + fmt(s.piso) : '')),
                    s.atual != null
                      ? React.createElement('span', { className: 'pln-suggest-source pln-sug-aviso' },
                          'Substitui seu limite de ' + fmt(s.atual))
                      : null
                  ),
                  React.createElement('span', { className: 'pln-suggest-value' }, fmt(v))
                ),
                React.createElement('div', { className: 'pln-sug-aj', role: 'group', 'aria-label': 'Ajustar ' + s.label },
                  [[-1, '−10%'], [0, 'Manter'], [1, '+10%']].map(function (o) {
                    return React.createElement('button', {
                      key: o[0], type: 'button', className: 'pln-sug-aj-b' + (f === o[0] ? ' on' : ''),
                      'aria-pressed': f === o[0], onClick: function () { ajustar(i, o[0]); }
                    }, o[1]);
                  })
                )
              );
            })
          )
        ),
        React.createElement('div', { className: 'pln-sheet-foot' },
          React.createElement('button', {
            className: 'pln-btn pln-btn-ghost', onClick: props.onClose
          }, 'Cancelar'),
          React.createElement('button', {
            className: 'pln-btn pln-btn-primary',
            disabled: pickedCount === 0,
            onClick: function () {
              var selected = [];
              suggestions.forEach(function (s, i) {
                if (picked.has(i) && !s.esporadica) selected.push(Object.assign({}, s, { monthly_limit: valorDe(s, i) }));
              });
              props.onApply(selected);
            }
          }, 'Aplicar (' + pickedCount + ')')
        )
      )
    );
  }

  // ─── Empty state ──────────────────────────────────────────
  function PlnEmptyState(props) {
    return React.createElement('div', { className: 'pln-body' },
      React.createElement('div', { className: 'pln-empty' },
        React.createElement('div', { className: 'pln-empty-art' },
          React.createElement(window.Icon.Pie, { size: 36 })
        ),
        React.createElement('div', { className: 'pln-empty-title' },
          'Planeje seu mes por categoria'
        ),
        React.createElement('div', { className: 'pln-empty-body' },
          'Defina quanto pretende gastar em cada categoria. O Fides acompanha o realizado, ' +
          'avisa quando voce se aproxima do limite e mostra como seu dinheiro se divide entre ' +
          'o essencial, o estilo de vida e as dividas.'
        ),
        React.createElement('div', { className: 'pln-empty-rule' },
          React.createElement('div', {
            className: 'pln-empty-rule-seg',
            style: { background: 'var(--g-essencial)' }
          },
            React.createElement('span', { className: 'pln-empty-rule-pct' }, '50%'),
            React.createElement('span', { className: 'pln-empty-rule-lbl' }, 'Essencial')
          ),
          React.createElement('div', {
            className: 'pln-empty-rule-seg',
            style: { background: 'var(--g-estilo)' }
          },
            React.createElement('span', { className: 'pln-empty-rule-pct' }, '30%'),
            React.createElement('span', { className: 'pln-empty-rule-lbl' }, 'Estilo')
          ),
          React.createElement('div', {
            className: 'pln-empty-rule-seg',
            style: { background: 'var(--g-divida)' }
          },
            React.createElement('span', { className: 'pln-empty-rule-pct' }, '20%'),
            React.createElement('span', { className: 'pln-empty-rule-lbl' }, 'Dividas')
          )
        ),
        React.createElement('div', { className: 'pln-empty-acts' },
          React.createElement('button', {
            className: 'pln-btn pln-btn-primary', onClick: props.onApplyRule
          },
            React.createElement(window.Icon.Sparkles, { size: 16 }),
            'Comecar com a regra 50·30·20'
          ),
          React.createElement('button', {
            className: 'pln-btn pln-btn-ghost', onClick: props.onCopy
          },
            React.createElement(window.Icon.Import, { size: 15 }),
            'Copiar de outro mes'
          )
        )
      )
    );
  }

  // ─── Rule info card (Lote 4B) ─────────────────────────────
  function RuleInfoCard() {
    var stCollapsed = React.useState(function () {
      // 24-A4b: começa recolhido; só abre se a pessoa abriu antes.
      try { return localStorage.getItem('fides:collapsed_503020_card') !== '0'; }
      catch (_) { return true; }
    });
    var collapsed = stCollapsed[0];
    var setCollapsed = stCollapsed[1];

    function handleToggle() {
      var next = !collapsed;
      try { localStorage.setItem('fides:collapsed_503020_card', next ? '1' : '0'); } catch (_) {}
      setCollapsed(next);
    }

    return React.createElement('div', { className: 'pln-rule-card' + (collapsed ? ' collapsed' : '') },
      React.createElement('button', {
        className: 'pln-rule-toggle',
        type: 'button',
        onClick: handleToggle,
        'aria-expanded': String(!collapsed),
        'aria-label': collapsed ? 'Expandir dica 50/30/20' : 'Recolher dica 50/30/20'
      },
        React.createElement('div', { className: 'pln-rule-eyebrow' },
          React.createElement(window.Icon.Sparkles, { size: 12 }),
          'Sobre a regra 50·30·20'
        ),
        React.createElement(window.Icon.Down, { size: 14, className: 'pln-rule-chevron' })
      ),
      !collapsed
        ? React.createElement('p', { className: 'pln-rule-body' },
            'Um guia simples de quanto da sua renda destinar a cada grupo: ',
            React.createElement('b', null, '50% Essencial'),
            ' (moradia, mercado, transporte), ',
            React.createElement('b', null, '30% Estilo de vida'),
            ' (lazer, compras, assinaturas) e ',
            React.createElement('b', null, '20% Dividas e investimentos'),
            '. Voce pode ajustar essas metas no botao Editar metas.'
          )
        : null
    );
  }

  // ─── computeInsights ──────────────────────────────────────
  function computeInsights(groups, totals, prevTxs) {
    var hasHistory = !!(prevTxs && prevTxs.length > 0);

    // Prioridade de corte por grupo: estilo de vida é o mais cortável,
    // essencial é o que menos se deve cortar. Menor índice = cortar primeiro.
    var CUT_PRIORITY = { estilo: 0, divida: 1, essencial: 2 };

    var overCats = [];
    groups.forEach(function(g) {
      g.cats.forEach(function(c) {
        if (c.limit > 0 && c.spent > c.limit) {
          overCats.push({
            name: c.label, cat_key: c.cat_key, grp: g.id,
            spent: c.spent, limit: c.limit, over: c.spent - c.limit
          });
        }
      });
    });
    // Ordena por maior R$ (usado no card "Maior vazamento", que é factual).
    var overByAmount = overCats.slice().sort(function(a, b) { return b.over - a.over; });
    // Ordena por prioridade de corte, depois por R$ (usado na "Ação sugerida").
    var overByCutPriority = overCats.slice().sort(function(a, b) {
      var pa = CUT_PRIORITY[a.grp] != null ? CUT_PRIORITY[a.grp] : 99;
      var pb = CUT_PRIORITY[b.grp] != null ? CUT_PRIORITY[b.grp] : 99;
      return (pa - pb) || (b.over - a.over);
    });

    var prevSpent = {};
    if (hasHistory) {
      prevTxs.forEach(function(t) {
        if (t.isTransfer || t.val >= 0 || t.status !== 'pago') return;
        prevSpent[t.cat] = (prevSpent[t.cat] || 0) + Math.abs(t.val);
      });
    }

    // Tendência só é real com base e alta materiais em R$ — % sobre base
    // pequena ("+835% sobre R$ 53") engana. O número que importa é o R$.
    var TREND_MIN_BASE = 100;   // gasto mínimo no mês anterior
    var TREND_MIN_RISE = 100;   // alta mínima em R$ vs mês anterior
    var topTrend = null;
    if (hasHistory) {
      var trends = [];
      groups.forEach(function(g) {
        g.cats.forEach(function(c) {
          var prev = prevSpent[c.cat_key] || 0;
          var rise = c.spent - prev;
          if (prev >= TREND_MIN_BASE && rise >= TREND_MIN_RISE) {
            trends.push({
              name: c.label, current: c.spent, prev: prev,
              rise: rise, delta: rise / prev
            });
          }
        });
      });
      // Ordena pela maior alta em R$ (não pela maior %).
      trends.sort(function(a, b) { return b.rise - a.rise; });
      if (trends.length > 0) topTrend = trends[0];
    }

    var worstGroup = null;
    var worstPct = 1;
    var worstOver = 0;
    groups.forEach(function(g) {
      if (g.limit > 0) {
        var gSpent = (g.spentLimited != null ? g.spentLimited : g.spent);
        var pct = gSpent / g.limit;  // base: só categorias com limite (D3)
        if (pct > worstPct) { worstPct = pct; worstGroup = g; worstOver = gSpent - g.limit; }
      }
    });

    var sobra = (totals.planned || 0) - (totals.realized || 0);
    var cards = [];

    if (worstGroup) {
      cards.push({
        tone: 'bad', ico: '🥧',
        title: 'Limite do grupo',
        amt: worstOver,
        text: worstGroup.label + ' está em ' + Math.round(worstPct * 100)
          + '% do limite nas categorias com limite: ' + fmtVal(worstOver)
          + ' acima do planejado.'
      });
    }

    if (overByAmount.length > 0) {
      var top = overByAmount[0];
      cards.push({
        tone: 'bad', ico: '📈',
        title: 'Maior vazamento',
        amt: top.over,
        text: top.name + ' é seu maior estouro: ' + fmtVal(top.over)
          + ' acima do limite de ' + fmtVal(top.limit) + '.'
      });
    }

    if (topTrend && cards.length < 4) {
      cards.push({
        tone: 'warn', ico: '📊',
        title: 'Tendência de alta',
        amt: topTrend.rise,
        text: topTrend.name + ' subiu ' + fmtVal(topTrend.rise) + ' (~'
          + Math.round(topTrend.delta * 100) + '%) em relação ao mês passado.'
      });
    }

    if (overByCutPriority.length > 0 && cards.length < 4) {
      var target = overByCutPriority[0];
      cards.push({
        tone: 'ok', ico: '✦',
        title: 'Ação sugerida',
        amt: target.over,
        text: 'Reduzir ' + fmtVal(target.over) + ' em ' + target.name
          + ' é o corte mais saudável para voltar à meta.'
      });
    }

    if (sobra > 0 && cards.length < 4) {
      cards.push({
        tone: 'ok', ico: '✓',
        title: overCats.length === 0 ? 'Bom controle' : 'Saldo positivo',
        amt: sobra,
        text: overCats.length === 0
          ? 'Sobra de ' + fmtVal(sobra) + ' este mês com todas as categorias dentro do limite.'
          : 'Apesar dos estouros, sobra de ' + fmtVal(sobra) + ' no mês — bom controle geral.'
      });
    }

    return { cards: cards.slice(0, 4), hasHistory: hasHistory };
  }

  // ─── PlnMesInsights ───────────────────────────────────────
  function PlnMesInsights(props) {
    var groups  = props.groups  || [];
    var totals  = props.totals  || {};
    var prevTxs = props.prevTxs || [];
    var isPremium = props.isPremium || false;

    var stAI = React.useState(false);
    var aiLoading = stAI[0]; var setAiLoading = stAI[1];

    var stAIResult = React.useState(null);
    var aiResult = stAIResult[0]; var setAiResult = stAIResult[1];

    var stAIError = React.useState(null);
    var aiError = stAIError[0]; var setAiError = stAIError[1];

    var stCooldown = React.useState(0);
    var cooldown = stCooldown[0]; var setCooldown = stCooldown[1];

    // Countdown do cooldown — hook no TOPO do componente, nunca dentro de handleAiClick (Rules of Hooks)
    React.useEffect(function() {
      if (cooldown <= 0) return;
      var t = setTimeout(function() {
        setCooldown(function(c) { return Math.max(0, c - 1); });
      }, 1000);
      return function() { clearTimeout(t); };
    }, [cooldown]);

    var result   = computeInsights(groups, totals, prevTxs);
    var cards    = result.cards;
    var hasHistory = result.hasHistory;

    if (!cards.length) return null;

    function friendlyAiError(errCode) {
      var map = {
        JWT_MISSING:        'Sessão expirada. Atualize a página e tente novamente.',
        JWT_INVALID:        'Sessão expirada. Atualize a página e tente novamente.',
        USER_DAILY_LIMIT:   'Você atingiu o limite diário de análises. Tente novamente amanhã.',
        RATE_LIMIT:         'Muitas pessoas usando a IA agora. Tente novamente em instantes.',
        EMPTY_REPLY:        'A IA não conseguiu gerar uma análise dessa vez. Tente novamente.',
        GEMINI_ERROR:       'O assistente está temporariamente indisponível. Tente novamente em instantes.',
        INTERNAL_ERROR:     'O assistente está temporariamente indisponível. Tente novamente em instantes.',
        GEMINI_KEY_MISSING: 'O assistente está temporariamente indisponível. Tente novamente em instantes.',
        GEMINI_BAD_REQUEST: 'O assistente está temporariamente indisponível. Tente novamente em instantes.',
        NETWORK:            'Sem conexão. Verifique a internet e tente de novo.',
        FREE_MONTHLY_LIMIT: 'Você usou toda a degustação gratuita de IA deste mês. O Premium libera uso amplo da IA, com limite justo de uso — veja os planos no seu Perfil.',
        PREMIUM_REQUIRED:   'A Análise da IA é um recurso do plano Premium. Veja os planos no seu Perfil.',
      };
      return map[errCode] || 'Não consegui gerar a análise agora. Tente novamente em instantes.';
    }

    function buildAiContext() {
      var parts = [];
      if (groups && groups.length > 0) {
        var groupLines = groups
          .filter(function(g) { return g && g.label != null && g.limit != null; })
          .map(function(g) {
            var pct = g.limit > 0 ? Math.round((g.spent / g.limit) * 100) : 0;
            return g.label + ': ' + fmtVal(g.spent) + ' de ' + fmtVal(g.limit) + ' (' + pct + '%)';
          });
        if (groupLines.length > 0) {
          parts.push('Status do Planejamento (50·30·20): ' + groupLines.join('; ') + '.');
        }
      }
      if (prevTxs && prevTxs.length > 0) {
        parts.push('Há histórico do mês anterior disponível para comparação de tendência.');
      }
      return parts.join(' ');
    }

    function handleAiClick() {
      if (aiLoading || cooldown > 0) return;
      setAiError(null);
      setAiResult(null);
      setAiLoading(true);

      (async function() {
        try {
          var jwt = null;
          if (window.fidesAuth && typeof window.fidesAuth.getSession === 'function') {
            var sessionResp = await window.fidesAuth.getSession();
            var sessionData = sessionResp && sessionResp.data;
            jwt = (sessionData && sessionData.session && sessionData.session.access_token) || null;
          }
          if (!jwt) {
            setAiError(friendlyAiError('JWT_MISSING'));
            setAiLoading(false);
            return;
          }

          var res = await fetch('/api/assistant', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ' + jwt,
            },
            body: JSON.stringify({
              messages: [{ role: 'user', content: 'Analise meu orçamento deste mês e aponte os principais pontos de atenção.' }],
              context: buildAiContext(),
              mode: 'analysis',
              toolResults: null,
            }),
          });

          var data = await res.json().catch(function() { return {}; });

          if (!res.ok) {
            var errCode = data && data.error;
            if (res.status === 429 || errCode === 'USER_DAILY_LIMIT' || errCode === 'RATE_LIMIT') {
              setCooldown(COOLDOWN_RATELIMIT_SEC);
            } else {
              setCooldown(COOLDOWN_NORMAL_SEC);
            }
            setAiError(friendlyAiError(errCode));
            setAiLoading(false);
            return;
          }

          var reply = data && data.reply;
          if (!reply) {
            setCooldown(COOLDOWN_NORMAL_SEC);
            setAiError(friendlyAiError('EMPTY_REPLY'));
            setAiLoading(false);
            return;
          }

          setAiResult(reply);
          setCooldown(COOLDOWN_NORMAL_SEC);
          setAiLoading(false);
        } catch (err) {
          setCooldown(COOLDOWN_NORMAL_SEC);
          setAiError(friendlyAiError('NETWORK'));
          setAiLoading(false);
        }
      })();
    }

    return React.createElement('div', { className: 'pln-mes-insights' },
      React.createElement('div', { className: 'pln-mi-head' },
        React.createElement('span', { className: 'pln-mi-title-ico' }, '💡'),
        React.createElement('span', { className: 'pln-mi-title' }, 'Insights do mês')
      ),
      React.createElement('div', { className: 'pln-mi-cards' },
        cards.map(function(card, i) {
          return React.createElement('div', {
            key: i, className: 'pln-mi-card pln-mi-card--' + card.tone
          },
            React.createElement('span', { className: 'pln-mi-icon' }, card.ico),
            React.createElement('div', { className: 'pln-mi-body' },
              React.createElement('div', { className: 'pln-mi-hd' },
                React.createElement('span', { className: 'pln-mi-title-sm' }, card.title),
                card.amt != null
                  ? React.createElement('span', { className: 'pln-mi-amt' },
                      fmtVal(Math.abs(card.amt)))
                  : null
              ),
              React.createElement('p', { className: 'pln-mi-text' }, card.text)
            )
          );
        })
      ),
      React.createElement('div', { className: 'pln-mi-footer' },
        !hasHistory
          ? React.createElement('p', { className: 'pln-mi-hint' },
              'Insights de tendência aparecem quando houver histórico do mês anterior.')
          : null,
        isPremium
          ? React.createElement('button', {
              type: 'button',
              className: 'pln-mi-ai-btn',
              disabled: aiLoading || cooldown > 0,
              onClick: handleAiClick
            },
              aiLoading
                ? React.createElement('span', { className: 'pln-mi-spin' })
                : React.createElement('span', null, '🤖'),
              React.createElement('span', null,
                aiLoading ? 'Analisando…' : (cooldown > 0 ? ('Aguarde ' + cooldown + 's') : 'Análise da IA'))
            )
          : React.createElement('div', { className: 'pln-mi-ai-upsell' },
              React.createElement('span', null, '🔒'),
              React.createElement('span', null, 'Análise da IA é um recurso Premium — veja os planos no seu Perfil.')
            ),
        (aiResult && !aiError)
          ? React.createElement('div', { className: 'pln-mi-ai-result' },
              aiResult.split('\n').map(function(line, j) {
                return React.createElement('p', { key: j }, line);
              }))
          : null,
        aiError
          ? React.createElement('div', { className: 'pln-mi-ai-error' },
              React.createElement('span', null, '⚠️'),
              React.createElement('span', null, aiError))
          : null
      )
    );
  }

  // ─── Main component ───────────────────────────────────────
  function FidesOrcamento() {
    var store = window.useFides();
    var categoryUsage      = store.categoryUsage || [];
    var monthTransactions  = store.monthTransactions || [];
    var selectedMonth      = store.selectedMonth;
    var setSelectedMonth   = store.setSelectedMonth;
    var setCategoryLimit   = store.setCategoryLimit;
    var removeCategoryLimit = store.removeCategoryLimit;
    var groupTargets        = store.groupTargets || { essencial: 0.50, estilo: 0.30, divida: 0.20 };
    var setGroupTargetsStore = store.setGroupTargets;
    var resetGroupTargetsStore = store.resetGroupTargets;

    var toast = window.FidesUI.useToast();
    var refConfirm = window.FidesUI.useConfirm();
    var ConfirmHost = refConfirm.ConfirmHost;
    var confirm = refConfirm.confirm;

    var stIncPend = React.useState(true);
    var incPend = stIncPend[0]; var setIncPend = stIncPend[1];
    var stExp = React.useState(null);
    var expanded = stExp[0]; var setExpanded = stExp[1];
    var stEdit = React.useState(null);
    var editing = stEdit[0]; var setEditing = stEdit[1];
    var stLimit = React.useState(null);
    var limitSheet = stLimit[0]; var setLimitSheet = stLimit[1];
    var stCopy = React.useState(false);
    var copySheet = stCopy[0]; var setCopySheet = stCopy[1];
    var stSuggestPreview = React.useState(null);
    var suggestPreview = stSuggestPreview[0]; var setSuggestPreview = stSuggestPreview[1];
    var stCollapsed = React.useState({});
    var collapsedGroups = stCollapsed[0]; var setCollapsedGroups = stCollapsed[1];
    var stTargets = React.useState(false);
    var targetsSheetOpen = stTargets[0]; var setTargetsSheetOpen = stTargets[1];

    var lbl = typeof store.monthLabel === 'function'
      ? store.monthLabel(selectedMonth)
      : { long: fmtMesLongo(selectedMonth), short: selectedMonth };

    // Dia atual para projecao
    var today = new Date();
    var parts = String(selectedMonth).split('-').map(Number);
    var daysInMonth = new Date(parts[0], parts[1], 0).getDate();
    var isCurrentMonth = today.getFullYear() === parts[0] && (today.getMonth() + 1) === parts[1];
    var dayElapsed = isCurrentMonth ? today.getDate() : daysInMonth;

    // Ajustar spent pelo toggle "incluir pendentes"
    var adjustedUsage = React.useMemo(function () {
      if (incPend) return categoryUsage;
      var spentMap = {};
      monthTransactions.forEach(function (t) {
        if (t.isTransfer || t.val >= 0 || t.status !== 'pago') return;
        spentMap[t.cat] = (spentMap[t.cat] || 0) + Math.abs(t.val);
      });
      return categoryUsage.map(function (c) {
        var sp = spentMap[c.cat_key] || 0;
        var p = c.limit ? Math.round((sp / c.limit) * 100) : null;
        var st = !c.limit ? null : p >= 100 ? 'over' : p >= 80 ? 'warn' : 'ok';
        var n = {};
        for (var k in c) if (Object.prototype.hasOwnProperty.call(c, k)) n[k] = c[k];
        n.spent = sp; n.pct = p; n.status = st;
        return n;
      });
    }, [incPend, categoryUsage, monthTransactions]);

    // Receita do mes. F2-c (D14): com renda base cadastrada (Minha renda),
    // o % usa ela (sem extras); senão, as receitas lançadas no mês.
    var rendaBase = store.rendaBase;
    var receita = React.useMemo(function () {
      if (rendaBase != null) return rendaBase;
      return monthTransactions
        .filter(function (t) { return t.val > 0 && !t.isTransfer; })
        .reduce(function (s, t) { return s + t.val; }, 0);
    }, [monthTransactions, rendaBase]);

    // Construir grupos
    var groups = React.useMemo(function () {
      var ids = ['essencial', 'estilo', 'divida'];
      return ids.map(function (id) {
        var cats = adjustedUsage.filter(function (c) { return c.grp === id; });
        var withLimit = cats.filter(function (c) { return c.limit > 0; });
        var noLimit = cats.filter(function (c) {
          return !c.limit && c.spent > 0;
        });
        withLimit.sort(function (a, b) {
          var rank = { bad: 3, warn: 2, ok: 1 };
          var ra = a.limit ? (a.spent / a.limit >= 1 ? 'bad' : a.spent / a.limit >= 0.8 ? 'warn' : 'ok') : 'ok';
          var rb = b.limit ? (b.spent / b.limit >= 1 ? 'bad' : b.spent / b.limit >= 0.8 ? 'warn' : 'ok') : 'ok';
          return (rank[rb] || 0) - (rank[ra] || 0) || b.spent - a.spent;
        });
        var limit = cats.reduce(function (s, c) { return s + (c.limit || 0); }, 0);
        var spent = cats.reduce(function (s, c) { return s + c.spent; }, 0);
        var spentLimited = cats.reduce(function (s, c) {
          return s + (c.limit > 0 ? c.spent : 0);
        }, 0);
        return {
          id: id,
          label: (GROUP_META[id] || {}).label || id,
          target: Math.round(((groupTargets || {})[id] || 0) * 100),
          cats: cats, withLimit: withLimit, noLimit: noLimit,
          limit: limit, spent: spent, spentLimited: spentLimited
        };
      });
    }, [adjustedUsage, groupTargets]);

    var totals = React.useMemo(function () {
      var planned = 0, realized = 0, withLim = 0, inLim = 0;
      groups.forEach(function (g) {
        g.cats.forEach(function (c) {
          planned += (c.limit || 0);
          realized += c.spent;
          if (c.limit > 0) { withLim++; if (c.spent <= c.limit) inLim++; }
        });
      });
      var proj = (isCurrentMonth && dayElapsed < 7)
        ? null
        : (dayElapsed ? realized * (daysInMonth / dayElapsed) : realized);
      return {
        planned: planned, realized: realized, projection: proj,
        catsWithLimit: withLim, catsInLimit: inLim
      };
    }, [groups, daysInMonth, dayElapsed]);

    var dist = React.useMemo(function () {
      var d = { essencial: 0, estilo: 0, divida: 0 };
      groups.forEach(function (g) { d[g.id] = g.spent; });
      d.total = d.essencial + d.estilo + d.divida;
      return d;
    }, [groups]);

    function toggleGroup(gid) {
      setCollapsedGroups(function (p) {
        var n = {};
        for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) n[k] = p[k];
        n[gid] = !n[gid];
        return n;
      });
    }

    function onEditSave(catKey, raw) {
      if (raw !== null) {
        var v = parseBR(raw);
        if (v > 0) {
          Promise.resolve(setCategoryLimit(catKey, v, 'this'))
            .then(function () { toast.success('Limite atualizado'); })
            .catch(function () { toast.error('Erro ao salvar'); });
        }
      }
      setEditing(null);
    }

    function onSaveLimit(catKey, value, mode, picked) {
      var scope = mode === 'all' ? 'default'
                : mode === 'specific' ? 'custom'
                : 'this';
      var months = null;
      if (scope === 'custom') {
        // picked já vem como 'AAAA-MM' (o seletor de ano permite outro ano).
        months = Array.from(picked || []).sort();
      }

      // Se vamos salvar um novo padrao (scope='default') e o mes atual ja
      // tiver um override proprio, esse override continua valendo por
      // prioridade (byMonth > default). Guardamos o valor antes de salvar
      // para, depois, oferecer remove-lo e aplicar o novo padrao tambem
      // ao mes atual.
      var currentOverride = (scope === 'default'
        && store.categoryLimits[catKey]
        && store.categoryLimits[catKey].byMonth
        && store.categoryLimits[catKey].byMonth[selectedMonth] != null)
        ? store.categoryLimits[catKey].byMonth[selectedMonth]
        : null;

      Promise.resolve(setCategoryLimit(catKey, value, scope, months))
        .then(function () {
          if (scope === 'this') toast.success('Limite definido para ' + lbl.long);
          else if (scope === 'default') toast.success('Limite padrao salvo');
          else toast.success('Limite aplicado a ' + (months || []).length + ' meses');
          setLimitSheet(null);

          if (currentOverride != null) {
            confirm({
              title: 'Atualizar ' + lbl.long + '?',
              message: lbl.long + ' tem um valor especifico de '
                + window.fmtBRL(currentOverride).replace(',00', '')
                + '. Remover esse valor para usar o novo padrao ('
                + window.fmtBRL(value).replace(',00', '') + ') neste mes tambem?',
              confirmLabel: 'Usar novo padrao'
            }).then(function (ok) {
              if (!ok) return;
              Promise.resolve(removeCategoryLimit(catKey, 'this'))
                .then(function () { toast.success('Mes atual atualizado para o padrao'); })
                .catch(function () { toast.error('Erro ao atualizar mes atual'); });
            });
          }
        })
        .catch(function () { toast.error('Erro ao salvar limite'); });
    }

    function onRemoveLimit(catKey) {
      confirm({
        title: 'Remover limite?',
        message: 'Esta categoria voltara a aparecer sem limite definido.',
        destructive: true,
        confirmLabel: 'Remover limite'
      }).then(function (ok) {
        if (!ok) return;
        Promise.resolve(removeCategoryLimit(catKey, 'this'))
          .then(function () {
            toast.warn('Limite removido');
            setLimitSheet(null);
          })
          .catch(function () { toast.error('Erro ao remover limite'); });
      });
    }

    function buildMonthLabel(m) {
      return typeof store.monthLabel === 'function'
        ? store.monthLabel(m)
        : { long: fmtMesLongo(m), short: m };
    }

    function handleCopyFromMonth(sourceMonth) {
      if (!sourceMonth || sourceMonth === selectedMonth) {
        toast.info('Selecione um mes diferente do atual');
        return;
      }
      var limits = store.categoryLimits || {};
      var hasSource = Object.keys(limits).some(function (k) {
        return limits[k] && limits[k].byMonth && limits[k].byMonth[sourceMonth] != null;
      });
      if (!hasSource) {
        toast.info('Nenhum limite encontrado em ' + buildMonthLabel(sourceMonth).long);
        return;
      }
      var overwriteCount = Object.keys(limits).filter(function (k) {
        return limits[k] && limits[k].byMonth
          && limits[k].byMonth[sourceMonth] != null
          && limits[k].byMonth[selectedMonth] != null;
      }).length;

      function proceed() {
        Promise.resolve(store.copyLimitsFromMonth(sourceMonth, selectedMonth))
          .then(function (res) {
            var n = (res && res.copied) || 0;
            if (!n) {
              toast.info('Nenhum limite encontrado em ' + buildMonthLabel(sourceMonth).long);
            } else {
              toast.success(n + ' limite' + (n === 1 ? '' : 's') + ' copiado'
                + (n === 1 ? '' : 's') + ' de ' + buildMonthLabel(sourceMonth).long);
            }
            setCopySheet(false);
          })
          .catch(function () { toast.error('Erro ao copiar limites'); });
      }

      if (overwriteCount > 0) {
        confirm({
          title: 'Sobrescrever limites?',
          message: overwriteCount + ' categoria' + (overwriteCount === 1 ? '' : 's')
            + ' ja tem limite definido em ' + lbl.long + '. Copiar de '
            + buildMonthLabel(sourceMonth).long + ' vai sobrescrever '
            + (overwriteCount === 1 ? 'esse valor' : 'esses valores') + '.',
          destructive: true,
          confirmLabel: 'Sobrescrever'
        }).then(function (ok) { if (ok) proceed(); });
      } else {
        proceed();
      }
    }

    function handleSuggestAverage() {
      var list = store.computeSuggestions();
      if (!list.length) {
        toast.info('Nenhuma sugestão disponível agora');
        setCopySheet(false);
        return;
      }
      setCopySheet(false);
      setSuggestPreview(list);
    }

    function handleApplySuggestions(selected) {
      if (!selected || !selected.length) {
        setSuggestPreview(null);
        return;
      }
      Promise.resolve(store.applySuggestions(selected))
        .then(function (res) {
          var n = (res && res.applied) || 0;
          if (!n) {
            toast.info('Nenhuma categoria aplicada');
          } else {
            toast.success(n + ' categoria' + (n === 1 ? '' : 's')
              + ' recebe' + (n === 1 ? '' : 'ram') + ' limite sugerido');
          }
          setSuggestPreview(null);
        })
        .catch(function () { toast.error('Erro ao aplicar sugestões'); });
    }

    function handleSaveTargets(next) {
      return setGroupTargetsStore(next)
        .then(function () {
          toast.success('Metas atualizadas');
          setTargetsSheetOpen(false);
        })
        .catch(function (err) {
          toast.error('Erro ao salvar: ' + (err.message || 'tente novamente'));
        });
    }
    function handleResetTargets() {
      return resetGroupTargetsStore()
        .then(function () {
          toast.success('Metas resetadas para 50/30/20');
          setTargetsSheetOpen(false);
        })
        .catch(function (err) {
          toast.error('Erro ao resetar: ' + (err.message || 'tente novamente'));
        });
    }

    // C1b: transferências de uma conta livre para um cofre (reserva ou
    // investimento) no mês. É progresso do "Guardar e investir", mas nunca
    // entra em despesas, no resumo do mês nem na soma das categorias. Par sem
    // origem livre conhecida (cofre → cofre, conta mal marcada) não conta.
    var guardadoCofres = (function () {
      var accs = store.accounts || [];
      var porId = {}; accs.forEach(function (a) { porId[a.id] = a; });
      var cofre = function (a) { return a && (a.purpose === 'reserva' || a.purpose === 'investimento'); };
      var livre = function (a) { return a && (!a.purpose || a.purpose === 'livre'); };
      var porGrupo = {};
      monthTransactions.forEach(function (t) { if (t.isTransfer && t.transferGroup) (porGrupo[t.transferGroup] = porGrupo[t.transferGroup] || []).push(t); });
      var soma = 0;
      Object.keys(porGrupo).forEach(function (k) {
        var par = porGrupo[k];
        var entra = par.find(function (t) { return t.val > 0; });
        var sai = par.find(function (t) { return t.val < 0; });
        if (entra && sai && cofre(porId[entra.acct]) && livre(porId[sai.acct])) soma += entra.val;
      });
      return Math.round(soma * 100) / 100;
    })();

    var ctx = {
      guardadoCofres: guardadoCofres,
      expanded: expanded,
      editing: editing,
      receita: receita,
      receitaFonte: rendaBase != null ? 'base' : 'lancadas',
      daysInMonth: daysInMonth,
      dayElapsed: dayElapsed,
      isCurrentMonth: isCurrentMonth,
      onToggle: function (id) { setExpanded(function (e) { return e === id ? null : id; }); },
      onEditStart: function (id) { setEditing(id); },
      onEditSave: onEditSave,
      onOpenLimit: function (id) { setLimitSheet({ cat: id, mode: 'this' }); }
    };

    var isEmpty = !categoryUsage || categoryUsage.length === 0
      || (totals.catsWithLimit === 0 && totals.realized === 0);

    var sheetCat = limitSheet && limitSheet.cat;
    var sheetCurrentLimit = 0;
    if (sheetCat) {
      for (var i = 0; i < groups.length; i++) {
        for (var j = 0; j < groups[i].cats.length; j++) {
          if (groups[i].cats[j].cat_key === sheetCat) {
            sheetCurrentLimit = groups[i].cats[j].limit || 0;
            break;
          }
        }
      }
    }

    return React.createElement('div', { className: 'pln-screen' },
      React.createElement(PlnHeader, {
        incPend: incPend,
        onToggleIncPend: function () { setIncPend(function (v) { return !v; }); },
        onCopy: function () { setCopySheet(true); },
        lbl: lbl,
        onPrev: function () { setSelectedMonth(goMonth(selectedMonth, -1)); },
        onNext: function () { setSelectedMonth(goMonth(selectedMonth, +1)); }
      }),
      isEmpty
        ? React.createElement(PlnEmptyState, {
            onCopy: function () { setCopySheet(true); },
            onApplyRule: function () { toast.info('Em breve — próxima versão'); }
          })
        : React.createElement('div', { className: 'pln-body' },
            React.createElement('div', { className: 'pln-rail' },
              React.createElement(PlnResumo, {
                groups: groups,
                totals: totals,
                dayElapsed: dayElapsed,
                daysInMonth: daysInMonth,
                isCurrentMonth: isCurrentMonth,
                onSuggest: handleSuggestAverage
              }),
              React.createElement(PlnMesInsights, {
                groups: groups,
                totals: totals,
                prevTxs: store.prevMonthTransactions || [],
                isPremium: !!store.isPremium
              })
            ),
            React.createElement('div', { className: 'pln-main' },
              React.createElement(RuleInfoCard, null),
              groups.map(function (g) {
                return React.createElement(PlnGroupSection, {
                  key: g.id, g: g, ctx: ctx,
                  collapsed: !!collapsedGroups[g.id],
                  onToggleCollapse: function () { toggleGroup(g.id); }
                });
              })
            )
          ),
      limitSheet
        ? React.createElement(LimitSheet, {
            cat: sheetCat,
            currentLimit: sheetCurrentLimit,
            initialMode: limitSheet.mode,
            lbl: lbl,
            selectedMonth: selectedMonth,
            onClose: function () { setLimitSheet(null); },
            onSave: onSaveLimit,
            onRemove: onRemoveLimit
          })
        : null,
      copySheet
        ? React.createElement(CopySheet, {
            lbl: lbl,
            selectedMonth: selectedMonth,
            onClose: function () { setCopySheet(false); },
            onCopyPrevMonth: function () { handleCopyFromMonth(store.prevMonth(selectedMonth)); },
            onCopySpecificMonth: function (idx, ano) {
              var year = ano || String(selectedMonth).split('-')[0];
              var month = year + '-' + String(idx + 1).padStart(2, '0');
              handleCopyFromMonth(month);
            },
            onSuggestAverage: handleSuggestAverage,
          })
        : null,
      suggestPreview
        ? React.createElement(SuggestPreviewSheet, {
            suggestions: suggestPreview,
            onClose: function () { setSuggestPreview(null); },
            onApply: handleApplySuggestions
          })
        : null,
      targetsSheetOpen
        ? React.createElement(GroupTargetsSheet, {
            current: groupTargets,
            onSave: handleSaveTargets,
            onReset: handleResetTargets,
            onClose: function () { setTargetsSheetOpen(false); }
          })
        : null,
      React.createElement(ConfirmHost, null)
    );
  }

  // Compatibilidade com o shell atual.
  var OrcamentoStudio = FidesOrcamento;
  Object.assign(window, {
    FidesOrcamento: FidesOrcamento,
    OrcamentoStudio: OrcamentoStudio
  });
})();
