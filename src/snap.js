// Grade de encaixe para o modo "Mover widgets".
//
// Dois modos:
// - "grid" (preciso, padrão): posição e tamanho do cartão SEMPRE caem em linhas
//   da grade. A grade nasce no centro de cada monitor, então o centro é sempre
//   uma linha. Distâncias entre widgets viram múltiplos exatos da grade.
// - "magnetic": gruda em guias próximas (centro, terços, margens, bordas de
//   outros widgets) e, sem guia perto, na grade.
//
// Enquanto arrasta, a grade mostra onde o widget vai parar, a posição, o
// tamanho e a distância até os vizinhos (ou até a borda da tela).

const { BrowserWindow, screen } = require('electron');
const path = require('path');
const desktopPin = require('./desktop-pin');

const THRESHOLD = 14;  // modo magnético: distância (px) para "grudar" numa guia
const GAP = 16;        // modo magnético: espaço entre widgets vizinhos
const INSET = 12;      // folga da janela até o cartão visível do widget (ver shared.css)

let overlays = [];
let getSettings = () => ({});

function init(settingsGetter) {
  getSettings = settingsGetter;
}

const isStrict = () => getSettings().mode !== 'magnetic';
const insetFor = (scale) => Math.round(INSET * scale);

function unionRect(rects) {
  const x1 = Math.min(...rects.map((r) => r.x));
  const y1 = Math.min(...rects.map((r) => r.y));
  const x2 = Math.max(...rects.map((r) => r.x + r.width));
  const y2 = Math.max(...rects.map((r) => r.y + r.height));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

// Origem da grade: centro do monitor (assim o centro é sempre uma linha).
function gridOrigin(display) {
  const a = display.workArea;
  return { x: a.x + Math.round(a.width / 2), y: a.y + Math.round(a.height / 2) };
}
const snapTo = (v, o, g) => (g > 0 ? o + Math.round((v - o) / g) * g : Math.round(v));
const ceilTo = (v, g) => (g > 0 ? Math.ceil(v / g) * g : Math.round(v));

function gridSize() {
  const s = getSettings();
  return s.grid > 0 ? s.grid : (isStrict() ? 20 : 0);
}

// ---------------- Janelas da grade ----------------
function overlayConfig() {
  const s = getSettings();
  const displays = screen.getAllDisplays();
  return {
    grid: gridSize(),
    margin: s.margin,
    showGrid: s.showGrid,
    strict: isStrict(),
    union: displays.length > 1 ? unionRect(displays.map((d) => d.workArea)) : null,
  };
}

function showOverlays() {
  hideOverlays();
  if (!getSettings().enabled) return;
  for (const d of screen.getAllDisplays()) {
    const a = d.workArea;
    const win = new BrowserWindow({
      x: a.x, y: a.y, width: a.width, height: a.height,
      frame: false, transparent: true, backgroundColor: '#00000000',
      resizable: false, movable: false, minimizable: false, maximizable: false,
      focusable: false, skipTaskbar: true, hasShadow: false, show: false, type: 'toolbar',
      webPreferences: { preload: path.join(__dirname, 'overlay-preload.js'), contextIsolation: true, sandbox: true },
    });
    win.setIgnoreMouseEvents(true);
    win.loadFile(path.join(__dirname, '..', 'overlay', 'index.html'));
    win.webContents.once('did-finish-load', () => {
      win.webContents.send('overlay:config', { ...overlayConfig(), area: a, origin: gridOrigin(d) });
      win.setBounds(a); // tamanho exato mesmo em monitores com escala diferente
      win.showInactive();
      desktopPin.attach(win, { under: true });
    });
    overlays.push(win);
  }
}

function hideOverlays() {
  for (const w of overlays) if (!w.isDestroyed()) w.destroy();
  overlays = [];
}

function refreshOverlays() {
  if (overlays.length) showOverlays();
}

let ghostTimer = null;
function showGhost(result, autoHideMs) {
  clearTimeout(ghostTimer);
  for (const w of overlays) if (!w.isDestroyed()) w.webContents.send('overlay:ghost', result);
  if (result && autoHideMs) ghostTimer = setTimeout(() => showGhost(null), autoHideMs);
}

// ---------------- Medidas (posição, tamanho, distâncias) ----------------
function measures(card, others, display) {
  const a = display.workArea;
  const out = [];
  const overlapY = (o) => o.y < card.y + card.height && o.y + o.height > card.y;
  const overlapX = (o) => o.x < card.x + card.width && o.x + o.width > card.x;
  const midY = card.y + card.height / 2, midX = card.x + card.width / 2;

  // Esquerda / direita: vizinho mais próximo na mesma faixa; sem vizinho, borda da tela.
  const left = others.filter((o) => overlapY(o) && o.x + o.width <= card.x).sort((p, q) => (q.x + q.width) - (p.x + p.width))[0];
  const right = others.filter((o) => overlapY(o) && o.x >= card.x + card.width).sort((p, q) => p.x - q.x)[0];
  const up = others.filter((o) => overlapX(o) && o.y + o.height <= card.y).sort((p, q) => (q.y + q.height) - (p.y + p.height))[0];
  const down = others.filter((o) => overlapX(o) && o.y >= card.y + card.height).sort((p, q) => p.y - q.y)[0];

  const lx = left ? left.x + left.width : a.x;
  const rx = right ? right.x : a.x + a.width;
  const uy = up ? up.y + up.height : a.y;
  const dy = down ? down.y : a.y + a.height;
  out.push({ axis: 'x', from: lx, to: card.x, at: midY, widget: !!left });
  out.push({ axis: 'x', from: card.x + card.width, to: rx, at: midY, widget: !!right });
  out.push({ axis: 'y', from: uy, to: card.y, at: midX, widget: !!up });
  out.push({ axis: 'y', from: card.y + card.height, to: dy, at: midX, widget: !!down });

  return {
    measures: out.filter((m) => m.to - m.from > 0),
    label: `x ${card.x - a.x}  y ${card.y - a.y}   ·   ${card.width} × ${card.height}`,
  };
}

// ---------------- Modo magnético (guias) ----------------
function guidesFor(axis, display, others) {
  const s = getSettings();
  const a = display.workArea;
  const start = axis === 'x' ? a.x : a.y;
  const size = axis === 'x' ? a.width : a.height;
  const m = s.margin;
  const lines = [
    { pos: start + m }, { pos: start + size - m }, { pos: start + size / 2 },
    { pos: start + size / 3 }, { pos: start + (2 * size) / 3 },
  ];
  const all = screen.getAllDisplays();
  if (all.length > 1) {
    const u = unionRect(all.map((d) => d.workArea));
    const pos = axis === 'x' ? u.x + u.width / 2 : u.y + u.height / 2;
    if (Math.abs(pos - (start + size / 2)) > THRESHOLD) lines.push({ pos });
  }
  if (s.snapWidgets) {
    for (const o of others) {
      const p1 = axis === 'x' ? o.x : o.y;
      const len = axis === 'x' ? o.width : o.height;
      lines.push({ pos: p1 }, { pos: p1 + len }, { pos: p1 + len / 2 },
        { pos: p1 - GAP, side: 'end' }, { pos: p1 + len + GAP, side: 'start' });
    }
  }
  return lines;
}

function magneticAxis(start, len, lines, origin, g) {
  const anchors = [{ off: 0, name: 'start' }, { off: len / 2, name: 'center' }, { off: len, name: 'end' }];
  let best = null;
  for (const l of lines) {
    for (const an of anchors) {
      if (l.side && l.side !== an.name) continue;
      const d = Math.abs(start + an.off - l.pos);
      if (d <= THRESHOLD && (!best || d < best.d)) best = { d, start: l.pos - an.off, guide: l };
    }
  }
  if (best) return { start: Math.round(best.start), guide: best.guide.pos };
  return { start: snapTo(start, origin, g), guide: null };
}

function magneticEdge(pos, lines, origin, g) {
  let best = null;
  for (const l of lines) {
    if (l.side === 'start') continue;
    const d = Math.abs(pos - l.pos);
    if (d <= THRESHOLD && (!best || d < best.d)) best = { d, pos: l.pos };
  }
  if (best) return { pos: Math.round(best.pos), guide: best.pos };
  return { pos: snapTo(pos, origin, g), guide: null };
}

// ---------------- Cálculo principal ----------------
function cardOf(winBounds, scale) {
  const inset = insetFor(scale);
  return { inset, card: { x: winBounds.x + inset, y: winBounds.y + inset, width: winBounds.width - 2 * inset, height: winBounds.height - 2 * inset } };
}

function displayOf(card) {
  return screen.getDisplayNearestPoint({ x: Math.round(card.x + card.width / 2), y: Math.round(card.y + card.height / 2) });
}

function result(card, inset, guides, others, display) {
  return {
    window: { x: card.x - inset, y: card.y - inset, width: card.width + 2 * inset, height: card.height + 2 * inset },
    card,
    guides,
    ...measures(card, others, display),
  };
}

// Mover: encaixa a posição (o tamanho não muda).
function compute(winBounds, scale, others) {
  const g = gridSize();
  const { inset, card: vis } = cardOf(winBounds, scale);
  const display = displayOf(vis);
  const o = gridOrigin(display);
  const card = { ...vis };
  const guides = [];

  if (isStrict()) {
    card.x = snapTo(vis.x, o.x, g);
    card.y = snapTo(vis.y, o.y, g);
  } else {
    const sx = magneticAxis(vis.x, vis.width, guidesFor('x', display, others), o.x, g);
    const sy = magneticAxis(vis.y, vis.height, guidesFor('y', display, others), o.y, g);
    card.x = sx.start; card.y = sy.start;
    if (sx.guide !== null) guides.push({ axis: 'x', pos: sx.guide });
    if (sy.guide !== null) guides.push({ axis: 'y', pos: sy.guide });
  }
  return result(card, inset, guides, others, display);
}

// Redimensionar (borda direita/inferior): encaixa a borda que está sendo arrastada.
// minCard: tamanho mínimo do cartão (px).
function computeResize(winBounds, scale, others, edges, minCard) {
  const g = gridSize();
  const { inset, card: vis } = cardOf(winBounds, scale);
  const display = displayOf(vis);
  const o = gridOrigin(display);
  const card = { ...vis };
  const guides = [];
  const minW = isStrict() ? ceilTo(minCard.width, g) : minCard.width;
  const minH = isStrict() ? ceilTo(minCard.height, g) : minCard.height;

  if (edges.includes('r')) {
    const r = isStrict() ? { pos: snapTo(vis.x + vis.width, o.x, g), guide: null } : magneticEdge(vis.x + vis.width, guidesFor('x', display, others), o.x, g);
    card.width = r.pos - vis.x;
    if (r.guide !== null) guides.push({ axis: 'x', pos: r.guide });
  }
  if (edges.includes('b')) {
    const r = isStrict() ? { pos: snapTo(vis.y + vis.height, o.y, g), guide: null } : magneticEdge(vis.y + vis.height, guidesFor('y', display, others), o.y, g);
    card.height = r.pos - vis.y;
    if (r.guide !== null) guides.push({ axis: 'y', pos: r.guide });
  }
  card.width = Math.max(card.width, minW);
  card.height = Math.max(card.height, minH);
  return result(card, inset, guides, others, display);
}

// Coloca posição E tamanho na grade (botão "Alinhar tudo à grade").
function alignToGrid(winBounds, scale, minCard) {
  const g = gridSize();
  const { inset, card: vis } = cardOf(winBounds, scale);
  const o = gridOrigin(displayOf(vis));
  const x = snapTo(vis.x, o.x, g), y = snapTo(vis.y, o.y, g);
  const w = Math.max(snapTo(vis.x + vis.width, o.x, g) - x, ceilTo(minCard.width, g));
  const h = Math.max(snapTo(vis.y + vis.height, o.y, g) - y, ceilTo(minCard.height, g));
  return { x: x - inset, y: y - inset, width: w + 2 * inset, height: h + 2 * inset };
}

// Medidas de uma posição já definida (usado pelas setas do teclado).
function describe(winBounds, scale, others) {
  const { inset, card } = cardOf(winBounds, scale);
  return result(card, inset, [], others, displayOf(card));
}

module.exports = {
  init, compute, computeResize, alignToGrid, describe, gridSize, insetFor,
  showOverlays, hideOverlays, refreshOverlays, showGhost, INSET,
};
