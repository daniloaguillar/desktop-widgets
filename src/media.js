// Ponte entre o app e o media.ps1 (o que está tocando no Windows).
// O processo só roda enquanto o widget de música estiver ligado.

const { spawn } = require('child_process');
const path = require('path');
const { unpacked } = require('./paths');

let proc = null;
let state = { active: false };
let onChange = () => {};

function start(listener) {
  onChange = listener;
  if (proc) return;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', unpacked('media.ps1')], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  proc = child;

  let buffer = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let i;
    while ((i = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, i).trim();
      buffer = buffer.slice(i + 1);
      if (!line) continue;
      try {
        state = { ...JSON.parse(line), receivedAt: Date.now() };
        onChange(state);
      } catch {}
    }
  });

  // Se caiu sozinho (e não foi parado por nós), reinicia.
  child.on('exit', () => {
    if (proc !== child) return;
    proc = null;
    setTimeout(() => start(onChange), 3000);
  });
}

function stop() {
  if (!proc) return;
  const child = proc;
  proc = null;
  state = { active: false };
  try { child.stdin.end(); } catch {}
  setTimeout(() => { try { child.kill(); } catch {} }, 1500);
}

function command(cmd) {
  if (proc && ['toggle', 'next', 'prev'].includes(cmd)) proc.stdin.write(cmd + '\n');
}

module.exports = { start, stop, command, current: () => state };
