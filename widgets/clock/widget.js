const $ = (id) => document.getElementById(id);
let o = {};

const pad = (n) => String(n).padStart(2, '0');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fmt = {
  long: new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }),
  short: new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }),
  numeric: new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }),
};

// Semana ISO (segunda a domingo)
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - yearStart) / 86400000 + 1) / 7);
}

function greetingText(h) {
  const base = h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const name = (o.greetingName || '').trim();
  return name ? `${base}, ${name}` : base;
}

function draw() {
  const now = new Date();
  let h = now.getHours();
  const rawH = h;

  if (o.hour12) {
    $('ampm').textContent = h < 12 ? 'AM' : 'PM';
    h = h % 12 || 12;
  } else {
    $('ampm').textContent = '';
  }
  $('hh').textContent = o.leadingZero ? pad(h) : String(h);
  $('mm').textContent = pad(now.getMinutes());
  $('s').textContent = o.seconds ? pad(now.getSeconds()) : '';

  const df = o.dateFormat || 'long';
  $('date').classList.toggle('hidden', df === 'none');
  if (df !== 'none') $('date').textContent = cap(fmt[df].format(now).replace(/\./g, ''));

  $('greeting').classList.toggle('hidden', !o.greeting);
  if (o.greeting) $('greeting').textContent = greetingText(rawH);

  $('week').classList.toggle('hidden', !o.weekNumber);
  if (o.weekNumber) $('week').textContent = `Semana ${isoWeek(now)}`;

  const metaEmpty = df === 'none' && !o.greeting && !o.weekNumber;
  $('meta').classList.toggle('hidden', metaEmpty);
  $('clock').classList.toggle('nometa', metaEmpty);
}

function applyLayout() {
  const c = $('clock');
  c.className = `clock ${o.layout || 'auto'} align-${o.align || 'left'}${o.seconds ? '' : ' nosec'}`;
  $('colon').classList.toggle('blink', !!o.blink);
  checkWide();
}

// Formato do widget: bem mais largo que alto => lado a lado (no modo automático)
function checkWide() {
  const r = document.querySelector('.widget').getBoundingClientRect();
  $('clock').classList.toggle('wide', r.width / r.height >= 2.6);
}
new ResizeObserver(checkWide).observe(document.querySelector('.widget'));

function tick() {
  draw();
  setTimeout(tick, 1000 - new Date().getMilliseconds());
}

onWidgetConfig((cfg) => { o = cfg.options; applyLayout(); draw(); });
tick();
