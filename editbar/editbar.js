const $ = (id) => document.getElementById(id);
const api = window.editbar;

// A janela acompanha a largura da barra
const fit = () => api.resize($('bar').getBoundingClientRect().width + 24);

api.info().then((i) => {
  $('hint').textContent = `${i.strict ? `grade ${i.grid} px · ` : ''}setas movem · Shift+setas redimensionam`;
  fit();
});

function flash(text) {
  $('msg').textContent = text;
  $('msg').classList.remove('hidden');
  fit();
  setTimeout(() => { $('msg').classList.add('hidden'); fit(); }, 2500);
}

function setSaving(on) {
  $('normal').classList.toggle('hidden', on);
  $('saving').classList.toggle('hidden', !on);
  fit();
  if (on) { $('name').value = ''; $('name').focus(); }
}

$('done').addEventListener('click', () => api.done());
$('undo').addEventListener('click', async () => flash((await api.undo()) ? 'Alterações desfeitas' : 'Nada para desfazer'));
$('save').addEventListener('click', () => setSaving(true));
$('cancel').addEventListener('click', () => setSaving(false));
const confirm = async () => {
  const r = await api.save($('name').value);
  setSaving(false);
  flash(r.updated ? `"${r.name}" atualizada` : `"${r.name}" salva`);
};
$('confirm').addEventListener('click', confirm);
$('name').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') confirm();
  if (e.key === 'Escape') setSaving(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && document.activeElement !== $('name')) api.done();
});
new ResizeObserver(fit).observe($('bar'));
