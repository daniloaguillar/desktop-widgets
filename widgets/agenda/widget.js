const $ = (id) => document.getElementById(id);
let options = { days: '3', location: false, tasks: true, noDateTasks: true };
let icons = {};
window.widget.getIcons(['map-pin', 'video-camera', 'warning-circle', 'list-bullets', 'calendar-blank'], 'regular').then((m) => { icons = m; render(); });
let events = null;   // { events } | { error }
let tasks = null;    // { tasks } | { error }
const completing = new Set(); // ids sendo concluídos (somem com animação)

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' });
// Clique na reunião: entra no Meet/Zoom/Teams; sem link, abre o evento no Google Agenda.
const openAttr = (e) => (e.link || e.url) ? ` data-link="${esc(e.link || e.url)}" title="${e.link ? 'Entrar na reunião' : 'Abrir no Google Agenda'}"` : '';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

function dayLabel(d) {
  const today = new Date();
  const tomorrow = new Date(); tomorrow.setDate(today.getDate() + 1);
  if (dayKey(d) === dayKey(today)) return 'Hoje';
  if (dayKey(d) === dayKey(tomorrow)) return 'Amanhã';
  const s = dayFmt.format(d).replace('.', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// "2026-11-25T00:00:00.000Z" -> data local 25/11 (a data de entrega do Google Tasks não tem hora)
const dueDate = (iso) => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };

$('emptyLink').addEventListener('click', () => window.widget.openSettings('widgets:agenda'));

function showEmpty(text) {
  $('list').classList.add('hidden');
  $('empty').classList.remove('hidden');
  $('emptyText').textContent = text;
  $('count').textContent = '';
}

function eventRow(e, now) {
  const start = new Date(e.start), end = new Date(e.end);
  const past = !e.allDay && end < now;
  const happening = !e.allDay && start <= now && end > now;
  const time = e.allDay ? 'Dia todo' : `${timeFmt.format(start)}<span class="end">–${timeFmt.format(end)}</span>`;
  return `
    <div class="ev${past ? ' past' : ''}${happening ? ' now' : ''}${e.link || e.url ? ' joinable' : ''}"${openAttr(e)}>
      <span class="bar" style="${e.color ? `background:${esc(e.color)}` : ''}"></span>
      <span class="time">${time}</span>
      <div>
        <div class="title">${esc(e.title)}${e.link ? (icons['video-camera'] || '') : ''}</div>
        ${options.location && e.location ? `<div class="where">${icons['map-pin'] || ''}<span>${esc(e.location)}</span></div>` : ''}
      </div>
    </div>`;
}

function taskRow(t, overdue) {
  const done = completing.has(t.id);
  return `
    <div class="ev task${t.parent ? ' sub' : ''}${done ? ' done' : ''}">
      <button class="check" data-id="${esc(t.id)}" data-list="${esc(t.listId)}" title="Concluir" aria-label="Concluir tarefa"></button>
      <span class="time">${overdue ? `<span class="late">${dueDate(t.due).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}</span>` : 'Tarefa'}</span>
      <div>
        <div class="title">${esc(t.title)}</div>
        ${options.location && t.list ? `<div class="where">${icons['list-bullets'] || ''}<span>${esc(t.list)}</span></div>` : ''}
      </div>
    </div>`;
}

function render() {
  if (!events && !tasks) return;
  const useTasks = options.tasks !== false && tasks && !tasks.error;
  const evOk = events && !events.error;

  if (!evOk && !useTasks) {
    if (events?.error === 'no-feeds' && (tasks?.error === 'no-tasks' || options.tasks === false)) {
      return showEmpty('Conecte seu Google Agenda (e, se quiser, suas Tarefas do Google) para ver tudo aqui.');
    }
    return showEmpty('Não consegui carregar a agenda. Vou tentar de novo em instantes.');
  }

  $('empty').classList.add('hidden');
  $('list').classList.remove('hidden');

  const now = new Date();
  const today = dayKey(now);
  const lastDay = new Date(now); lastDay.setDate(now.getDate() + Number(options.days) - 1);
  const lastKey = dayKey(lastDay);

  // Agrupa tudo por dia
  const groups = new Map(); // dayKey -> { date, items: [] }
  const add = (date, html, order) => {
    const k = dayKey(date);
    if (!groups.has(k)) groups.set(k, { date, items: [] });
    groups.get(k).items.push({ html, order });
  };

  const evList = evOk ? events.events : [];
  for (const e of evList) {
    const start = new Date(e.start);
    const shown = start < now ? now : start;
    const order = e.allDay ? 0 : 2 + start.getTime() / 1e13;
    add(shown, eventRow(e, now), order);
  }

  const overdue = [], noDate = [];
  let taskCount = 0;
  if (useTasks) {
    for (const t of tasks.tasks) {
      if (!t.due) { if (options.noDateTasks !== false) { noDate.push(t); taskCount++; } continue; }
      const d = dueDate(t.due);
      const k = dayKey(d);
      if (k < today) { overdue.push(t); taskCount++; }
      else if (k <= lastKey) { add(d, taskRow(t, false), 1); taskCount++; }
    }
  }

  const parts = [];
  if (evList.length) parts.push(plural(evList.length, 'evento', 'eventos'));
  if (taskCount) parts.push(plural(taskCount, 'tarefa', 'tarefas'));
  $('count').textContent = parts.join(' · ');

  let html = '';
  if (overdue.length) {
    html += `<div class="group"><div class="day late">${icons['warning-circle'] || ''}Atrasadas</div>${overdue.map((t) => taskRow(t, true)).join('')}</div>`;
  }
  for (const [, g] of [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1))) {
    g.items.sort((a, b) => a.order - b.order);
    html += `<div class="group"><div class="day">${dayLabel(g.date)}</div>${g.items.map((i) => i.html).join('')}</div>`;
  }
  if (noDate.length) {
    html += `<div class="group"><div class="day">Sem data</div>${noDate.map((t) => taskRow(t, false)).join('')}</div>`;
  }

  if (!html) {
    html = `<div class="none">Nada marcado ${options.days === '1' ? 'para hoje' : 'nos próximos dias'}.</div>`;
  }
  const scroll = $('list').scrollTop;
  $('list').innerHTML = `<div class="cols">${html}</div>`;
  $('list').scrollTop = scroll;
}

// Concluir tarefa: risca na hora, some depois; se falhar, volta.
$('list').addEventListener('click', async (e) => {
  if (document.body.classList.contains('unlocked')) return;
  const ev = e.target.closest('.ev[data-link]');
  if (ev) return window.widget.openUrl(ev.dataset.link);
  const b = e.target.closest('.check');
  if (!b) return;
  const id = b.dataset.id;
  completing.add(id);
  render();
  const r = await window.widget.completeTask(b.dataset.list, id);
  if (r && r.ok) {
    setTimeout(() => {
      completing.delete(id);
      if (tasks?.tasks) tasks = { tasks: tasks.tasks.filter((t) => t.id !== id) };
      render();
    }, 700);
  } else {
    completing.delete(id);
    render();
  }
});

async function update() {
  const [ev, tk] = await Promise.all([
    window.widget.getEvents(options.days),
    options.tasks !== false ? window.widget.getTasks() : Promise.resolve(null),
  ]);
  events = ev;
  tasks = tk;
  render();
}

onWidgetConfig((cfg) => {
  options = cfg.options;
  update();
});

setInterval(update, 3 * 60 * 1000);
// Atualiza destaque de "agora" / eventos passados a cada minuto, sem rede.
setInterval(render, 60 * 1000);
