const $ = (id) => document.getElementById(id);
let o = { cover: true, progress: true, idle: 'message' };
let m = { active: false };

const svg = (body, fill = 'currentColor') => `<svg viewBox="0 0 24 24" fill="${fill}">${body}</svg>`;
const ICON = {
  prev: svg('<path d="M6 5h2v14H6zM20 5.5v13L9.5 12z"/>'),
  next: svg('<path d="M16 5h2v14h-2zM4 5.5v13L14.5 12z"/>'),
  play: svg('<path d="M7 4.5v15L19.5 12z"/>'),
  pause: svg('<path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z"/>'),
  note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>',
};
$('prev').innerHTML = ICON.prev;
$('next').innerHTML = ICON.next;

$('prev').addEventListener('click', () => window.widget.mediaCommand('prev'));
$('next').addEventListener('click', () => window.widget.mediaCommand('next'));
$('play').addEventListener('click', () => {
  // Resposta imediata na tela; o estado real chega logo depois.
  m.playing = !m.playing;
  render();
  window.widget.mediaCommand('toggle');
});

function sourceName(app) {
  const a = String(app || '').toLowerCase();
  if (a.includes('spotify')) return 'Spotify';
  if (a.includes('chrome')) return 'Chrome';
  if (a.includes('msedge')) return 'Edge';
  if (a.includes('firefox')) return 'Firefox';
  if (a.includes('zunemusic') || a.includes('media player')) return 'Media Player';
  if (a.includes('deezer')) return 'Deezer';
  return '';
}

function position() {
  if (!m.duration) return 0;
  let p = m.position || 0;
  if (m.playing && m.receivedAt) p += (Date.now() - m.receivedAt) / 1000;
  return Math.min(p, m.duration);
}

function render() {
  const active = !!m.active && !!(m.title || m.artist);
  document.body.classList.toggle('idle-hide', !active && o.idle === 'hide');

  $('song').classList.toggle('hidden', !active);
  $('artist').classList.toggle('hidden', !active);
  $('controls').classList.toggle('hidden', !active);
  $('idle').classList.toggle('hidden', active);

  $('cover').classList.toggle('hidden', !o.cover);
  if (active && m.cover) {
    $('cover').style.backgroundImage = `url("${m.cover}")`;
    $('cover').innerHTML = '';
  } else {
    $('cover').style.backgroundImage = '';
    $('cover').innerHTML = ICON.note;
  }

  if (!active) { $('bar').classList.add('hidden'); return; }

  $('song').textContent = m.title || 'Sem título';
  $('artist').textContent = m.artist || m.album || '';
  $('play').innerHTML = m.playing ? ICON.pause : ICON.play;
  $('prev').disabled = !m.canPrev;
  $('next').disabled = !m.canNext;
  $('source').textContent = sourceName(m.app);

  const showBar = o.progress && m.duration > 0;
  $('bar').classList.toggle('hidden', !showBar);
  if (showBar) $('fill').style.width = `${(position() / m.duration) * 100}%`;
}

window.widget.onMedia((s) => { m = s; render(); });
window.widget.getMedia().then((s) => { m = s; render(); });
onWidgetConfig((cfg) => { o = cfg.options; render(); });

// Barra de progresso anda sozinha entre as atualizações.
setInterval(() => { if (m.active && m.playing && o.progress) render(); }, 1000);
