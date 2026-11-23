// Mantém os widgets "colados" na área de trabalho do Windows.
//
// Como funciona:
// 1. Cada widget passa a pertencer (owner) à janela Progman, que é a própria
//    área de trabalho. Assim ele nunca é minimizado pelo Win+D, Win+M etc.
// 2. Normalmente o widget fica no fundo da pilha (HWND_BOTTOM): nunca cobre
//    seus programas, como um ícone da área de trabalho.
// 3. Um vigia confere a janela em primeiro plano várias vezes por segundo.
//    Quando a área de trabalho vem para frente (Win+D, "Mostrar área de
//    trabalho", clicar no papel de parede), os widgets sobem junto. Quando
//    você volta para outro programa, eles descem de novo para o fundo.

const koffi = require('koffi');

const user32 = koffi.load('user32.dll');

const FindWindowW = user32.func('intptr_t __stdcall FindWindowW(str16 cls, str16 name)');
const SetWindowLongPtrW = user32.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int idx, intptr_t value)');
const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int idx)');
const SetWindowPos = user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint flags)');
const IsIconic = user32.func('bool __stdcall IsIconic(intptr_t hwnd)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)');
const ShowWindow = user32.func('bool __stdcall ShowWindow(intptr_t hwnd, int cmd)');
const GetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()');
const GetClassNameW = user32.func('int __stdcall GetClassNameW(intptr_t hwnd, _Out_ uint16_t *buf, int max)');

const GWLP_HWNDPARENT = -8;
const HWND_TOP = 0;
const HWND_BOTTOM = 1;
const HWND_TOPMOST = -1;
const HWND_NOTOPMOST = -2;
const SWP_NOSIZE = 0x0001;
const SWP_NOMOVE = 0x0002;
const SWP_NOACTIVATE = 0x0010;
const SWP_NOOWNERZORDER = 0x0200;
const SWP_FLAGS = SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOOWNERZORDER;
const SW_SHOWNOACTIVATE = 4;

const DESKTOP_CLASSES = new Set(['Progman', 'WorkerW']);

// Partes do próprio Windows (barra de tarefas, bandeja, Iniciar, Alt+Tab,
// popups de barras modificadas como Windhawk...). Focar nelas não significa
// "voltei para um programa", então os widgets não devem descer.
const SHELL_EXES = new Set([
  'explorer.exe', 'shellexperiencehost.exe', 'startmenuexperiencehost.exe', 'searchhost.exe',
  'searchapp.exe', 'textinputhost.exe', 'shellhost.exe', 'windhawk.exe',
]);
// Janelas do Explorer que SÃO programas de verdade (o explorador de arquivos).
const EXPLORER_APP_CLASSES = new Set(['CabinetWClass', 'ExploreWClass']);

const kernel32 = koffi.load('kernel32.dll');
const GetWindowThreadProcessId = user32.func('uint __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32_t *pid)');
const OpenProcess = kernel32.func('intptr_t __stdcall OpenProcess(uint access, bool inherit, uint pid)');
const QueryFullProcessImageNameW = kernel32.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint flags, _Out_ uint16_t *buf, _Inout_ uint32_t *size)');
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(intptr_t h)');

const exeCache = new Map();
function exeOf(hwnd) {
  const pidOut = [0];
  GetWindowThreadProcessId(hwnd, pidOut);
  const pid = pidOut[0];
  if (exeCache.has(pid)) return exeCache.get(pid);
  let name = '';
  const h = Number(OpenProcess(0x1000 /* PROCESS_QUERY_LIMITED_INFORMATION */, false, pid));
  if (h) {
    const buf = new Uint16Array(520);
    const size = [520];
    if (QueryFullProcessImageNameW(h, 0, buf, size)) name = String.fromCharCode(...buf.subarray(0, size[0])).split('\\').pop().toLowerCase();
    CloseHandle(h);
  }
  if (exeCache.size > 300) exeCache.clear();
  exeCache.set(pid, name);
  return name;
}

// 'desktop' | 'shell' | 'app'
function classify(hwnd) {
  const cls = className(hwnd);
  if (DESKTOP_CLASSES.has(cls)) return 'desktop';
  if (SHELL_EXES.has(exeOf(hwnd)) && !EXPLORER_APP_CLASSES.has(cls)) return 'shell';
  return 'app';
}

const windows = new Set();
let desktopInFront = false;
let watcher = null;

function hwndOf(win) {
  const buf = win.getNativeWindowHandle();
  return buf.length >= 8 ? Number(buf.readBigUInt64LE(0)) : buf.readUInt32LE(0);
}

// ---- Janelas de programas cobrindo os widgets ----
// Quando a área de trabalho vem para frente, só sobem os widgets que NÃO estão
// atrás de um programa aberto (ex.: programa no monitor 2 e clique na área de
// trabalho do monitor 1 => widgets do monitor 2 continuam atrás do programa).
const RECT = koffi.struct('RECT', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' });
const GetWindowRect = user32.func('bool __stdcall GetWindowRect(intptr_t hwnd, _Out_ RECT *rect)');
const dwmapi = koffi.load('dwmapi.dll');
const DwmGetInt = dwmapi.func('DwmGetWindowAttribute', 'long', ['intptr_t', 'uint', koffi.out(koffi.pointer('int32')), 'uint']);
const DwmGetRect = dwmapi.func('DwmGetWindowAttribute', 'long', ['intptr_t', 'uint', koffi.out(koffi.pointer(RECT)), 'uint']);
const DWMWA_EXTENDED_FRAME_BOUNDS = 9;
const DWMWA_CLOAKED = 14;
const GWL_EXSTYLE = -20;
const WS_EX_TOOLWINDOW = 0x80;
const WIDGET_MARGIN = 12; // folga transparente em volta do cartão (ver shared.css)

function isCloaked(h) {
  const v = [0];
  return DwmGetInt(h, DWMWA_CLOAKED, v, 4) === 0 && v[0] !== 0;
}

// Retângulo visível da janela (sem a borda invisível que janelas maximizadas avançam no monitor vizinho)
function visibleRect(h) {
  const r = {};
  if (DwmGetRect(h, DWMWA_EXTENDED_FRAME_BOUNDS, r, 16) !== 0) GetWindowRect(h, r);
  return r;
}

// Retângulos de todas as janelas de programas visíveis agora.
function appWindowRects(exclude) {
  const out = [];
  let h = Number(GetTopWindow(0));
  for (let i = 0; h && i < 4000; i++, h = Number(GetWindow(h, GW_HWNDNEXT))) {
    if (exclude.has(h) || !IsWindowVisible(h) || IsIconic(h)) continue;
    if (Number(GetWindowLongPtrW(h, GWL_EXSTYLE)) & WS_EX_TOOLWINDOW) continue;
    if (isCloaked(h)) continue;
    const r = visibleRect(h);
    if (r.right - r.left < 50 || r.bottom - r.top < 50) continue;
    if (classify(h) !== 'app') continue;
    out.push(r);
  }
  return out;
}

function isCovered(win, rects) {
  const r = {};
  GetWindowRect(hwndOf(win), r);
  // considera só o cartão visível do widget (sem a folga transparente)
  const m = win.__under ? 0 : Math.round(WIDGET_MARGIN * (win.webContents?.getZoomFactor?.() || 1));
  const a = { left: r.left + m, top: r.top + m, right: r.right - m, bottom: r.bottom - m };
  return rects.some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
}

// Sobe o widget só se nenhum programa estiver por cima dele; senão, deixa no fundo.
function raiseIfFree(win, rects) {
  if (isCovered(win, rects || appWindowRects(new Set(live().map(hwndOf))))) lower(win);
  else raise(win);
}

function className(hwnd) {
  const buf = new Uint16Array(256);
  const n = GetClassNameW(hwnd, buf, 256);
  return String.fromCharCode(...buf.subarray(0, n));
}

function live() {
  for (const win of windows) if (win.isDestroyed()) windows.delete(win);
  return [...windows];
}

// Janelas "under" (a grade de encaixe) ficam abaixo dos widgets.
// Ao subir: sobem primeiro (os widgets sobem depois, por cima).
// Ao descer: descem por último (vão para o fundo de tudo).
const ordered = (wins, forRaise) => [...wins].sort((a, b) => (forRaise ? 1 : -1) * ((b.__under ? 1 : 0) - (a.__under ? 1 : 0)));

// Garante dono = área de trabalho, e que não está minimizada/escondida.
function ensurePinned(win) {
  const hwnd = hwndOf(win);
  const progman = Number(FindWindowW('Progman', null));
  if (progman && Number(GetWindowLongPtrW(hwnd, GWLP_HWNDPARENT)) !== progman) {
    SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, progman);
  }
  if (IsIconic(hwnd) || !IsWindowVisible(hwnd)) ShowWindow(hwnd, SW_SHOWNOACTIVATE);
  return hwnd;
}

function raise(win) {
  const hwnd = ensurePinned(win);
  SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_FLAGS);
}

function lower(win) {
  const hwnd = ensurePinned(win);
  SetWindowPos(hwnd, HWND_NOTOPMOST, 0, 0, 0, 0, SWP_FLAGS);
  if (!win.isFocused()) SetWindowPos(hwnd, HWND_BOTTOM, 0, 0, 0, 0, SWP_FLAGS);
}

function tick() {
  const wins = live();
  if (!wins.length) return;

  const fg = Number(GetForegroundWindow());
  if (!fg) return; // transição entre janelas
  const ours = wins.some((w) => hwndOf(w) === fg);
  if (ours) return; // você está interagindo com um widget: não mexe

  const kind = classify(fg);
  if (kind === 'shell') {
    // Barra de tarefas, bandeja etc.: mantém o estado atual, só garante que nada sumiu.
    for (const w of wins) {
      const hwnd = hwndOf(w);
      if (IsIconic(hwnd) || !IsWindowVisible(hwnd)) (desktopInFront ? raiseIfFree : lower)(w);
    }
    return;
  }
  const isDesktop = kind === 'desktop';
  if (isDesktop !== desktopInFront) {
    desktopInFront = isDesktop;
    if (isDesktop) {
      // Uma leitura das janelas abertas vale para todos os widgets desta vez
      const rects = appWindowRects(new Set(wins.map(hwndOf)));
      ordered(wins, true).forEach((w) => raiseIfFree(w, rects));
    } else {
      ordered(wins, false).forEach(lower);
    }
  } else {
    // Mesmo sem mudança, confere se nada foi minimizado/escondido.
    for (const w of wins) {
      const hwnd = hwndOf(w);
      if (IsIconic(hwnd) || !IsWindowVisible(hwnd)) (isDesktop ? raiseIfFree : lower)(w);
    }
  }
}

function attach(win, { under = false } = {}) {
  win.__under = under;
  windows.add(win);
  if (desktopInFront) {
    const rects = appWindowRects(new Set(live().map(hwndOf)));
    raiseIfFree(win, rects);
    // Uma janela "under" recém-chegada não pode cobrir os widgets: reergue os widgets.
    if (under) live().filter((w) => !w.__under).forEach((w) => raiseIfFree(w, rects));
  } else {
    lower(win);
  }

  // Rede de segurança: se algo tentar minimizar ou esconder, volta na hora.
  win.on('minimize', () => setImmediate(() => { if (!win.isDestroyed()) { win.restore(); lower(win); } }));
  win.on('hide', () => setImmediate(() => { if (!win.isDestroyed()) { win.showInactive(); lower(win); } }));
  win.on('blur', () => setImmediate(() => { if (!win.isDestroyed()) (desktopInFront ? raiseIfFree : lower)(win); }));
  win.on('closed', () => windows.delete(win));

  if (!watcher) watcher = setInterval(tick, 150);
}

// Usado após o Explorer reiniciar: força tudo a ser reaplicado.
function repinAll() {
  desktopInFront = false;
  ordered(live(), false).forEach(lower);
}

const desktopHandle = () => Number(FindWindowW('Progman', null));
const taskbarReady = () => Number(FindWindowW('Shell_TrayWnd', null)) !== 0;

// ---- Explorador de arquivos: achar a janela mais recente, trazer para frente, Ctrl+T ----
const GetWindow = user32.func('intptr_t __stdcall GetWindow(intptr_t hwnd, uint cmd)');
const GetTopWindow = user32.func('intptr_t __stdcall GetTopWindow(intptr_t hwnd)');
const SetForegroundWindow = user32.func('bool __stdcall SetForegroundWindow(intptr_t hwnd)');
const keybd_event = user32.func('void __stdcall keybd_event(uint8_t vk, uint8_t scan, uint flags, uintptr_t extra)');
const GW_HWNDNEXT = 2;
const SW_RESTORE = 9;

// Percorre as janelas de cima para baixo (ordem Z): a primeira do Explorador é a usada mais recentemente.
function topExplorerWindow() {
  let h = Number(GetTopWindow(0));
  for (let i = 0; h && i < 2000; i++) {
    if (IsWindowVisible(h) && className(h) === 'CabinetWClass') return h;
    h = Number(GetWindow(h, GW_HWNDNEXT));
  }
  return 0;
}

function focusWindow(hwnd) {
  if (IsIconic(hwnd)) ShowWindow(hwnd, SW_RESTORE);
  return SetForegroundWindow(hwnd);
}

function pressCtrlT() {
  const KEYUP = 2;
  keybd_event(0x11, 0, 0, 0);      // Ctrl
  keybd_event(0x54, 0, 0, 0);      // T
  keybd_event(0x54, 0, KEYUP, 0);
  keybd_event(0x11, 0, KEYUP, 0);
}
const foregroundWindow = () => Number(GetForegroundWindow());

// Caminho do papel de parede atual (usado na pré-visualização das configurações).
const SystemParametersInfoW = user32.func('bool __stdcall SystemParametersInfoW(uint action, uint param, _Out_ uint16_t *buf, uint winIni)');
function wallpaperPath() {
  const buf = new Uint16Array(520);
  if (!SystemParametersInfoW(0x0073 /* SPI_GETDESKWALLPAPER */, 520, buf, 0)) return '';
  const end = buf.indexOf(0);
  return String.fromCharCode(...buf.subarray(0, end < 0 ? buf.length : end));
}

module.exports = { appWindowRects, attach, repinAll, desktopHandle, taskbarReady, wallpaperPath, classify, topExplorerWindow, focusWindow, pressCtrlT, foregroundWindow };
