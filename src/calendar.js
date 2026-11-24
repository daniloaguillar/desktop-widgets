// Agenda via "endereço secreto no formato iCal" do Google Agenda.
// Gratuito, somente leitura, sem login nem projeto no Google Cloud.

const ical = require('node-ical');

const TTL = 10 * 60 * 1000;
const cache = new Map(); // url -> { at, data }

async function fetchFeed(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL) return hit.data;
  const data = await ical.async.fromURL(url, { signal: AbortSignal.timeout(15000) });
  cache.set(url, { at: Date.now(), data });
  return data;
}

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

// Procura link de reunião (Meet, Zoom, Teams, Webex) nos campos do evento.
const MEETING_RE = /https:\/\/(?:meet\.google\.com\/[a-z0-9-]+|[\w.-]*zoom\.us\/(?:j|my|s)\/[^\s"<>]+|teams\.microsoft\.com\/l\/meetup-join\/[^\s"<>]+|teams\.live\.com\/meet\/[^\s"<>]+|[\w.-]+\.webex\.com\/[^\s"<>]+)/i;
function meetingLink(ev) {
  const fields = [];
  for (const [k, v] of Object.entries(ev)) {
    if (/conference|location|description|url/i.test(k)) fields.push(typeof v === 'string' ? v : v?.val || '');
  }
  const m = fields.join(' ').match(MEETING_RE);
  return m ? m[0].replace(/[).,;]+$/, '') : '';
}

// Id da agenda a partir do endereço secreto: .../calendar/ical/<id>/private-.../basic.ics
function calendarId(url) {
  const m = String(url).match(/\/calendar\/ical\/([^/]+)\//);
  try { return m ? decodeURIComponent(m[1]) : ''; } catch { return ''; }
}

// Link do evento no Google Agenda (mesmo formato do "htmlLink" da API).
function eventUrl(ev, start, calId) {
  const uid = String(ev.uid || '');
  if (!calId || !uid.endsWith('@google.com')) return '';
  let id = uid.slice(0, -'@google.com'.length);
  if (ev.rrule) {
    const iso = start.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    id += '_' + (ev.start?.dateOnly ? iso.slice(0, 8) : iso);
  }
  const eid = Buffer.from(`${id} ${calId}`).toString('base64').replace(/=+$/, '');
  return `https://www.google.com/calendar/event?eid=${encodeURIComponent(eid)}`;
}

function instancesOf(data, from, to, calId = '') {
  const out = [];
  for (const ev of Object.values(data)) {
    if (!ev || ev.type !== 'VEVENT' || ev.recurrenceid) continue;
    let list;
    try {
      list = ical.expandRecurringEvent(ev, { from, to, expandOngoing: true });
    } catch {
      continue;
    }
    for (const inst of list) {
      const start = new Date(inst.start);
      const end = inst.end ? new Date(inst.end) : start;
      // Um evento que termina exatamente à meia-noite de hoje já acabou (ex.: dia inteiro de ontem).
      if ((end > start ? end <= from : end < from) || start > to) continue;
      out.push({
        title: inst.summary?.val ?? inst.summary ?? '(sem título)',
        start: start.toISOString(),
        end: end.toISOString(),
        allDay: !!inst.isFullDay,
        location: typeof ev.location === 'string' ? ev.location : ev.location?.val || '',
        link: meetingLink(ev),
        url: eventUrl(ev, start, calId),
      });
    }
  }
  return out;
}

async function getEvents(feeds, days = 3) {
  const from = startOfDay(new Date());
  const to = new Date(from.getTime() + Number(days) * 86400000 - 1);
  return getRange(feeds, from, to);
}

async function getRange(feeds, from, to) {
  from = new Date(from);
  to = new Date(to);
  const active = (feeds || []).filter((f) => f.url);
  if (!active.length) return { error: 'no-feeds' };

  const events = [];
  let failed = 0;
  await Promise.all(active.map(async (feed) => {
    try {
      const data = await fetchFeed(feed.url);
      for (const e of instancesOf(data, from, to, calendarId(feed.url))) events.push({ ...e, color: feed.color, calendar: feed.name });
    } catch {
      failed++;
    }
  }));

  if (failed === active.length) return { error: 'offline' };
  events.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : (b.allDay - a.allDay)));
  return { events, partial: failed > 0 };
}

async function testFeed(url) {
  try {
    if (!/^https:\/\//i.test(url)) return { ok: false, error: 'O link precisa começar com https://' };
    cache.delete(url);
    const data = await fetchFeed(url);
    const count = Object.values(data).filter((e) => e && e.type === 'VEVENT').length;
    const name = data.vcalendar?.['WR-CALNAME'] || '';
    return { ok: true, count, name };
  } catch (e) {
    return { ok: false, error: 'Não consegui ler esse link. Confira se copiou o endereço secreto completo.' };
  }
}

const clearCache = () => cache.clear();

module.exports = { getEvents, getRange, testFeed, clearCache };
