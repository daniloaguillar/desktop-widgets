// Ícones Phosphor (https://phosphoricons.com), licença MIT.
// Lê os SVGs do pacote @phosphor-icons/core e escolhe ícones automaticamente.

const fs = require('fs');
const path = require('path');

// O pacote não exporta package.json; a entrada principal fica em <pacote>/dist/
const ROOT = path.join(path.dirname(require.resolve('@phosphor-icons/core')), '..');
const ASSETS = path.join(ROOT, 'assets');
const WEIGHTS = ['thin', 'light', 'regular', 'bold', 'fill', 'duotone'];
const { icons: CATALOG } = require('@phosphor-icons/core');
const NAMES = new Set(CATALOG.map((i) => i.name));

const svgCache = new Map();
function svg(name, weight = 'light') {
  if (!NAMES.has(name)) name = 'app-window';
  if (!WEIGHTS.includes(weight)) weight = 'light';
  const key = `${name}:${weight}`;
  if (svgCache.has(key)) return svgCache.get(key);
  const file = weight === 'regular' ? `${name}.svg` : `${name}-${weight}.svg`;
  let out = '';
  try { out = fs.readFileSync(path.join(ASSETS, weight, file), 'utf8'); } catch {}
  svgCache.set(key, out);
  return out;
}

const exists = (name) => NAMES.has(name);

// Busca por nome e tags (para o seletor de ícones nas configurações)
function search(query, weight, limit = 140) {
  const q = String(query || '').trim().toLowerCase();
  let list = CATALOG;
  if (q) {
    const scored = [];
    for (const i of CATALOG) {
      let score = 0;
      if (i.name === q) score = 100;
      else if (i.name.startsWith(q)) score = 60;
      else if (i.name.includes(q)) score = 40;
      else if (i.tags.some((t) => t.toLowerCase().startsWith(q))) score = 20;
      else if (i.categories.some((c) => c.includes(q))) score = 5;
      if (score) scored.push([score, i]);
    }
    list = scored.sort((a, b) => b[0] - a[0] || a[1].name.localeCompare(b[1].name)).map(([, i]) => i);
  }
  return list.slice(0, limit).map((i) => ({ name: i.name, svg: svg(i.name, weight) }));
}

// ---- Escolha automática ----
// Programas conhecidos (pelo nome do executável ou do atalho)
const APPS = [
  [/spotify/, 'spotify-logo'], [/figma/, 'figma-logo'], [/chrome/, 'google-chrome-logo'],
  [/msedge|edge|firefox|opera|brave/, 'browser'],
  [/photoshop|\bps\b/, 'paint-brush-household'], [/illustrator|\bai\b/, 'pen-nib'], [/premiere/, 'film-strip'],
  [/after ?effects|afterfx/, 'magic-wand'], [/lightroom/, 'aperture'], [/indesign/, 'layout'], [/acrobat|acrord/, 'file-pdf'],
  [/code|vscode|cursor/, 'code'], [/terminal|powershell|cmd|wt\.exe/, 'terminal-window'],
  [/notepad|bloco de notas/, 'note-pencil'], [/calc/, 'calculator'], [/mspaint|paint/, 'paint-brush'],
  [/explorer/, 'folder-open'], [/word|winword/, 'microsoft-word-logo'], [/excel/, 'microsoft-excel-logo'],
  [/powerpnt|powerpoint/, 'microsoft-powerpoint-logo'], [/outlook/, 'microsoft-outlook-logo'], [/teams/, 'microsoft-teams-logo'],
  [/slack/, 'slack-logo'], [/discord/, 'discord-logo'], [/whatsapp/, 'whatsapp-logo'], [/telegram/, 'telegram-logo'],
  [/notion/, 'notion-logo'], [/obsidian/, 'notebook'], [/steam/, 'steam-logo'], [/epic/, 'game-controller'],
  [/zoom/, 'video-camera'], [/obs/, 'record'], [/vlc|media ?player|wmplayer/, 'play-circle'], [/canva/, 'palette'],
  [/blender/, 'cube'], [/davinci|resolve/, 'film-slate'], [/github/, 'github-logo'], [/docker/, 'cube-transparent'],
  [/1password|bitwarden|keepass/, 'password'], [/settings|configura/, 'gear-six'], [/claude/, 'sparkle'],
];

const EXT = {
  pdf: 'file-pdf', doc: 'file-doc', docx: 'file-doc', xls: 'file-xls', xlsx: 'file-xls', csv: 'file-csv',
  ppt: 'file-ppt', pptx: 'file-ppt', txt: 'file-text', md: 'file-md', zip: 'file-zip', rar: 'file-zip', '7z': 'file-zip',
  png: 'file-image', jpg: 'file-image', jpeg: 'file-image', webp: 'file-image', gif: 'file-image', svg: 'file-svg',
  psd: 'file-image', ai: 'pen-nib', mp4: 'file-video', mov: 'file-video', mkv: 'file-video', mp3: 'file-audio', wav: 'file-audio',
  js: 'file-js', ts: 'file-ts', html: 'file-html', css: 'file-css', py: 'file-py', sql: 'file-sql', fig: 'figma-logo',
};

// Pastas especiais do usuário
const FOLDERS = [
  [/download/, 'download-simple'], [/document|documento/, 'folder-simple'], [/desktop|área de trabalho/, 'desktop'],
  [/pictures|imagens|fotos/, 'images'], [/music|músicas/, 'music-notes'], [/videos|vídeos/, 'film-strip'],
  [/onedrive|drive|dropbox/, 'cloud'],
];

function auto(sc) {
  const hay = `${sc.name || ''} ${path.basename(sc.target || '')}`.toLowerCase();
  if (sc.kind === 'url') {
    // Sites conhecidos: logo da marca no Phosphor (pelo endereço ou pelo nome)
    let host = '';
    try { host = new URL(sc.target).hostname.replace(/^www\./, ''); } catch {}
    const SITES = [
      [/figma/, 'figma-logo'], [/github/, 'github-logo'], [/gitlab/, 'gitlab-logo'], [/notion/, 'notion-logo'],
      [/whatsapp/, 'whatsapp-logo'], [/youtube/, 'youtube-logo'], [/instagram/, 'instagram-logo'], [/linkedin/, 'linkedin-logo'],
      [/facebook/, 'facebook-logo'], [/(^|\.)x\.com|twitter/, 'x-logo'], [/tiktok/, 'tiktok-logo'], [/pinterest/, 'pinterest-logo'],
      [/behance/, 'behance-logo'], [/dribbble/, 'dribbble-logo'], [/spotify/, 'spotify-logo'], [/slack/, 'slack-logo'],
      [/discord/, 'discord-logo'], [/trello/, 'trello-logo'], [/google\.com\/drive|drive\.google/, 'google-drive-logo'],
      [/mail\.google|gmail/, 'envelope-simple'], [/calendar\.google/, 'calendar-blank'], [/docs\.google/, 'file-doc'],
      [/google/, 'google-logo'], [/chatgpt|openai/, 'open-ai-logo'], [/claude|anthropic/, 'sparkle'], [/twitch/, 'twitch-logo'],
      [/medium/, 'medium-logo'], [/reddit/, 'reddit-logo'], [/amazon/, 'amazon-logo'], [/apple/, 'apple-logo'],
      [/webflow/, 'webflow-logo'], [/framer/, 'framer-logo'], [/shopify/, 'storefront'], [/canva/, 'palette'],
      [/clickup|asana|monday|todoist/, 'check-square'], [/meet\.google|zoom/, 'video-camera'],
    ];
    const hostHay = `${host} ${sc.target || ''} ${sc.name || ''}`.toLowerCase();
    for (const [re, icon] of SITES) if (re.test(hostHay) && exists(icon)) return icon;
    return 'globe-simple';
  }
  if (sc.kind === 'folder') {
    for (const [re, icon] of FOLDERS) if (re.test(hay)) return icon;
    return 'folder-simple';
  }
  for (const [re, icon] of APPS) if (re.test(hay) && exists(icon)) return icon;
  const ext = path.extname(sc.target || '').slice(1).toLowerCase();
  if (EXT[ext] && exists(EXT[ext])) return EXT[ext];
  if (['exe', 'lnk', 'appref-ms', 'url'].includes(ext)) return 'app-window';
  return 'file';
}

module.exports = { svg, search, auto, exists, WEIGHTS };
