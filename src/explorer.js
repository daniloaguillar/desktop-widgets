// Abrir pastas como nova aba no Explorador já aberto.
// Usa um processo PowerShell que fica pronto (explorer.ps1) para responder rápido.

const { spawn } = require('child_process');
const path = require('path');
const { unpacked } = require('./paths');
const { shell } = require('electron');
const desktopPin = require('./desktop-pin');

let proc = null;
let buffer = '';
let waiting = null; // { resolve, onGo }

function ensure() {
  if (proc) return proc;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', unpacked('explorer.ps1')], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
  });
  proc = child;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let i;
    while ((i = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, i).trim();
      buffer = buffer.slice(i + 1);
      if (!waiting) continue;
      if (line === 'go') waiting.onGo();
      else if (line === 'ok' || line === 'fail') { const w = waiting; waiting = null; w.resolve(line === 'ok'); }
    }
  });
  child.on('exit', () => { if (proc === child) proc = null; if (waiting) { waiting.resolve(false); waiting = null; } });
  return child;
}

// Abre a pasta numa aba nova. Sem Explorador aberto (ou se falhar), abre janela normal.
async function openFolder(folder, { asTab = true } = {}) {
  const hwnd = asTab ? desktopPin.topExplorerWindow() : 0;
  if (!hwnd || waiting) return shell.openPath(folder);

  const child = ensure();
  const ok = await new Promise((resolve) => {
    const timer = setTimeout(() => { if (waiting) { waiting = null; resolve(false); } }, 4000);
    waiting = {
      resolve: (v) => { clearTimeout(timer); resolve(v); },
      onGo: () => {
        desktopPin.focusWindow(hwnd);
        // Só aperta Ctrl+T se o Explorador realmente estiver na frente
        setTimeout(() => {
          if (desktopPin.foregroundWindow() === hwnd) desktopPin.pressCtrlT();
        }, 90);
      },
    };
    child.stdin.write(`${hwnd}|${folder}\n`, 'utf8');
  });
  if (!ok) shell.openPath(folder);
  return ok;
}

// Aquece o processo para o primeiro clique já ser rápido
function warmUp() { ensure(); }
function stop() { if (proc) { try { proc.stdin.end(); } catch {} proc = null; } }

module.exports = { openFolder, warmUp, stop };
