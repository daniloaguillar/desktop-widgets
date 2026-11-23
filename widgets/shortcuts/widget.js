const grid = document.getElementById('grid');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let opts = {};

function iconHtml(s) {
  // SVG do Phosphor vem do próprio app (pacote local), imagem de site vem como data: URL
  if (s.icon?.type === 'svg') return `<span class="ico">${s.icon.svg}</span>`;
  if (s.icon?.type === 'img' && /^data:image\//.test(s.icon.src)) return `<span class="ico"><img src="${esc(s.icon.src)}" alt=""></span>`;
  return '<span class="ico"></span>';
}

async function render(o) {
  opts = o;
  document.body.classList.toggle('no-names', o.names === false);
  document.body.classList.toggle('accent-icons', o.iconColor === 'accent');
  document.body.classList.toggle('tile', !!o.iconTile);
  const list = await window.widget.getShortcuts();

  if (!list.length) {
    grid.style.display = 'block';
    grid.innerHTML = '<div class="empty">Adicione pastas, programas e sites que você usa sempre.</div><span class="link" id="cfg">Adicionar atalhos</span>';
    document.getElementById('cfg').addEventListener('click', () => window.widget.openSettings('widgets:shortcuts'));
    return;
  }
  grid.style.display = '';
  grid.innerHTML = list.map((s, i) =>
    `<button class="sc" data-i="${i}" title="${esc(s.name)}">${iconHtml(s)}<span class="name">${esc(s.name)}</span></button>`).join('');
  layout();
}

// ---- Layout: escolhe colunas × linhas que preenchem o espaço todo ----
// Para cada número de colunas possível, calcula o tamanho das células e fica
// com a combinação em que as células ficam maiores e mais próximas da
// proporção ideal (ícone + nome em até 2 linhas). Ícone e texto crescem
// junto com a célula.
const GAP = 6;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function layout() {
  const items = [...grid.querySelectorAll('.sc')];
  const n = items.length;
  if (!n) return;
  const W = grid.clientWidth, H = grid.clientHeight;
  if (!W || !H) return;

  const names = opts.names !== false;
  const ideal = names ? { w: 104, h: 96 } : { w: 72, h: 72 };
  const min = names ? { w: 62, h: 64 } : { w: 40, h: 40 };
  const fixed = opts.columns && opts.columns !== 'auto' ? Number(opts.columns) : 0;
  const cell = (cols, rows) => ({ w: (W - GAP * (cols - 1)) / cols, h: (H - GAP * (rows - 1)) / rows });

  let best = null;
  for (const cols of fixed ? [fixed] : Array.from({ length: n }, (_, i) => i + 1)) {
    const rows = Math.ceil(n / cols);
    const c = cell(cols, rows);
    const score = Math.min(c.w / ideal.w, c.h / ideal.h) - (cols * rows - n) * 0.002; // leve preferência por menos buracos
    if (!best || score > best.score) best = { cols, rows, score, c };
  }

  // Não cabe tudo com um tamanho mínimo legível: mostra as fileiras que cabem.
  let { cols, rows, c } = best;
  if (c.h < min.h || c.w < min.w) {
    const maxRows = Math.max(1, Math.floor((H + GAP) / (min.h + GAP)));
    const maxCols = Math.max(1, Math.floor((W + GAP) / (min.w + GAP)));
    cols = fixed || Math.min(maxCols, Math.max(1, Math.ceil(n / maxRows)));
    rows = Math.min(maxRows, Math.ceil(n / cols));
    c = cell(cols, rows);
  }

  grid.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
  grid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
  items.forEach((el, i) => el.classList.toggle('cut', i >= cols * rows));

  // Tamanhos proporcionais à célula
  const nameSize = names ? clamp(c.w * 0.105, 11, 15) : 0;
  const nameBlock = names ? nameSize * 1.25 * 2 + 4 : 0;
  const ico = clamp(Math.min(c.w * 0.4, (c.h - nameBlock - 16) * 0.78), 18, 72);
  grid.style.setProperty('--ico', `${Math.round(ico)}px`);
  grid.style.setProperty('--name', `${nameSize.toFixed(1)}px`);
  // Célula baixa demais para 2 linhas de nome: usa 1 linha
  grid.classList.toggle('one-line', names && c.h - ico - 16 < nameSize * 1.25 * 2 + 6);
}
new ResizeObserver(layout).observe(grid);

grid.addEventListener('click', (e) => {
  const b = e.target.closest('.sc');
  if (b) window.widget.openShortcut(Number(b.dataset.i));
});

onWidgetConfig((cfg) => render(cfg.options));
