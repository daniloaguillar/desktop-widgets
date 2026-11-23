// Ícone de site com a melhor qualidade disponível.
//
// Ordem de preferência:
//   1. maior ícone declarado (apple-touch-icon / webclip, ícones do manifest, <link rel=icon sizes>)
//   2. ícone vetorial (SVG)
//   3. /apple-touch-icon.png na raiz do site
//   4. favicon
// Guarda em cache no disco por 30 dias.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TTL = 30 * 24 * 3600 * 1000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const MAX_BYTES = 1024 * 1024;
let dir = null;
const memory = new Map();
const pending = new Map();

function init(cacheDir) {
  dir = cacheDir;
  fs.mkdirSync(dir, { recursive: true });
}

async function get(url, { timeout = 8000, as = 'text' } = {}) {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(timeout), headers: { 'User-Agent': UA, Accept: as === 'text' ? 'text/html,*/*' : 'image/*,*/*' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (as === 'text') return { body: await res.text(), url: res.url };
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_BYTES) throw new Error('grande demais');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES || buf.length < 50) throw new Error('tamanho inválido');
  return { buf, type: (res.headers.get('content-type') || '').split(';')[0].trim(), url: res.url };
}

const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[2] ?? m[3] ?? m[4] ?? '') : '';
};
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#x2F;/gi, '/').replace(/&quot;/g, '"');

function maxSize(sizes) {
  if (!sizes) return 0;
  if (/any/i.test(sizes)) return 512;
  return Math.max(0, ...sizes.split(/\s+/).map((s) => Number(s.toLowerCase().split('x')[0]) || 0));
}

async function candidates(pageUrl) {
  const out = [];
  let html = '', base = pageUrl;
  try {
    const r = await get(pageUrl);
    html = r.body.slice(0, 400000);
    base = r.url;
  } catch {}
  const baseTag = html.match(/<base\b[^>]*>/i);
  if (baseTag && attr(baseTag[0], 'href')) { try { base = new URL(decode(attr(baseTag[0], 'href')), base).href; } catch {} }

  let manifestUrl = '';
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    const rel = attr(tag, 'rel').toLowerCase();
    const href = decode(attr(tag, 'href'));
    if (!href) continue;
    let abs;
    try { abs = new URL(href, base).href; } catch { continue; }
    if (rel.includes('manifest')) { manifestUrl = abs; continue; }
    if (!/icon/.test(rel)) continue;
    const type = attr(tag, 'type').toLowerCase();
    const svg = type.includes('svg') || /\.svg(\?|$)/i.test(abs);
    const isTouch = rel.includes('apple-touch-icon');
    let size = maxSize(attr(tag, 'sizes'));
    if (!size) size = isTouch ? 180 : svg ? 0 : 32;
    if (rel.includes('mask-icon')) continue; // ícone monocromático do Safari, não serve
    out.push({ url: abs, size, svg });
  }

  if (manifestUrl) {
    try {
      const m = JSON.parse((await get(manifestUrl)).body);
      for (const ic of m.icons || []) {
        if (!ic.src) continue;
        if (/monochrome/.test(ic.purpose || '')) continue;
        try { out.push({ url: new URL(ic.src, manifestUrl).href, size: maxSize(ic.sizes), svg: /svg/.test(ic.type || ic.src) }); } catch {}
      }
    } catch {}
  }

  // Ordem: rasters grandes (>= 96px) do maior para o menor, depois SVG, depois os pequenos
  const big = out.filter((c) => !c.svg && c.size >= 96).sort((a, b) => b.size - a.size);
  const svgs = out.filter((c) => c.svg);
  const small = out.filter((c) => !c.svg && c.size < 96).sort((a, b) => b.size - a.size);
  const origin = new URL(base).origin;
  return [...big, ...svgs,
    { url: `${origin}/apple-touch-icon.png`, size: 180 },
    ...small,
    { url: `${origin}/favicon.ico`, size: 16 }];
}

async function fetchBest(pageUrl) {
  for (const c of await candidates(pageUrl)) {
    try {
      const r = await get(c.url, { as: 'image' });
      let type = r.type;
      if (!/^image\//.test(type)) {
        // Alguns servidores mandam tipo errado: confere pela assinatura do arquivo
        const sig = r.buf.subarray(0, 12).toString('hex');
        if (sig.startsWith('89504e47')) type = 'image/png';
        else if (sig.startsWith('ffd8ff')) type = 'image/jpeg';
        else if (sig.startsWith('00000100')) type = 'image/x-icon';
        else if (r.buf.subarray(0, 200).toString().includes('<svg')) type = 'image/svg+xml';
        else if (sig.slice(16, 24) === '57454250') type = 'image/webp';
        else continue;
      }
      return `data:${type};base64,${r.buf.toString('base64')}`;
    } catch {}
  }
  return '';
}

function cacheFile(pageUrl) {
  let key;
  try { key = new URL(pageUrl).origin; } catch { key = pageUrl; }
  return path.join(dir, crypto.createHash('sha1').update(key).digest('hex') + '.json');
}

// Retorna data URL do ícone (ou '' se o site não tiver nenhum).
async function iconFor(pageUrl, { refresh = false } = {}) {
  if (!/^https?:\/\//i.test(pageUrl || '')) return '';
  const file = cacheFile(pageUrl);
  if (!refresh) {
    if (memory.has(file)) return memory.get(file);
    try {
      const c = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (Date.now() - c.at < TTL) { memory.set(file, c.icon); return c.icon; }
    } catch {}
  }
  if (pending.has(file)) return pending.get(file);
  const p = fetchBest(pageUrl).then((icon) => {
    memory.set(file, icon);
    try { fs.writeFileSync(file, JSON.stringify({ at: Date.now(), icon })); } catch {}
    pending.delete(file);
    return icon;
  });
  pending.set(file, p);
  return p;
}

module.exports = { init, iconFor };
