// Ícones de clima em linha fina e descrições em português (códigos WMO).
(function (g) {
  const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  const cloud = '<path d="M7.5 18.5h9a3.75 3.75 0 0 0 .4-7.48 5.25 5.25 0 0 0-10.1 1.1A3.2 3.2 0 0 0 7.5 18.5z"/>';
  const smallCloud = '<path d="M8.5 19h8a3.2 3.2 0 0 0 .3-6.39 4.5 4.5 0 0 0-8.65.95A2.75 2.75 0 0 0 8.5 19z"/>';
  const rays = [0, 45, 90, 135, 180, 225, 270, 315].map((a) => {
    const r = (a * Math.PI) / 180;
    const p = (d) => [12 + Math.cos(r) * d, 12 + Math.sin(r) * d].map((n) => n.toFixed(2));
    const [x1, y1] = p(6.5), [x2, y2] = p(8.5);
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join('');

  const ICONS = {
    sun: svg(`<circle cx="12" cy="12" r="4"/>${rays}`),
    moon: svg('<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z"/>'),
    partly: svg('<circle cx="8.5" cy="8.5" r="3"/><line x1="8.5" y1="2.5" x2="8.5" y2="3.5"/><line x1="2.5" y1="8.5" x2="3.5" y2="8.5"/><line x1="4.3" y1="4.3" x2="5" y2="5"/><line x1="12.7" y1="4.3" x2="12" y2="5"/>' + smallCloud),
    partlyNight: svg('<path d="M12 7.2A4 4 0 0 1 6.8 2.5 4.5 4.5 0 1 0 12 7.2z"/>' + smallCloud),
    cloud: svg(cloud),
    fog: svg('<line x1="4" y1="9" x2="20" y2="9"/><line x1="6" y1="13" x2="18" y2="13"/><line x1="4" y1="17" x2="20" y2="17"/>'),
    rain: svg('<path d="M7.5 15h9a3.75 3.75 0 0 0 .4-7.48 5.25 5.25 0 0 0-10.1 1.1A3.2 3.2 0 0 0 7.5 15z"/><line x1="9" y1="18" x2="8" y2="21"/><line x1="13" y1="18" x2="12" y2="21"/><line x1="17" y1="18" x2="16" y2="21"/>'),
    snow: svg('<path d="M7.5 15h9a3.75 3.75 0 0 0 .4-7.48 5.25 5.25 0 0 0-10.1 1.1A3.2 3.2 0 0 0 7.5 15z"/><circle cx="8.5" cy="19" r=".6"/><circle cx="12" cy="20.5" r=".6"/><circle cx="15.5" cy="19" r=".6"/>'),
    storm: svg('<path d="M7.5 15h9a3.75 3.75 0 0 0 .4-7.48 5.25 5.25 0 0 0-10.1 1.1A3.2 3.2 0 0 0 7.5 15z"/><path d="M12.5 15.5 10.5 19h3l-2 3.5"/>'),
  };

  const DESC = {
    0: 'Céu limpo', 1: 'Predominantemente limpo', 2: 'Parcialmente nublado', 3: 'Nublado',
    45: 'Neblina', 48: 'Neblina com geada',
    51: 'Garoa fraca', 53: 'Garoa', 55: 'Garoa forte', 56: 'Garoa congelante', 57: 'Garoa congelante',
    61: 'Chuva fraca', 63: 'Chuva', 65: 'Chuva forte', 66: 'Chuva congelante', 67: 'Chuva congelante',
    71: 'Neve fraca', 73: 'Neve', 75: 'Neve forte', 77: 'Grãos de neve',
    80: 'Pancadas de chuva', 81: 'Pancadas de chuva', 82: 'Pancadas fortes',
    85: 'Pancadas de neve', 86: 'Pancadas de neve',
    95: 'Trovoada', 96: 'Trovoada com granizo', 99: 'Trovoada com granizo',
  };

  function kind(code, isDay = true) {
    if (code <= 1) return isDay ? 'sun' : 'moon';
    if (code === 2) return isDay ? 'partly' : 'partlyNight';
    if (code === 3) return 'cloud';
    if (code === 45 || code === 48) return 'fog';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'storm';
    return 'rain';
  }

  g.WeatherIcons = {
    icon: (code, isDay) => ICONS[kind(code, isDay)],
    describe: (code) => DESC[code] || '—',
  };
})(window);
