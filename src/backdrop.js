// Desfoque do que está atrás do cartão ("vidro fosco").
//
// Janelas transparentes do Electron não conseguem desfocar a área de trabalho
// por trás delas. Como os widgets moram na área de trabalho, o que fica atrás
// deles é o papel de parede: então cada widget desenha o papel de parede no
// mesmo lugar em que ele aparece na tela, e o CSS desfoca essa camada.
//
// Aqui: lê o papel de parede e o modo de ajuste do Windows, guarda uma cópia
// reduzida (fica desfocada mesmo, e pesa menos) e calcula, para cada janela,
// onde a imagem cai em relação a ela — tudo em pixels físicos da tela.

const { nativeImage, screen } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const MAX_W = 1600; // largura da cópia reduzida

let dir = '';
let wallpaperPath = () => '';
let info = null;   // { url, w, h, style, tile, color }
let lastKey = '';

function regValues(key) {
  return new Promise((resolve) => {
    execFile('reg', ['query', key], { windowsHide: true, timeout: 5000 }, (err, out) => {
      const v = {};
      if (!err) for (const m of String(out).matchAll(/^\s+(\S+)\s+REG_\w+\s+(.*)$/gm)) v[m[1]] = m[2].trim();
      resolve(v);
    });
  });
}

function rgbToHex(s) {
  const p = String(s || '').split(/\s+/).map(Number);
  if (p.length !== 3 || p.some((n) => !(n >= 0 && n <= 255))) return '#000000';
  return '#' + p.map((n) => n.toString(16).padStart(2, '0')).join('');
}

// Lê o papel de parede atual. Retorna true se mudou desde a última leitura.
async function refresh() {
  const [desk, colors] = await Promise.all([
    regValues('HKCU\\Control Panel\\Desktop'),
    regValues('HKCU\\Control Panel\\Colors'),
  ]);
  const file = wallpaperPath();
  let mtime = 0;
  try { mtime = fs.statSync(file).mtimeMs; } catch {}
  const style = Number(desk.WallpaperStyle || 10);
  const tile = desk.TileWallpaper === '1';
  const color = rgbToHex(colors.Background);
  const key = [file, mtime, style, tile, color].join('|');
  if (key === lastKey) return false;
  lastKey = key;

  let url = '', w = 0, h = 0;
  if (mtime) {
    const img = nativeImage.createFromPath(file);
    if (!img.isEmpty()) {
      ({ width: w, height: h } = img.getSize());
      const small = w > MAX_W ? img.resize({ width: MAX_W, quality: 'good' }) : img;
      fs.mkdirSync(dir, { recursive: true });
      const out = path.join(dir, `wallpaper-${Date.now()}.jpg`);
      fs.writeFileSync(out, small.toJPEG(85));
      for (const f of fs.readdirSync(dir)) if (f.startsWith('wallpaper-') && path.join(dir, f) !== out) fs.rmSync(path.join(dir, f), { force: true });
      url = pathToFileURL(out).href;
    }
  }
  info = { url, w, h, style, tile, color };
  return true;
}

// Retângulo do monitor em pixels físicos.
function physical(d) {
  const o = d.nativeOrigin || { x: d.bounds.x * d.scaleFactor, y: d.bounds.y * d.scaleFactor };
  return { x: o.x, y: o.y, width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
}

function fitRect(area, w, h, mode) {
  if (mode === 'stretch') return { ...area };
  const s = mode === 'cover' ? Math.max(area.width / w, area.height / h)
    : mode === 'contain' ? Math.min(area.width / w, area.height / h) : 1;
  const iw = w * s, ih = h * s;
  return { x: area.x + (area.width - iw) / 2, y: area.y + (area.height - ih) / 2, width: iw, height: ih };
}

// Onde o papel de parede cai em relação à janela (pixels físicos, origem = canto da janela).
function layoutFor(win) {
  if (!info || win.isDestroyed()) return null;
  const base = { url: info.url, color: info.color, repeat: false };
  if (!info.url) return { ...base, x: 0, y: 0, width: 0, height: 0 };

  const b = win.getBounds();
  const wp = screen.dipToScreenRect ? screen.dipToScreenRect(win, b) : b;
  const d = screen.getDisplayMatching(b);
  const area = physical(d);
  let r;
  if (info.style === 22) { // Estender: uma imagem cobrindo todos os monitores
    const all = screen.getAllDisplays().map(physical);
    const x = Math.min(...all.map((a) => a.x)), y = Math.min(...all.map((a) => a.y));
    const span = { x, y, width: Math.max(...all.map((a) => a.x + a.width)) - x, height: Math.max(...all.map((a) => a.y + a.height)) - y };
    r = fitRect(span, info.w, info.h, 'cover');
  } else if (info.style === 6) r = fitRect(area, info.w, info.h, 'contain');   // Ajustar
  else if (info.style === 2) r = fitRect(area, info.w, info.h, 'stretch');    // Estender (esticar)
  else if (info.style === 0 && info.tile) { r = { x: area.x, y: area.y, width: info.w, height: info.h }; base.repeat = true; } // Lado a lado
  else if (info.style === 0) r = fitRect(area, info.w, info.h, 'center');     // Centralizar
  else r = fitRect(area, info.w, info.h, 'cover');                            // Preencher (10) e demais
  return { ...base, x: r.x - wp.x, y: r.y - wp.y, width: r.width, height: r.height };
}

function init(opts) {
  dir = opts.dir;
  wallpaperPath = opts.wallpaperPath;
}

module.exports = { init, refresh, layoutFor };
