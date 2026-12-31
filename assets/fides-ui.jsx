(function () {
  'use strict';

  // ===== Estado global de toasts (fila) =====
  var toastListeners = [];
  var toastSeq = 0;

  function emitToast(toast) {
    toastListeners.forEach(function (fn) { fn(toast); });
  }

  function subscribeToasts(fn) {
    toastListeners.push(fn);
    return function () {
      toastListeners = toastListeners.filter(function (x) { return x !== fn; });
    };
  }

  // action opcional: { label, onClick } — ex.: "Desfazer" (Compromissos).
  function pushToast(message, kind, durationMs, action) {
    var id = ++toastSeq;
    emitToast({
      type: 'add',
      toast: {
        id: id,
        message: String(message || ''),
        kind: kind || 'info',
        duration: typeof durationMs === 'number' ? durationMs : 3000,
        action: action && typeof action.onClick === 'function' ? action : null
      }
    });
    return id;
  }

  function dismissToast(id) {
    emitToast({ type: 'dismiss', id: id });
  }

  // API publica
  var toast = {
    success: function (msg, dur, action) { return pushToast(msg, 'success', dur, action); },
    error:   function (msg, dur, action) { return pushToast(msg, 'error', dur, action); },
    warn:    function (msg, dur, action) { return pushToast(msg, 'warn', dur, action); },
    info:    function (msg, dur, action) { return pushToast(msg, 'info', dur, action); },
    dismiss: dismissToast
  };

  // ===== Hook useToast =====
  function useToast() {
    return toast;
  }

  // ===== Componente ToastViewport =====
  function ToastViewport() {
    var ref0 = React.useState([]);
    var items = ref0[0]; var setItems = ref0[1];

    React.useEffect(function () {
      var unsub = subscribeToasts(function (evt) {
        if (evt.type === 'add') {
          setItems(function (prev) { return prev.concat([evt.toast]); });
          if (evt.toast.duration > 0) {
            setTimeout(function () {
              setItems(function (prev) {
                return prev.filter(function (t) { return t.id !== evt.toast.id; });
              });
            }, evt.toast.duration);
          }
        } else if (evt.type === 'dismiss') {
          setItems(function (prev) {
            return prev.filter(function (t) { return t.id !== evt.id; });
          });
        }
      });
      return unsub;
    }, []);

    function close(id) {
      setItems(function (prev) { return prev.filter(function (t) { return t.id !== id; }); });
    }

    if (items.length === 0) return null;

    return React.createElement(
      'div',
      { className: 'fui-toast-viewport', role: 'region', 'aria-live': 'polite' },
      items.map(function (t) {
        return React.createElement(
          'div',
          { key: t.id, className: 'fui-toast fui-toast-' + t.kind, role: 'status' },
          React.createElement('span', { className: 'fui-toast-msg' }, t.message),
          t.action ? React.createElement(
            'button',
            {
              type: 'button',
              className: 'fui-toast-action',
              onClick: function () { close(t.id); t.action.onClick(); }
            },
            t.action.label || 'Desfazer'
          ) : null,
          React.createElement(
            'button',
            {
              className: 'fui-toast-close',
              onPointerUp: function () { close(t.id); },
              'aria-label': 'Fechar'
            },
            '×'
          )
        );
      })
    );
  }

  // O diálogo some no soltar do dedo, e o clique que o navegador manda logo
  // depois cairia no que está embaixo (abria outro lançamento, um seletor...).
  // Engole só esse clique.
  function engolirClique() {
    function para(e) { e.stopPropagation(); e.preventDefault(); if (e.type === 'click') solta(); }
    function solta() {
      document.removeEventListener('mousedown', para, true);
      document.removeEventListener('click', para, true);
    }
    document.addEventListener('mousedown', para, true);
    document.addEventListener('click', para, true);
    setTimeout(solta, 300);
  }

  // ===== Componente ConfirmDialog (controlado) =====
  // Props:
  //   open: bool
  //   title: string
  //   message: string | node
  //   confirmLabel: string (default 'Confirmar')
  //   cancelLabel: string (default 'Cancelar')
  //   destructive: bool (default false)
  //   onConfirm: () => void
  //   onCancel: () => void
  function ConfirmDialog(props) {
    var open = !!props.open;
    var destructive = !!props.destructive;
    var confirmLabel = props.confirmLabel || 'Confirmar';
    var cancelLabel = props.cancelLabel || 'Cancelar';

    React.useEffect(function () {
      if (!open) return;
      function onKey(e) {
        if (e.key === 'Escape' && props.onCancel) props.onCancel();
        if (e.key === 'Enter' && props.onConfirm) props.onConfirm();
      }
      document.addEventListener('keydown', onKey);
      return function () { document.removeEventListener('keydown', onKey); };
    }, [open, props.onCancel, props.onConfirm]);

    if (!open) return null;

    return React.createElement(
      'div',
      {
        className: 'fui-dialog-backdrop',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'fui-dialog-title',
        onPointerUp: function (e) {
          if (e.target === e.currentTarget && props.onCancel) { engolirClique(); props.onCancel(); }
        }
      },
      React.createElement(
        'div',
        { className: 'fui-dialog', onPointerUp: function (e) { e.stopPropagation(); } },
        React.createElement(
          'h3',
          { id: 'fui-dialog-title', className: 'fui-dialog-title' },
          props.title || 'Confirmar'
        ),
        props.message
          ? React.createElement('div', { className: 'fui-dialog-message' }, props.message)
          : null,
        React.createElement(
          'div',
          { className: 'fui-dialog-actions' },
          React.createElement(
            'button',
            {
              className: 'fui-btn fui-btn-ghost',
              type: 'button',
              onPointerUp: function () { engolirClique(); if (props.onCancel) props.onCancel(); }
            },
            cancelLabel
          ),
          React.createElement(
            'button',
            {
              className: 'fui-btn ' + (destructive ? 'fui-btn-danger' : 'fui-btn-primary'),
              type: 'button',
              autoFocus: true,
              onPointerUp: function () { engolirClique(); if (props.onConfirm) props.onConfirm(); }
            },
            confirmLabel
          )
        )
      )
    );
  }

  // ===== Hook useConfirm -- promise-based =====
  // Uso:
  //   var confirm = useConfirm();
  //   var ok = await confirm({ title: 'Excluir?', destructive: true });
  //   if (ok) { ... }
  function useConfirm() {
    var ref0 = React.useState(null);
    var state = ref0[0]; var setState = ref0[1];

    var ConfirmHost = React.useMemo(function () {
      return function ConfirmHostImpl() {
        if (!state) return null;
        return React.createElement(ConfirmDialog, {
          open: true,
          title: state.title,
          message: state.message,
          confirmLabel: state.confirmLabel,
          cancelLabel: state.cancelLabel,
          destructive: state.destructive,
          onConfirm: function () {
            var s = state;
            setState(null);
            if (s.resolve) s.resolve(true);
          },
          onCancel: function () {
            var s = state;
            setState(null);
            if (s.resolve) s.resolve(false);
          }
        });
      };
    }, [state]);

    var confirm = React.useCallback(function (opts) {
      return new Promise(function (resolve) {
        setState({
          title: (opts && opts.title) || 'Confirmar',
          message: opts && opts.message,
          confirmLabel: opts && opts.confirmLabel,
          cancelLabel: opts && opts.cancelLabel,
          destructive: !!(opts && opts.destructive),
          resolve: resolve
        });
      });
    }, []);

    return { confirm: confirm, ConfirmHost: ConfirmHost };
  }

  // ===== Hook useModalClose =====
  // Uso:
  //   var mc = useModalClose(open, onClose);
  //   if (!mc.rendered) return null;
  //   // aplicar mc.closing como classe 'is-closing' nos elementos do modal
  //   // substituir chamadas de fechar por mc.requestClose()
  var CLOSE_MS = 320; // >= maior duração de saída: desktop .is-closing 0.28s / mobile sheet-down 0.30s; divergir corta a animação

  function useModalClose(open, onClose) {
    var ref0 = React.useState(!!open);
    var rendered = ref0[0]; var setRendered = ref0[1];

    var ref1 = React.useState(false);
    var closing = ref1[0]; var setClosing = ref1[1];

    var timerRef = React.useRef(null);

    var requestClose = React.useCallback(function () {
      // 19-03a: fecha o teclado antes de desmontar, para o iPhone devolver a
      // página à posição/zoom de antes (página "deslocada" ao fechar).
      var ae = document.activeElement;
      if (ae && ae !== document.body && typeof ae.blur === 'function') ae.blur();
      var prefersReduced = window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReduced) {
        // Sem animação — desmontar e chamar onClose imediatamente
        if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
        setClosing(false);
        setRendered(false);
        if (onClose) onClose();
      } else {
        // Janela de animação de saída
        setClosing(true);
        timerRef.current = setTimeout(function () {
          timerRef.current = null;
          setClosing(false);
          setRendered(false);
          if (onClose) onClose();
        }, CLOSE_MS);
      }
    }, [onClose]);

    React.useEffect(function () {
      if (open) {
        // Re-open: cancelar closing em andamento e remontar limpo
        if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
        setClosing(false);
        setRendered(true);
      }
      // Quando open vira false: não desmontar direto;
      // o fechamento é orquestrado por requestClose() chamado pelo botão de fechar.
      return function () {
        clearTimeout(timerRef.current);
      };
    }, [open]);

    return { rendered: rendered, closing: closing, requestClose: requestClose };
  }

  // ===== Dica (ⓘ) =====
  // Botão de 44×44 que abre uma explicação curta. Celular (< 640 px): folha
  // na parte de baixo. Desktop: balão perto do botão. Fecha com Esc, toque
  // fora ou "Entendi". Hooks sempre no topo (Rules of Hooks).
  // Uso: <FidesUI.Dica titulo="Saldo previsto">texto</FidesUI.Dica>
  // Modo dentro do cartão (18/12): <Dica inline open={a} onToggle={fn} controls="id"/>
  // desenha só o botão; o texto vai em <DicaPainel id open onFechar> logo abaixo
  // do título e empurra a lista (nada fica por cima). Os hooks rodam sempre.
  function Dica(props) {
    var _o = React.useState(false), open = _o[0], setOpen = _o[1];
    var _p = React.useState(null), pos = _p[0], setPos = _p[1];
    var btnRef = React.useRef(null);
    var boxRef = React.useRef(null);

    React.useEffect(function () {
      if (!open) return undefined;
      function onKey(e) { if (e.key === 'Escape') setOpen(false); }
      function onDown(e) {
        if (boxRef.current && boxRef.current.contains(e.target)) return;
        if (btnRef.current && btnRef.current.contains(e.target)) return;
        setOpen(false);
      }
      // Balão solto da tela ao rolar: fecha (a folha do celular não rola junto).
      function onScroll(e) {
        if (boxRef.current && e && e.target && boxRef.current.contains(e.target)) return;
        if (pos) setOpen(false);
      }
      document.addEventListener('keydown', onKey);
      document.addEventListener('pointerdown', onDown);
      window.addEventListener('scroll', onScroll, true);
      window.addEventListener('resize', onScroll);
      return function () {
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('pointerdown', onDown);
        window.removeEventListener('scroll', onScroll, true);
        window.removeEventListener('resize', onScroll);
      };
    }, [open, pos]);

    function toggle(e) {
      e.stopPropagation();
      if (props.inline) { if (props.onToggle) props.onToggle(); return; }
      if (open) { setOpen(false); return; }
      var mobile = window.innerWidth < 640;
      if (!mobile && btnRef.current) {
        var r = btnRef.current.getBoundingClientRect();
        var w = 300;
        var left = Math.max(12, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 12));
        var below = r.bottom + 8 + 180 < window.innerHeight;
        setPos(below ? { left: left, top: r.bottom + 6 } : { left: left, bottom: window.innerHeight - r.top + 6 });
      } else {
        setPos(null);
      }
      setOpen(true);
    }

    var label = props.label || ('Explicar: ' + (props.titulo || 'este número'));
    if (props.inline) {
      return React.createElement('span', { className: 'fds-dica' },
        React.createElement('button', {
          ref: btnRef, type: 'button', className: 'fds-dica-btn' + (props.open ? ' is-on' : ''),
          'aria-label': label, 'aria-expanded': !!props.open, 'aria-controls': props.controls, onClick: toggle
        }, React.createElement('span', { 'aria-hidden': true, className: 'fds-dica-i' }, 'i'))
      );
    }
    var box = !open ? null : React.createElement(React.Fragment, null,
      pos ? null : React.createElement('div', { className: 'fds-dica-scrim', 'aria-hidden': true }),
      React.createElement('div', {
        ref: boxRef,
        role: 'dialog',
        'aria-label': props.titulo || 'Explicação',
        className: 'fds-dica-box' + (pos ? ' is-pop' : ' is-sheet'),
        style: pos || undefined,
        onClick: function (e) { e.stopPropagation(); }
      },
        props.titulo ? React.createElement('div', { className: 'fds-dica-tit' }, props.titulo) : null,
        React.createElement('div', { className: 'fds-dica-txt' }, props.children),
        React.createElement('button', {
          type: 'button', className: 'fds-dica-ok',
          onClick: function () { setOpen(false); if (btnRef.current) btnRef.current.focus({ preventScroll: true }); }
        }, 'Entendi')
      )
    );

    return React.createElement('span', { className: 'fds-dica' },
      React.createElement('button', {
        ref: btnRef, type: 'button', className: 'fds-dica-btn',
        'aria-label': label, 'aria-expanded': open, onClick: toggle
      }, React.createElement('span', { 'aria-hidden': true, className: 'fds-dica-i' }, 'i')),
      box ? ReactDOM.createPortal(box, document.body) : null
    );
  }

  // Texto da Dica dentro do cartão (par do <Dica inline>). Sem estado próprio.
  function DicaPainel(props) {
    if (!props.open) return null;
    // <span> em bloco: pode ficar dentro de um <p> (lede do Dashboard).
    return React.createElement('span', { id: props.id, className: 'fds-dica-inline', role: 'region', 'aria-label': props.titulo || 'Explicação' },
      React.createElement('span', { className: 'fds-dica-txt' }, props.children),
      React.createElement('button', { type: 'button', className: 'fds-dica-fechar', onClick: props.onFechar }, 'Fechar ▴')
    );
  }

  // ===== Expor no window =====
  window.FidesUI = {
    Dica: Dica,
    DicaPainel: DicaPainel,
    ToastViewport: ToastViewport,
    ConfirmDialog: ConfirmDialog,
    useToast: useToast,
    useConfirm: useConfirm,
    useModalClose: useModalClose,
    toast: toast
  };
})();
