// Pantalla de inicio (lista.html): crear, abrir, buscar, abrir el historial y mandar a la papelera las pizarras de la
// carpeta de diagramas.
import { $, esc, slug, cuando, aviso as avisoComun } from './comun.js';

const abrir = (ruta, extra = '') => location.href = '/?f=' + encodeURIComponent(ruta) + extra;
const aviso = t => avisoComun(t, 2200);
let todas = [], confirmando = null, carpeta = '';
function pintar() {
  const q = $('buscar').value.trim().toLowerCase();
  const vis = todas.filter(d => !q || d.titulo.toLowerCase().includes(q));
  $('cuantas').textContent = todas.length ? `${todas.length} pizarra${todas.length === 1 ? '' : 's'}` : '';
  $('buscar').hidden = todas.length < 6;
  if (!todas.length) { $('lista').innerHTML = '<li class="vacio">Todavía no hay pizarras. Crea la primera arriba.</li>'; return; }
  if (!vis.length) { $('lista').innerHTML = '<li class="vacio">Ninguna pizarra coincide con la búsqueda.</li>'; return; }
  $('lista').innerHTML = vis.map(d => {
    const r = esc(d.ruta), t = esc(d.titulo);
    const meta = `${cuando(d.mtime)} · ${d.elementos} elemento${d.elementos === 1 ? '' : 's'}${d.versiones ? ` · ${d.versiones} ${d.versiones === 1 ? 'versión' : 'versiones'}` : ''}`;
    const acciones = confirmando === d.ruta
      ? `<span class="confirmar">¿Mandar a la papelera?<button class="btn si" data-si="${r}">Sí, borrar</button><button class="btn no" data-no>No</button></span>`
      : `<button class="mini" data-hist="${r}" aria-label="Historial de ${t}" title="Historial de versiones"><svg width="17" height="17" aria-hidden="true"><use href="#i-reloj"/></svg></button>` +
        `<button class="mini borrar" data-borrar="${r}" aria-label="Borrar ${t}" title="Mandar a la papelera"><svg width="17" height="17" aria-hidden="true"><use href="#i-basura"/></svg></button>`;
    return `<li><button class="abrir" data-abrir="${r}"><span class="titulo">${t}</span><span class="meta">${meta}</span></button>${acciones}</li>`;
  }).join('');
}
async function cargar() {
  try { const j = await (await fetch('/api/list')).json(); todas = j.diagramas || []; carpeta = j.carpeta || ''; } catch { todas = []; aviso('No pude leer las pizarras'); }
  pintar();
}
$('lista').addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.abrir) return abrir(b.dataset.abrir);
  if (b.dataset.hist) return abrir(b.dataset.hist, '&historial=1');
  if (b.dataset.borrar) { confirmando = b.dataset.borrar; pintar(); $('lista').querySelector('[data-no]').focus(); return; }
  if (b.dataset.no != null) { confirmando = null; return pintar(); }
  if (b.dataset.si) {
    const d = todas.find(x => x.ruta === b.dataset.si);
    const r = await fetch('/api/borrar?f=' + encodeURIComponent(b.dataset.si), { method: 'POST', headers: { 'X-Pizarra': '1' } });
    confirmando = null;
    if (r.ok) aviso(`«${d ? d.titulo : 'Pizarra'}» quedó en la papelera de la Mac`); else aviso('No se pudo borrar');
    cargar();
  }
});
$('lista').addEventListener('keydown', ev => { if (ev.key === 'Escape' && confirmando) { confirmando = null; pintar(); } });
$('buscar').addEventListener('input', pintar);
$('nueva').addEventListener('submit', ev => {
  ev.preventDefault();
  const n = $('nombre').value.trim();
  if (!n) return $('nombre').focus();
  let base = slug(n), nombre = base, k = 2;
  const usados = new Set(todas.map(d => d.ruta.split('/').pop().replace(/\.json$/, '')));
  while (usados.has(nombre)) nombre = base + '-' + k++;
  // con la ruta absoluta (la misma que usa la lista al abrirla), así la vista guardada en el navegador
  // (pizarra.vista:<ruta>) es la misma la primera vez y al reabrirla
  const ruta = (carpeta ? carpeta.replace(/\/+$/, '') + '/' : '') + nombre + '.json';
  location.href = '/?f=' + encodeURIComponent(ruta) + '&titulo=' + encodeURIComponent(n);
});
fetch('/api/config').then(r => r.json()).then(c => { if (typeof c.escala === 'number') document.documentElement.style.setProperty('--escala', Math.max(0.85, c.escala)); }).catch(() => { });
cargar();
