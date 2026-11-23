const $ = (id) => document.getElementById(id);
let o = {};
let icons = {};
let battery = null;
const history = { cpu: [], mem: [], gpu: [] }; // últimos 60 pontos (2 s cada = 2 min)

const gb = (b) => (b / 1024 ** 3).toFixed(1).replace('.', ',');
const rate = (bps) => {
  if (bps == null) return '–';
  if (bps < 1024 * 1024) return `${Math.round(bps / 1024)} KB/s`;
  return `${(bps / 1024 ** 2).toFixed(1).replace('.', ',')} MB/s`;
};
const on = (key, def = true) => o[key] ?? def;

window.widget.getIcons(['cpu', 'memory', 'hard-drive', 'graphics-card', 'arrows-down-up', 'battery-high', 'battery-medium',
  'battery-low', 'battery-charging', 'clock', 'desktop-tower'], 'regular').then((m) => { icons = m; });

// Bateria (só aparece em notebooks)
navigator.getBattery?.().then((b) => {
  battery = b;
  b.addEventListener('levelchange', update);
  b.addEventListener('chargingchange', update);
}).catch(() => {});
const hasBattery = () => battery && !(battery.charging && battery.level === 1 && battery.chargingTime === 0);

function tile({ icon, value, label, pct, alt, hot }) {
  return `
    <div class="tile${alt ? ' alt' : ''}">
      <span class="si">${icons[icon] || ''}</span>
      <span class="tx"><b>${value}</b><small>${label}</small></span>
      ${pct != null ? `<span class="bar"><span class="fill${hot ? ' hot' : ''}" style="width:${Math.max(0, Math.min(100, pct))}%"></span></span>` : ''}
    </div>`;
}

let lastStats = null;
async function update() {
  const s = await window.widget.getStats();
  lastStats = s;
  const memPct = Math.round((s.memUsed / s.memTotal) * 100);
  const tiles = [];

  if (on('showCpu')) tiles.push(tile({ icon: 'cpu', value: `${s.cpu}%`, label: 'CPU', pct: s.cpu, hot: s.cpu >= 90 }));
  if (on('showMem')) tiles.push(tile({ icon: 'memory', value: `${gb(s.memUsed)} <i>/ ${gb(s.memTotal)} GB</i>`, label: `Memória · ${memPct}%`, pct: memPct, alt: true, hot: memPct >= 90 }));
  if (on('showGpu') && s.gpu != null) {
    const memTxt = s.gpuTotal ? ` · ${gb(s.gpuMem)}/${gb(s.gpuTotal)} GB` : s.gpuMem ? ` · ${gb(s.gpuMem)} GB` : '';
    tiles.push(tile({ icon: 'graphics-card', value: `${s.gpu}%`, label: `GPU${memTxt}`, pct: s.gpu, hot: s.gpu >= 95 }));
  }
  if (on('showNet') && (s.down != null || s.up != null)) {
    tiles.push(tile({ icon: 'arrows-down-up', value: `↓ ${rate(s.down)}`, label: `↑ ${rate(s.up)} · Rede`, alt: true }));
  }
  if (on('showDisk')) {
    for (const d of s.disks || []) {
      const used = Math.round(((d.total - d.free) / d.total) * 100);
      const free = d.free / 1024 ** 3;
      const freeTxt = free >= 1000 ? `${(free / 1024).toFixed(1).replace('.', ',')} TB` : free >= 100 ? `${Math.round(free)} GB` : `${gb(d.free)} GB`;
      tiles.push(tile({ icon: 'hard-drive', value: freeTxt, label: `livres em ${d.name} · ${used}%`, pct: used, hot: used >= 92 }));
    }
  }
  if (on('showBattery') && hasBattery()) {
    const pct = Math.round(battery.level * 100);
    const icon = battery.charging ? 'battery-charging' : pct > 60 ? 'battery-high' : pct > 25 ? 'battery-medium' : 'battery-low';
    tiles.push(tile({ icon, value: `${pct}%`, label: battery.charging ? 'Bateria · carregando' : 'Bateria', pct, hot: !battery.charging && pct <= 15 }));
  }
  $('tiles').innerHTML = tiles.join('');

  // Rodapé: tempo ligado e PC
  const foot = [];
  if (on('uptime')) {
    const d = Math.floor(s.uptime / 86400), h = Math.floor(s.uptime % 86400 / 3600), m = Math.floor(s.uptime % 3600 / 60);
    foot.push(`<span>${icons.clock || ''}Ligado há ${d ? d + 'd ' : ''}${h}h ${m}min</span>`);
  }
  if (on('showPc', false)) foot.push(`<span>${icons['desktop-tower'] || ''}${s.pc.name}${s.pc.ip ? ` · ${s.pc.ip}` : ''}</span>`);
  $('foot').innerHTML = foot.join('');

  // Histórico para o gráfico
  history.cpu.push(s.cpu); history.mem.push(memPct); history.gpu.push(s.gpu ?? null);
  for (const k of Object.keys(history)) if (history[k].length > 60) history[k].shift();

  fit();
}

// Mostra as fileiras de blocos que couberem inteiras; o gráfico só aparece se sobrar espaço.
function fit() {
  const widget = document.querySelector('.widget');
  const tiles = [...$('tiles').children];
  const chart = $('chart'), foot = $('foot');
  tiles.forEach((t) => t.classList.remove('off'));
  chart.classList.add('off');
  foot.classList.add('off');

  // 1º os blocos (quantas fileiras couberem), 2º o rodapé (se sobrar espaço), 3º o gráfico
  const overflow = () => widget.scrollHeight > widget.clientHeight + 1;
  const rows = [...new Set(tiles.map((t) => t.offsetTop))].sort((a, b) => a - b);
  for (let r = rows.length - 1; r > 0 && overflow(); r--) tiles.forEach((t) => { if (t.offsetTop >= rows[r]) t.classList.add('off'); });
  if (foot.innerHTML) {
    foot.classList.remove('off');
    if (overflow()) foot.classList.add('off');
  }

  if (on('chart')) {
    chart.classList.remove('off');
    if (chart.clientHeight < 70) chart.classList.add('off'); else drawChart();
  }
}

function drawChart() {
  const canvas = $('canvas');
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const css = getComputedStyle(document.documentElement);
  const c1 = css.getPropertyValue('--accent').trim(), c2 = css.getPropertyValue('--accent-2').trim();
  const c3 = css.getPropertyValue('--text').trim();
  const series = [];
  if (on('showMem')) series.push(['Memória', history.mem, c2]);
  if (on('showGpu') && history.gpu.some((v) => v != null)) series.push(['GPU', history.gpu, c3]);
  if (on('showCpu')) series.push(['CPU', history.cpu, c1]);
  $('legend').innerHTML = series.slice().reverse().map(([n, , c]) => `<span style="--c:${c}">${n}</span>`).join('') + '<span style="--c:transparent;margin-left:auto">últimos 2 min</span>';

  // linhas de referência 50% e 100%
  ctx.strokeStyle = getComputedStyle(document.body).getPropertyValue('--track') || 'rgba(255,255,255,.08)';
  ctx.lineWidth = 1;
  for (const f of [0, 0.5]) { ctx.beginPath(); ctx.moveTo(0, Math.round(h * f) + 0.5); ctx.lineTo(w, Math.round(h * f) + 0.5); ctx.stroke(); }

  for (const [, data, color] of series) {
    const pts = data.map((v, i) => [i, v]).filter(([, v]) => v != null);
    if (pts.length < 2) continue;
    const step = w / 59, x0 = w - (data.length - 1) * step;
    ctx.beginPath();
    pts.forEach(([i, v], k) => { const x = x0 + i * step, y = h - 2 - (v / 100) * (h - 4); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.stroke();
    const lastX = x0 + pts[pts.length - 1][0] * step, firstX = x0 + pts[0][0] * step;
    ctx.lineTo(lastX, h); ctx.lineTo(firstX, h); ctx.closePath();
    ctx.globalAlpha = 0.1; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1;
  }
}

onWidgetConfig((cfg) => { o = cfg.options; update(); });
new ResizeObserver(() => { if (lastStats) fit(); }).observe(document.querySelector('.widget'));
setInterval(update, 2000);
