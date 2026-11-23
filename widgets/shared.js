// Aplica tema, opções e modo "mover" em todos os widgets.
// No widget, use: onWidgetConfig((cfg) => { cfg.options, cfg.theme, ... })
(function () {
  let current = null;
  const listeners = [];

  function apply(cfg) {
    current = cfg;
    WidgetTheme.applyVars(document.documentElement, WidgetTheme.themeToVars(cfg.theme));
    // Folga exata até o cartão, para as bordas caírem em pixels inteiros em qualquer escala.
    if (cfg.inset) document.documentElement.style.setProperty('--inset', `${cfg.inset}px`);
    document.body.classList.toggle('unlocked', !cfg.locked);
    document.querySelectorAll('.wtitle').forEach((el) => el.classList.toggle('hidden', cfg.options.showLabel === false));
    listeners.forEach((fn) => fn(cfg));
  }

  window.onWidgetConfig = (fn) => {
    listeners.push(fn);
    if (current) fn(current);
  };

  window.widget.getConfig().then(apply);
  window.widget.onConfig(apply);

  // Botão direito em qualquer widget abre o menu (configurações, mover, ocultar).
  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    window.widget.showMenu();
  });

  // Setas do teclado no modo mover (clique no widget antes):
  //   setas = 1 célula da grade · Shift+setas = muda o tamanho · Alt+setas = 1 px
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  document.addEventListener('keydown', (e) => {
    if (!document.body.classList.contains('unlocked') || !ARROWS[e.key]) return;
    e.preventDefault();
    const [dx, dy] = ARROWS[e.key];
    window.widget.nudge(dx, dy, e.shiftKey ? 'resize' : e.altKey ? 'fine' : 'move');
  });

  // Alças de redimensionar (só aparecem no modo "Mover widgets").
  for (const edges of ['r', 'b', 'rb']) {
    const el = document.createElement('div');
    el.className = `rz rz-${edges}`;
    el.title = 'Arraste para redimensionar';
    let raf = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      document.body.classList.add('resizing');
      window.widget.resizeStart(edges);
    });
    el.addEventListener('pointermove', (e) => {
      if (!el.hasPointerCapture(e.pointerId) || raf) return;
      raf = requestAnimationFrame(() => { raf = 0; window.widget.resizeMove(); });
    });
    const end = (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return;
      el.releasePointerCapture(e.pointerId);
      document.body.classList.remove('resizing');
      window.widget.resizeEnd();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    document.body.appendChild(el);
  }
})();
