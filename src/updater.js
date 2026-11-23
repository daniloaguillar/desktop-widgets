// Atualizações automáticas pelas Releases do GitHub.
//
// - Procura versão nova 30 s depois de abrir e depois a cada 4 horas.
// - Achou: baixa sozinho e avisa por notificação.
// - Baixou: avisa e instala sozinho (o app fecha e reabre já atualizado),
//   ou espera você clicar, se "Instalar sozinho" estiver desligado.
//
// O repositório é privado: para ler as releases, pega uma autorização da
// conta do GitHub já conectada neste computador (`gh auth token`).
// Nada de senha fica guardado dentro do app. Se o repositório virar público,
// funciona sem isso.

const { app, Notification } = require('electron');
const { execFile } = require('child_process');

const OWNER = 'daniloaguillar';
const REPO = 'desktop-widgets';
const EVERY = 4 * 60 * 60 * 1000;

let autoUpdater = null;
let opts = { log: () => {}, onChange: () => {}, autoInstall: () => true, icon: null };
let status = { state: 'idle', version: null, percent: 0, error: null, checkedAt: null };
let downloadedVersion = null;

function set(patch) {
  status = { ...status, ...patch };
  opts.onChange(status);
}

function notify(title, body, onClick) {
  try {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title, body, icon: opts.icon || undefined, silent: false });
    if (onClick) n.on('click', onClick);
    n.show();
  } catch (e) { opts.log('notificação falhou', e); }
}

function ghToken() {
  return new Promise((resolve) => {
    execFile('gh', ['auth', 'token', '--user', OWNER], { windowsHide: true, timeout: 10000 }, (err, out) => resolve(err ? '' : String(out).trim()));
  });
}

async function configure() {
  const token = process.env.GH_TOKEN || (await ghToken());
  autoUpdater.setFeedURL({ provider: 'github', owner: OWNER, repo: REPO, private: !!token, token: token || undefined });
  return !!token;
}

function install() {
  opts.log('instalando atualização', downloadedVersion);
  set({ state: 'installing' });
  // silencioso + reabre o app depois de instalar
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
}

async function check({ manual = false } = {}) {
  if (!autoUpdater) return status;
  if (status.state === 'downloading' || status.state === 'installing') return status;
  if (downloadedVersion) { if (manual) install(); return status; }
  try {
    set({ state: 'checking', error: null });
    const hasToken = await configure();
    const r = await autoUpdater.checkForUpdates();
    set({ checkedAt: Date.now() });
    if (!r || !r.isUpdateAvailable) set({ state: 'uptodate' });
    if (!hasToken) opts.log('atualizações: sem autorização do GitHub (gh) — só funciona se o repositório for público');
  } catch (e) {
    opts.log('erro ao procurar atualização', e);
    set({ state: 'error', error: String(e.message || e).split('\n')[0], checkedAt: Date.now() });
  }
  return status;
}

function init(options) {
  opts = { ...opts, ...options };
  if (!app.isPackaged) { set({ state: 'dev' }); return; } // em desenvolvimento não atualiza
  ({ autoUpdater } = require('electron-updater'));
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = { info: (m) => opts.log('[update]', m), warn: (m) => opts.log('[update]', m), error: (m) => opts.log('[update] ERRO', m), debug: () => {} };

  autoUpdater.on('update-available', (info) => {
    set({ state: 'downloading', version: info.version, percent: 0 });
    notify('Atualização do Widgets', `Versão ${info.version} encontrada. Baixando…`);
  });
  autoUpdater.on('download-progress', (p) => set({ percent: Math.round(p.percent || 0) }));
  autoUpdater.on('update-not-available', () => set({ state: 'uptodate' }));
  autoUpdater.on('error', (e) => set({ state: 'error', error: String(e?.message || e).split('\n')[0] }));
  autoUpdater.on('update-downloaded', (info) => {
    downloadedVersion = info.version;
    set({ state: 'ready', version: info.version, percent: 100 });
    if (opts.autoInstall()) {
      notify('Atualizando o Widgets', `Instalando a versão ${info.version}. O app fecha e abre de novo sozinho em instantes.`);
      setTimeout(install, 6000);
    } else {
      notify('Atualização pronta', `A versão ${info.version} do Widgets está pronta. Clique para instalar.`, install);
    }
  });

  setTimeout(() => check(), 30 * 1000);
  setInterval(() => check(), EVERY);
}

module.exports = { init, check, install, status: () => status };
