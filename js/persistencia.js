// Persistencia: cargar el diagrama, guardarlo en cola, mirar si cambió afuera (sondeo), resolver conflictos, recordar
// la vista en el navegador, el historial de versiones del servidor y config.json.
import { E, cambio, porId, limpiarSel, historial } from './estado.js';
import { $, esc, aviso, recordar, r1, cuando } from './comun.js';
import { normalizar, tomarSueltas } from './normalizar.js';
import { ordenarEspacios } from './espacios.js';
import { render, ajustar, terminarEdicion, cerrarMenus } from './pizarra.js';

export const RUTA = new URLSearchParams(location.search).get('f');
const urlDoc = () => '/api/doc?f=' + encodeURIComponent(RUTA);

let cargado = false, mtime = 0;
export let sucio = false, guardando = false; // exportados solo para leerlos (las pruebas)
let temporizador = null;

// Estado del guardado en la barra de arriba («Guardado 10:30», «Sin guardar…», errores en rojo).
function mostrarEstado(t, error = false) {
  const s = $('estado'); s.classList.toggle('error', error);
  s.innerHTML = (t.startsWith('Guardado') ? '<svg width="14" height="14" aria-hidden="true"><use href="#i-ok"/></svg>' : '') + esc(t);
}
// Guardado en cola: nunca dos POST a la vez (el segundo saldría con un X-Base-Mtime viejo y daría conflicto). Si llega
// otro pedido mientras se guarda, queda pendiente y se repite al terminar, ya con la versión nueva. Si falla, se
// reintenta a los 1, 2, 5 y 10 s (y después cada 10 s).
const ESPERAS_REINTENTO = [1000, 2000, 5000, 10000];
const MAX_KEEPALIVE = 60000; // el navegador corta los fetch keepalive de más de 64 KiB
let pendienteGuardar = false, intentosGuardar = 0, tReintento = null;
// Pide guardar medio segundo después del último cambio.
export function guardar() { sucio = true; mostrarEstado('Sin guardar…'); clearTimeout(temporizador); temporizador = setTimeout(guardarYa, 500); }
function reintentarGuardar() {
  const espera = ESPERAS_REINTENTO[Math.min(intentosGuardar, ESPERAS_REINTENTO.length - 1)]; intentosGuardar++;
  mostrarEstado(`No se pudo guardar · reintento en ${espera / 1000} s`, true);
  clearTimeout(tReintento); tReintento = setTimeout(guardarYa, espera);
}
export async function guardarYa(alSalir = false) {
  clearTimeout(temporizador);
  // nunca guardar si el diagrama no terminó de cargar: se pisaría el archivo con uno vacío
  if (!sucio || !cargado) return;
  if (guardando) { pendienteGuardar = alSalir || pendienteGuardar === 'salir' ? 'salir' : true; return; }
  clearTimeout(tReintento);
  sucio = false; guardando = true; pendienteGuardar = false;
  const cuerpo = JSON.stringify(E.doc);
  let ok = false;
  try {
    const op = { method: 'POST', headers: { 'X-Pizarra': '1', 'X-Base-Mtime': String(mtime) }, body: cuerpo };
    // al cerrar la pestaña, keepalive deja terminar el pedido; solo sirve con cuerpos chicos
    if (alSalir && new Blob([cuerpo]).size < MAX_KEEPALIVE) op.keepalive = true;
    const r = await fetch(urlDoc(), op);
    const j = await r.json().catch(() => ({}));
    if (r.status === 409) return await conflicto();
    if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
    mtime = j.mtime; ok = true; intentosGuardar = 0;
    mostrarEstado(sucio ? 'Sin guardar…' : 'Guardado ' + String(j.guardado || '').slice(0, 5));
  } catch (err) { sucio = true; reintentarGuardar(); }
  guardando = false;
  if (ok && pendienteGuardar) { const salir = pendienteGuardar === 'salir'; pendienteGuardar = false; guardarYa(salir); }
}
// 409: el archivo cambió en otro lado (otra pestaña, el agente). No se pisa: la versión ACTUAL de esta pestaña (con lo
// que se haya hecho mientras se guardaba) va al historial como -conflicto y se carga la del archivo. Si el respaldo
// falla, no se carga nada (se perdería lo de esta pestaña): se reintenta más tarde.
async function conflicto() {
  if (E.editando) terminarEdicion();
  E.accion = null; E.previa = '';
  clearTimeout(temporizador); clearTimeout(tReintento); pendienteGuardar = false;
  const actual = JSON.stringify(E.doc);
  let respaldada = false;
  try { respaldada = (await fetch('/api/doc?respaldo=1&f=' + encodeURIComponent(RUTA), { method: 'POST', headers: { 'X-Pizarra': '1' }, body: actual })).ok; } catch { }
  if (!respaldada) { sucio = true; guardando = false; reintentarGuardar(); return; }
  sucio = false;
  try { await cargar(false, true); } catch { } finally { guardando = false; }
  aviso('El diagrama cambió en otro lado: cargué esa versión. La tuya quedó en el historial.');
}

// primera: al abrir la página. Sin primera: el archivo cambió afuera (el agente, otra pestaña). Si mientras llegaba la
// respuesta el usuario empezó a escribir, a mover algo o dejó cambios sin guardar, no se pisa nada (el próximo sondeo
// vuelve a intentar). forzar: lo pide el conflicto (409), que ya respaldó la versión de esta pestaña.
const ocupado = () => sucio || guardando || E.editando || E.accion;
export async function cargar(primera, forzar = false) {
  const r = await fetch(urlDoc());
  const j = await r.json();
  if (!r.ok) { document.body.innerHTML = `<p style="padding:40px">${esc(j.error)}</p>`; return; }
  if (!primera && !forzar && ocupado()) return false;
  // la vista ya no vive en el archivo (ver guardarVista): la de los archivos viejos sirve una vez y no se guarda más
  const { vista: vistaVieja, ...d } = j.doc;
  E.doc = normalizar(d); mtime = j.mtime; cargado = true; cambio();
  if (!primera) {
    // el deshacer era de la versión anterior: ⌘Z la restauraría (y la guardaría) encima del cambio de afuera
    E.pilaDeshacer = []; E.pilaRehacer = [];
  }
  $('titulo').value = E.doc.titulo || ''; document.title = (E.doc.titulo || 'Pizarra') + ' · Pizarra';
  limpiarSel();
  if (primera) {
    let v = null; try { v = JSON.parse(recordar.leer('pizarra.vista:' + RUTA) || 'null'); } catch { }
    v = v || vistaVieja;
    if (v) E.vista = { x: v.x, y: v.y, z: v.z };
    else if (E.doc.elementos.length) ajustar();
    else E.vista = { x: $('zona').clientWidth / 2, y: $('zona').clientHeight / 2, z: E.config.zoomInicial || 1 };
    mostrarEstado('Guardado');
    // desde la pantalla de inicio: título de la pizarra nueva, o abrir directo el historial
    const q = new URLSearchParams(location.search);
    // (el servidor manda un documento nuevo con titulo = nombre del archivo y mtime 0: el título escrito se aplica y se
    // guarda ya, así el archivo existe y aparece en la lista aunque no se dibuje nada)
    if (q.get('titulo') && !j.mtime && !E.doc.elementos.length) { E.doc.titulo = q.get('titulo').slice(0, 80); $('titulo').value = E.doc.titulo; document.title = E.doc.titulo + ' · Pizarra'; guardar(); guardarYa(); }
    if (q.get('historial') === '1') setTimeout(() => $('btnHist').click(), 0);
  }
  else if (!forzar) aviso('El diagrama cambió afuera: recargado (el deshacer empieza de nuevo)');
  avisarSueltas();
  aplicarOrdenar();
  render();
  return true;
}
function avisarSueltas() {
  const n = tomarSueltas();
  if (!n) return;
  aviso(n === 1 ? 'Una flecha apuntaba a un elemento que no existe: quedó suelta' : `${n} flechas apuntaban a elementos que no existen: quedaron sueltas`);
  guardar(); // queda arreglado en el archivo, así el aviso sale una sola vez
}
// Diagrama escrito por el agente: `ordenar: true` (pizarra nueva) da los espacios a todo; `ordenar: [ids]` (reemplazó una
// que existía) solo a lo nuevo. Se hace una vez y la bandera se borra del archivo, también si la pestaña ya estaba
// abierta (si no, quedaba en el archivo y reordenaba todo de sorpresa en otra apertura).
function aplicarOrdenar() {
  if (!('ordenar' in E.doc)) return;
  const o = E.doc.ordenar; delete E.doc.ordenar;
  if (o === true) ordenarEspacios(null, true);
  else if (Array.isArray(o)) { const ids = o.filter(x => typeof x === 'string' && porId(x)); if (ids.length) ordenarEspacios(new Set(ids)); }
  cambio(); guardar();
}
// Sondeo: cada 1,5 s mira la fecha del archivo y recarga si cambió afuera (no con la pestaña escondida ni ocupada).
let sondeando = false;
setInterval(async () => {
  if (sondeando || !cargado || ocupado() || document.hidden) return;
  sondeando = true;
  try {
    const j = await (await fetch('/api/mtime?f=' + encodeURIComponent(RUTA))).json();
    // se vuelve a mirar después de la espera: en ese rato el usuario pudo haber empezado algo
    if (!ocupado() && Math.abs(j.mtime - mtime) > 1e-3) await cargar(false);
  } catch { }
  sondeando = false;
}, 1500);
// Al cerrar o esconder la pestaña se guarda ya lo pendiente (con keepalive si el cuerpo es chico, ver guardarYa).
function guardarAlSalir() { if (sucio && cargado) guardarYa(true); }
window.addEventListener('pagehide', guardarAlSalir);
document.addEventListener('visibilitychange', () => { if (document.hidden) guardarAlSalir(); });
// La vista (zoom y posición) se recuerda en este navegador, por diagrama, sin reescribir el archivo.
let tVista = null;
export function guardarVista() {
  clearTimeout(tVista);
  tVista = setTimeout(() => recordar.poner('pizarra.vista:' + RUTA, JSON.stringify({ x: r1(E.vista.x), y: r1(E.vista.y), z: Math.round(E.vista.z * 1000) / 1000 })), 400);
}

// ── historial de versiones (copias que guarda el servidor) ──
export async function pintarHistorial() {
  const box = $('historial');
  box.innerHTML = '<h3>Historial</h3><p class="ayudita">Cargando…</p>';
  let vs = [];
  try { vs = (await (await fetch('/api/historial?f=' + encodeURIComponent(RUTA))).json()).versiones || []; } catch { }
  let h = '<h3>Historial</h3>';
  if (!vs.length) h += '<p class="ayudita">Todavía no hay copias. Se guarda una sola cada 5 minutos de edición (las últimas 30).</p>';
  for (const v of vs) h += `<div class="version"><span class="cuando">${cuando(v.mtime, true)}<small>${v.elementos} elementos${v.conflicto ? ' · tu versión en un conflicto' : ''}</small></span><button class="btn" data-v="${esc(v.v)}">Restaurar</button></div>`;
  if (vs.length) h += '<p class="ayudita">Copias automáticas cada 5 minutos de edición (las últimas 30). Restaurar se puede deshacer con ⌘Z.</p>';
  box.innerHTML = h;
}
// Restaurar una copia: reemplaza los elementos (y el título, si tiene) y deja un paso de deshacer.
export async function restaurarVersion(v) {
  const j = await (await fetch('/api/version?f=' + encodeURIComponent(RUTA) + '&v=' + encodeURIComponent(v))).json();
  if (!j.doc) return aviso('No se pudo abrir esa versión');
  historial();
  const d = normalizar(j.doc), sueltas = tomarSueltas(); E.doc.elementos = d.elementos; cambio(); if (d.titulo) { E.doc.titulo = d.titulo; $('titulo').value = d.titulo; }
  E.sel.clear(); render(); guardar(); cerrarMenus();
  aviso('Versión restaurada · ⌘Z la deshace' + (sueltas ? ` · ${sueltas} flecha${sueltas === 1 ? '' : 's'} a elementos que no existen quedaron sueltas` : ''));
}

// config.json: preferencias compartidas por todas las pizarras (escala, zoomInicial, perfiles, perfilActivo).
export function guardarConfig(cambios) { Object.assign(E.config, cambios); fetch('/api/config', { method: 'POST', headers: { 'X-Pizarra': '1' }, body: JSON.stringify(cambios) }).catch(() => { }); }
