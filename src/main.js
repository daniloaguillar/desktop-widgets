const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, nativeTheme, screen, dialog, shell, globalShortcut, Notification } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const desktopPin = require('./desktop-pin');
const { DEFAULT_THEME, PRESETS } = require('./presets');
const weather = require('./weather');
const calendar = require('./calendar');
const media = require('./media');
const sysmon = require('./sysmon');
const explorer = require('./explorer');
const updater = require('./updater');
const tasks = require('./tasks');
const icons = require('./icons');
const siteicon = require('./siteicon');
const crypto = require('crypto');
const snap = require('./snap');
const backdrop = require('./backdrop');

const ROOT = path.join(__dirname, '..');
const REGISTRY = JSON.parse(fs.readFileSync(path.join(ROOT, 'widgets.config.json'), 'utf8')).widgets;

// Pasta fixa das configurações (%APPDATA%\widgets): a mesma no modo de desenvolvimento e no app
// instalado, então tema, posições, atalhos e agendas continuam iguais depois de instalar/atualizar.
app.setPath('userData', path.join(app.getPath('appData'), 'widgets'));
// Mesmo identificador do instalador: necessário para as notificações do Windows aparecerem com o nome/ícone do app.
app.setAppUserModelId('com.danilo.widgets');

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

// ================= estado salvo =================
const USER_DIR = app.getPath('userData');
const STATE_FILE = path.join(USER_DIR, 'state.json');

const DEFAULT_SNAP = { enabled: true, mode: 'grid', grid: 20, margin: 24, showGrid: true, snapWidgets: true };

let state = {
  locked: true,
  layouts: {},              // arranjo de monitores -> { id: { x, y } }
  data: {},
  theme: { ...DEFAULT_THEME },
  widgets: {},              // id -> { enabled, scale, theme (visual próprio ou null), options }
  weather: { location: null },
  calendar: { feeds: [] },  // [{ name, url, color }]
  shortcuts: [],            // [{ name, target, kind: 'file' | 'folder' | 'url' }]
  tasks: { url: '', key: '' }, // Tarefas do Google via Apps Script
  snap: { ...DEFAULT_SNAP },
  customThemes: [],         // temas salvos pelo usuário: [{ id, name, theme }]
  arrangements: [],         // organizações salvas: [{ id, name, layoutKey, displays, widgets }]
  peek: { mode: 'ghost', autoReturn: 0, hotkey: 'Control+Alt+W' }, // acessar a área de trabalho
  monitors: { missing: 'hide' }, // widgets de um monitor desligado: 'hide' (esconde até voltar) | 'move'
  updates: { auto: true },  // instalar atualizações sozinho
};
// Registro antecipado (antes de tudo): ajuda a entender qualquer problema na abertura.
function earlyLog(...parts) {
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    fs.appendFileSync(path.join(USER_DIR, 'widgets.log'), `[${new Date().toISOString()}] ${parts.join(' ')}\n`);
  } catch {}
}
earlyLog('processo iniciado', app.getVersion(), 'pid', process.pid, 'args:', process.argv.slice(1).join(' ') || '(nenhum)');

// Lê as configurações. Se o arquivo existe mas não deu para ler (ex.: outro programa
// mexendo nele naquele instante), tenta de novo; se ainda assim falhar, tenta a cópia de
// segurança. E, nesse caso, o app NUNCA grava por cima — para não apagar nada.
const STATE_BACKUP = STATE_FILE + '.bak';
let stateLoadFailed = false;
function sleepSync(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
function readStateFile() {
  if (!fs.existsSync(STATE_FILE)) return { saved: null, ok: true }; // primeira vez: nada para ler
  let lastErr = null;
  for (let i = 0; i < 10; i++) {
    try { return { saved: JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')), ok: true }; } catch (e) { lastErr = e; sleepSync(500); }
  }
  earlyLog('ERRO ao ler state.json depois de 10 tentativas:', lastErr && lastErr.message);
  try {
    const saved = JSON.parse(fs.readFileSync(STATE_BACKUP, 'utf8'));
    earlyLog('usando a cópia de segurança state.json.bak');
    return { saved, ok: true };
  } catch {}
  return { saved: null, ok: false };
}
function applySaved(saved) {
  state = {
    ...state, ...saved,
    theme: { ...DEFAULT_THEME, ...saved.theme },
    snap: { ...DEFAULT_SNAP, ...saved.snap },
    peek: { ...state.peek, ...saved.peek },
    monitors: { ...state.monitors, ...saved.monitors },
    updates: { ...state.updates, ...saved.updates },
  };
}
{
  const { saved, ok } = readStateFile();
  if (!ok) stateLoadFailed = true;
  if (saved) {
    applySaved(saved);
    // Guarda uma cópia boa conhecida
    try { fs.copyFileSync(STATE_FILE, STATE_BACKUP); } catch {}
  }
  earlyLog('configurações', saved ? 'carregadas' : ok ? '(primeira vez)' : 'NÃO carregadas — modo seguro: nada será gravado');
}
// Chave secreta para o script de tarefas (gerada uma vez, fica só neste computador)
if (!state.tasks?.key) state.tasks = { url: state.tasks?.url || '', key: crypto.randomBytes(18).toString('base64url') };

let saveTimer = null;
function saveState() {
  if (stateLoadFailed) return; // nunca sobrescrever configurações que não conseguimos ler
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(USER_DIR, { recursive: true });
      // grava num arquivo temporário e troca: nunca fica um state.json pela metade
      const tmp = STATE_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
      fs.renameSync(tmp, STATE_FILE);
    } catch (e) { earlyLog('ERRO ao salvar configurações:', e.message); }
  }, 300);
}

const reg = (id) => REGISTRY.find((r) => r.id === id);

function widgetSettings(id) {
  const r = reg(id);
  const s = state.widgets[id] || {};
  const optionDefaults = Object.fromEntries((r.options || []).map((o) => [o.key, o.default]));
  return {
    enabled: s.enabled ?? r.enabled ?? true,
    scale: s.scale ?? 1,
    // Tamanho em px "lógicos" (antes da escala). A escala só aumenta letras/ícones.
    size: s.size || { w: r.width, h: r.height },
    theme: s.theme || null,
    options: { ...optionDefaults, ...s.options },
  };
}

const minSize = (id) => ({ w: reg(id).minWidth || 140, h: reg(id).minHeight || 90 });

function patchWidget(id, patch) {
  state.widgets[id] = { ...state.widgets[id], ...patch };
  saveState();
}

function configFor(id) {
  const ws = widgetSettings(id);
  return {
    theme: { ...DEFAULT_THEME, ...state.theme, ...(ws.theme || {}) },
    options: ws.options,
    locked: state.locked,
    inset: snap.insetFor(ws.scale) / ws.scale,
    backdrop: windows.has(id) ? backdrop.layoutFor(windows.get(id)) : null,
  };
}

// ================= desfoque do fundo (papel de parede) =================
const themeOf = (id) => ({ ...DEFAULT_THEME, ...state.theme, ...(widgetSettings(id).theme || {}) });
const anyBackdrop = () => REGISTRY.some((r) => widgetSettings(r.id).enabled && themeOf(r.id).backdropBlur > 0);
function sendBackdrop(win) {
  if (win && !win.isDestroyed() && themeOf(win.widgetId).backdropBlur > 0) win.webContents.send('widget:backdrop', backdrop.layoutFor(win));
}
const sendBackdropAll = () => windows.forEach(sendBackdrop);
// Confere se o papel de parede mudou (troca manual, apresentação de slides).
async function checkWallpaper(force) {
  if (!force && !anyBackdrop()) return;
  try { if (await backdrop.refresh()) sendBackdropAll(); } catch (e) { log('papel de parede:', e.message); }
}

// ================= monitores =================
// Cada arranjo de monitores (ex.: notebook sozinho, notebook + monitor) guarda
// as próprias posições. Ao plugar/desplugar, os widgets vão para onde estavam
// naquele arranjo, ou são trazidos para uma tela visível.

function layoutKey() {
  return screen.getAllDisplays()
    .map((d) => `${d.bounds.x},${d.bounds.y},${d.bounds.width}x${d.bounds.height}@${d.scaleFactor}`)
    .sort()
    .join('|');
}

let currentLayout = null;

function positions() {
  return (state.layouts[currentLayout] ||= {});
}

// Migra o formato antigo (positions único) para o arranjo atual.
function migratePositions() {
  currentLayout = layoutKey();
  if (state.positions) {
    state.layouts[currentLayout] = { ...state.positions, ...state.layouts[currentLayout] };
    delete state.positions;
    saveState();
  }
}

// Garante que a janela fica numa área visível (algum monitor).
function clampToScreen(bounds) {
  const d = screen.getDisplayMatching(bounds);
  const a = d.workArea;
  return {
    ...bounds,
    x: Math.min(Math.max(bounds.x, a.x - snap.INSET), a.x + a.width - bounds.width + snap.INSET),
    y: Math.min(Math.max(bounds.y, a.y - snap.INSET), a.y + a.height - bounds.height + snap.INSET),
  };
}

// O centro da janela está em algum monitor conectado?
function isOnScreen(b) {
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  return screen.getAllDisplays().some((d) => cx >= d.bounds.x && cx < d.bounds.x + d.bounds.width && cy >= d.bounds.y && cy < d.bounds.y + d.bounds.height);
}

const isHiddenHere = (id) => !!positions()[id]?.hidden;

// Monitores de um arranjo, a partir da chave ("x,y,LxA@escala|...").
function displaysOfKey(key) {
  return String(key || '').split('|').map((part) => {
    const m = part.match(/^(-?\d+),(-?\d+),(\d+)x(\d+)@/);
    return m && { key: part, x: +m[1], y: +m[2], width: +m[3], height: +m[4] };
  }).filter(Boolean);
}
// Em qual monitor (da lista) está o centro do widget nessa posição.
function displayAt(list, id, p) {
  if (!p || p.hidden) return null;
  const { width, height } = sizeOf(id);
  const cx = p.x + width / 2, cy = p.y + height / 2;
  return list.find((d) => cx >= d.x && cx < d.x + d.width && cy >= d.y && cy < d.y + d.height) || null;
}

// Ao voltar para um arranjo já visto: o monitor que continua ligado (ex.: o principal,
// quando o segundo é desligado) mantém a arrumação que você deixou nele por último.
// Só fica a posição antiga do arranjo se o widget mora num monitor que não estava ligado antes
// (ex.: ao religar o segundo monitor, os widgets dele voltam para lá).
function carryOver(fromKey, toKey) {
  const from = state.layouts[fromKey] || {}, to = state.layouts[toKey];
  const a = displaysOfKey(fromKey), b = displaysOfKey(toKey);
  const shared = a.filter((d) => b.some((e) => e.key === d.key));
  const onlyInTo = b.filter((d) => !a.some((e) => e.key === d.key));
  for (const r of REGISTRY) {
    const pa = from[r.id];
    if (!displayAt(shared, r.id, pa)) continue;
    if (displayAt(onlyInTo, r.id, to[r.id])) continue;
    to[r.id] = { x: pa.x, y: pa.y };
  }
}

function onDisplaysChanged() {
  const key = layoutKey();
  if (key === currentLayout) return;
  const previous = { ...positions() };
  const previousKey = currentLayout;
  currentLayout = key;

  // Arranjo que nunca vimos (ex.: primeira vez só com um monitor):
  // herda as posições; widgets que estavam no monitor que sumiu ficam escondidos
  // até ele voltar (ou vão para a tela que sobrou, conforme a configuração).
  // Arranjos já vistos guardam as próprias posições: ao reconectar, tudo volta igual.
  if (!state.layouts[key]) {
    const fresh = {};
    for (const r of REGISTRY) {
      const p = previous[r.id];
      if (!p) continue;
      const b = { x: p.x, y: p.y, ...sizeOf(r.id) };
      if (!p.hidden && isOnScreen(b)) fresh[r.id] = { x: p.x, y: p.y };
      else if (state.monitors.missing === 'hide') fresh[r.id] = { x: p.x, y: p.y, hidden: true };
      else { const nb = clampToScreen(b); fresh[r.id] = { x: nb.x, y: nb.y }; }
    }
    state.layouts[key] = fresh;
  } else {
    carryOver(previousKey, key);
  }
  applyLayoutPositions();
  saveState();
  if (!state.locked) snap.showOverlays();
  placeEditBar();
  sendToSettings('settings:changed');
}

// Coloca cada widget onde ele fica no arranjo atual (escondendo/mostrando conforme o caso).
function applyLayoutPositions() {
  for (const r of REGISTRY) {
    const p = positions()[r.id];
    const win = windows.get(r.id);
    if (p?.hidden) { if (win) destroyWidget(r.id); continue; }
    if (win && !win.isDestroyed() && p) win.setBounds(clampToScreen({ ...win.getBounds(), x: p.x, y: p.y }));
  }
  syncWindows();
}

let displayTimer = null;
const displaysChanged = () => { clearTimeout(displayTimer); displayTimer = setTimeout(onDisplaysChanged, 800); };

// ================= janelas dos widgets =================
const windows = new Map();

function sizeOf(id) {
  const { scale, size } = widgetSettings(id);
  // Tamanho exato salvo em px de tela vale enquanto a escala não mudar.
  if (size.px && size.px.scale === scale) return { width: size.px.w, height: size.px.h };
  return { width: Math.round(size.w * scale), height: Math.round(size.h * scale) };
}

// Posição inicial: empilha no canto superior direito do monitor principal,
// abrindo nova coluna à esquerda quando não cabe mais.
function defaultPosition(id) {
  const area = screen.getPrimaryDisplay().workArea;
  let x = area.x + area.width - 12;
  let y = area.y + 12;
  let colWidth = 0;
  for (const r of REGISTRY) {
    if (!widgetSettings(r.id).enabled) continue;
    const s = sizeOf(r.id);
    if (y + s.height > area.y + area.height && y > area.y + 12) {
      x -= colWidth - 8;
      y = area.y + 12;
      colWidth = 0;
    }
    if (r.id === id) return { x: x - s.width, y };
    y += s.height - 8;
    colWidth = Math.max(colWidth, s.width);
  }
  return { x: area.x + 40, y: area.y + 40 };
}

// Cartões visíveis dos outros widgets (para encaixar ao lado deles).
function otherCards(exceptId) {
  const out = [];
  for (const [id, w] of windows) {
    if (id === exceptId || w.isDestroyed()) continue;
    const b = w.getBounds();
    const inset = snap.insetFor(widgetSettings(id).scale);
    out.push({ x: b.x + inset, y: b.y + inset, width: b.width - 2 * inset, height: b.height - 2 * inset });
  }
  return out;
}

function createWidget(id) {
  const { scale } = widgetSettings(id);
  const size = sizeOf(id);
  const pos = positions()[id] || defaultPosition(id);
  const start = clampToScreen({ x: pos.x, y: pos.y, ...size });

  const win = new BrowserWindow({
    ...start,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    type: 'toolbar', // fora do Alt+Tab
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  win.appliedScale = scale;
  win.widgetId = id;

  win.loadFile(path.join(ROOT, 'widgets', id, 'index.html'), { query: { id } });
  win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(win.appliedScale));

  win.once('ready-to-show', () => {
    win.showInactive();
    desktopPin.attach(win);
    applyPeek(win);
  });

  // Durante o arraste: mostra onde vai encaixar. Ao soltar: encaixa e salva.
  let snapping = false;
  win.on('move', () => {
    if (state.locked || snapping || win.resizing || !state.snap.enabled) return;
    snap.showGhost(snap.compute(win.getBounds(), win.appliedScale, otherCards(id)));
  });
  win.on('move', () => sendBackdrop(win));
  win.on('resize', () => sendBackdrop(win));
  win.on('moved', () => {
    if (snapping || win.resizing) return;
    if (!state.locked && state.snap.enabled) {
      const r = snap.compute(win.getBounds(), win.appliedScale, otherCards(id));
      snapping = true;
      win.setBounds(r.window);
      setTimeout(() => { snapping = false; }, 100);
      snap.showGhost(r, 1500);
    }
    const [x, y] = win.getPosition();
    positions()[id] = { x, y };
    saveState();
  });

  windows.set(id, win);
  if (id === 'music') media.start((s) => send('music', 'widget:media', s));
}

function destroyWidget(id) {
  const win = windows.get(id);
  if (win && !win.isDestroyed()) win.destroy();
  windows.delete(id);
  if (id === 'music') media.stop();
}

function applySize(id) {
  const win = windows.get(id);
  if (!win || win.isDestroyed()) return;
  const [x, y] = win.getPosition();
  win.setBounds({ x, y, ...sizeOf(id) });
}

// Cria, remove ou redimensiona janelas conforme as configurações.
function syncWindows() {
  setImmediate(syncSysmon); // liga/desliga a leitura de GPU/rede junto com o widget Sistema
  for (const r of REGISTRY) {
    const ws = widgetSettings(r.id);
    const win = windows.get(r.id);
    const show = ws.enabled && !isHiddenHere(r.id);
    if (show && !win) createWidget(r.id);
    else if (!show && win) destroyWidget(r.id);
    else if (win && win.appliedScale !== ws.scale) {
      win.appliedScale = ws.scale;
      applySize(r.id);
      win.webContents.setZoomFactor(ws.scale);
    }
  }
}

function send(id, channel, payload) {
  const win = windows.get(id);
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}
const pushConfig = (id) => send(id, 'widget:config', configFor(id));
const pushAll = () => REGISTRY.forEach((r) => pushConfig(r.id));

function reloadAll() {
  for (const win of windows.values()) win.destroy();
  windows.clear();
  media.stop();
  syncWindows();
}

function setLocked(locked) {
  if (!locked && peeking) setPeek(false);
  if (!locked && state.locked) takeEditSnapshot(); // para o "Desfazer"
  state.locked = locked;
  saveState();
  pushAll();
  if (locked) snap.hideOverlays(); else snap.showOverlays();
  if (locked) hideEditBar(); else showEditBar();
  buildTray();
  sendToSettings('settings:changed');
}

// ================= acessar a área de trabalho =================
// "ghost": widgets ficam quase transparentes e os cliques passam direto para o que está atrás.
// "hide": widgets somem. Em ambos, Ctrl+Alt+W (ou a bandeja) liga/desliga.
let peeking = false;
let peekTimer = null;

function applyPeek(win) {
  if (!win || win.isDestroyed()) return;
  if (peeking) {
    win.setIgnoreMouseEvents(true);
    win.setOpacity(state.peek.mode === 'hide' ? 0 : 0.22);
  } else {
    win.setIgnoreMouseEvents(false);
    win.setOpacity(1);
  }
}

function setPeek(on) {
  if (on && !state.locked) setLocked(true);
  peeking = on;
  clearTimeout(peekTimer);
  for (const win of windows.values()) applyPeek(win);
  if (on && state.peek.autoReturn > 0) peekTimer = setTimeout(() => setPeek(false), state.peek.autoReturn * 1000);
  buildTray();
  sendToSettings('settings:changed');
}

let hotkeyOk = false;
function registerHotkey() {
  globalShortcut.unregisterAll();
  hotkeyOk = false;
  const key = state.peek.hotkey;
  if (!key) return;
  try { hotkeyOk = globalShortcut.register(key, () => setPeek(!peeking)); } catch { hotkeyOk = false; }
}
const hotkeyLabel = () => (state.peek.hotkey || '').replace('Control', 'Ctrl').replace(/\+/g, '+');

// ================= barra de edição (modo mover) =================
let editBar = null;
let editSnapshot = null;

function takeEditSnapshot() {
  editSnapshot = {
    layout: currentLayout,
    positions: JSON.parse(JSON.stringify(positions())),
    sizes: Object.fromEntries(REGISTRY.map((r) => [r.id, state.widgets[r.id]?.size ? JSON.parse(JSON.stringify(state.widgets[r.id].size)) : null])),
  };
}

function undoEdits() {
  if (!editSnapshot || editSnapshot.layout !== currentLayout) return false;
  state.layouts[currentLayout] = JSON.parse(JSON.stringify(editSnapshot.positions));
  for (const [id, size] of Object.entries(editSnapshot.sizes)) patchWidget(id, { size });
  for (const r of REGISTRY) {
    const win = windows.get(r.id);
    const p = positions()[r.id];
    if (win && !win.isDestroyed()) win.setBounds({ ...(p ? { x: p.x, y: p.y } : win.getBounds()), ...sizeOf(r.id) });
  }
  saveState();
  return true;
}

function placeEditBar() {
  if (!editBar || editBar.isDestroyed()) return;
  const a = screen.getPrimaryDisplay().workArea;
  const [w, h] = editBar.getSize();
  editBar.setBounds({ x: Math.round(a.x + (a.width - w) / 2), y: a.y + a.height - h - 20, width: w, height: h });
}

function showEditBar() {
  if (editBar && !editBar.isDestroyed()) { placeEditBar(); editBar.showInactive(); return; }
  editBar = new BrowserWindow({
    width: 640, height: 64, frame: false, transparent: true, backgroundColor: '#00000000', resizable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, show: false,
    alwaysOnTop: true, type: 'toolbar',
    webPreferences: { preload: path.join(__dirname, 'editbar-preload.js'), contextIsolation: true, sandbox: true },
  });
  editBar.setAlwaysOnTop(true, 'screen-saver');
  editBar.loadFile(path.join(ROOT, 'editbar', 'index.html'));
  editBar.once('ready-to-show', () => { placeEditBar(); editBar.showInactive(); });
  editBar.on('closed', () => { editBar = null; });
}

function hideEditBar() {
  if (editBar && !editBar.isDestroyed()) editBar.destroy();
  editBar = null;
}

ipcMain.handle('editbar:info', () => ({ grid: snap.gridSize(), strict: state.snap.mode !== 'magnetic', arrangements: state.arrangements.length }));
ipcMain.on('editbar:done', () => setLocked(true));
ipcMain.handle('editbar:undo', () => undoEdits());
ipcMain.handle('editbar:save', (_e, name) => saveArrangement(name));
ipcMain.on('editbar:resize', (_e, w) => {
  if (!editBar || editBar.isDestroyed()) return;
  editBar.setSize(Math.max(360, Math.min(900, Math.round(w))), 64);
  placeEditBar();
});

// ================= organizações salvas =================
function saveArrangement(name) {
  const clean = String(name || '').trim().slice(0, 40) || `Organização ${state.arrangements.length + 1}`;
  const widgets = {};
  for (const r of REGISTRY) {
    const ws = widgetSettings(r.id);
    const win = windows.get(r.id);
    const p = positions()[r.id] || (win && !win.isDestroyed() ? { x: win.getBounds().x, y: win.getBounds().y } : null);
    widgets[r.id] = { enabled: ws.enabled, scale: ws.scale, size: state.widgets[r.id]?.size || null, pos: p };
  }
  const entry = { name: clean, layoutKey: currentLayout, displays: screen.getAllDisplays().length, savedAt: Date.now(), widgets };
  const existing = state.arrangements.find((a) => a.name.toLowerCase() === clean.toLowerCase());
  if (existing) Object.assign(existing, entry);
  else state.arrangements.push({ id: crypto.randomBytes(6).toString('hex'), ...entry });
  saveState();
  buildTray();
  sendToSettings('settings:changed');
  return { name: clean, updated: !!existing, count: state.arrangements.length };
}

function applyArrangement(id) {
  const a = state.arrangements.find((x) => x.id === id);
  if (!a) return false;
  const pos = {};
  for (const [wid, w] of Object.entries(a.widgets)) {
    if (!reg(wid)) continue;
    patchWidget(wid, { enabled: w.enabled, scale: w.scale, size: w.size });
    if (w.pos) {
      // Salva em outro arranjo de monitores? Traz para uma tela visível.
      const b = { x: w.pos.x, y: w.pos.y, ...sizeOf(wid) };
      const nb = isOnScreen(b) ? b : clampToScreen(b);
      pos[wid] = { x: nb.x, y: nb.y };
    }
  }
  state.layouts[currentLayout] = pos;
  saveState();
  reloadAll();
  pushAll();
  sendToSettings('settings:changed');
  return true;
}

// ================= tela de configurações =================
let settingsWin = null;

function sendToSettings(channel, ...args) {
  if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send(channel, ...args);
}

function openSettings(section) {
  if (settingsWin && !settingsWin.isDestroyed()) {
    if (settingsWin.isMinimized()) settingsWin.restore();
    settingsWin.show();
    settingsWin.focus();
    if (section) sendToSettings('settings:navigate', section);
    return;
  }
  settingsWin = new BrowserWindow({
    width: 1140,
    height: 760,
    minWidth: 820,
    minHeight: 560,
    title: 'Widgets · Configurações',
    icon: trayIcon(),
    autoHideMenuBar: true,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#18181b' : '#f4f3f0',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'settings-preload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  settingsWin.setMenu(null);
  settingsWin.loadFile(path.join(ROOT, 'settings', 'index.html'), { query: { section: section || '' } });
  settingsWin.once('ready-to-show', () => settingsWin.show());
  settingsWin.on('closed', () => { settingsWin = null; });
}

function wallpaperUrl() {
  try {
    const p = desktopPin.wallpaperPath();
    if (p && fs.existsSync(p)) return pathToFileURL(p).href;
  } catch {}
  return '';
}

// Iniciar com o Windows. O "--autostart" avisa o app para esperar a área de trabalho carregar.
// Nome fixo do registro, para não acumular entradas (o antigo era "electron.app.Electron").
const LOGIN_NAME = 'Widgets';
function loginItemOptions() {
  return app.isPackaged
    ? { name: LOGIN_NAME, path: process.execPath, args: ['--autostart'] }
    : { name: LOGIN_NAME, path: process.execPath, args: [path.resolve(ROOT), '--autostart'] };
}

function settingsSnapshot() {
  return {
    theme: { ...DEFAULT_THEME, ...state.theme },
    defaultTheme: DEFAULT_THEME,
    presets: PRESETS,
    customThemes: state.customThemes || [],
    widgets: REGISTRY.map((r) => ({ id: r.id, name: r.name, description: r.description || '', optionsSchema: r.options || [], ...widgetSettings(r.id) })),
    weather: state.weather,
    calendar: state.calendar,
    tasksUrl: state.tasks.url,
    shortcuts: state.shortcuts,
    snap: state.snap,
    displays: screen.getAllDisplays().length,
    peek: state.peek,
    peeking,
    hotkeyOk,
    monitors: state.monitors,
    version: app.getVersion(),
    updates: state.updates,
    updateStatus: updater.status(),
    arrangements: state.arrangements.map(({ widgets, ...a }) => ({ ...a, sameMonitors: a.layoutKey === currentLayout })),
    hiddenHere: REGISTRY.filter((r) => widgetSettings(r.id).enabled && isHiddenHere(r.id)).map((r) => ({ id: r.id, name: r.name })),
    locked: state.locked,
    autostart: state.autostart !== false,
    wallpaper: wallpaperUrl(),
  };
}

ipcMain.handle('settings:get', () => settingsSnapshot());

// target = 'global' ou id do widget. theme = tema completo, ou null para voltar ao visual geral.
// ---- Meus temas ----
ipcMain.handle('settings:save-custom-theme', (_e, name, theme) => {
  const list = state.customThemes || (state.customThemes = []);
  const clean = String(name || '').trim().slice(0, 40) || `Meu tema ${list.length + 1}`;
  const existing = list.find((t) => t.name.toLowerCase() === clean.toLowerCase());
  if (existing) existing.theme = { ...DEFAULT_THEME, ...theme }; // mesmo nome: atualiza
  else list.push({ id: crypto.randomBytes(6).toString('hex'), name: clean, theme: { ...DEFAULT_THEME, ...theme } });
  saveState();
  return list;
});
ipcMain.handle('settings:delete-custom-theme', (_e, id) => {
  state.customThemes = (state.customThemes || []).filter((t) => t.id !== id);
  saveState();
  return state.customThemes;
});

ipcMain.handle('settings:set-theme', (_e, target, theme) => {
  if (target === 'global') {
    state.theme = { ...DEFAULT_THEME, ...theme };
    saveState();
    pushAll();
  } else {
    patchWidget(target, { theme: theme ? { ...DEFAULT_THEME, ...theme } : null });
    pushConfig(target);
  }
});

ipcMain.handle('settings:set-widget', (_e, id, patch) => {
  const cur = state.widgets[id] || {};
  patchWidget(id, { ...patch, options: { ...cur.options, ...patch.options } });
  if ('size' in patch) applySize(id); // null = volta ao tamanho padrão
  syncWindows();
  pushConfig(id);
  if (id === 'system') syncSysmon();
});

ipcMain.handle('settings:set-general', (_e, patch) => {
  if ('locked' in patch) setLocked(patch.locked);
  if ('autostart' in patch) { state.autostart = !!patch.autostart; saveState(); applyAutostart(); }
  buildTray();
});

ipcMain.handle('settings:set-snap', (_e, patch) => {
  state.snap = { ...state.snap, ...patch };
  saveState();
  snap.refreshOverlays();
  if (!state.locked && state.snap.enabled) snap.showOverlays();
  if (!state.snap.enabled) snap.hideOverlays();
});

ipcMain.handle('settings:set-peek', (_e, patch) => {
  state.peek = { ...state.peek, ...patch };
  saveState();
  if ('hotkey' in patch) registerHotkey();
  if (peeking) for (const w of windows.values()) applyPeek(w);
  buildTray();
  return { hotkeyOk };
});
ipcMain.handle('settings:toggle-peek', () => setPeek(!peeking));
ipcMain.handle('settings:update-check', () => updater.check({ manual: true }));
ipcMain.handle('settings:set-updates', (_e, patch) => { state.updates = { ...state.updates, ...patch }; saveState(); });
ipcMain.handle('settings:set-monitors', (_e, patch) => { state.monitors = { ...state.monitors, ...patch }; saveState(); });
ipcMain.handle('settings:unhide-widget', (_e, id) => {
  // Traz um widget escondido (monitor desligado) para a tela atual
  delete positions()[id];
  const p = defaultPosition(id);
  positions()[id] = clampToScreen({ x: p.x, y: p.y, ...sizeOf(id) });
  positions()[id] = { x: positions()[id].x, y: positions()[id].y };
  saveState();
  syncWindows();
  sendToSettings('settings:changed');
});
ipcMain.handle('settings:save-arrangement', (_e, name) => { const r = saveArrangement(name); buildTray(); return r; });
ipcMain.handle('settings:apply-arrangement', (_e, id) => applyArrangement(id));
ipcMain.handle('settings:delete-arrangement', (_e, id) => {
  state.arrangements = state.arrangements.filter((a) => a.id !== id);
  saveState();
  buildTray();
});

ipcMain.handle('settings:reset-positions', () => {
  state.layouts[currentLayout] = {};
  saveState();
  reloadAll();
});

ipcMain.handle('settings:pick-image', async () => {
  const res = await dialog.showOpenDialog(settingsWin, {
    title: 'Escolher imagem de fundo',
    properties: ['openFile'],
    filters: [{ name: 'Imagens', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const src = res.filePaths[0];
  const dir = path.join(USER_DIR, 'backgrounds');
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, `${Date.now()}${path.extname(src).toLowerCase()}`);
  fs.copyFileSync(src, dest);
  return pathToFileURL(dest).href;
});

ipcMain.handle('settings:search-city', (_e, q) => weather.searchCity(q));
ipcMain.handle('settings:set-location', (_e, location) => {
  state.weather.location = location;
  saveState();
  weather.clearCache();
  pushConfig('weather');
});

ipcMain.handle('settings:set-feeds', (_e, feeds) => {
  state.calendar.feeds = feeds;
  saveState();
  calendar.clearCache();
  ['agenda', 'nextmeeting', 'month'].forEach(pushConfig);
});
ipcMain.handle('settings:test-feed', (_e, url) => calendar.testFeed(url));

ipcMain.handle('settings:tasks-code', () => tasks.scriptCode(state.tasks.key));
ipcMain.handle('settings:tasks-manifest', () => tasks.manifest());
ipcMain.handle('settings:set-tasks-url', (_e, url) => {
  state.tasks.url = String(url || '').trim();
  saveState();
  tasks.clearCache();
  pushConfig('agenda');
});
ipcMain.handle('settings:test-tasks', (_e, url) => tasks.test({ url, key: state.tasks.key }));

ipcMain.handle('settings:set-shortcuts', (_e, list) => {
  state.shortcuts = list;
  saveState();
  pushConfig('shortcuts');
});
// Seletor de ícones nas configurações
ipcMain.handle('settings:icon-search', (_e, q) => icons.search(q, widgetSettings('shortcuts').options.iconStyle || 'light'));
ipcMain.handle('settings:icon-preview', async (_e, sc) => shortcutIcon(sc, widgetSettings('shortcuts').options));

ipcMain.handle('settings:pick-shortcut', async (_e, kind) => {
  const res = await dialog.showOpenDialog(settingsWin, {
    title: kind === 'folder' ? 'Escolher pasta' : 'Escolher arquivo ou programa',
    properties: [kind === 'folder' ? 'openDirectory' : 'openFile'],
  });
  if (res.canceled || !res.filePaths[0]) return null;
  const p = res.filePaths[0];
  return { target: p, name: path.basename(p, kind === 'folder' ? '' : path.extname(p)) };
});

// ================= dados para os widgets =================
let lastCpu = os.cpus();
function cpuUsage() {
  const now = os.cpus();
  let idle = 0, total = 0;
  now.forEach((c, i) => {
    const prev = lastCpu[i].times;
    for (const k of Object.keys(c.times)) total += c.times[k] - prev[k];
    idle += c.times.idle - prev.idle;
  });
  lastCpu = now;
  return total ? Math.round((1 - idle / total) * 100) : 0;
}

const isWebUrl = (u) => /^https?:\/\//i.test(String(u || ''));

// Ícone de um atalho:
// - ícone Phosphor escolhido à mão (sc.icon), ou
// - site: ícone do próprio site (webclip/manifest/favicon), se a opção estiver ligada, ou
// - automático: Phosphor pelo tipo de arquivo / programa conhecido.
async function shortcutIcon(sc, opts) {
  const weight = opts.iconStyle || 'light';
  if (sc.icon) return { type: 'svg', svg: icons.svg(sc.icon, weight) };
  if (sc.kind === 'url' && opts.siteIcons !== 'phosphor') {
    const src = await siteicon.iconFor(sc.target).catch(() => '');
    if (src) return { type: 'img', src };
  }
  return { type: 'svg', svg: icons.svg(icons.auto(sc), weight) };
}

ipcMain.handle('widget:get-config', (_e, id) => configFor(id));
const SYSTEM_DRIVE = (process.env.SystemDrive || 'C:').toUpperCase();
function diskStat(letter) {
  try {
    const s = fs.statfsSync(letter + '\\');
    if (!s.blocks) return null;
    return { name: letter, total: s.blocks * s.bsize, free: s.bavail * s.bsize };
  } catch {
    return null;
  }
}
// Lista de unidades (atualiza a cada 30 s; plugar um pendrive aparece sozinho)
let driveList = [], drivesAt = 0;
function disks(all) {
  if (!all) return [diskStat(SYSTEM_DRIVE)].filter(Boolean);
  if (Date.now() - drivesAt > 30000) {
    driveList = 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => l + ':')
      .filter((l) => { try { return fs.existsSync(l + '\\'); } catch { return false; } });
    drivesAt = Date.now();
  }
  return driveList.map(diskStat).filter(Boolean);
}

function localIp() {
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (/vethernet|virtual|vmware|vbox|loopback|wsl/i.test(name)) continue;
    const v4 = (list || []).find((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254'));
    if (v4) return v4.address;
  }
  return '';
}

// Liga/desliga a leitura de GPU e rede conforme o que o widget Sistema mostra
function syncSysmon() {
  const ws = widgetSettings('system');
  if (!ws.enabled) return sysmon.stop();
  sysmon.start({ gpu: ws.options.showGpu !== false, net: ws.options.showNet !== false });
}

ipcMain.handle('widget:get-stats', () => ({
  cpu: cpuUsage(),
  memUsed: os.totalmem() - os.freemem(),
  memTotal: os.totalmem(),
  uptime: os.uptime(),
  disks: disks(widgetSettings('system').options.disks === 'all'),
  ...sysmon.current(),
  pc: { name: os.hostname(), ip: localIp() },
}));
ipcMain.handle('widget:get-weather', () => weather.get(state.weather.location));
// Ícones Phosphor para qualquer widget: { nome: svg }
ipcMain.handle('widget:get-icons', (_e, names, weight) =>
  Object.fromEntries((names || []).slice(0, 60).map((n) => [n, icons.svg(String(n), weight || 'light')])));
ipcMain.handle('widget:get-events', (_e, days) => calendar.getEvents(state.calendar.feeds, days));
ipcMain.handle('widget:get-events-range', (_e, from, to) => calendar.getRange(state.calendar.feeds, from, to));
ipcMain.handle('widget:get-tasks', () => tasks.get(state.tasks));
ipcMain.handle('widget:complete-task', (_e, listId, id) => tasks.complete(state.tasks, listId, id));
ipcMain.handle('widget:get-media', () => media.current());
ipcMain.on('widget:media-command', (_e, cmd) => media.command(cmd));
// ---- Recentes do Windows (a mesma lista de "Recentes" do Explorador) ----
// Fica em %APPDATA%\Microsoft\Windows\Recent como atalhos .lnk; o mais novo primeiro.
const RECENT_DIR = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Recent');
let recentCache = { at: 0, list: [] };
let lastRecents = []; // o que o widget está mostrando (para abrir pelo índice)

function readRecents() {
  if (Date.now() - recentCache.at < 20000) return recentCache.list;
  let links = [];
  try {
    links = fs.readdirSync(RECENT_DIR)
      .filter((f) => f.toLowerCase().endsWith('.lnk'))
      .map((f) => { const p = path.join(RECENT_DIR, f); try { return { p, t: fs.statSync(p).mtimeMs }; } catch { return null; } })
      .filter(Boolean)
      .sort((a, b) => b.t - a.t);
  } catch {}
  const out = [];
  const seen = new Set();
  for (const l of links.slice(0, 120)) {
    let target = '';
    try { target = shell.readShortcutLink(l.p).target; } catch { continue; } // itens virtuais (ex.: "Este Computador")
    if (!target || seen.has(target.toLowerCase())) continue;
    seen.add(target.toLowerCase());
    let st;
    try { st = fs.statSync(target); } catch { continue; } // apagado ou movido
    const isDir = st.isDirectory();
    const base = path.basename(target) || target;
    out.push({ target, kind: isDir ? 'folder' : 'file', name: isDir ? base : base.replace(/\.[^.]+$/, '') || base, at: l.t });
    if (out.length >= 40) break;
  }
  recentCache = { at: Date.now(), list: out };
  return out;
}

// Quando o Windows registra um item recente, atualiza o widget (com folga para não piscar)
let recentWatchTimer = null;
function watchRecents() {
  try {
    fs.watch(RECENT_DIR, () => {
      clearTimeout(recentWatchTimer);
      recentWatchTimer = setTimeout(() => { recentCache.at = 0; pushConfig('shortcuts'); }, 2000);
    });
  } catch (e) { log('não consegui acompanhar os recentes', e); }
}

function openPathItem(target, kind) {
  if (kind === 'folder') explorer.openFolder(target, { asTab: widgetSettings('shortcuts').options.folderTabs !== false });
  else shell.openPath(target);
}

ipcMain.handle('widget:get-shortcuts', async () => {
  const opts = widgetSettings('shortcuts').options;
  const items = await Promise.all(state.shortcuts.map(async (s) => ({ name: s.name, kind: s.kind, icon: await shortcutIcon(s, opts) })));
  let recents = [];
  if (opts.showRecents !== false) {
    const kind = opts.recentKind || 'all';
    const mine = new Set(state.shortcuts.map((s) => String(s.target).toLowerCase()));
    recents = readRecents()
      .filter((r) => kind === 'all' || (kind === 'folders' ? r.kind === 'folder' : r.kind === 'file'))
      .filter((r) => !mine.has(r.target.toLowerCase())) // não repete o que já está nos atalhos
      .slice(0, Number(opts.recentMax) || 8);
  }
  lastRecents = recents;
  const weight = opts.iconStyle || 'light';
  return {
    items,
    recents: recents.map((r) => ({ name: r.name, kind: r.kind, path: r.target, icon: { type: 'svg', svg: icons.svg(icons.auto(r), weight) } })),
  };
});
ipcMain.on('widget:open-shortcut', (_e, index) => {
  const s = state.shortcuts[index];
  if (!s) return;
  if (s.kind === 'url') { if (isWebUrl(s.target)) shell.openExternal(s.target); }
  else openPathItem(s.target, s.kind);
});
ipcMain.on('widget:open-recent', (_e, index) => {
  const r = lastRecents[index];
  if (r) openPathItem(r.target, r.kind);
});
ipcMain.on('widget:open-url', (_e, url) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); });
// ---- Redimensionar arrastando a borda (modo "Mover widgets") ----
// O widget só avisa início/movimento/fim; a posição do cursor vem do sistema,
// assim o zoom (escala) da página não distorce a conta.
ipcMain.on('widget:resize-start', (e, edges) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win || !win.widgetId || state.locked) return;
  win.resizing = { edges, bounds: win.getBounds(), cursor: screen.getCursorScreenPoint() };
});

function resizeTarget(win) {
  const id = win.widgetId;
  const { scale } = widgetSettings(id);
  const { edges, bounds, cursor } = win.resizing;
  const now = screen.getCursorScreenPoint();
  const area = screen.getDisplayMatching(bounds).workArea;
  const min = minSize(id);
  let width = bounds.width, height = bounds.height;
  if (edges.includes('r')) width = bounds.width + (now.x - cursor.x);
  if (edges.includes('b')) height = bounds.height + (now.y - cursor.y);
  width = Math.max(Math.round(min.w * scale), Math.min(width, area.x + area.width - bounds.x + snap.INSET));
  height = Math.max(Math.round(min.h * scale), Math.min(height, area.y + area.height - bounds.y + snap.INSET));
  const raw = { x: bounds.x, y: bounds.y, width, height };
  const inset = snap.insetFor(scale);
  return snap.computeResize(raw, scale, otherCards(id), edges, { width: Math.round(min.w * scale) - 2 * inset, height: Math.round(min.h * scale) - 2 * inset });
}

ipcMain.on('widget:resize-move', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win?.resizing) return;
  const r = resizeTarget(win);
  // Durante o arraste a janela segue o cursor; o contorno mostra o encaixe.
  const now = screen.getCursorScreenPoint();
  const { edges, bounds, cursor } = win.resizing;
  const min = minSize(win.widgetId), scale = win.appliedScale;
  win.setBounds({
    x: bounds.x, y: bounds.y,
    width: edges.includes('r') ? Math.max(Math.round(min.w * scale), bounds.width + now.x - cursor.x) : bounds.width,
    height: edges.includes('b') ? Math.max(Math.round(min.h * scale), bounds.height + now.y - cursor.y) : bounds.height,
  });
  if (state.snap.enabled) snap.showGhost(r);
});

ipcMain.on('widget:resize-end', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win?.resizing) return;
  const r = resizeTarget(win);
  win.setBounds(r.window);
  snap.showGhost(r, 1500);
  saveGeometry(win);
  setTimeout(() => { win.resizing = null; }, 100);
});

// Salva posição e tamanho exatos (em px de tela) da janela.
function saveGeometry(win) {
  const id = win.widgetId;
  const b = win.getBounds();
  const scale = win.appliedScale;
  positions()[id] = { x: b.x, y: b.y };
  patchWidget(id, { size: { w: Math.round(b.width / scale), h: Math.round(b.height / scale), px: { w: b.width, h: b.height, scale } } });
}

// ---- Setas do teclado no modo mover ----
// move: 1 célula da grade | resize: +/- 1 célula | fine: 1 px
ipcMain.on('widget:nudge', (e, dx, dy, mode) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win?.widgetId || state.locked) return;
  const id = win.widgetId;
  const g = mode === 'fine' ? 1 : snap.gridSize() || 1;
  const b = win.getBounds();
  const min = minSize(id), scale = win.appliedScale;
  if (mode === 'resize') {
    b.width = Math.max(Math.round(min.w * scale), b.width + dx * g);
    b.height = Math.max(Math.round(min.h * scale), b.height + dy * g);
  } else {
    b.x += dx * g;
    b.y += dy * g;
  }
  win.resizing = { nudge: true }; // evita o encaixe automático do evento "moved"
  win.setBounds(b);
  setTimeout(() => { win.resizing = null; }, 150);
  saveGeometry(win);
  snap.showGhost(snap.describe(win.getBounds(), scale, otherCards(id)), 1500);
});

// ---- Alinhar tudo à grade ----
ipcMain.handle('settings:align-all', () => {
  for (const [id, win] of windows) {
    if (win.isDestroyed()) continue;
    const scale = win.appliedScale, inset = snap.insetFor(scale), min = minSize(id);
    const nb = snap.alignToGrid(win.getBounds(), scale, { width: Math.round(min.w * scale) - 2 * inset, height: Math.round(min.h * scale) - 2 * inset });
    win.resizing = { align: true };
    win.setBounds(nb);
    setTimeout(() => { win.resizing = null; }, 150);
    saveGeometry(win);
  }
});
ipcMain.handle('widget:get-data', (_e, id, key) => state.data[id]?.[key]);
ipcMain.handle('widget:set-data', (_e, id, key, value) => {
  state.data[id] = { ...state.data[id], [key]: value };
  saveState();
});

ipcMain.on('open-settings', (_e, section) => openSettings(section));

ipcMain.on('widget:menu', (e, id) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  Menu.buildFromTemplate([
    { label: 'Configurações…', click: () => openSettings() },
    { label: `Opções do ${reg(id).name}…`, click: () => openSettings(`widgets:${id}`) },
    { label: `Personalizar visual do ${reg(id).name}…`, click: () => openSettings(`appearance:${id}`) },
    { type: 'separator' },
    { label: 'Mover widgets', type: 'checkbox', checked: !state.locked, click: (i) => setLocked(!i.checked) },
    { label: `Ocultar ${reg(id).name}`, click: () => { patchWidget(id, { enabled: false }); syncWindows(); sendToSettings('settings:changed'); } },
  ]).popup({ window: win });
});

// ================= bandeja =================
let tray = null;

function trayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  const inCell = (v) => (v >= 1 && v <= 6) || (v >= 9 && v <= 14);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      buf[i] = buf[i + 1] = buf[i + 2] = 0xf0;
      buf[i + 3] = inCell(x) && inCell(y) ? 255 : 0;
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function updateMenuItem() {
  const u = updater.status();
  if (u.state === 'ready') return { label: `Instalar atualização (versão ${u.version})`, click: () => updater.install() };
  if (u.state === 'downloading') return { label: `Baixando atualização… ${u.percent || 0}%`, enabled: false };
  if (u.state === 'checking') return { label: 'Procurando atualizações…', enabled: false };
  if (u.state === 'dev') return { label: `Versão ${app.getVersion()} (desenvolvimento)`, enabled: false };
  return { label: `Procurar atualizações (versão ${app.getVersion()})`, click: () => updater.check({ manual: true }) };
}

function buildTray() {
  if (!tray) {
    tray = new Tray(trayIcon());
    tray.setToolTip('Widgets');
    tray.on('click', () => openSettings());
  }
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Configurações…', click: () => openSettings() },
    { label: `Acessar a área de trabalho${state.peek.hotkey ? `	${hotkeyLabel()}` : ''}`, type: 'checkbox', checked: peeking, click: (i) => setPeek(i.checked) },
    { label: 'Mover widgets', type: 'checkbox', checked: !state.locked, click: (i) => setLocked(!i.checked) },
    ...(state.arrangements.length ? [{
      label: 'Organizações salvas',
      submenu: state.arrangements.map((a) => ({ label: a.name, click: () => applyArrangement(a.id) })),
    }] : []),
    { label: 'Recarregar widgets', click: reloadAll },
    { type: 'separator' },
    updateMenuItem(),
    { label: 'Sair', click: () => app.quit() },
  ]));
}

// ================= ciclo de vida =================
// ================= registro (log) =================
// Fica em %APPDATA%\Widgets\widgets.log — útil se algo não abrir ou travar.
const LOG_FILE = path.join(USER_DIR, 'widgets.log');
function log(...parts) {
  try {
    fs.mkdirSync(USER_DIR, { recursive: true });
    if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 512 * 1024) fs.renameSync(LOG_FILE, LOG_FILE + '.old');
    fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${parts.map((p) => (p instanceof Error ? p.stack : String(p))).join(' ')}
`);
  } catch {}
}
process.on('uncaughtException', (e) => log('ERRO', e));
process.on('unhandledRejection', (e) => log('ERRO (promise)', e));

// Liga/desliga o início com o Windows conforme a preferência, sempre apontando para o executável atual,
// e remove o registro antigo do modo de desenvolvimento.
function applyAutostart() {
  const want = state.autostart !== false;
  try {
    app.setLoginItemSettings({ openAtLogin: want, ...loginItemOptions() });
    if (app.isPackaged) {
      require('child_process').execFile('reg', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'electron.app.Electron', '/f'], () => {});
    }
    log('início com o Windows:', want ? 'ligado' : 'desligado', '->', process.execPath);
  } catch (e) { log('falha ao configurar início com o Windows', e); }
}

// No login, o Windows ainda está montando a área de trabalho: espera ela existir.
async function waitForDesktop() {
  for (let i = 0; i < 120; i++) {           // até ~60 s
    if (desktopPin.desktopHandle() && desktopPin.taskbarReady()) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  await new Promise((r) => setTimeout(r, 2500)); // folga para o papel de parede/ícones
}

app.whenReady().then(async () => {
  const autostarted = process.argv.includes('--autostart');
  log('iniciando', app.getVersion(), autostarted ? '(início com o Windows)' : '', app.isPackaged ? '' : '(desenvolvimento)');
  if (autostarted) await waitForDesktop();
  if (state.autostart === undefined) state.autostart = true; // padrão: abrir com o Windows
  applyAutostart();
  snap.init(() => state.snap);
  backdrop.init({ dir: path.join(USER_DIR, 'backdrop'), wallpaperPath: desktopPin.wallpaperPath });
  await checkWallpaper(true);
  siteicon.init(path.join(USER_DIR, 'site-icons'));
  syncSysmon();
  migratePositions();
  syncWindows();
  buildTray();
  registerHotkey();

  // Atualizações automáticas + aviso de "atualizado" na primeira abertura de uma versão nova
  const appIcon = path.join(ROOT, 'build', 'icon.png');
  updater.init({
    log,
    icon: fs.existsSync(appIcon) ? appIcon : null,
    autoInstall: () => state.updates.auto !== false,
    onChange: () => { buildTray(); sendToSettings('settings:changed'); },
  });
  if (state.lastVersion && state.lastVersion !== app.getVersion()) {
    try {
      new Notification({ title: 'Widgets atualizado', body: `Agora você está na versão ${app.getVersion()}.`, icon: fs.existsSync(appIcon) ? appIcon : undefined }).show();
    } catch {}
    log('atualizado de', state.lastVersion, 'para', app.getVersion());
  }
  state.lastVersion = app.getVersion();
  saveState();

  // Modo seguro: não deu para ler as configurações na abertura. Tenta de novo e, se conseguir, recarrega tudo.
  if (stateLoadFailed) {
    let tries = 0;
    const retry = setInterval(() => {
      tries++;
      const { saved, ok } = readStateFile();
      if (ok && saved) {
        clearInterval(retry);
        applySaved(saved);
        stateLoadFailed = false;
        log('configurações lidas na tentativa', tries, '— recarregando widgets');
        currentLayout = layoutKey();
        reloadAll();
        pushAll();
        buildTray();
      } else if (tries >= 12) {
        clearInterval(retry);
        log('ERRO: não consegui ler as configurações; nada foi gravado. Feche e abra o Widgets.');
      }
    }, 5000);
  }
  if (widgetSettings('shortcuts').enabled) explorer.warmUp();
  watchRecents();
  if (!state.locked) { takeEditSnapshot(); snap.showOverlays(); showEditBar(); }

  screen.on('display-added', displaysChanged);
  screen.on('display-removed', displaysChanged);
  screen.on('display-metrics-changed', displaysChanged);
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => setTimeout(sendBackdropAll, 1000));
  setInterval(checkWallpaper, 15000);

  // Se o Explorer reiniciar, a área de trabalho é recriada: prende de novo.
  let lastProgman = null;
  setInterval(() => {
    const progman = desktopPin.desktopHandle();
    if (lastProgman !== null && progman !== lastProgman) desktopPin.repinAll();
    lastProgman = progman;
  }, 3000);
});

// Rodar o app de novo abre as configurações. Ex.: electron . --settings=widgets
app.on('second-instance', (_e, argv) => {
  const section = argv.find((a) => a.startsWith('--settings='))?.split('=')[1];
  app.whenReady().then(() => openSettings(section));
});
app.on('window-all-closed', (e) => e.preventDefault());
app.on('before-quit', () => { media.stop(); sysmon.stop(); explorer.stop(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
