// Clima via Open-Meteo: gratuito, sem cadastro e sem chave de API.

const TTL = 10 * 60 * 1000;
let cache = { key: null, at: 0, data: null };

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function searchCity(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({ name: q, count: '8', language: 'pt', format: 'json' });
  try {
    const j = await getJson(url);
    return (j.results || []).map((r) => ({
      name: r.name,
      region: [r.admin1, r.country].filter(Boolean).join(', '),
      lat: r.latitude,
      lon: r.longitude,
    }));
  } catch {
    return { error: 'offline' };
  }
}

async function get(location) {
  if (!location) return { error: 'no-location' };
  const key = `${location.lat},${location.lon}`;
  if (cache.key === key && Date.now() - cache.at < TTL) return cache.data;

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: location.lat,
    longitude: location.lon,
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day',
    daily: 'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max,uv_index_max,sunrise,sunset',
    hourly: 'temperature_2m,weather_code,precipitation_probability,is_day',
    timezone: 'auto',
    forecast_days: '8',
  });

  try {
    const j = await getJson(url);
    const data = {
      location: location.name,
      current: {
        temp: j.current.temperature_2m,
        feels: j.current.apparent_temperature,
        humidity: j.current.relative_humidity_2m,
        wind: j.current.wind_speed_10m,
        code: j.current.weather_code,
        isDay: !!j.current.is_day,
      },
      daily: j.daily.time.map((date, i) => ({
        date,
        max: j.daily.temperature_2m_max[i],
        min: j.daily.temperature_2m_min[i],
        code: j.daily.weather_code[i],
        rain: j.daily.precipitation_probability_max?.[i] ?? null,
        uv: j.daily.uv_index_max?.[i] ?? null,
        sunrise: j.daily.sunrise?.[i]?.slice(11, 16) || null,
        sunset: j.daily.sunset?.[i]?.slice(11, 16) || null,
      })),
      // Próximas 24 horas a partir da hora atual (horário local da cidade)
      hourly: (() => {
        const nowHour = String(j.current.time).slice(0, 13); // "AAAA-MM-DDTHH"
        const start = Math.max(0, j.hourly.time.findIndex((t) => t.slice(0, 13) >= nowHour));
        return j.hourly.time.slice(start, start + 24).map((t, k) => ({
          time: t.slice(11, 16),
          temp: j.hourly.temperature_2m[start + k],
          code: j.hourly.weather_code[start + k],
          rain: j.hourly.precipitation_probability?.[start + k] ?? null,
          isDay: !!j.hourly.is_day?.[start + k],
        }));
      })(),
    };
    cache = { key, at: Date.now(), data };
    return data;
  } catch {
    if (cache.key === key && cache.data) return { ...cache.data, stale: true };
    return { error: 'offline' };
  }
}

const clearCache = () => { cache = { key: null, at: 0, data: null }; };

module.exports = { get, searchCity, clearCache };
