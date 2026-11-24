const $ = (id) => document.getElementById(id);
let o = { range: '7', onlyWithLink: false, joinButton: true };
let data = null;
let icons = {};
window.widget.getIcons(['clock', 'video-camera', 'map-pin'], 'regular').then((m) => { icons = m; render(); });

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' });
// Clique na reunião: entra no Meet/Zoom/Teams; sem link, abre o evento no Google Agenda.
const openAttr = (e) => (e.link || e.url) ? ` data-link="${esc(e.link || e.url)}" title="${e.link ? 'Entrar na reunião' : 'Abrir no Google Agenda'}"` : '';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sameDay = (a, b) => a.toDateString() === b.toDateString();

function dayLabel(d) {
  const now = new Date();
  const tomorrow = new Date(); tomorrow.setDate(now.getDate() + 1);
  if (sameDay(d, now)) return 'Hoje';
  if (sameDay(d, tomorrow)) return 'Amanhã';
  const s = dayFmt.format(d).replace('.', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function countdown(start, end) {
  const now = Date.now();
  if (start <= now) {
    const left = Math.round((end - now) / 60000);
    return { text: left > 0 ? `agora · faltam ${left} min` : 'agora', cls: 'now' };
  }
  const min = Math.round((start - now) / 60000);
  if (min < 60) return { text: `em ${min} min`, cls: min <= 15 ? 'soon' : '' };
  const h = Math.floor(min / 60);
  if (h < 24) return { text: `em ${h}h${min % 60 ? ` ${min % 60}min` : ''}`, cls: '' };
  const d = Math.round(h / 24);
  return { text: `em ${d} dia${d > 1 ? 's' : ''}`, cls: '' };
}

function pick() {
  if (!data || data.error) return null;
  const now = new Date();
  return data.events.find((e) => !e.allDay && new Date(e.end) > now && (!o.onlyWithLink || e.link)) || null;
}

function render() {
  const body = $('body');
  const when = $('when');
  if (!data) return;

  if (data.error === 'no-feeds') {
    when.textContent = '';
    body.innerHTML = '<div class="none">Conecte o Google Agenda nas configurações do widget Agenda.</div><span class="link" id="cfg">Abrir configurações</span>';
    $('cfg').addEventListener('click', () => window.widget.openSettings('widgets:agenda'));
    return;
  }
  if (data.error) {
    when.textContent = '';
    body.innerHTML = '<div class="none">Não consegui carregar a agenda agora.</div>';
    return;
  }

  const e = pick();
  if (!e) {
    when.textContent = '';
    body.innerHTML = `<div class="none">Nenhuma reunião ${o.range === '1' ? 'pelo resto de hoje' : 'nos próximos dias'}.</div>`;
    return;
  }

  const start = new Date(e.start), end = new Date(e.end);
  const c = countdown(start, end);
  when.textContent = c.text;
  when.className = `when ${c.cls}`;

  const showJoin = o.joinButton && e.link;
  // Próximas depois desta (aparecem quando o widget é alto)
  const now = new Date();
  const after = data.events.filter((x) => x !== e && !x.allDay && new Date(x.start) > start && new Date(x.end) > now && (!o.onlyWithLink || x.link)).slice(0, 6);
  body.innerHTML = `
    <div class="name${e.link || e.url ? ' joinable' : ''}"${openAttr(e)}>${e.color ? `<span class="dot" style="background:${esc(e.color)}"></span>` : ''}${esc(e.title)}</div>
    <div class="meta">
      <span class="time">${icons.clock || ''}${dayLabel(start)} · ${timeFmt.format(start)} – ${timeFmt.format(end)}</span>
      ${e.location && !/^https?:/i.test(e.location) ? `<span class="loc">${icons['map-pin'] || ''}<span>${esc(e.location)}</span></span>` : ''}
    </div>
    ${showJoin ? `<div class="row"><button class="btn accent join" id="join">${icons['video-camera'] || ''}Entrar<span class="jx">na reunião</span></button></div>` : ''}
    ${after.length ? `<div class="after"><div class="label">Em seguida</div>${after.map((x) => {
      const s = new Date(x.start);
      return `<div class="next${x.link || x.url ? ' joinable' : ''}"${openAttr(x)}><b>${sameDay(s, start) ? '' : dayLabel(s).slice(0, 3) + ' '}${timeFmt.format(s)}</b><span>${esc(x.title)}</span></div>`;
    }).join('')}</div>` : ''}`;
  if (showJoin) $('join').addEventListener('click', () => window.widget.openUrl(e.link));
}

$('body').addEventListener('click', (ev) => {
  if (document.body.classList.contains('unlocked')) return;
  const el = ev.target.closest('[data-link]');
  if (el) window.widget.openUrl(el.dataset.link);
});

async function update() {
  data = await window.widget.getEvents(o.range);
  render();
}

onWidgetConfig((cfg) => { o = cfg.options; update(); });
setInterval(update, 5 * 60 * 1000);
setInterval(render, 30 * 1000);
