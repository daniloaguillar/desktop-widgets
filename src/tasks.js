// Tarefas do Google via Google Apps Script (gratuito, roda na conta do próprio usuário).
//
// O usuário cola o script abaixo em script.google.com, publica como "App da Web"
// e cola o link nas configurações. Cada pedido leva uma chave secreta gerada
// aqui; sem ela o script não responde nada.

const TTL = 3 * 60 * 1000;
let cache = { key: null, at: 0, data: null };

function scriptCode(key) {
  return `// Widgets: ponte para o Google Tasks. Não compartilhe este código (ele contém sua chave).
const CHAVE = '${key}';

function doGet(e) {
  if (!autorizado(e && e.parameter && e.parameter.key)) return json({ error: 'unauthorized' });
  const listas = Tasks.Tasklists.list({ maxResults: 100 }).items || [];
  const tarefas = [];
  listas.forEach(function (l) {
    let token;
    do {
      const r = Tasks.Tasks.list(l.id, { showCompleted: false, showHidden: false, maxResults: 100, pageToken: token });
      (r.items || []).forEach(function (t) {
        if (!t.title) return;
        tarefas.push({ id: t.id, listId: l.id, list: l.title, title: t.title, notes: t.notes || '', due: t.due || null, parent: t.parent || null, position: t.position || '' });
      });
      token = r.nextPageToken;
    } while (token);
  });
  return json({ tasks: tarefas });
}

function doPost(e) {
  const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  if (!autorizado(b.key)) return json({ error: 'unauthorized' });
  if (b.action === 'complete') {
    Tasks.Tasks.patch({ status: 'completed' }, b.listId, b.id);
    return json({ ok: true });
  }
  return json({ error: 'unknown-action' });
}

function autorizado(k) { return typeof k === 'string' && k === CHAVE; }
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
`;
}

// Manifesto do projeto: já ativa o serviço Tasks e deixa a implantação pré-configurada
// (executar como você, acesso "Qualquer pessoa"). Evita depender do botão "+ Serviços".
function manifest() {
  return JSON.stringify({
    timeZone: 'America/Sao_Paulo',
    dependencies: {
      enabledAdvancedServices: [{ userSymbol: 'Tasks', serviceId: 'tasks', version: 'v1' }],
    },
    exceptionLogging: 'STACKDRIVER',
    runtimeVersion: 'V8',
    webapp: { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' },
  }, null, 2);
}

const validUrl =(u) => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(String(u || '').trim());

async function call(cfg, init) {
  const url = new URL(cfg.url.trim());
  if (!init) url.searchParams.set('key', cfg.key);
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000), ...init });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    // O Apps Script devolve uma página HTML quando o script falha (ex.: serviço Tasks não adicionado).
    if (/Tasks is not defined|ReferenceError/i.test(text)) return { error: 'no-service' };
    if (/accounts\.google\.com|ServiceLogin/i.test(text)) return { error: 'not-public' };
    return { error: 'script' };
  }
}

async function get(cfg) {
  if (!cfg?.url) return { error: 'no-tasks' };
  const ck = cfg.url + cfg.key;
  if (cache.key === ck && Date.now() - cache.at < TTL) return cache.data;
  try {
    const j = await call(cfg);
    if (j.error) return { error: j.error };
    const data = { tasks: j.tasks || [] };
    cache = { key: ck, at: Date.now(), data };
    return data;
  } catch {
    if (cache.key === ck && cache.data) return { ...cache.data, stale: true };
    return { error: 'offline' };
  }
}

async function complete(cfg, listId, id) {
  if (!cfg?.url) return { error: 'no-tasks' };
  try {
    const j = await call(cfg, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ key: cfg.key, action: 'complete', listId, id }),
    });
    if (j.ok && cache.data) cache.data = { tasks: cache.data.tasks.filter((t) => t.id !== id) };
    return j;
  } catch {
    return { error: 'offline' };
  }
}

const MESSAGES = {
  'unauthorized': 'O link respondeu, mas a chave não confere. Copie o código de novo e publique uma nova versão.',
  'no-service': 'Falta ativar o serviço Tasks: cole o manifesto no arquivo appsscript.json (passo 3) e implante de novo.',
  'not-public': 'O app da Web não está aberto. Em "Quem pode acessar", escolha "Qualquer pessoa".',
  'script': 'O script deu erro. Confira se colou o código inteiro e adicionou o serviço Tasks.',
  'offline': 'Não consegui acessar o link. Confira a internet e o endereço.',
};

async function test(cfg) {
  if (!validUrl(cfg?.url)) return { ok: false, error: 'O link deve ser parecido com https://script.google.com/macros/s/…/exec' };
  cache = { key: null, at: 0, data: null };
  const r = await get(cfg);
  if (r.error) return { ok: false, error: MESSAGES[r.error] || 'Não funcionou.' };
  return { ok: true, count: r.tasks.length };
}

const clearCache = () => { cache = { key: null, at: 0, data: null }; };

module.exports = { scriptCode, manifest, get, complete, test, clearCache };
