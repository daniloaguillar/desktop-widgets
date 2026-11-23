// Desenha a grade de encaixe de um monitor.
// Coordenadas recebidas são globais (todos os monitores); convertemos para locais.
const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d');
let cfg = null;
let ghost = null;

const ACCENT = '#7cc4ff';
const MEASURE = '#ffb86b';

function line(x1, y1, x2, y2, color, width = 1, dash = []) {
  ctx.save();
  ctx.setLineDash(dash);
  // Contorno escuro por baixo: a linha aparece em qualquer papel de parede.
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = width + 2;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.restore();
}

const crisp = (v) => Math.round(v) + 0.5;

function pill(text, x, y, bg, fg = '#0b0d12', align = 'center') {
  ctx.save();
  ctx.font = '600 12px "Segoe UI", sans-serif';
  const w = ctx.measureText(text).width + 14, h = 20;
  let left = align === 'center' ? x - w / 2 : x;
  left = Math.max(2, Math.min(left, window.innerWidth - w - 2));
  const top = Math.max(2, Math.min(y - h / 2, window.innerHeight - h - 2));
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.roundRect(left, top, w, h, 6); ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, left + 7, top + h / 2 + 0.5);
  ctx.restore();
}

function draw() {
  const dpr = window.devicePixelRatio || 1;
  const W = window.innerWidth, H = window.innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  if (!cfg) return;

  const a = cfg.area;
  const m = cfg.margin;
  const g = cfg.grid;
  const ox = cfg.origin.x - a.x, oy = cfg.origin.y - a.y; // centro do monitor (origem da grade)

  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, 0, W, H);

  // Grade a partir do centro, para os dois lados
  if (cfg.showGrid && g > 0) {
    ctx.save();
    ctx.lineWidth = 1;
    const major = g * 5; // linha um pouco mais forte a cada 5 células
    for (let x = ox - Math.floor(ox / g) * g; x <= W; x += g) {
      ctx.strokeStyle = Math.round(x - ox) % major === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)';
      ctx.beginPath(); ctx.moveTo(crisp(x), 0); ctx.lineTo(crisp(x), H); ctx.stroke();
    }
    for (let y = oy - Math.floor(oy / g) * g; y <= H; y += g) {
      ctx.strokeStyle = Math.round(y - oy) % major === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)';
      ctx.beginPath(); ctx.moveTo(0, crisp(y)); ctx.lineTo(W, crisp(y)); ctx.stroke();
    }
    ctx.restore();
  }

  if (!cfg.strict) {
    // Modo magnético: margens e terços
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.strokeRect(crisp(m), crisp(m), W - 2 * m - 1, H - 2 * m - 1);
    ctx.restore();
    for (const f of [1 / 3, 2 / 3]) {
      line(crisp(W * f), 0, crisp(W * f), H, 'rgba(255,255,255,0.22)', 1, [2, 6]);
      line(0, crisp(H * f), W, crisp(H * f), 'rgba(255,255,255,0.22)', 1, [2, 6]);
    }
  }

  // Centro do monitor
  line(crisp(ox), 0, crisp(ox), H, 'rgba(255,255,255,0.6)', 1, [10, 6]);
  line(0, crisp(oy), W, crisp(oy), 'rgba(255,255,255,0.6)', 1, [10, 6]);

  // Centro da área total (vários monitores), se não coincidir com o do monitor
  if (cfg.union) {
    const ux = cfg.union.x + cfg.union.width / 2 - a.x;
    const uy = cfg.union.y + cfg.union.height / 2 - a.y;
    if (ux >= 0 && ux <= W && Math.abs(ux - ox) > 14) line(crisp(ux), 0, crisp(ux), H, 'rgba(240,179,126,0.8)', 1.5, [14, 6]);
    if (uy >= 0 && uy <= H && Math.abs(uy - oy) > 14) line(0, crisp(uy), W, crisp(uy), 'rgba(240,179,126,0.8)', 1.5, [14, 6]);
  }

  // Legenda fixa
  pill(cfg.strict ? `Grade ${g} px · posição e tamanho exatos` : `Modo magnético · grade ${g || '—'} px`, 12, H - 18, 'rgba(15,17,22,0.75)', '#e8ecf3', 'left');

  if (!ghost) return;

  // Onde o widget vai parar (só desenha no monitor onde ele está)
  const r = ghost.card;
  const x = r.x - a.x, y = r.y - a.y;
  if (x + r.width < 0 || y + r.height < 0 || x > W || y > H) return;
  ctx.save();
  ctx.fillStyle = 'rgba(124,196,255,0.16)';
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, r.width, r.height, 14);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  for (const gd of ghost.guides || []) {
    if (gd.axis === 'x') line(crisp(gd.pos - a.x), 0, crisp(gd.pos - a.x), H, ACCENT, 1.5);
    else line(0, crisp(gd.pos - a.y), W, crisp(gd.pos - a.y), ACCENT, 1.5);
  }

  // Réguas de distância até vizinhos / borda da tela
  for (const ms of ghost.measures || []) {
    const len = Math.round(ms.to - ms.from);
    const color = ms.widget ? MEASURE : 'rgba(255,255,255,0.75)';
    if (ms.axis === 'x') {
      const yy = crisp(ms.at - a.y), x1 = ms.from - a.x, x2 = ms.to - a.x;
      line(x1, yy, x2, yy, color, 1);
      line(crisp(x1), yy - 5, crisp(x1), yy + 5, color, 1);
      line(crisp(x2), yy - 5, crisp(x2), yy + 5, color, 1);
      if (x2 - x1 > 24) pill(`${len}`, (x1 + x2) / 2, yy - 12, color);
    } else {
      const xx = crisp(ms.at - a.x), y1 = ms.from - a.y, y2 = ms.to - a.y;
      line(xx, y1, xx, y2, color, 1);
      line(xx - 5, crisp(y1), xx + 5, crisp(y1), color, 1);
      line(xx - 5, crisp(y2), xx + 5, crisp(y2), color, 1);
      if (y2 - y1 > 24) pill(`${len}`, xx + 18, (y1 + y2) / 2, color, '#0b0d12', 'left');
    }
  }

  // Posição e tamanho
  if (ghost.label) pill(ghost.label, x + r.width / 2, y - 16, ACCENT);
}

window.overlay.onConfig((c) => { cfg = c; draw(); });
window.overlay.onGhost((gh) => { ghost = gh; draw(); });
window.addEventListener('resize', draw);
