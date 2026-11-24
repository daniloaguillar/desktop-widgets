// Aplica tema, opções e modo "mover" em todos os widgets.
// No widget, use: onWidgetConfig((cfg) => { cfg.options, cfg.theme, ... })
(function () {
  let current = null;
  const listeners = [];

  // Vidro fosco: desenha o papel de parede alinhado com a tela, por baixo do cartão.
  let bd = null, bdLayout = null;
  function placeBackdrop() {
    const card = document.querySelector('.widget');
    const on = current && current.theme.backdropBlur > 0 && bdLayout;
    document.body.classList.toggle('has-backdrop', !!on);
    if (!on || !card) return;
    if (!bd) {
      const box = document.createElement('div');
      box.className = 'backdrop';
      bd = document.createElement('i');
      box.appendChild(bd);
      card.prepend(box);
    }
    // Layout em pixels físicos a partir do canto da janela → px CSS desta página.
    const k = 1 / window.devicePixelRatio;
    const r = card.getBoundingClientRect();
    const ext = current.theme.backdropBlur * 2;
    const ox = r.left + card.clientLeft - ext, oy = r.top + card.clientTop - ext;
    const L = bdLayout;
    bd.style.backgroundColor = L.color || '#000';
    bd.style.backgroundImage = L.url ? `url("${L.url}")` : 'none';
    bd.style.backgroundRepeat = L.repeat ? 'repeat' : 'no-repeat';
    bd.style.backgroundSize = `${L.width * k}px ${L.height * k}px`;
    bd.style.backgroundPosition = `${L.x * k - ox}px ${L.y * k - oy}px`;
  }
  window.widget.onBackdrop((b) => { bdLayout = b; placeBackdrop(); });
  window.addEventListener('resize', placeBackdrop);

  function apply(cfg) {
    current = cfg;
    if (cfg.backdrop) bdLayout = cfg.backdrop;
    WidgetTheme.applyVars(document.documentElement, WidgetTheme.themeToVars(cfg.theme));
    // Folga exata até o cartão, para as bordas caírem em pixels inteiros em qualquer escala.
    if (cfg.inset) document.documentElement.style.setProperty('--inset', `${cfg.inset}px`);
    document.body.classList.toggle('unlocked', !cfg.locked);
    document.querySelectorAll('.wtitle').forEach((el) => el.classList.toggle('hidden', cfg.options.showLabel === false));
    listeners.forEach((fn) => fn(cfg));
    placeBackdrop();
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
