const $ = (id) => document.getElementById(id);
const area = $('area'), grid = $('grid'), recent = $('recent'), sep = $('sep');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let opts = {};

function iconHtml(s) {
  // SVG do Phosphor vem do próprio app (pacote local), imagem de site vem como data: URL
  if (s.icon?.type === 'svg') return `<span class="ico">${s.icon.svg}</span>`;
  if (s.icon?.type === 'img' && /^data:image\//.test(s.icon.src)) return `<span class="ico"><img src="${esc(s.icon.src)}" alt=""></span>`;
  return '<span class="ico"></span>';
}

const tile = (s, i, kind) =>
  `<button class="sc" data-i="${i}" data-k="${kind}" title="${esc(s.path || s.name)}">${iconHtml(s)}<span class="name">${esc(s.name)}</span></button>`;

async function render(o) {
  opts = o;
  document.body.classList.toggle('no-names', o.names === false);
  document.body.classList.toggle('accent-icons', o.iconColor === 'accent');
  document.body.classList.toggle('tile', !!o.iconTile);
  const { items, recents } = await window.widget.getShortcuts();

  if (!items.length && !recents.length) {
    grid.style.display = 'block';
    grid.innerHTML = '<div class="empty">Adicione pastas, programas e sites que você usa sempre.</div><span class="link" id="cfg">Adicionar atalhos</span>';
    recent.innerHTML = '';
    sep.classList.add('off');
    document.getElementById('cfg').addEventListener('click', () => window.widget.openSettings('widgets:shortcuts'));
    return;
  }
  grid.style.display = '';
  grid.innerHTML = items.map((s, i) => tile(s, i, 's')).join('');
  recent.innerHTML = recents.map((s, i) => tile(s, i, 'r')).join('');
  // Separador só faz sentido quando há os dois grupos
  sep.classList.toggle('off', !(items.length && recents.length));
  layout();
}

// ---- Layout: colunas × linhas que preenchem o espaço, para os dois grupos ----
// Os dois grupos usam as mesmas colunas e o mesmo tamanho de célula.
// Se não couber tudo num tamanho legível, os RECENTES cedem espaço primeiro.
const GAP = 6;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function layout() {
  const mine = [...grid.querySelectorAll('.sc')];
  const recs = [...recent.querySelectorAll('.sc')];
  [...mine, ...recs].forEach((el) => el.classList.remove('cut'));
  const n1 = mine.length;
  let n2 = recs.length;
  if (!n1 && !n2) return;
  const W = area.clientWidth;
  const sepH = sep.classList.contains('off') ? 0 : sep.offsetHeight + 6;
  const H = area.clientHeight;
  if (!W || !H) return;

  const names = opts.names !== false;
  const ideal = names ? { w: 104, h: 96 } : { w: 72, h: 72 };
  const min = names ? { w: 62, h: 64 } : { w: 40, h: 40 };
  const fixed = opts.columns && opts.columns !== 'auto' ? Number(opts.columns) : 0;

  const cellFor = (cols, r1, r2) => {
    const rows = r1 + r2;
    const gaps = Math.max(0, r1 - 1) + Math.max(0, r2 - 1);
    return { w: (W - GAP * (cols - 1)) / cols, h: (H - (r2 ? sepH : 0) - GAP * gaps) / rows };
  };

  // Para cada número de colunas, mostra quantas fileiras de recentes couberem com células legíveis.
  // Escolhe a combinação que mostra mais itens e, empatando, a de células maiores.
  // Seus atalhos sempre têm prioridade: os recentes só entram no espaço que sobrar.
  const score = (c, cols, r1, r2, shown2) => Math.min(c.w / ideal.w, c.h / ideal.h) - ((r1 * cols - n1) + (r2 * cols - shown2)) * 0.002;
  let best = null;
  const maxCols = Math.max(n1, n2, 1);
  for (const cols of fixed ? [fixed] : Array.from({ length: maxCols }, (_, i) => i + 1)) {
    const r1 = Math.ceil(n1 / cols);
    for (let r2 = Math.ceil(n2 / cols); r2 >= 0; r2--) {
      const c = cellFor(cols, r1, r2);
      if (c.w < min.w || c.h < min.h) continue;
      const shown2 = Math.min(n2, r2 * cols);
      const cand = { cols, r1, r2, c, shown: n1 + shown2, score: score(c, cols, r1, r2, shown2) };
      if (!best || cand.shown > best.shown || (cand.shown === best.shown && cand.score > best.score)) best = cand;
      break; // maior quantidade de recentes que cabe com essas colunas
    }
  }
  // Nem os seus atalhos cabem num tamanho legível: mostra as fileiras que couberem (sem recentes).
  if (!best) {
    const cols = fixed || clamp(Math.floor((W + GAP) / (min.w + GAP)), 1, Math.max(n1, 1));
    const r1 = Math.max(1, Math.min(Math.ceil(n1 / cols), Math.floor((H + GAP) / (min.h + GAP))));
    best = { cols, r1, r2: 0, c: cellFor(cols, r1, 0) };
  }
  let { cols, r1, r2, c } = best;

  const apply = (g, rows, els) => {
    g.style.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    g.style.gridTemplateRows = rows ? `repeat(${rows}, ${Math.floor(c.h)}px)` : '';
    els.forEach((el, i) => el.classList.toggle('cut', i >= cols * rows));
  };
  apply(grid, r1, mine);
  apply(recent, r2, recs);
  recent.style.display = r2 ? '' : 'none';
  sep.style.display = r2 && n1 ? '' : 'none';

  // Tamanhos proporcionais à célula
  const nameSize = names ? clamp(c.w * 0.105, 11, 15) : 0;
  const nameBlock = names ? nameSize * 1.25 * 2 + 4 : 0;
  const ico = clamp(Math.min(c.w * 0.4, (c.h - nameBlock - 16) * 0.78), 18, 72);
  area.style.setProperty('--ico', `${Math.round(ico)}px`);
  area.style.setProperty('--name', `${nameSize.toFixed(1)}px`);
  area.classList.toggle('one-line', names && c.h - ico - 16 < nameSize * 1.25 * 2 + 6);
}
new ResizeObserver(layout).observe(area);

area.addEventListener('click', (e) => {
  const b = e.target.closest('.sc');
  if (!b) return;
  if (b.dataset.k === 'r') window.widget.openRecent(Number(b.dataset.i));
  else window.widget.openShortcut(Number(b.dataset.i));
});

onWidgetConfig((cfg) => render(cfg.options));
