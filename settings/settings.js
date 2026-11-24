const api = window.settings;
const main = document.getElementById('main');

let S = null;            // retrato das configurações vindo do processo principal
let section = 'appearance';
let target = 'global';   // 'global' ou id de um widget

// ---------- utilitário para montar elementos ----------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// ---------- controles genéricos ----------
function segmented(choices, value, onChange) {
  const wrap = h('div', { class: 'seg', role: 'radiogroup' });
  for (const [val, label] of choices) {
    const b = h('button', { type: 'button', text: label, class: String(val) === String(value) ? 'active' : '', role: 'radio', 'aria-checked': String(String(val) === String(value)) });
    b.addEventListener('click', () => {
      wrap.querySelectorAll('button').forEach((x) => { x.classList.remove('active'); x.setAttribute('aria-checked', 'false'); });
      b.classList.add('active');
      b.setAttribute('aria-checked', 'true');
      onChange(val);
    });
    wrap.append(b);
  }
  return wrap;
}

function range({ min, max, step = 1, unit = '' }, value, onInput, onCommit) {
  const out = h('output', { text: value + unit });
  const input = h('input', { type: 'range', min, max, step, value });
  input.addEventListener('input', () => { out.textContent = input.value + unit; onInput?.(Number(input.value)); });
  input.addEventListener('change', () => onCommit?.(Number(input.value)));
  return h('div', { class: 'range' }, input, out);
}

function colorInput(value, onChange) {
  const pick = h('input', { type: 'color', value });
  const text = h('input', { type: 'text', value, spellcheck: false, 'aria-label': 'Código da cor' });
  pick.addEventListener('input', () => { text.value = pick.value; onChange(pick.value); });
  text.addEventListener('change', () => {
    let v = text.value.trim();
    if (!v.startsWith('#')) v = '#' + v;
    if (/^#[0-9a-f]{6}$/i.test(v)) { pick.value = v; text.value = v; onChange(v); }
    else text.value = pick.value;
  });
  return h('div', { class: 'color' }, pick, text);
}

function toggle(checked, onChange, label) {
  const input = h('input', { type: 'checkbox', checked, 'aria-label': label || '' });
  input.addEventListener('change', () => onChange(input.checked));
  return h('label', { class: 'toggle' }, input, h('span'));
}

function field(label, control, opts = {}) {
  return h('div', { class: 'field', ...opts }, h('label', { text: label }), control);
}

// ================= APARÊNCIA =================
const FONTS = [
  ['Segoe UI Variable Text', 'Segoe UI Variable'],
  ['Segoe UI', 'Segoe UI'],
  ['Bahnschrift', 'Bahnschrift'],
  ['Calibri', 'Calibri'],
  ['Corbel', 'Corbel'],
  ['Candara', 'Candara'],
  ['Georgia', 'Georgia'],
  ['Sitka Text', 'Sitka'],
  ['Cascadia Mono', 'Cascadia Mono'],
  ['Consolas', 'Consolas'],
];

const GROUPS = [
  {
    title: 'Fundo',
    fields: [
      { key: 'bgType', label: 'Tipo', type: 'seg', choices: [['solid', 'Cor'], ['gradient', 'Degradê'], ['image', 'Imagem'], ['none', 'Nenhum']] },
      { key: 'bgColor', label: 'Cor', type: 'color', show: (t) => t.bgType === 'solid' || t.bgType === 'gradient' },
      { key: 'bgColor2', label: 'Segunda cor', type: 'color', show: (t) => t.bgType === 'gradient' },
      { key: 'gradientAngle', label: 'Direção', type: 'range', min: 0, max: 360, step: 5, unit: '°', show: (t) => t.bgType === 'gradient' },
      { key: 'bgImage', label: 'Imagem', type: 'image', show: (t) => t.bgType === 'image' },
      { key: 'imageDim', label: 'Escurecer imagem', type: 'range', min: 0, max: 90, unit: '%', show: (t) => t.bgType === 'image' },
      { key: 'imageBlur', label: 'Desfocar imagem', type: 'range', min: 0, max: 24, unit: 'px', show: (t) => t.bgType === 'image' },
      { key: 'bgOpacity', label: 'Opacidade do fundo', type: 'range', min: 0, max: 100, unit: '%', show: (t) => t.bgType !== 'none' },
      { key: 'backdropBlur', label: 'Desfocar o que está atrás', type: 'range', min: 0, max: 40, unit: 'px' },
    ],
  },
  {
    title: 'Cores',
    fields: [
      { key: 'textColor', label: 'Texto', type: 'color' },
      { key: 'accentColor', label: 'Destaque', type: 'color' },
      { key: 'accentColor2', label: 'Destaque secundário', type: 'color' },
      { key: 'textShadow', label: 'Sombra no texto', type: 'toggle' },
    ],
  },
  {
    title: 'Forma',
    fields: [
      { key: 'radius', label: 'Cantos arredondados', type: 'range', min: 0, max: 36, unit: 'px' },
      { key: 'padding', label: 'Espaçamento interno', type: 'range', min: 10, max: 36, unit: 'px' },
      { key: 'borderWidth', label: 'Borda', type: 'range', min: 0, max: 3, unit: 'px' },
      { key: 'borderColor', label: 'Cor da borda', type: 'color', show: (t) => t.borderWidth > 0 },
      { key: 'borderOpacity', label: 'Opacidade da borda', type: 'range', min: 0, max: 100, unit: '%', show: (t) => t.borderWidth > 0 },
      { key: 'shadow', label: 'Sombra', type: 'seg', choices: [['none', 'Nenhuma'], ['soft', 'Suave'], ['strong', 'Forte']] },
    ],
  },
  {
    title: 'Tipografia',
    fields: [
      { key: 'fontFamily', label: 'Fonte', type: 'select', choices: FONTS },
      { key: 'displayWeight', label: 'Peso dos números', type: 'seg', choices: [[200, 'Fino'], [300, 'Leve'], [400, 'Normal'], [600, 'Forte']] },
      { key: 'labelCase', label: 'Títulos', type: 'seg', choices: [['uppercase', 'MAIÚSCULAS'], ['none', 'Normal']] },
    ],
  },
];

const widgetById = (id) => S.widgets.find((w) => w.id === id);

function themeFor(t) {
  if (t === 'global') return { ...S.defaultTheme, ...S.theme };
  const w = widgetById(t);
  return { ...S.defaultTheme, ...S.theme, ...(w.theme || {}) };
}

function saveTheme(theme) {
  if (target === 'global') S.theme = theme;
  else widgetById(target).theme = theme;
  api.setTheme(target, theme);
}

let refreshPreview = () => {};
let refreshVisibility = () => {};

function setKey(key, value) {
  const theme = { ...themeFor(target), [key]: value };
  saveTheme(theme);
  refreshPreview();
  refreshVisibility();
}

function controlFor(f, t) {
  const v = t[f.key];
  switch (f.type) {
    case 'seg': return segmented(f.choices, v, (val) => setKey(f.key, typeof f.choices[0][0] === 'number' ? Number(val) : val));
    case 'color': return colorInput(v, (val) => setKey(f.key, val));
    case 'range': return range(f, v, (val) => setKey(f.key, val));
    case 'toggle': return toggle(v, (val) => setKey(f.key, val), f.label);
    case 'select': {
      const sel = h('select', { 'aria-label': f.label }, f.choices.map(([val, label]) => h('option', { value: val, text: label, selected: val === v, style: { fontFamily: `"${val}"` } })));
      sel.addEventListener('change', () => setKey(f.key, sel.value));
      return sel;
    }
    case 'image': {
      const thumb = h('span', { class: 'image-thumb', style: { backgroundImage: v ? `url("${v}")` : '' } });
      const btn = h('button', { type: 'button', class: 'btn', text: v ? 'Trocar imagem…' : 'Escolher imagem…' });
      btn.addEventListener('click', async () => {
        const url = await api.pickImage();
        if (!url) return;
        thumb.style.backgroundImage = `url("${url}")`;
        btn.textContent = 'Trocar imagem…';
        setKey('bgImage', url);
      });
      return h('div', { class: 'image-pick' }, thumb, btn);
    }
  }
}

function presetSwatch(theme, wallpaper) {
  const mini = h('div', { class: 'mini' }, h('b', { text: '09:41' }), h('i'));
  WidgetTheme.applyVars(mini, WidgetTheme.themeToVars(theme));
  mini.style.setProperty('--radius', Math.min(theme.radius, 10) + 'px');
  const sw = h('div', { class: 'preset-swatch' }, mini);
  if (wallpaper) sw.style.background = `url("${wallpaper}") center / cover`;
  return sw;
}

function renderAppearance() {
  const t = themeFor(target);

  // Seletor: editar o visual geral ou de um widget específico
  const targets = h('div', { class: 'targets', role: 'tablist' },
    h('button', { class: 'pill' + (target === 'global' ? ' active' : ''), text: 'Todos os widgets', onclick: () => { target = 'global'; render(); } }),
    S.widgets.filter((w) => w.enabled).map((w) =>
      h('button', { class: 'pill' + (target === w.id ? ' active' : ''), onclick: () => { target = w.id; render(); }, title: w.theme ? 'Tem visual próprio' : '' },
        w.name, w.theme ? h('span', { class: 'dot', 'aria-label': 'visual próprio' }) : null)),
  );

  let note;
  if (target === 'global') {
    note = h('div', { class: 'target-note' }, 'Vale para todos os widgets, exceto os que têm visual próprio (marcados com um ponto).');
  } else {
    const w = widgetById(target);
    note = w.theme
      ? h('div', { class: 'target-note' }, `${w.name} tem visual próprio.`,
          h('button', { class: 'btn link', text: 'Voltar ao visual geral', onclick: () => { w.theme = null; api.setTheme(target, null); render(); } }))
      : h('div', { class: 'target-note' }, `${w.name} usa o visual geral. Qualquer ajuste aqui cria um visual só para ele.`);
  }

  // Temas prontos
  const presets = h('div', { class: 'presets' }, S.presets.map((p) =>
    h('button', { class: 'preset', type: 'button', onclick: () => {
      const keep = t.bgType === 'image' && p.theme.bgType === 'image' ? { bgImage: t.bgImage } : {};
      saveTheme({ ...p.theme, ...keep });
      render();
    } }, presetSwatch(p.theme, S.wallpaper), p.name)));

  // Meus temas: salvar o visual atual com um nome, aplicar e apagar
  const myThemes = h('div', { class: 'presets' }, (S.customThemes || []).map((ct) => {
    const del = h('button', { class: 'preset-del', type: 'button', title: `Apagar "${ct.name}"`, 'aria-label': `Apagar tema ${ct.name}`, text: '×' });
    del.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (del.dataset.confirm) {
        S.customThemes = await api.deleteCustomTheme(ct.id);
        render();
      } else {
        del.dataset.confirm = '1';
        del.textContent = 'Apagar?';
        del.classList.add('confirm');
        setTimeout(() => { delete del.dataset.confirm; del.textContent = '×'; del.classList.remove('confirm'); }, 3000);
      }
    });
    return h('div', { class: 'preset-wrap' },
      h('button', { class: 'preset', type: 'button', onclick: () => { saveTheme({ ...ct.theme }); render(); } }, presetSwatch(ct.theme, S.wallpaper), ct.name),
      del);
  }));
  const nameInput = h('input', { type: 'text', placeholder: 'Nome do tema (ex.: Escritório noite)', 'aria-label': 'Nome do tema', maxlength: '40' });
  const saveMsg = h('span', { class: 'status' });
  const doSave = async () => {
    const name = nameInput.value.trim();
    if (!name) { saveMsg.className = 'status err'; saveMsg.textContent = 'Dê um nome ao tema.'; nameInput.focus(); return; }
    const existed = (S.customThemes || []).some((x) => x.name.toLowerCase() === name.toLowerCase());
    S.customThemes = await api.saveCustomTheme(name, themeFor(target));
    render();
    // mensagem depois de redesenhar
    const msg = main.querySelector('.my-themes .status');
    if (msg) { msg.className = 'status ok'; msg.textContent = existed ? `"${name}" atualizado.` : `"${name}" salvo.`; }
  };
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSave(); });
  const myThemesCard = h('div', { class: 'card my-themes' },
    h('h2', { text: 'Meus temas' }),
    (S.customThemes || []).length ? myThemes : h('p', { class: 'hint', style: { marginBottom: '10px' }, text: 'Você ainda não salvou nenhum tema. Ajuste o visual do jeito que gosta e salve aqui para voltar a ele quando quiser.' }),
    h('div', { class: 'save-theme' }, nameInput, h('button', { class: 'btn primary', type: 'button', text: 'Salvar visual atual', onclick: doSave })),
    saveMsg,
    h('p', { class: 'hint', style: { marginTop: '6px' }, text: target === 'global'
      ? 'Salva o visual geral (de todos os widgets). Usar o mesmo nome atualiza o tema.'
      : `Salva o visual próprio do ${widgetById(target).name}. Usar o mesmo nome atualiza o tema.` }));

  // Grupos de campos
  const rows = [];
  const groups = GROUPS.map((g) => h('div', { class: 'card' },
    h('h2', { text: g.title }),
    g.fields.map((f) => {
      const row = field(f.label, controlFor(f, t));
      rows.push([row, f]);
      return row;
    })));

  refreshVisibility = () => {
    const cur = themeFor(target);
    for (const [row, f] of rows) row.classList.toggle('hidden', !!f.show && !f.show(cur));
  };
  refreshVisibility();

  // Pré-visualização
  const preview = h('div', { class: 'preview' },
    h('div', { class: 'pv' },
      h('div', { class: 'pv-time', text: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) }),
      h('div', { class: 'pv-date', text: capitalize(new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())) })),
    h('div', { class: 'pv' },
      h('div', { class: 'pv-row' }, h('span', { class: 'pv-label', text: 'CPU' }), h('span', { text: '23%' })),
      h('div', { class: 'pv-bar' }, h('i', { style: { width: '23%', background: 'var(--accent)' } })),
      h('div', { class: 'pv-row' }, h('span', { class: 'pv-label', text: 'Memória' }), h('span', { text: '17,2 GB' })),
      h('div', { class: 'pv-bar' }, h('i', { style: { width: '55%', background: 'var(--accent-2)' } }))),
  );
  if (S.wallpaper) preview.style.backgroundImage = `url("${S.wallpaper}")`;
  refreshPreview = () => WidgetTheme.applyVars(preview, WidgetTheme.themeToVars(themeFor(target)));
  refreshPreview();

  main.replaceChildren(
    h('div', { class: 'section-head' },
      h('h1', { text: 'Aparência' }),
      h('p', { class: 'lead', text: 'Escolha um tema pronto e ajuste o que quiser. Os widgets na área de trabalho mudam na hora.' })),
    targets,
    note,
    h('div', { class: 'appearance' },
      h('div', {},
        myThemesCard,
        h('div', { class: 'card' }, h('h2', { text: 'Temas prontos' }), presets),
        groups),
      h('div', { class: 'preview-wrap' }, preview, h('p', { class: 'preview-cap', text: 'Pré-visualização sobre o seu papel de parede' }))),
  );
}

const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ================= WIDGETS =================
function renderTasksSub() {
  const status = h('div', { class: 'status' });
  const url = h('input', { type: 'url', value: S.tasksUrl || '', placeholder: 'https://script.google.com/macros/s/…/exec', 'aria-label': 'Link do app da Web', spellcheck: false });
  const test = async () => {
    const v = url.value.trim();
    S.tasksUrl = v;
    await api.setTasksUrl(v);
    if (!v) { status.textContent = ''; return; }
    status.className = 'status';
    status.textContent = 'Verificando…';
    const r = await api.testTasks(v);
    status.className = r.ok ? 'status ok' : 'status err';
    status.textContent = r.ok ? `Conectado. ${r.count} tarefa${r.count === 1 ? '' : 's'} pendente${r.count === 1 ? '' : 's'}.` : r.error;
  };
  url.addEventListener('change', test);
  if (S.tasksUrl) setTimeout(test, 0);

  const copyButton = (label, getText) => {
    const b = h('button', { class: 'btn', type: 'button', text: label, onclick: async () => {
      await navigator.clipboard.writeText(await getText());
      b.textContent = 'Copiado ✓';
      setTimeout(() => { b.textContent = label; }, 2500);
    } });
    return b;
  };

  const steps = h('ol', { class: 'steps' },
    h('li', {}, 'Abra ', h('b', { text: 'script.google.com' }), ' logado na sua conta pessoal e clique em ', h('b', { text: 'Novo projeto' }), '.'),
    h('li', {}, 'No arquivo ', h('b', { text: 'Código.gs' }), ', apague tudo e cole o código: ', copyButton('Copiar código', api.tasksCode)),
    h('li', {}, 'Ative o serviço de tarefas: clique na engrenagem ', h('b', { text: 'Configurações do projeto' }), ' (barra da esquerda), marque ', h('b', { text: 'Mostrar arquivo de manifesto "appsscript.json" no editor' }),
      ', volte ao ', h('b', { text: 'Editor' }), ', abra ', h('b', { text: 'appsscript.json' }), ', apague tudo e cole: ', copyButton('Copiar manifesto', api.tasksManifest), ' Salve (Ctrl+S).'),
    h('li', {}, 'Clique em ', h('b', { text: 'Implantar → Nova implantação' }), '. Na engrenagem, escolha ', h('b', { text: 'App da Web' }), '. Confira: "Executar como" = ', h('b', { text: 'Eu' }), ' e "Quem pode acessar" = ', h('b', { text: 'Qualquer pessoa' }), '. Clique em ', h('b', { text: 'Implantar' }), '.'),
    h('li', {}, 'Autorize o acesso. Vai aparecer "O Google não verificou este app": é normal, o app é o seu próprio script. Clique em ', h('b', { text: 'Avançado → Acessar (não seguro)' }), ' e em ', h('b', { text: 'Permitir' }), '.'),
    h('li', {}, 'Copie a ', h('b', { text: 'URL do app da Web' }), ' e cole aqui embaixo.'));

  return h('div', { class: 'sub' },
    h('h4', { text: 'Tarefas do Google' }),
    h('div', { class: 'hint' }, 'Mostra suas tarefas pendentes na Agenda e deixa você concluí-las com um clique. Funciona por um pequeno script gratuito na sua conta Google, com uma chave secreta que só este computador conhece.', steps),
    h('div', { class: 'search' }, url),
    status);
}

function renderShortcutsSub() {
  const items = S.shortcuts.map((s) => ({ ...s }));
  const list = h('div');
  const persist = debounce(() => { S.shortcuts = items.map((s) => ({ ...s })); api.setShortcuts(S.shortcuts); }, 300);
  const KIND_LABEL = { file: 'Programa/arquivo', folder: 'Pasta', url: 'Site' };

  const draw = () => {
    list.replaceChildren(...items.map((s, i) => {
      const name = h('input', { type: 'text', value: s.name, placeholder: 'Nome', 'aria-label': 'Nome do atalho', oninput: (e) => { s.name = e.target.value; persist(); } });
      let targetEl;
      if (s.kind === 'url') {
        targetEl = h('input', { type: 'url', value: s.target, placeholder: 'https://…', 'aria-label': 'Endereço do site', spellcheck: false });
        targetEl.addEventListener('input', () => { s.target = targetEl.value.trim(); persist(); });
      } else {
        targetEl = h('button', { class: 'btn', type: 'button', text: s.target ? (s.target.split('\\').filter(Boolean).pop() || s.target) : 'Escolher…', title: s.target, onclick: async () => {
          const r = await api.pickShortcut(s.kind);
          if (!r) return;
          s.target = r.target;
          if (!s.name) s.name = r.name;
          persist();
          draw();
        } });
      }
      const move = (d) => { const j = i + d; if (j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; persist(); draw(); };

      // Botão com o ícone atual; abre o seletor
      const iconBtn = h('button', { class: 'icon-btn', type: 'button', title: 'Trocar ícone', 'aria-label': 'Trocar ícone' });
      const paintIcon = async () => {
        const ic = await api.iconPreview(s);
        iconBtn.innerHTML = ic.type === 'img' ? `<img src="${ic.src}" alt="">` : ic.svg;
      };
      paintIcon();
      if (s.kind === 'url') targetEl.addEventListener('change', paintIcon);
      const pickerSlot = h('div');
      iconBtn.addEventListener('click', () => {
        if (pickerSlot.firstChild) { pickerSlot.replaceChildren(); return; }
        list.querySelectorAll('.picker').forEach((p) => p.remove());
        pickerSlot.replaceChildren(iconPicker(s, (iconName) => { s.icon = iconName; persist(); paintIcon(); pickerSlot.replaceChildren(); }));
      });

      return h('div', {},
        h('div', { class: 'shortcut' },
          iconBtn,
          h('span', { class: 'kind', text: KIND_LABEL[s.kind] }),
          name, targetEl,
          h('div', { class: 'order' },
            h('button', { class: 'btn link', type: 'button', text: '↑', 'aria-label': 'Subir', onclick: () => move(-1) }),
            h('button', { class: 'btn link', type: 'button', text: '↓', 'aria-label': 'Descer', onclick: () => move(1) }),
            h('button', { class: 'btn link danger', type: 'button', text: 'Remover', onclick: () => { items.splice(i, 1); persist(); draw(); } }))),
        pickerSlot);
    }));
  };

  // Seletor de ícones Phosphor com busca
  function iconPicker(s, choose) {
    const input = h('input', { type: 'text', placeholder: 'Buscar ícone (em inglês: folder, music, camera, chart…)', 'aria-label': 'Buscar ícone' });
    const grid = h('div', { class: 'picker-grid' });
    const fill = async () => {
      const found = await api.iconSearch(input.value);
      grid.replaceChildren(...found.map((ic) => {
        const b = h('button', { type: 'button', class: 'picker-item' + (s.icon === ic.name ? ' active' : ''), title: ic.name, onclick: () => choose(ic.name) });
        b.innerHTML = ic.svg;
        return b;
      }));
      if (!found.length) grid.replaceChildren(h('p', { class: 'hint', text: 'Nenhum ícone encontrado. Tente outra palavra em inglês.' }));
    };
    input.addEventListener('input', debounce(fill, 150));
    fill();
    setTimeout(() => input.focus(), 0);
    return h('div', { class: 'picker' },
      h('div', { class: 'picker-head' }, input,
        h('button', { class: 'btn', type: 'button', text: s.kind === 'url' ? 'Usar o do site' : 'Automático', onclick: () => choose('') })),
      grid,
      h('p', { class: 'hint', text: 'Ícones Phosphor. O estilo (fino, leve, negrito…) e a cor ficam nas opções do widget acima.' }));
  }
  draw();

  const add = async (kind) => {
    if (kind === 'url') {
      items.push({ kind, name: '', target: 'https://' });
      draw();
      list.querySelector('.shortcut:last-child input[type=text]')?.focus();
      return;
    }
    const r = await api.pickShortcut(kind);
    if (!r) return;
    items.push({ kind, name: r.name, target: r.target });
    persist();
    draw();
  };

  return h('div', { class: 'sub' },
    h('h4', { text: 'Seus atalhos' }),
    items.length ? null : h('p', { class: 'hint', text: 'Nenhum atalho ainda.' }),
    list,
    h('div', { class: 'add-row' },
      h('button', { class: 'btn', type: 'button', text: '+ Programa ou arquivo', onclick: () => add('file') }),
      h('button', { class: 'btn', type: 'button', text: '+ Pasta', onclick: () => add('folder') }),
      h('button', { class: 'btn', type: 'button', text: '+ Site', onclick: () => add('url') })));
}

function renderWeatherSub(w) {
  const current = h('div', { class: 'current' });
  const drawCurrent = () => {
    const loc = S.weather.location;
    current.replaceChildren(loc ? h('span', {}, 'Cidade atual: ', h('b', { text: loc.name }), loc.region ? ` · ${loc.region}` : '') : h('span', { class: 'hint', text: 'Nenhuma cidade escolhida ainda.' }));
  };
  drawCurrent();

  const input = h('input', { type: 'text', placeholder: 'Digite sua cidade, ex.: Belo Horizonte', 'aria-label': 'Buscar cidade' });
  const results = h('div', { class: 'results' });
  const search = async () => {
    const q = input.value.trim();
    if (q.length < 2) { results.replaceChildren(); return; }
    const list = await api.searchCity(q);
    if (list.error) { results.replaceChildren(h('p', { class: 'status err', text: 'Sem conexão com a internet.' })); return; }
    if (!list.length) { results.replaceChildren(h('p', { class: 'hint', text: 'Nenhuma cidade encontrada.' })); return; }
    results.replaceChildren(...list.map((c) => h('button', { class: 'result', type: 'button', onclick: async () => {
      S.weather.location = c;
      await api.setLocation(c);
      input.value = '';
      results.replaceChildren();
      drawCurrent();
    } }, c.name, h('small', { text: c.region }))));
  };
  input.addEventListener('input', debounce(search, 350));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });

  return h('div', { class: 'sub' }, h('h4', { text: 'Cidade' }), current, h('div', { class: 'search' }, input), results);
}

const FEED_COLORS = ['#7cc4ff', '#f0a868', '#8fd19e', '#d49be8', '#f07a7a', '#e6d06a'];

function renderAgendaSub() {
  const feeds = S.calendar.feeds.map((f) => ({ ...f }));
  const list = h('div');
  const persist = debounce(() => { S.calendar.feeds = feeds.map((f) => ({ ...f })); api.setFeeds(S.calendar.feeds); }, 400);

  const draw = () => {
    list.replaceChildren(...feeds.map((f, i) => {
      const status = h('div', { class: 'status' });
      const color = h('input', { type: 'color', value: f.color, 'aria-label': 'Cor da agenda', oninput: (e) => { f.color = e.target.value; persist(); } });
      const name = h('input', { type: 'text', value: f.name, placeholder: 'Nome', 'aria-label': 'Nome da agenda', oninput: (e) => { f.name = e.target.value; persist(); } });
      const url = h('input', { type: 'url', value: f.url, placeholder: 'Cole o endereço secreto iCal (https://…/basic.ics)', 'aria-label': 'Endereço iCal', spellcheck: false });
      const test = async () => {
        f.url = url.value.trim();
        persist();
        if (!f.url) { status.textContent = ''; return; }
        status.className = 'status';
        status.textContent = 'Verificando…';
        const r = await api.testFeed(f.url);
        if (r.ok) {
          status.className = 'status ok';
          status.textContent = `Conectado. ${r.count} evento${r.count === 1 ? '' : 's'} na agenda.`;
          if (!f.name && r.name) { f.name = r.name; name.value = r.name; persist(); }
        } else {
          status.className = 'status err';
          status.textContent = r.error;
        }
      };
      url.addEventListener('change', test);
      const remove = h('button', { class: 'btn link danger', type: 'button', text: 'Remover', onclick: () => { feeds.splice(i, 1); persist(); draw(); } });
      if (f.url) setTimeout(test, 0);
      return h('div', {}, h('div', { class: 'feed' }, color, name, url, remove), status);
    }));
  };
  draw();

  const add = h('button', { class: 'btn', type: 'button', text: '+ Adicionar agenda', onclick: () => {
    feeds.push({ name: '', url: '', color: FEED_COLORS[feeds.length % FEED_COLORS.length] });
    draw();
    list.querySelector('.feed:last-of-type input[type=url]')?.focus();
  } });

  const help = h('div', { class: 'hint' },
    'Como pegar o link no Google Agenda:',
    h('ol', {},
      h('li', {}, 'Abra o Google Agenda no navegador (calendar.google.com).'),
      h('li', {}, 'Na lista à esquerda, passe o mouse na agenda, clique em ', h('b', { text: '⋮' }), ' e depois em ', h('b', { text: 'Configurações e compartilhamento' }), '.'),
      h('li', {}, 'Role até ', h('b', { text: 'Integrar agenda' }), ' e copie o ', h('b', { text: 'Endereço secreto no formato iCal' }), '.'),
      h('li', {}, 'Cole aqui. Repita para cada agenda que quiser ver.')),
    h('p', { style: { marginTop: '6px' } }, 'Esse link é pessoal: quem tiver ele consegue ver seus eventos. Ele fica salvo só neste computador. Em contas de empresa, o administrador pode ter desativado essa opção.'));

  return h('div', { class: 'sub' }, h('h4', { text: 'Agendas conectadas' }), help, list, h('div', { style: { marginTop: '10px' } }, add));
}

function renderWidgets() {
  const cards = S.widgets.map((w) => {
    const card = h('div', { class: 'card w-card' + (w.enabled ? '' : ' off'), id: `w-${w.id}` });

    const head = h('div', { class: 'w-head' },
      h('div', { class: 'grow' }, h('h3', { text: w.name }), h('p', { text: w.description })),
      toggle(w.enabled, async (on) => {
        w.enabled = on;
        card.classList.toggle('off', !on);
        await api.setWidget(w.id, { enabled: on });
      }, `Mostrar ${w.name}`));

    const pct = Math.round(w.scale * 100);
    const body = h('div', { class: 'w-body' },
      field('Escala', range({ min: 70, max: 160, step: 5, unit: '%' }, pct, null, (v) => { w.scale = v / 100; api.setWidget(w.id, { scale: v / 100 }); })),
      h('p', { class: 'hint field-hint' }, 'A escala aumenta letras e ícones por igual. Para o widget mostrar mais ou menos coisas, mude o tamanho dele: ligue "Mover widgets" e arraste a borda direita, a de baixo ou o canto. ',
        h('button', { class: 'btn link', type: 'button', text: 'Voltar ao tamanho padrão', onclick: () => api.setWidget(w.id, { size: null }) })),
    );

    // Opções específicas de cada widget (definidas em widgets.config.json)
    const rows = [];
    const refresh = () => rows.forEach(([row, o]) => row.classList.toggle('hidden', !!o.showIf && !w.options[o.showIf]));
    const sendLive = debounce((key, v) => api.setWidget(w.id, { options: { [key]: v } }), 120);
    for (const o of w.optionsSchema) {
      const value = w.options[o.key];
      const set = (v) => { w.options[o.key] = v; api.setWidget(w.id, { options: { [o.key]: v } }); refresh(); };
      let control;
      if (o.type === 'toggle') control = toggle(value, set, o.label);
      else if (o.type === 'range') control = range(o, value, (v) => { w.options[o.key] = v; sendLive(o.key, v); });
      else if (o.type === 'text') {
        control = h('input', { type: 'text', value: value || '', placeholder: o.placeholder || '', 'aria-label': o.label });
        control.addEventListener('input', () => { w.options[o.key] = control.value; sendLive(o.key, control.value); });
      } else control = segmented(o.choices, value, set);
      const row = field(o.label, control);
      rows.push([row, o]);
      body.append(row);
    }
    refresh();

    if (w.id === 'weather') body.append(renderWeatherSub(w));
    if (w.id === 'agenda') body.append(renderAgendaSub(w), renderTasksSub());
    if (w.id === 'shortcuts') body.append(renderShortcutsSub());
    if (w.id === 'nextmeeting' || w.id === 'month') {
      body.append(h('div', { class: 'sub hint' }, 'Usa as mesmas agendas conectadas no widget Agenda. ',
        h('button', { class: 'btn link', type: 'button', text: 'Ver agendas conectadas', onclick: () => navigate('widgets:agenda') })));
    }
    if (w.id === 'music') {
      body.append(h('div', { class: 'sub hint' }, 'Mostra o que estiver tocando em qualquer app que use os controles de mídia do Windows: Spotify, YouTube e outros sites no navegador, Deezer, Media Player…'));
    }

    body.append(h('div', { class: 'w-actions' },
      h('button', { class: 'btn link', type: 'button', text: 'Personalizar visual deste widget', onclick: () => navigate(`appearance:${w.id}`) })));

    card.append(head, body);
    return card;
  });

  main.replaceChildren(
    h('div', { class: 'section-head' },
      h('h1', { text: 'Widgets' }),
      h('p', { class: 'lead', text: 'Ligue, desligue e ajuste cada widget. Para mudar a posição, ative "Mover widgets" em Geral ou no botão direito de um widget.' })),
    ...cards,
  );
}

// ================= GERAL =================
function renderGeneral() {
  main.replaceChildren(
    h('div', { class: 'section-head' }, h('h1', { text: 'Geral' })),
    h('div', { class: 'card' },
      h('div', { class: 'row-between' },
        h('div', {}, h('div', { text: 'Mover widgets' }), h('p', { text: 'Liga o modo de arrastar. Desligue para travar os widgets no lugar.' })),
        toggle(!S.locked, (on) => { S.locked = !on; api.setGeneral({ locked: !on }); }, 'Mover widgets')),
      h('div', { class: 'row-between' },
        h('div', {}, h('div', { text: 'Iniciar com o Windows' }), h('p', { text: 'Abre os widgets automaticamente quando você liga o computador.' })),
        toggle(S.autostart, (on) => { S.autostart = on; api.setGeneral({ autostart: on }); }, 'Iniciar com o Windows')),
      h('div', { class: 'row-between' },
        h('div', {}, h('div', { text: 'Posições' }), h('p', { text: 'Volta todos os widgets para o canto superior direito do monitor principal.' })),
        h('button', { class: 'btn', type: 'button', text: 'Restaurar posições', onclick: () => api.resetPositions() })),
    ),
    renderUpdatesCard(),
    renderPeekCard(),
    renderArrangementsCard(),
    renderSnapCard(),
    renderMonitorsCard(),
  );
}

// ---- Atualizações ----
function renderUpdatesCard() {
  const u = S.updateStatus || {};
  const fmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const TEXT = {
    dev: 'Modo de desenvolvimento: atualizações só funcionam no app instalado.',
    idle: 'Ainda não procurou nesta sessão.',
    checking: 'Procurando…',
    uptodate: `Você está na versão mais recente.${u.checkedAt ? ` Última verificação: ${fmt.format(new Date(u.checkedAt))}.` : ''}`,
    downloading: `Baixando a versão ${u.version}… ${u.percent || 0}%`,
    ready: `A versão ${u.version} está pronta para instalar.`,
    installing: 'Instalando… o app vai fechar e abrir de novo.',
    error: `Não consegui verificar: ${u.error || 'erro desconhecido'}`,
  };
  const ready = u.state === 'ready';
  return h('div', { class: 'card' },
    h('h2', { text: 'Atualizações' }),
    h('div', { class: 'row-between' },
      h('div', {},
        h('div', { text: `Versão ${S.version}` }),
        h('p', { class: u.state === 'error' ? 'status err' : u.state === 'uptodate' ? 'status ok' : '', text: TEXT[u.state] || '' })),
      h('button', { class: 'btn' + (ready ? ' primary' : ''), type: 'button', disabled: ['checking', 'downloading', 'installing', 'dev'].includes(u.state),
        text: ready ? 'Instalar agora' : 'Procurar agora', onclick: () => api.checkUpdate() })),
    h('div', { class: 'row-between' },
      h('div', {}, h('div', { text: 'Instalar sozinho' }),
        h('p', { text: 'O app procura versões novas a cada 4 horas. Quando encontra, baixa, avisa você e se reinstala sozinho (fecha e abre de novo em segundos). Desligado, ele só avisa e espera você clicar.' })),
      toggle(S.updates?.auto !== false, (on) => { S.updates = { ...S.updates, auto: on }; api.setUpdates({ auto: on }); }, 'Instalar atualizações sozinho')));
}

// ---- Acessar a área de trabalho por trás dos widgets ----
function renderPeekCard() {
  const p = S.peek;
  const status = h('span', { class: 'status' + (S.hotkeyOk ? '' : ' err'), text: S.hotkeyOk ? '' : 'Esse atalho já está em uso por outro programa. Escolha outro.' });
  const set = async (patch) => {
    Object.assign(p, patch);
    const r = await api.setPeek(patch);
    if ('hotkey' in patch) {
      status.className = 'status' + (r.hotkeyOk ? ' ok' : ' err');
      status.textContent = r.hotkeyOk ? 'Atalho ativo.' : 'Esse atalho já está em uso por outro programa. Escolha outro.';
    }
  };
  return h('div', { class: 'card' },
    h('h2', { text: 'Acessar a área de trabalho' }),
    h('p', { class: 'hint', style: { marginBottom: '8px' } }, 'Para clicar em ícones e arquivos que estão atrás dos widgets. Use o atalho de teclado ou a bandeja (', h('b', { text: 'Acessar a área de trabalho' }), '). Aperte de novo para voltar.'),
    field('Como os widgets ficam', segmented([['ghost', 'Transparentes (o clique atravessa)'], ['hide', 'Escondidos']], p.mode, (v) => set({ mode: v }))),
    field('Voltar sozinho depois de', segmented([[0, 'Nunca'], [30, '30 s'], [60, '1 min'], [300, '5 min']], p.autoReturn, (v) => set({ autoReturn: Number(v) }))),
    field('Atalho de teclado', segmented([['Control+Alt+W', 'Ctrl+Alt+W'], ['Control+Alt+D', 'Ctrl+Alt+D'], ['Control+Shift+Space', 'Ctrl+Shift+Espaço'], ['', 'Nenhum']], p.hotkey, (v) => set({ hotkey: v }))),
    h('div', { class: 'field-hint' }, status),
    field('Agora', h('button', { class: 'btn', type: 'button', text: S.peeking ? 'Voltar com os widgets' : 'Acessar a área de trabalho agora', onclick: async () => { await api.togglePeek(); } })));
}

// ---- Organizações salvas ----
function renderArrangementsCard() {
  const msg = h('span', { class: 'status' });
  const input = h('input', { type: 'text', placeholder: 'Nome (ex.: Trabalho, Dois monitores)', maxlength: '40', 'aria-label': 'Nome da organização' });
  const save = async () => {
    const r = await api.saveArrangement(input.value);
    await load(); render();
    const m = main.querySelector('.arr-msg');
    if (m) { m.className = 'status ok arr-msg'; m.textContent = r.updated ? `"${r.name}" atualizada com a organização atual.` : `"${r.name}" salva.`; }
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  msg.classList.add('arr-msg');
  const fmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

  const rows = (S.arrangements || []).map((a) => {
    const del = h('button', { class: 'btn link danger', type: 'button', text: 'Excluir' });
    del.addEventListener('click', async () => {
      if (!del.dataset.confirm) { del.dataset.confirm = '1'; del.textContent = 'Confirmar exclusão?'; setTimeout(() => { delete del.dataset.confirm; del.textContent = 'Excluir'; }, 3000); return; }
      await api.deleteArrangement(a.id); await load(); render();
    });
    return h('div', { class: 'row-between' },
      h('div', {},
        h('div', { text: a.name }),
        h('p', { text: `${a.displays} monitor${a.displays > 1 ? 'es' : ''} · salva em ${fmt.format(new Date(a.savedAt))}${a.sameMonitors ? '' : ' · feita em outro arranjo de monitores (os widgets serão trazidos para as telas atuais)'}` })),
      h('div', { style: { display: 'flex', gap: '14px', alignItems: 'center' } },
        h('button', { class: 'btn', type: 'button', text: 'Aplicar', onclick: async () => { await api.applyArrangement(a.id); } }),
        del));
  });

  return h('div', { class: 'card' },
    h('h2', { text: 'Organizações salvas' }),
    h('p', { class: 'hint', style: { marginBottom: '8px' }, text: 'Guarda a posição, o tamanho e quais widgets estão ligados, para voltar a essa organização quando quiser. Também dá para salvar pela barra que aparece ao mover os widgets, e aplicar pela bandeja.' }),
    rows.length ? rows : null,
    h('div', { class: 'save-theme' }, input, h('button', { class: 'btn primary', type: 'button', text: 'Salvar organização atual', onclick: save })),
    msg);
}

// ---- Monitores ----
function renderMonitorsCard() {
  const hidden = S.hiddenHere || [];
  return h('div', { class: 'card' },
    h('h2', { text: 'Monitores' }),
    h('p', { class: 'hint', style: { marginBottom: '8px' } },
      S.displays > 1
        ? `${S.displays} monitores conectados, funcionando como uma tela só. `
        : '1 monitor conectado agora. ',
      'Cada arranjo de monitores (só o principal, os dois juntos…) guarda a própria organização. Ao desligar e religar um monitor, os widgets voltam exatamente para onde estavam.'),
    field('Quando um monitor é desligado', segmented([['hide', 'Esconder até ele voltar'], ['move', 'Trazer para a outra tela']],
      S.monitors.missing, (v) => { S.monitors.missing = v; api.setMonitors({ missing: v }); })),
    hidden.length
      ? h('div', { class: 'sub' },
          h('h4', { text: 'Escondidos neste arranjo (estão no monitor desligado)' }),
          hidden.map((w) => h('div', { class: 'row-between' }, h('div', { text: w.name }),
            h('button', { class: 'btn', type: 'button', text: 'Trazer para esta tela', onclick: async () => { await api.unhideWidget(w.id); await load(); render(); } }))))
      : null);
}

function renderSnapCard() {
  const sn = S.snap;
  const set = (patch) => { Object.assign(sn, patch); api.setSnap(patch); refresh(); };
  const rows = [];
  // show: quando a linha aparece (além de "encaixar" estar ligado)
  const dependent = (row, show = () => true) => { rows.push([row, show]); return row; };
  const magnetic = () => sn.mode === 'magnetic';
  const refresh = () => rows.forEach(([r, show]) => r.classList.toggle('hidden', !sn.enabled || !show()));
  if (!sn.mode) sn.mode = 'grid';
  if (sn.mode === 'grid' && !(sn.grid > 0)) sn.grid = 20;

  const status = h('span', { class: 'status' });
  const card = h('div', { class: 'card' },
    h('h2', { text: 'Grade e encaixe' }),
    h('p', { class: 'hint', style: { marginBottom: '8px' }, text: 'Com "Mover widgets" ligado, aparece uma grade na área de trabalho. Enquanto você arrasta, ela mostra a posição, o tamanho e a distância até os widgets vizinhos.' }),
    field('Encaixar ao mover', toggle(sn.enabled, (on) => set({ enabled: on }), 'Encaixar ao mover')),
    dependent(field('Modo', segmented([['grid', 'Preciso'], ['magnetic', 'Magnético']], sn.mode, (v) => {
      const patch = { mode: v };
      if (v === 'grid' && !(sn.grid > 0)) patch.grid = 20;
      set(patch);
      renderGeneral(); // troca as opções de grade disponíveis
    }))),
    dependent(h('p', { class: 'hint field-hint' }, magnetic()
      ? 'Magnético: gruda no centro, nos terços, nas margens e nas bordas de outros widgets quando chega perto; fora disso, usa a grade.'
      : 'Preciso: posição e tamanho sempre caem exatamente nas linhas da grade. A grade começa no centro de cada monitor, então centralizar é automático, e o espaço entre widgets é sempre um múltiplo exato da grade.')),
    dependent(field('Tamanho da grade', segmented(
      [[8, '8'], [10, '10'], [16, '16'], [20, '20'], [24, '24'], [32, '32'], [40, '40'], ...(magnetic() ? [[0, 'Sem']] : [])].map(([v, l]) => [v, v ? `${l} px` : 'Sem grade']),
      sn.grid, (v) => set({ grid: Number(v) })))),
    dependent(field('Margem das bordas', range({ min: 0, max: 80, step: 4, unit: 'px' }, sn.margin, null, (v) => set({ margin: v }))), magnetic),
    dependent(field('Alinhar com outros widgets', toggle(sn.snapWidgets, (on) => set({ snapWidgets: on }), 'Alinhar com outros widgets')), magnetic),
    dependent(field('Desenhar a grade', toggle(sn.showGrid, (on) => set({ showGrid: on }), 'Desenhar a grade'))),
    dependent(field('Widgets já posicionados', h('div', { style: { display: 'flex', alignItems: 'center', gap: '12px' } },
      h('button', { class: 'btn', type: 'button', text: 'Alinhar tudo à grade', onclick: async () => {
        await api.alignAll();
        status.className = 'status ok';
        status.textContent = 'Pronto: posição e tamanho de todos na grade.';
      } }), status))),
    dependent(h('p', { class: 'hint field-hint' },
      'Ajuste fino pelo teclado (com "Mover widgets" ligado, clique no widget): ',
      h('b', { text: 'setas' }), ' movem 1 célula · ', h('b', { text: 'Shift + setas' }), ' mudam o tamanho em 1 célula · ', h('b', { text: 'Alt + setas' }), ' movem 1 px.')),
    h('p', { class: 'hint', style: { marginTop: '10px' } },
      S.displays > 1
        ? 'Com dois monitores, arraste widgets de um para o outro à vontade. A linha laranja marca o centro da área total.'
        : 'Com mais de um monitor, todos funcionam como uma tela só.'),
  );
  refresh();
  return card;
}

// ================= navegação =================
function render() {
  document.querySelectorAll('.nav-item').forEach((b) => {
    const on = b.dataset.section === section;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  if (section === 'appearance') renderAppearance();
  else if (section === 'widgets') renderWidgets();
  else renderGeneral();
}

// Aceita 'appearance', 'appearance:clock', 'widgets:weather', 'general'
function navigate(spec) {
  const [sec, sub] = String(spec || 'appearance').split(':');
  section = ['appearance', 'widgets', 'general'].includes(sec) ? sec : 'appearance';
  if (section === 'appearance' && sub && widgetById(sub)) target = sub;
  render();
  main.scrollTop = 0;
  if (section === 'widgets' && sub) document.getElementById(`w-${sub}`)?.scrollIntoView({ block: 'start' });
}

document.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', () => { section = b.dataset.section; render(); main.scrollTop = 0; }));

async function load() {
  S = await api.get();
}

(async () => {
  await load();
  navigate(new URLSearchParams(location.search).get('section') || 'appearance');
  api.onNavigate(navigate);
  api.onChanged(async () => { await load(); render(); });
})();
