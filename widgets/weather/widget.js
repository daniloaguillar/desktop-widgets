const $ = (id) => document.getElementById(id);
let options = { units: 'c', forecast: true, hourly: true };
let last = null;
let statIcons = {};
// Padrão de cada informação (igual ao widgets.config.json)
const STAT_DEFAULTS = { showFeels: true, showMinMax: true, showHumidity: true, showWind: true, showRain: true, showUv: false, showSun: false };
window.widget.getIcons(['thermometer-simple', 'arrows-down-up', 'drop', 'wind', 'umbrella-simple', 'sun-dim', 'sun-horizon'], 'regular')
  .then((m) => { statIcons = m; render(); });

const conv = (c) => (options.units === 'f' ? c * 9 / 5 + 32 : c);
const deg = (c) => `${Math.round(conv(c))}°`;
const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' });
const dayName = (iso) => {
  const s = weekday.format(new Date(iso + 'T12:00:00')).replace('.', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

$('emptyLink').addEventListener('click', () => window.widget.openSettings('widgets:weather'));

function showEmpty(text) {
  $('content').classList.add('hidden');
  $('empty').classList.remove('hidden');
  $('emptyText').textContent = text;
}

function render() {
  const w = last;
  if (!w) return;
  if (w.error === 'no-location') return showEmpty('Escolha sua cidade para ver o clima.');
  if (w.error) return showEmpty('Não consegui carregar o clima. Vou tentar de novo em instantes.');

  $('empty').classList.add('hidden');
  $('content').classList.remove('hidden');

  const c = w.current;
  const today = w.daily[0];
  $('city').textContent = w.location;
  $('stale').classList.toggle('hidden', !w.stale);
  $('temp').textContent = deg(c.temp);
  $('icon').innerHTML = WeatherIcons.icon(c.code, c.isDay);
  $('cond').textContent = WeatherIcons.describe(c.code);

  // Informações do dia (cada uma pode ser ligada/desligada nas configurações)
  const uvText = (u) => (u < 3 ? 'baixo' : u < 6 ? 'moderado' : u < 8 ? 'alto' : u < 11 ? 'muito alto' : 'extremo');
  const stats = [
    ['showFeels', 'thermometer-simple', deg(c.feels), 'Sensação'],
    ['showMinMax', 'arrows-down-up', `<i>↑</i>${deg(today.max)} <i>↓</i>${deg(today.min)}`, 'Máx · Mín'],
    ['showHumidity', 'drop', `${c.humidity}%`, 'Umidade'],
    ['showWind', 'wind', `${Math.round(c.wind)} km/h`, 'Vento'],
    ['showRain', 'umbrella-simple', today.rain != null ? `${today.rain}%` : '–', 'Chuva'],
    ['showUv', 'sun-dim', today.uv != null ? `${Math.round(today.uv)} <i>${uvText(today.uv)}</i>` : '–', 'Índice UV'],
    ['showSun', 'sun-horizon', today.sunrise ? `${today.sunrise}<i>–</i>${today.sunset}` : '–', 'Sol'],
  ].filter(([key]) => options[key] ?? STAT_DEFAULTS[key]);
  $('stats').innerHTML = stats.map(([, icon, value, label]) => `
    <div class="stat">
      <span class="si">${statIcons[icon] || ''}</span>
      <span class="tx"><b>${value}</b><small>${label}</small></span>
    </div>`).join('');

  // Próximos dias (os que não couberem na largura ficam escondidos)
  $('days').classList.toggle('hidden', !options.forecast);
  $('days').innerHTML = w.daily.slice(1, 8).map((d) => `
    <div class="cell">
      <span class="name">${dayName(d.date)}</span>
      ${WeatherIcons.icon(d.code, true)}
      <span>${deg(d.max)} <span class="min">${deg(d.min)}</span></span>
    </div>`).join('');

  // Próximas horas (aparecem quando o widget é alto o bastante)
  $('hours').classList.toggle('hidden', !options.hourly || !w.hourly);
  $('hours').innerHTML = (w.hourly || []).slice(0, 24).map((hr, i) => `
    <div class="cell">
      <span class="name">${i === 0 ? 'Agora' : hr.time.replace(':00', 'h')}</span>
      ${WeatherIcons.icon(hr.code, hr.isDay)}
      <span>${deg(hr.temp)}</span>
      ${hr.rain ? `<span class="rain">${hr.rain}%</span>` : ''}
    </div>`).join('');
  clampStats();
}

async function update() {
  last = await window.widget.getWeather();
  render();
}

// Qualquer mudança nas configurações (inclusive trocar a cidade) redesenha.
// A busca usa cache de 10 min, então isso não sobrecarrega a API.
onWidgetConfig((cfg) => {
  options = cfg.options;
  update();
});

setInterval(update, 10 * 60 * 1000);

// Mostra quantas fileiras de informações couberem inteiras (nunca sobrepõe nem corta pela metade).
function clampStats() {
  const items = [...$('stats').children];
  if (!items.length) return;
  items.forEach((el) => el.classList.remove('off'));
  const content = $('content');
  const rows = [...new Set(items.map((el) => el.offsetTop))].sort((a, b) => a - b);
  // Tira a última fileira enquanto o conteúdo não couber no widget (a primeira sempre fica)
  for (let r = rows.length - 1; r > 0 && content.scrollHeight > content.clientHeight + 1; r--) {
    items.forEach((el) => { if (el.offsetTop >= rows[r]) el.classList.add('off'); });
  }
}
new ResizeObserver(clampStats).observe(document.querySelector('.widget'));
