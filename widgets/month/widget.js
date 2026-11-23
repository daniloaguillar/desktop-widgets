const $ = (id) => document.getElementById(id);
let o = { weekStart: '0', dots: true, weekend: true };
let view = new Date(); view.setDate(1);
let selected = new Date();
let events = [];       // eventos do período visível
let hasFeeds = true;

const key = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const monthFmt = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const selFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const WD = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function gridRange() {
  const ws = Number(o.weekStart);
  const first = new Date(view);
  const offset = (first.getDay() - ws + 7) % 7;
  const start = new Date(first); start.setDate(1 - offset); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(start.getDate() + 42); end.setMilliseconds(-1);
  return { start, end };
}

// Índice: dia -> eventos (eventos de vários dias aparecem em cada dia)
function byDay() {
  const map = new Map();
  for (const e of events) {
    const s = new Date(e.start), en = new Date(e.end);
    const d = new Date(s); d.setHours(0, 0, 0, 0);
    // Fim exclusivo para dia inteiro (termina 00:00 do dia seguinte)
    const last = new Date(en.getTime() - (e.allDay || en > s ? 1 : 0));
    for (let i = 0; d <= last && i < 62; i++) {
      const k = key(d);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(e);
      d.setDate(d.getDate() + 1);
    }
  }
  return map;
}

function render() {
  const { start } = gridRange();
  const today = new Date();
  const map = byDay();
  const ws = Number(o.weekStart);

  $('title').textContent = monthFmt.format(view).replace(' de ', ' ');

  let html = '';
  for (let i = 0; i < 7; i++) html += `<div class="wd">${WD[(i + ws) % 7]}</div>`;
  const d = new Date(start);
  for (let i = 0; i < 42; i++) {
    const k = key(d);
    const cls = ['day'];
    if (d.getMonth() !== view.getMonth()) cls.push('out');
    if (o.weekend && (d.getDay() === 0 || d.getDay() === 6)) cls.push('weekend');
    if (k === key(today)) cls.push('today');
    if (k === key(selected)) cls.push('selected');
    const evs = map.get(k) || [];
    const tip = evs.map((e) => (e.allDay ? '' : timeFmt.format(new Date(e.start)) + ' ') + e.title).join('\n');
    html += `<button class="${cls.join(' ')}" data-k="${d.getTime()}" title="${esc(tip)}"><span class="n">${d.getDate()}${o.dots && evs.length ? `<i style="${evs[0].color ? `background:${esc(evs[0].color)}` : ''}"></i>` : ''}</span></button>`;
    d.setDate(d.getDate() + 1);
  }
  $('grid').innerHTML = html;

  // Lista do dia selecionado
  const list = $('list');
  list.classList.toggle('hidden', !hasFeeds);
  if (!hasFeeds) return;
  const evs = (map.get(key(selected)) || []).slice().sort((a, b) => (b.allDay - a.allDay) || (a.start < b.start ? -1 : 1));
  const label = selFmt.format(selected);
  let lh = `<div class="t">${esc(label.charAt(0).toUpperCase() + label.slice(1))}</div>`;
  if (!evs.length) lh += '<div class="more">Nada marcado</div>';
  // Renderiza vários; os que não couberem no espaço ficam cortados pelo próprio layout.
  for (const e of evs.slice(0, 12)) lh += `<div class="ev"><b>${e.allDay ? 'Dia' : timeFmt.format(new Date(e.start))}</b><span>${esc(e.title)}</span></div>`;
  if (evs.length > 12) lh += `<div class="more">+ ${evs.length - 12} evento${evs.length - 12 > 1 ? 's' : ''}</div>`;
  list.innerHTML = lh;
}

async function load() {
  const { start, end } = gridRange();
  const r = await window.widget.getEventsRange(start.toISOString(), end.toISOString());
  hasFeeds = r.error !== 'no-feeds';
  events = r.events || [];
  render();
}

$('grid').addEventListener('click', (e) => {
  const b = e.target.closest('.day');
  if (!b) return;
  selected = new Date(Number(b.dataset.k));
  if (selected.getMonth() !== view.getMonth()) { view = new Date(selected); view.setDate(1); load(); } else render();
});
$('prev').addEventListener('click', () => { view.setMonth(view.getMonth() - 1); load(); });
$('next').addEventListener('click', () => { view.setMonth(view.getMonth() + 1); load(); });
$('title').addEventListener('click', () => { view = new Date(); view.setDate(1); selected = new Date(); load(); });

onWidgetConfig((cfg) => { o = cfg.options; load(); });
setInterval(load, 10 * 60 * 1000);

// Vira o dia sozinho à meia-noite
let lastDay = key(new Date());
setInterval(() => {
  const k = key(new Date());
  if (k !== lastDay) { lastDay = k; view = new Date(); view.setDate(1); selected = new Date(); load(); }
}, 60 * 1000);
