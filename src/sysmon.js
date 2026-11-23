// Ponte para o sysmon.ps1 (GPU e rede). Só roda o que o widget Sistema estiver mostrando.

const { spawn } = require('child_process');
const path = require('path');
const { unpacked } = require('./paths');

let proc = null;
let flags = '';
let last = null;   // leitura anterior (para calcular velocidade da rede)
let state = {};

function start({ gpu, net }) {
  const want = `${gpu ? 'g' : ''}${net ? 'n' : ''}`;
  if (want === flags && proc) return;
  stop();
  flags = want;
  if (!want) return;
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', unpacked('sysmon.ps1')];
  if (gpu) args.push('-Gpu');
  if (net) args.push('-Net');
  const child = spawn('powershell.exe', args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  proc = child;
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buf += chunk;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try { update(JSON.parse(line)); } catch {}
    }
  });
  child.on('exit', () => {
    if (proc !== child) return;
    proc = null;
    const f = flags; flags = '';
    setTimeout(() => start({ gpu: f.includes('g'), net: f.includes('n') }), 5000); // caiu sozinho: tenta de novo
  });
}

function update(s) {
  const next = { ...state };
  if (s.gpu !== undefined) Object.assign(next, { gpu: s.gpu, gpuMem: s.gpuMem, gpuTotal: s.gpuTotal, gpuName: s.gpuName });
  if (s.rx !== undefined && last && last.rx !== undefined) {
    const dt = (s.at - last.at) / 1000;
    if (dt > 0) {
      next.down = Math.max(0, (s.rx - last.rx) / dt); // bytes/s
      next.up = Math.max(0, (s.tx - last.tx) / dt);
    }
  }
  last = s;
  state = next;
}

function stop() {
  if (!proc) return;
  const child = proc;
  proc = null;
  flags = '';
  last = null;
  try { child.stdin.end(); } catch {}
  setTimeout(() => { try { child.kill(); } catch {} }, 1500);
}

module.exports = { start, stop, current: () => state };
