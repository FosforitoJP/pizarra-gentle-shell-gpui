// La pizarra en la página: pinta el lienzo, recibe el puntero y el teclado, y maneja el panel de propiedades, los
// perfiles de estilo, el portapapeles, las imágenes, los menús y la exportación. La lógica sin DOM vive en los otros
// módulos (geometría, rutas, espacios, dibujo, normalizar); el guardado y la carga, en persistencia.js.
import { $, esc, aviso, recordar, r1, nid, slug, CON_XY, ANCLABLES } from './comun.js';
import { E, ESTILO_BASE, cambio, porId, seleccionados, limpiarSel, ordenDibujo, foto, historial, recortarPilas } from './estado.js';
import { ponerMedidor, medir, partir, PAD, factorDe, tamVisible, medidaTexto, caja, limites, contenidos, rect, simplificar } from './geometria.js';
import { puntoLado, rutaFlecha, extremos, moverPunta } from './rutas.js';
import { elementoEn, anclaEn, asasFlecha, asaEn, conectores, conConectores, conectorEn, papelera, conPapelera, papeleraEn, manija } from './puntero.js';
import { aMover, posicion, imanar, ordenarEspacios, alinear, repartir, acomodar } from './espacios.js';
import { OSCURO, CLARO, ACENTO, mezclar, colorNota, tintaSobre, legible, svgElemento, svgCandado, svgPapelera, resaltar, armarSvg, pdfConImagen } from './dibujo.js';
import { normalizar, urlOk } from './normalizar.js';
import { tasa, tasaPosible, etiquetaFlecha, formatoValor, leerValor, valorEnCampo } from './valores.js';
import { coincidencias } from './buscar.js';
import { RUTA, guardar, guardarYa, cargar, guardarVista, pintarHistorial, restaurarVersion, guardarConfig } from './persistencia.js';

const PALETA = [['#ececf1', 'Blanco'], ['#8f93a0', 'Gris'], ['#ff6b5e', 'Rojo'], ['#ff9f43', 'Naranja'], ['#f5d565', 'Amarillo'], ['#4fd17f', 'Verde'], ['#6aa2ff', 'Azul'], ['#8b80ff', 'Violeta'], ['#ff6fc8', 'Rosa']];
const PAPELES = [['#f5d565', 'Amarillo'], ['#ffb4a8', 'Salmón'], ['#ffd8a8', 'Durazno'], ['#b9ecc8', 'Verde'], ['#b4d2ff', 'Celeste'], ['#d4c8ff', 'Lila'], ['#ffc6e8', 'Rosa'], ['#e3e4e8', 'Gris'], ['#ffffff', 'Blanco']];
const RELLENOS = [['#3b1f1e', 'Rojo oscuro'], ['#3d2a14', 'Naranja oscuro'], ['#3a3316', 'Amarillo oscuro'], ['#17311f', 'Verde oscuro'], ['#1b2944', 'Azul oscuro'], ['#29254a', 'Violeta oscuro'], ['#3e1f35', 'Rosa oscuro'], ['#2c2e36', 'Gris oscuro']];
const GROSORES = [[2, 'Fino'], [3.5, 'Medio'], [6, 'Grueso']];
const TAMANOS = [['S', 0.8, 'Chico'], ['M', 1, 'Mediano'], ['L', 1.3, 'Grande'], ['XL', 1.8, 'Muy grande']];
const BASE = { caja: 16, nota: 16, texto: 20, flecha: 13 }; // tamaño de texto «M» de cada tipo
const HERR_TIPO = { caja: 'caja', nota: 'nota', texto: 'texto', flecha: 'flecha', lapiz: 'trazo', marco: 'marco' };
const NOMBRE = { caja: 'Caja', nota: 'Nota', texto: 'Texto', flecha: 'Flecha', trazo: 'Trazo a mano', imagen: 'Imagen', marco: 'Marco' };

let espacio = false, antesEdicion = null, clavePanel = '';
const svg = $('lienzo'), zona = $('zona'), mundo = $('mundo'), capaEls = $('capaEls'), capaUI = $('capaUI'), editor = $('editor'), panel = $('panel');
ponerMedidor(document.createElement('canvas').getContext('2d'));
const zonaRect = () => zona.getBoundingClientRect();

// ───────────────────────── dibujo en la página ─────────────────────────
// Dibujo en tres partes: la vista (transform del mundo, la grilla de puntos y el % de zoom), los elementos (#capaEls)
// y lo de interfaz (#capaUI: selección, puntitos, papelera, manija, guías). Zoom y desplazamiento solo tocan la vista;
// el hover solo #capaUI. render() hace todo y es síncrono; pedirRender() / pedirVista() / pedirUI() lo juntan en un
// cuadro (requestAnimationFrame) para los eventos que llegan muchas veces por cuadro (puntero, rueda, zoom).
const P_VISTA = 1, P_UI = 2, P_TODO = 4;
let pendiente = 0, cuadroPedido = false, zUI = null;
function pedir(que) {
  pendiente |= que;
  if (cuadroPedido) return;
  cuadroPedido = true;
  requestAnimationFrame(() => {
    cuadroPedido = false;
    const p = pendiente; pendiente = 0;
    if (p & P_TODO) return render();
    if (p & P_VISTA) pintarVista();
    if (p & P_UI) pintarUI();
  });
}
// pedirRender() es para cuando cambió el documento (por eso sube la versión ya, sin esperar al cuadro)
const pedirRender = () => { cambio(); pedir(P_TODO); };
const pedirVista = () => pedir(P_VISTA), pedirUI = () => pedir(P_UI);
function pintarVista() {
  const { x, y, z } = E.vista;
  mundo.setAttribute('transform', `translate(${x} ${y}) scale(${z})`);
  $('puntos').setAttribute('patternTransform', `translate(${x} ${y}) scale(${z})`);
  $('zoomTxt').textContent = Math.round(z * 100) + '%';
  // lo de interfaz tiene grosores en px de pantalla: solo se repinta si cambió el zoom y hay algo que mostrar
  if (zUI !== z && (E.sel.size || E.hoverId || E.previa || (E.accion && E.accion.guias && E.accion.guias.length))) pintarUI();
  if (E.editando) colocarEditor();
}
export function render() {
  pendiente = 0;
  cambio();
  zUI = E.vista.z; // la UI se pinta abajo, una sola vez
  pintarVista();
  pintarEls();
  pintarUI();
  document.querySelectorAll('nav [data-h]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.h === E.herramienta)));
  $('deshacer').disabled = !E.pilaDeshacer.length;
  $('rehacer').disabled = !E.pilaRehacer.length;
  $('rehacer').title = E.pilaRehacer.length ? 'Rehacer · ⇧⌘Z' : 'Rehacer · ⇧⌘Z (no hay nada para rehacer)';
  if (!E.accion) pintarPanel();
}
// Cada elemento va en su propio <g>. Si la lista no cambió de largo y cambió poco (arrastrar, escribir), se reescriben
// solo esos <g>; si no, todo de una vez. (#capaEls sigue con pointer-events:none: reemplazar nodos no corta el gesto.)
let cadenasEls = [];
function pintarEls() {
  const nuevas = ordenDibujo().map(e => svgElemento(e)), hijos = capaEls.children;
  if (nuevas.length === cadenasEls.length && hijos.length === nuevas.length) {
    const distintos = [];
    for (let i = 0; i < nuevas.length; i++) if (nuevas[i] !== cadenasEls[i]) distintos.push(i);
    if (distintos.length <= Math.max(8, nuevas.length / 4)) { for (const i of distintos) hijos[i].innerHTML = nuevas[i]; cadenasEls = nuevas; return; }
  }
  capaEls.innerHTML = nuevas.map(s => '<g>' + s + '</g>').join('');
  cadenasEls = nuevas;
}
function pintarUI() {
  zUI = E.vista.z;
  let ui = '';
  const k = 1 / E.vista.z;
  for (const e of seleccionados()) {
    if (e.tipo === 'flecha') {
      const a = E.sel.size === 1 && asasFlecha();
      if (a) for (const s of a.asas) ui += s.cual === 'medio'
        ? `<rect x="${s.q[0] - 5 * k}" y="${s.q[1] - 5 * k}" width="${10 * k}" height="${10 * k}" rx="${2 * k}" transform="rotate(45 ${s.q[0]} ${s.q[1]})" fill="${ACENTO}" stroke="#121317" stroke-width="${1.5 * k}"><title>Arrastra para darle forma</title></rect>`
        : `<circle cx="${s.q[0]}" cy="${s.q[1]}" r="${6 * k}" fill="#121317" stroke="${ACENTO}" stroke-width="${2 * k}"><title>Arrastra para mover esta punta</title></circle>`;
      else for (const q of extremos(e)) ui += `<circle cx="${q[0]}" cy="${q[1]}" r="${5 * k}" fill="#121317" stroke="${ACENTO}" stroke-width="${1.5 * k}"/>`;
      continue;
    }
    if (e.bloqueado) { const b = caja(e); ui += svgCandado([b.x + b.w + 14 * k, b.y - 14 * k], k); }
    if (E.sel.size === 1) continue; // un solo elemento: sin recuadro, bastan los puntos, la manija y la papelera
    const b = caja(e), m = 6 * k;
    ui += `<rect x="${b.x - m}" y="${b.y - m}" width="${b.w + 2 * m}" height="${b.h + 2 * m}" fill="none" stroke="${ACENTO}" stroke-width="${1.5 * k}" stroke-dasharray="${5 * k} ${4 * k}" rx="${4 * k}"/>`;
  }
  const m = manija();
  if (m) ui += `<circle cx="${m[0]}" cy="${m[1]}" r="${6.5 * k}" fill="${ACENTO}" stroke="#121317" stroke-width="${2 * k}"/>`;
  if (!E.accion) for (const e of conPapelera()) ui += svgPapelera(papelera(e), k);
  if (!E.accion) for (const e of conConectores()) for (const q of conectores(e)) ui += `<circle cx="${q[0]}" cy="${q[1]}" r="${5 * k}" fill="#121317" stroke="${ACENTO}" stroke-width="${2 * k}"><title>Arrastra para conectar</title></circle>`;
  if (E.accion && E.accion.guias) for (const [x1, y1, x2, y2] of E.accion.guias) ui += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#ff6fc8" stroke-width="${k}" stroke-dasharray="${4 * k} ${3 * k}"/>`;
  capaUI.innerHTML = ui + E.previa;
}

// ───────────────────────── panel de propiedades ─────────────────────────
function nivelDe(e) {
  const base = BASE[e.tipo]; if (!base) return null;
  const r = (e.tam || base) / base;
  return TAMANOS.reduce((a, b) => Math.abs(b[1] - r) < Math.abs(a[1] - r) ? b : a)[0];
}
function igual(vals, v) { return vals.length > 0 && vals.every(x => x === v); }
function muestras(lista, campo, actuales, { nada = false, auto = null } = {}) {
  let h = '<div class="muestras">';
  if (nada) h += `<button class="muestra nada" data-campo="${campo}" data-v="none" aria-pressed="${igual(actuales, 'none')}" aria-label="Sin relleno" title="Sin relleno"><i></i></button>`;
  if (auto) h += `<button class="muestra auto" style="--c:${auto}" data-campo="${campo}" data-v="" aria-pressed="${igual(actuales, null)}" aria-label="Suave (según el borde)" title="Suave, según el borde"><i></i></button>`;
  for (const [c, n] of lista) h += `<button class="muestra" style="--c:${c}" data-campo="${campo}" data-v="${c}" aria-pressed="${igual(actuales, c)}" aria-label="${n}${igual(actuales, c) ? ' (actual)' : ''}" title="${n}"><i></i></button>`;
  h += `<button class="muestra libre" data-libre="${campo}" aria-label="Color libre…" title="Cualquier color"><i></i></button></div>`;
  return h;
}
function seg(campo, opciones, actuales, etiqueta) {
  return `<div class="seg" role="group" aria-label="${etiqueta}">` + opciones.map(([v, html, n]) =>
    `<button data-campo="${campo}" data-v="${v}" aria-pressed="${igual(actuales, v)}"${n ? ` aria-label="${n}"` : ''}>${html}</button>`).join('') + '</div>';
}
export function pintarPanel() {
  const els = seleccionados();
  const modoNuevo = !els.length && HERR_TIPO[E.herramienta];
  const tipos = els.length ? [...new Set(els.map(e => e.tipo))] : (modoNuevo ? [HERR_TIPO[E.herramienta]] : []);
  // clave: versión del documento + firma de la selección (antes se serializaba toda la selección en cada render)
  const clave = E.versionDoc + '|' + E.herramienta + '|' + [...E.sel].join(',') + '|' + perfilActivo + '|' + JSON.stringify(E.estilo);
  if (clave === clavePanel) return;
  clavePanel = clave;
  const mostrar = tipos.length > 0;
  if (!mostrar) { panel.hidden = true; return; }
  panel.hidden = false;
  const estilo = E.estilo, de = (f, defecto) => els.length ? els.map(f) : [defecto];
  let titulo, que;
  if (modoNuevo) { titulo = { caja: 'Caja nueva', nota: 'Nota nueva', texto: 'Texto nuevo', flecha: 'Flecha nueva', trazo: 'Lápiz', marco: 'Marco nuevo' }[tipos[0]]; que = 'Perfil «' + perfilActivo + '» · los cambios se guardan solos'; }
  else if (els.length === 1) { titulo = NOMBRE[els[0].tipo] + (els[0].bloqueado ? ' · bloqueado' : ''); que = els[0].tipo === 'imagen' ? 'Arrastra la esquina para cambiar el tamaño' : els[0].texto ? '«' + els[0].texto.replace(/\n/g, ' ') + '»' : (els[0].tipo === 'marco' ? 'Sin título · doble clic en el título para escribir' : 'Sin texto · doble clic para escribir'); }
  else { titulo = els.length + ' elementos'; que = tipos.map(t => NOMBRE[t]).join(', '); }
  let h = `<h2 id="tPanel">${esc(titulo)}</h2><p class="que" title="${esc(que)}">${esc(que)}</p>`;
  const soloNotas = tipos.every(t => t === 'nota');
  if (soloNotas) h += `<fieldset><legend>Color del papel</legend>${muestras(PAPELES, 'papel', de(e => e.color, estilo.papel))}</fieldset>`;
  else if (tipos.some(t => t !== 'imagen')) h += `<fieldset><legend>${tipos.includes('caja') ? 'Color de borde' : 'Color'}</legend>${muestras(PALETA, 'color', de(e => e.tipo === 'nota' ? undefined : e.color, estilo.color))}</fieldset>`;
  if (tipos.includes('caja')) {
    const cj = els.filter(e => e.tipo === 'caja');
    h += `<fieldset><legend>Forma</legend>` + seg('forma', [['rect', '▭ Caja'], ['elipse', '◯ Círculo'], ['rombo', '◇ Rombo']], cj.length ? cj.map(e => e.forma || 'rect') : [estilo.forma || 'rect'], 'Forma') + `</fieldset>`;
  }
  if (tipos.includes('caja')) {
    const cajas = els.filter(e => e.tipo === 'caja');
    const base = (cajas[0]?.color) || estilo.color;
    h += `<fieldset><legend>Relleno</legend>${muestras(RELLENOS, 'relleno', cajas.length ? cajas.map(e => e.relleno ?? null) : [estilo.relleno], { nada: true, auto: mezclar(legible(base, OSCURO), '#121317', 0.8) })}</fieldset>`;
  }
  if (tipos.some(t => ['caja', 'flecha', 'trazo'].includes(t))) {
    const con = els.filter(e => ['caja', 'flecha', 'trazo'].includes(e.tipo));
    h += `<fieldset><legend>Trazo</legend>` +
      seg('grosor', GROSORES.map(([g, n]) => [g, `<b style="height:${Math.max(1.5, g * 0.9)}px"></b>${n}`]), con.length ? con.map(e => e.grosor || 2) : [estilo.grosor], 'Grosor') +
      `<div style="height:8px"></div>` +
      seg('punteada', [[false, `<svg width="22" height="6" aria-hidden="true"><path d="M1 3h20" stroke="currentColor" stroke-width="2"/></svg>Continua`], [true, `<svg width="22" height="6" aria-hidden="true"><path d="M1 3h20" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3"/></svg>Punteada`]],
        con.length ? con.map(e => !!e.punteada) : [estilo.punteada], 'Tipo de línea') +
      (tipos.includes('flecha') ? `<div style="height:8px"></div>` + seg('ruta', [['recta', '╱ Recta'], ['codo', '└ Codo'], ['curva', '∿ Curva']], els.length ? els.filter(e => e.tipo === 'flecha').map(e => e.ruta || 'recta') : [estilo.ruta || 'recta'], 'Recorrido de la flecha') : '') + `</fieldset>`;
  }
  if (tipos.some(t => BASE[t])) {
    const con = els.filter(e => BASE[e.tipo]);
    h += `<fieldset><legend>Texto</legend><div class="fila">` +
      seg('nivel', TAMANOS.map(([n, , nom], i) => [n, `<span style="font-size:${12 + i * 2}px">${n}</span>`, nom]), con.length ? con.map(nivelDe) : [estilo.nivel], 'Tamaño de texto') +
      `<button class="negrita" data-campo="negrita" data-v="${!(con.length ? con.every(e => e.negrita) : estilo.negrita)}" aria-pressed="${con.length ? con.every(e => e.negrita) : estilo.negrita}" aria-label="Negrita (⌘B)" title="Negrita · ⌘B">B</button></div></fieldset>`;
  }
  // valor (cajas y notas), tasa (flechas con valor en los dos extremos) y enlace (cajas, notas, textos e imágenes)
  const conValor = els.filter(e => e.tipo === 'caja' || e.tipo === 'nota');
  if (conValor.length) {
    const vs = conValor.map(e => e.valor ?? null), mismo = vs.every(v => v === vs[0]);
    h += `<fieldset><legend><label for="campoValor">Valor</label></legend><input class="campo" id="campoValor" data-entrada="valor" type="text" inputmode="decimal" autocomplete="off" spellcheck="false" value="${mismo && vs[0] != null ? esc(valorEnCampo(vs[0])) : ''}" placeholder="${mismo ? 'Ej. 10.000 · vacío = sin valor' : 'Varios valores'}" title="Visitas, leads, ventas…: las flechas entre dos cajas con valor muestran la tasa"></fieldset>`;
  }
  const conTasa = els.filter(tasaPosible);
  if (conTasa.length) {
    const t = conTasa.length === 1 ? ' (' + tasa({ ...conTasa[0], tasa: true }) + ')' : '';
    h += `<fieldset><legend>Tasa</legend><label class="casilla"><input type="checkbox" data-entrada="tasa"${conTasa.every(e => e.tasa !== false) ? ' checked' : ''}> Mostrar tasa${esc(t)}</label></fieldset>`;
  }
  const conUrl = els.filter(e => ['caja', 'nota', 'texto', 'imagen'].includes(e.tipo));
  if (conUrl.length) {
    const us = conUrl.map(e => e.url || ''), mismo = us.every(u => u === us[0]);
    h += `<fieldset><legend><label for="campoUrl">Enlace</label></legend><input class="campo" id="campoUrl" data-entrada="url" type="url" autocomplete="off" spellcheck="false" value="${mismo ? esc(us[0]) : ''}" placeholder="${mismo ? 'https://…' : 'Varios enlaces'}" title="⌘+clic en el elemento abre el enlace"></fieldset>`;
  }
  const acomodables = els.filter(e => ANCLABLES.includes(e.tipo) && !e.bloqueado);
  if (acomodables.length >= 2) h += `<fieldset><legend>Acomodar como árbol</legend><div class="alinear" style="grid-template-columns:1fr">` +
    `<button class="btn" data-acc="acomodar-der" title="Sigue las flechas entre lo seleccionado · ⇧⌘A">Acomodar → (izquierda a derecha)</button>` +
    `<button class="btn" data-acc="acomodar-abajo" title="Sigue las flechas entre lo seleccionado">Acomodar ↓ (de arriba abajo)</button></div></fieldset>`;
  const alineables = els.filter(e => CON_XY.includes(e.tipo));
  if (alineables.length >= 2) h += `<fieldset><legend>Alinear</legend><div class="alinear">` +
    [['al-izq', '⇤ Izquierda'], ['al-centro', '↔ Centro'], ['al-der', 'Derecha ⇥'], ['al-arriba', '⤒ Arriba'], ['al-medio', '↕ Medio'], ['al-abajo', 'Abajo ⤓']].map(([a, n]) => `<button class="btn" data-acc="${a}">${n}</button>`).join('') +
    (alineables.length >= 3 ? `<button class="btn ancho" data-acc="rep-h">Repartir ↔</button><button class="btn ancho" data-acc="rep-v">Repartir ↕</button>` : '') + `</div></fieldset>`;
  if (els.some(e => e.tipo === 'flecha' && (e.ajuste || e.ladoDesde || e.ladoHasta))) h += `<div class="acciones" style="border:0;padding:0 0 8px"><button class="btn" data-acc="enderezar" title="Vuelve al recorrido automático">Enderezar flecha</button></div>`;
  if (els.length) {
    const todosBloq = els.every(e => e.bloqueado);
    h += `<div class="acciones"><button class="btn" data-acc="duplicar" title="⌘D">Duplicar</button><button class="btn peligro" data-acc="borrar" title="⌫">Borrar</button></div>` +
      `<div class="acciones" style="border:0;padding-top:6px"><button class="btn" data-acc="frente" title="Al frente · ⌘]">Frente</button><button class="btn" data-acc="fondo" title="⌘[">Atrás</button><button class="btn${todosBloq ? ' activo' : ''}" data-acc="bloquear" title="⇧⌘L">${todosBloq ? 'Desbloquear' : 'Bloquear'}</button></div>`;
  }
  h += `<p class="nota-panel">${els.length ? 'El estilo que elijas también queda para lo próximo que dibujes. <kbd>Esc</kbd> suelta la selección.' : 'Elige el estilo antes de dibujar. <kbd>M</kbd> o <kbd>Esc</kbd> vuelve a seleccionar.'}</p>`;
  const foco = document.activeElement && panel.contains(document.activeElement) ? [document.activeElement.dataset.campo, document.activeElement.dataset.v, document.activeElement.dataset.acc, document.activeElement.dataset.libre] : null;
  // un campo (Valor, Enlace) con el foco lo conserva, con lo que se estaba escribiendo
  const entrada = foco && document.activeElement.dataset.entrada ? [document.activeElement.dataset.entrada, document.activeElement.value] : null;
  panel.innerHTML = h;
  if (entrada) { const q = panel.querySelector(`[data-entrada="${entrada[0]}"]`); if (q) { if (q.type !== 'checkbox') q.value = entrada[1]; q.focus(); } }
  else if (foco) { const q = [...panel.querySelectorAll('button')].find(b => b.dataset.campo === foco[0] && b.dataset.v === foco[1] && b.dataset.acc === foco[2] && b.dataset.libre === foco[3]); if (q) q.focus(); }
}
// ordenar: solo si el cambio puede cambiar el tamaño (tamaño de texto, negrita, forma); color, papel, relleno,
// grosor, punteada o ruta no mueven nada.
function aplicar(f, ordenar = false) {
  const els = seleccionados();
  if (els.length) { historial(); els.forEach(f); if (ordenar) ordenarEspacios(new Set(els.map(e => e.id))); else cambio(); guardar(); }
  render();
}
// Un cambio del panel: queda en el estilo (lo próximo que se dibuje), en el perfil activo y en lo seleccionado.
function ponerCampo(campo, v) {
  if (campo === 'valor' || campo === 'url' || campo === 'tasa') return ponerDato(campo, v); // no son estilo: no van al perfil
  setTimeout(guardarPerfil, 0); // todo cambio del panel queda guardado en el perfil activo
  const estilo = E.estilo;
  if (campo === 'color') { estilo.color = v; aplicar(e => { e.color = e.tipo === 'nota' ? colorNota(v) : v; }); }
  else if (campo === 'papel') { estilo.papel = v; aplicar(e => { if (e.tipo === 'nota') e.color = v; }); }
  else if (campo === 'relleno') { const r = v === '' ? null : v; estilo.relleno = r; aplicar(e => { if (e.tipo === 'caja') { if (r === null) delete e.relleno; else e.relleno = r; } }); }
  else if (campo === 'grosor') { estilo.grosor = +v; aplicar(e => { if (['caja', 'flecha', 'trazo'].includes(e.tipo)) e.grosor = +v; }); }
  else if (campo === 'punteada') { const b = v === 'true'; estilo.punteada = b; aplicar(e => { if (['caja', 'flecha', 'trazo'].includes(e.tipo)) { if (b) e.punteada = true; else delete e.punteada; } }); }
  else if (campo === 'nivel') { estilo.nivel = v; const k = TAMANOS.find(x => x[0] === v)[1]; aplicar(e => { if (BASE[e.tipo]) e.tam = Math.round(BASE[e.tipo] * k); }, true); }
  else if (campo === 'negrita') { const b = v === 'true'; estilo.negrita = b; aplicar(e => { if (BASE[e.tipo]) { if (b) e.negrita = true; else delete e.negrita; } }, true); }
  else if (campo === 'forma') { estilo.forma = v; aplicar(e => { if (e.tipo === 'caja') { if (v === 'rect') delete e.forma; else e.forma = v; } }, true); }
  else if (campo === 'ruta') { estilo.ruta = v; aplicar(e => { if (e.tipo === 'flecha') { delete e.ajuste; if (v === 'recta') delete e.ruta; else e.ruta = v; } }); }
}
// Valor, enlace y tasa de lo seleccionado (campos del panel). Lo inválido no cambia nada: avisa y el campo vuelve a lo
// que había.
function ponerDato(campo, v) {
  const els = seleccionados(), repintar = () => { clavePanel = ''; render(); };
  const poner = (objetivo, igual, f, ordenar = false) => {
    if (!objetivo.length || objetivo.every(igual)) return repintar();
    historial(); objetivo.forEach(f);
    if (ordenar) ordenarEspacios(new Set(objetivo.map(e => e.id))); else cambio();
    guardar(); repintar();
  };
  if (campo === 'valor') {
    const n = leerValor(v);
    if (Number.isNaN(n)) { aviso('Valor inválido: escribe un número mayor o igual a 0 (10.000 · 1,5 · 2 M)'); return repintar(); }
    // el valor suma una línea a la caja: puede cambiar su tamaño y pedir espacio
    return poner(els.filter(e => e.tipo === 'caja' || e.tipo === 'nota'), e => n === null ? !('valor' in e) : e.valor === n,
      e => { if (n === null) delete e.valor; else e.valor = n; }, true);
  }
  if (campo === 'url') {
    let u = String(v ?? '').trim();
    if (u && !/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u; // «ejemplo.com» → https://ejemplo.com
    if (u && !urlOk(u)) { aviso('El enlace tiene que empezar con https:// o http://'); return repintar(); }
    return poner(els.filter(e => ['caja', 'nota', 'texto', 'imagen'].includes(e.tipo)), e => (e.url || '') === u,
      e => { if (u) e.url = u; else delete e.url; });
  }
  if (campo === 'tasa') {
    const mostrar = v === true || v === 'true';
    return poner(els.filter(tasaPosible), e => (e.tasa !== false) === mostrar, e => { if (mostrar) delete e.tasa; else e.tasa = false; });
  }
}
panel.addEventListener('change', ev => {
  const t = ev.target, k = t && t.dataset && t.dataset.entrada; if (!k) return;
  ponerCampo(k, t.type === 'checkbox' ? String(t.checked) : t.value);
  const a = document.activeElement;
  if (!a || a === document.body) setTimeout(enfocarSumidero, 0);
});
let campoLibre = 'color';
panel.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.libre) { campoLibre = b.dataset.libre; const o = $('colorOculto'); o.value = /^#[0-9a-f]{6}$/i.test(E.estilo[campoLibre] || '') ? E.estilo[campoLibre] : '#6aa2ff'; o.click(); return; }
  setTimeout(enfocarSumidero, 0);
  if (b.dataset.acc) return accionPanel(b.dataset.acc);
  if (b.dataset.campo) ponerCampo(b.dataset.campo, b.dataset.v);
});
$('colorOculto').addEventListener('change', ev => { ponerCampo(campoLibre, ev.target.value); ev.target.blur(); });

// ───────────────────────── deshacer ─────────────────────────
function deshacer() { if (E.editando) terminarEdicion(); if (!E.pilaDeshacer.length) return aviso('No hay nada para deshacer'); E.pilaRehacer.push(foto()); E.doc.elementos = JSON.parse(E.pilaDeshacer.pop()); recortarPilas(); cambio(); limpiarSel(); render(); guardar(); aviso('Deshecho · ⌘Y rehace'); }
function rehacer() { if (E.editando) terminarEdicion(); if (!E.pilaRehacer.length) return aviso('No hay nada para rehacer'); E.pilaDeshacer.push(foto()); E.doc.elementos = JSON.parse(E.pilaRehacer.pop()); recortarPilas(); cambio(); limpiarSel(); render(); guardar(); aviso('Rehecho'); }

// ───────────────────────── vista ─────────────────────────
// Zoom y posición para ver todo el diagrama (entre 20 % y 150 %).
export function ajustar() {
  const b = limites(), W = zona.clientWidth, H = zona.clientHeight;
  if (!b) { E.vista = { x: W / 2, y: H / 2, z: 1 }; return; }
  const z = Math.max(0.2, Math.min(1.5, Math.min((W - 120) / (b.w || 1), (H - 120) / (b.h || 1))));
  E.vista = { z, x: W / 2 - (b.x + b.w / 2) * z, y: H / 2 - (b.y + b.h / 2) * z };
}
let tZoom = null;
function zoomEn(sx, sy, z) {
  const vista = E.vista;
  guardarVista();
  z = Math.max(0.1, Math.min(5, z));
  clearTimeout(tZoom); tZoom = setTimeout(() => guardarConfig({ zoomInicial: Math.round(E.vista.z * 100) / 100 }), 800);
  vista.x = sx - (sx - vista.x) * z / vista.z; vista.y = sy - (sy - vista.y) * z / vista.z; vista.z = z;
  pedirVista();
}
const aMundo = ev => { const r = zonaRect(); return [r1((ev.clientX - r.left - E.vista.x) / E.vista.z), r1((ev.clientY - r.top - E.vista.y) / E.vista.z)]; };

// ───────────────────────── edición de texto ─────────────────────────
function editar(e) {
  if (!e || e.tipo === 'trazo' || e.tipo === 'imagen') return;
  terminarEdicion();
  // recién creado para escribirle: la foto de antes es la de antes de crearlo (crear + escribir = un solo ⌘Z)
  E.editando = e; antesEdicion = creado && creado.e === e ? creado.antes : foto(); creado = null; E.sel = new Set([e.id]);
  editor.value = e.texto || '';
  editor.style.display = 'block';
  render();
  // el foco va después del mousedown del lienzo, que si no se lo roba
  setTimeout(() => { if (E.editando === e) { editor.focus(); editor.select(); } }, 0);
}
// Pone el campo de texto (#editor) encima del elemento que se está escribiendo, con su letra y su zoom.
function colocarEditor() {
  const e = E.editando, z = E.vista.z, s = editor.style, r = zonaRect();
  const tam = e.tam || BASE[e.tipo] || 16, peso = e.negrita ? 700 : (e.tipo === 'caja' || e.tipo === 'flecha' ? 500 : 400);
  s.fontSize = tam * z + 'px'; s.fontWeight = peso;
  s.textAlign = e.tipo === 'caja' || e.tipo === 'flecha' ? 'center' : 'left';
  s.background = 'transparent';
  let x, y, w, h;
  if (e.tipo === 'caja') {
    const v = tamVisible(e), ancho = v.w * factorDe(e) - PAD.caja[0], ls = Math.max(1, partir(editor.value, ancho, tam, peso).length);
    w = ancho; h = ls * tam * 1.3; x = e.x + (v.w - ancho) / 2; y = e.y + v.h / 2 - h / 2;
    const mv = medidaTexto(e); if (mv.valor) y -= mv.tamValor * 1.3 / 2; // el valor va debajo: el texto sube media línea
    s.color = e.relleno && e.relleno !== 'none' ? tintaSobre(e.relleno) : OSCURO.texto;
  } else if (e.tipo === 'nota') {
    const v = tamVisible(e); x = e.x + 14; y = e.y + 14; w = v.w - 28; h = v.h - 28; s.color = tintaSobre(e.color || '#f5d565');
  } else if (e.tipo === 'marco') {
    s.fontSize = 14 * z + 'px'; s.fontWeight = 700;
    x = e.x + 14; y = e.y + 24 - 14 * 0.95; w = Math.max(160, Math.min(e.w - 28, medir(editor.value, 14, 700) + 40)); h = 14 * 1.3; s.color = legible(e.color, OSCURO);
  } else if (e.tipo === 'texto') {
    const ls = editor.value.split('\n');
    x = e.x; y = e.y; w = Math.max(60, ...ls.map(l => medir(l, tam, peso) + tam)); h = ls.length * tam * 1.3; s.color = legible(e.color, OSCURO);
  } else {
    const [a, b] = extremos(e);
    w = Math.max(80, medir(editor.value, tam, peso) + 24); h = tam * 1.3; x = (a[0] + b[0]) / 2 - w / 2; y = (a[1] + b[1]) / 2 - h / 2;
    s.color = OSCURO.texto; s.background = '#121317';
  }
  s.left = r.left + E.vista.x + x * z + 'px'; s.top = r.top + E.vista.y + y * z + 'px';
  s.width = w * z + 'px'; s.height = h * z + 'px';
}
editor.addEventListener('input', () => { if (E.editando) { E.editando.texto = editor.value; cambio(); render(); } });
export function terminarEdicion() {
  if (!E.editando) return;
  const e = E.editando; E.editando = null;
  e.texto = editor.value;
  editor.style.display = 'none'; editor.blur(); setTimeout(enfocarSumidero, 0);
  if (e.tipo === 'texto' && !e.texto.trim()) { E.doc.elementos = E.doc.elementos.filter(x => x !== e); E.sel.delete(e.id); }
  cambio();
  if (foto() !== antesEdicion) { if (E.doc.elementos.includes(e)) ordenarEspacios(new Set([e.id])); historial(antesEdicion); guardar(); }
  render();
}
editor.addEventListener('blur', () => setTimeout(() => { if (E.editando && document.activeElement !== editor) terminarEdicion(); }, 0));

// ───────────────────────── herramientas ─────────────────────────
const CURSORES = { sel: 'default', lapiz: 'crosshair', borrador: 'cell', flecha: 'crosshair', caja: 'crosshair', nota: 'copy', texto: 'text', marco: 'crosshair' };
export function ponerHerramienta(h) {
  E.herramienta = h;
  svg.style.cursor = CURSORES[h];
  if (h !== 'sel') E.sel.clear();
  render();
}
// Con editarDespues, el paso de deshacer no se guarda acá sino al terminar de escribir (terminarEdicion), y solo si
// algo cambió: doble clic en vacío + Esc no deja entradas ni borra el rehacer.
let creado = null;
function nuevo(e, editarDespues = false) {
  const antes = foto(); e.id = nid(); E.doc.elementos.push(e); cambio(); E.sel = new Set([e.id]);
  if (editarDespues) creado = { e, antes }; else historial(antes);
  return e;
}
const tamNuevo = tipo => Math.round(BASE[tipo] * TAMANOS.find(x => x[0] === E.estilo.nivel)[1]);
// Le pone a un elemento nuevo el estilo actual.
function conEstilo(e) {
  const estilo = E.estilo;
  if (BASE[e.tipo]) { e.tam = tamNuevo(e.tipo); if (estilo.negrita) e.negrita = true; }
  if (['caja', 'flecha', 'trazo'].includes(e.tipo)) { e.grosor = estilo.grosor; if (estilo.punteada) e.punteada = true; }
  if (e.tipo === 'caja' && estilo.relleno) e.relleno = estilo.relleno;
  if (e.tipo === 'caja' && estilo.forma && estilo.forma !== 'rect') e.forma = estilo.forma;
  if (e.tipo === 'flecha' && estilo.ruta && estilo.ruta !== 'recta') e.ruta = estilo.ruta;
  return e;
}
// Borra esos ids y las flechas que llegan a ellos.
export function borrarIds(ids) { E.doc.elementos = E.doc.elementos.filter(e => !ids.has(e.id) && !(e.tipo === 'flecha' && (ids.has(e.desde) || ids.has(e.hasta)))); cambio(); }
function borrarSeleccion() {
  const ids = new Set(seleccionados().filter(e => !e.bloqueado).map(e => e.id));
  if (!ids.size) { if (E.sel.size) aviso('Está bloqueado: desbloquéalo en el panel para borrarlo'); return; }
  historial(); borrarIds(ids); ids.forEach(id => E.sel.delete(id)); render(); guardar();
}

// ───────────────────────── puntero ─────────────────────────
// Doble clic propio: el evento dblclick del navegador no llega fiable en el navegador de la app.
let ultimoClic = { t: 0, x: 0, y: 0 };
function esDobleClic(ev) {
  const ahora = performance.now();
  const doble = ahora - ultimoClic.t < 450 && Math.hypot(ev.clientX - ultimoClic.x, ev.clientY - ultimoClic.y) < 8;
  ultimoClic = doble ? { t: 0, x: 0, y: 0 } : { t: ahora, x: ev.clientX, y: ev.clientY };
  return doble;
}
svg.addEventListener('pointerdown', ev => {
  cerrarMenus();
  // un clic en el lienzo le devuelve el teclado a la pizarra (si no, ⌘Z o las letras se quedan en un control)
  const activo = document.activeElement;
  if (activo && activo !== editor && activo !== document.body && activo !== sumidero) activo.blur();
  setTimeout(enfocarSumidero, 0); // después del mousedown, que se lleva el foco
  const doble = ev.button === 0 && !espacio && esDobleClic(ev);
  if (E.editando) { terminarEdicion(); if (E.herramienta === 'sel' && !doble) return; }
  const p = aMundo(ev);
  if (doble && E.herramienta === 'sel') {
    const asa = asaEn(p);
    if (asa && asa.cual === 'medio' && asa.e.ajuste) { ev.preventDefault(); historial(); delete asa.e.ajuste; cambio(); render(); guardar(); aviso('Flecha enderezada'); return; }
    const e = elementoEn(p);
    if (e && e.tipo !== 'trazo') { ev.preventDefault(); editar(e); return; }
    if (!e) { ev.preventDefault(); const t = nuevo(conEstilo({ tipo: 'texto', x: p[0], y: p[1] - 12, texto: '', color: E.estilo.color }), true); editar(t); return; }
  }
  svg.setPointerCapture(ev.pointerId);
  if (ev.button === 1 || espacio) { E.accion = { tipo: 'pan', sx: ev.clientX, sy: ev.clientY, vx: E.vista.x, vy: E.vista.y }; svg.style.cursor = 'grabbing'; return; }
  if (ev.button !== 0) return;
  switch (E.herramienta) {
    case 'sel': {
      const pb = papeleraEn(p);
      if (pb) { historial(); borrarIds(new Set([pb.id])); E.sel.delete(pb.id); E.hoverId = null; render(); guardar(); return; }
      const asa = asaEn(p);
      if (asa) { E.accion = { tipo: asa.cual === 'medio' ? 'medioFlecha' : 'puntaFlecha', e: asa.e, cual: asa.cual, antes: foto() }; return; }
      const cn = conectorEn(p);
      if (cn) { E.accion = { tipo: 'flecha', desde: cn.e.id, p0: cn.q, p1: p, conector: true }; E.hoverId = null; break; }
      const m = manija();
      if (m && Math.hypot(p[0] - m[0], p[1] - m[1]) < 10 / E.vista.z) { const e = porId([...E.sel][0]); E.accion = { tipo: 'redim', e, antes: foto(), ratio: e.h / (e.w || 1) }; return; }
      const e = elementoEn(p);
      if (e) {
        if (ev.shiftKey) { E.sel.has(e.id) ? E.sel.delete(e.id) : E.sel.add(e.id); }
        else if (!E.sel.has(e.id)) E.sel = new Set([e.id]);
        const antes = foto();
        if (ev.altKey) duplicar(true);
        const grupo = aMover();
        // ⌘+clic sobre un elemento con enlace lo abre al soltar, si no se arrastró (⌘ al arrastrar sigue siendo «sin imán»)
        const enlace = ev.metaKey && !ev.shiftKey && !ev.altKey && e.url ? e.url : null;
        E.accion = { tipo: 'mover', p0: p, antes, movido: ev.altKey, ids: grupo.map(x => x.id), orig: new Map(grupo.map(x => [x.id, posicion(x)])),
          caja: limites(grupo.filter(x => x.tipo !== 'flecha')), guias: [], enlace, sx: ev.clientX, sy: ev.clientY };
      } else {
        if (!ev.shiftKey) E.sel.clear();
        E.accion = { tipo: 'marco', p0: p, p1: p, base: new Set(E.sel) };
      }
      break;
    }
    case 'caja': E.accion = { tipo: 'caja', p0: p, p1: p }; break;
    case 'marco': E.accion = { tipo: 'crearMarco', p0: p, p1: p }; break;
    case 'nota': { const e = nuevo(conEstilo({ tipo: 'nota', x: p[0] - 20, y: p[1] - 20, w: 200, h: 150, texto: '', color: E.estilo.papel }), true); E.herramienta = 'sel'; svg.style.cursor = 'default'; editar(e); return; }
    case 'texto': { const e = nuevo(conEstilo({ tipo: 'texto', x: p[0], y: p[1] - 12, texto: '', color: E.estilo.color }), true); E.herramienta = 'sel'; svg.style.cursor = 'default'; editar(e); return; }
    case 'flecha': { const a = anclaEn(p); E.accion = { tipo: 'flecha', desde: a?.id || null, p0: p, p1: p }; break; }
    case 'lapiz': { historial(); const e = conEstilo({ id: nid(), tipo: 'trazo', puntos: [p], color: E.estilo.color }); E.doc.elementos.push(e); cambio(); E.accion = { tipo: 'dibujar', e }; break; }
    case 'borrador': { E.accion = { tipo: 'borrar', antes: foto(), algo: false }; borrarEn(p); break; }
  }
  render();
});
function borrarEn(p) { const e = elementoEn(p); if (e && !e.bloqueado) { borrarIds(new Set([e.id])); E.sel.delete(e.id); E.accion.algo = true; pedirRender(); } }

svg.addEventListener('pointermove', ev => {
  const p = aMundo(ev);
  ultimoPuntero = p;
  const accion = E.accion;
  if (!accion) {
    if (E.herramienta === 'sel' && !espacio) {
      const m = manija(), cn = conectorEn(p), pb = papeleraEn(p), bajo = elementoEn(p);
      const nh = cn ? cn.e.id : (pb ? pb.id : (bajo ? bajo.id : null));
      if (nh !== E.hoverId) { E.hoverId = nh; pedirUI(); } // solo cambia la interfaz (puntitos, papelera), no el dibujo
      svg.style.cursor = ev.metaKey && bajo && bajo.url ? 'pointer' : asaEn(p) ? 'grab' : pb ? 'pointer' : cn ? 'crosshair' : (m && Math.hypot(p[0] - m[0], p[1] - m[1]) < 10 / E.vista.z ? 'nwse-resize' : (bajo ? 'move' : 'default'));
    }
    if (E.herramienta === 'flecha') { const a = anclaEn(p), np = a ? resaltar(a) : ''; if (np !== E.previa) { E.previa = np; pedirUI(); } }
    return;
  }
  const k = 1 / E.vista.z;
  switch (accion.tipo) {
    case 'pan': E.vista.x = accion.vx + ev.clientX - accion.sx; E.vista.y = accion.vy + ev.clientY - accion.sy; pedirVista(); break;
    case 'mover': {
      // con un enlace en juego, hasta 4 px de pantalla sigue siendo un clic (no se mueve nada)
      if (accion.enlace && !accion.movido && Math.hypot(ev.clientX - accion.sx, ev.clientY - accion.sy) < 4) break;
      let dx = p[0] - accion.p0[0], dy = p[1] - accion.p0[1];
      if (!dx && !dy) break;
      accion.guias = [];
      // imán: los bordes y centros se alinean con los de otros elementos (⌘ al arrastrar lo apaga)
      if (accion.caja && !ev.metaKey) { const r = imanar(accion.caja, dx, dy, new Set(accion.ids)); dx = r.dx; dy = r.dy; accion.guias = r.guias; }
      accion.movido = true;
      for (const id of accion.ids) {
        const e = porId(id), o = accion.orig.get(id); if (!e || !o) continue;
        if (o.x != null) { e.x = r1(o.x + dx); e.y = r1(o.y + dy); }
        if (o.puntos) e.puntos = o.puntos.map(q => [r1(q[0] + dx), r1(q[1] + dy)]);
        if (o.p1 && !e.desde) e.p1 = [r1(o.p1[0] + dx), r1(o.p1[1] + dy)];
        if (o.p2 && !e.hasta) e.p2 = [r1(o.p2[0] + dx), r1(o.p2[1] + dy)];
      }
      pedirRender(); break;
    }
    case 'redim': {
      const e = accion.e;
      e.w = Math.max(e.tipo === 'marco' ? 120 : 30, r1(p[0] - e.x));
      if (e.tipo === 'imagen' && !ev.shiftKey) e.h = r1(e.w * accion.ratio); // la imagen mantiene la proporción (⇧ la libera)
      else e.h = Math.max(e.tipo === 'marco' ? 80 : 30, r1(p[1] - e.y));
      pedirRender(); break;
    }
    case 'puntaFlecha': {
      const X = moverPunta(accion.e, accion.cual, p), l = accion.e[accion.cual === 'desde' ? 'ladoDesde' : 'ladoHasta'];
      E.previa = X ? resaltar(X) + (l ? `<circle cx="${puntoLado(X, l)[0]}" cy="${puntoLado(X, l)[1]}" r="${6 * k}" fill="${ACENTO}"/>` : '') : '';
      pedirRender(); break;
    }
    case 'medioFlecha': {
      const e = accion.e, r = rutaFlecha(e, true), aj = [(p[0] - r.base[0]) * r.factor[0], (p[1] - r.base[1]) * r.factor[1]];
      if (Math.hypot(aj[0], aj[1]) < 6 / E.vista.z) delete e.ajuste; else e.ajuste = aj.map(r1);
      pedirRender(); break;
    }
    case 'crearMarco': {
      accion.p1 = p; const b = rect(accion.p0, p);
      E.previa = svgElemento({ tipo: 'marco', x: b.x, y: b.y, w: b.w, h: b.h, color: E.estilo.color, texto: '' }, OSCURO, false);
      pedirUI(); break;
    }
    case 'marco': {
      accion.p1 = p;
      const b = rect(accion.p0, p);
      E.sel = new Set(accion.base);
      for (const e of E.doc.elementos) { if (e.bloqueado) continue; const c = caja(e); if (c.x >= b.x && c.y >= b.y && c.x + c.w <= b.x + b.w && c.y + c.h <= b.y + b.h) E.sel.add(e.id); }
      E.previa = `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${ACENTO}" fill-opacity=".08" stroke="${ACENTO}" stroke-width="${k}"/>`;
      pedirUI(); break;
    }
    case 'caja': {
      accion.p1 = p; const b = rect(accion.p0, p);
      E.previa = svgElemento(conEstilo({ tipo: 'caja', x: b.x, y: b.y, w: b.w, h: b.h, color: E.estilo.color }), OSCURO, true);
      pedirUI(); break;
    }
    case 'flecha': {
      accion.p1 = p;
      const A = accion.desde && porId(accion.desde), B = anclaEn(p, accion.desde);
      const t = conEstilo({ tipo: 'flecha', desde: accion.desde, hasta: B?.id || null, p1: accion.p0, p2: p, color: accion.conector ? undefined : E.estilo.color });
      E.previa = (A ? resaltar(A) : '') + (B ? resaltar(B) : '') + svgElemento(t, OSCURO, true);
      pedirUI(); break;
    }
    case 'dibujar': {
      const pts = accion.e.puntos, u = pts[pts.length - 1];
      if (Math.hypot(p[0] - u[0], p[1] - u[1]) > 1.5 * k) { pts.push(p); pedirRender(); }
      break;
    }
    case 'borrar': borrarEn(p); break;
  }
});

svg.addEventListener('pointerup', ev => {
  const a = E.accion; E.accion = null; E.previa = '';
  if (!a) return;
  const z = E.vista.z;
  switch (a.tipo) {
    case 'pan': svg.style.cursor = espacio ? 'grab' : CURSORES[E.herramienta]; guardarVista(); break;
    case 'mover': if (a.movido) { if (!ev.metaKey) ordenarEspacios(new Set(a.ids)); historial(a.antes); guardar(); } else if (a.enlace) abrirEnlace(a.enlace); break;
    case 'redim': if (foto() !== a.antes) { ordenarEspacios(new Set([a.e.id])); historial(a.antes); guardar(); } break;
    case 'puntaFlecha': case 'medioFlecha': if (foto() !== a.antes) { historial(a.antes); guardar(); } break;
    case 'caja': {
      let b = rect(a.p0, a.p1);
      if (b.w < 10 / z || b.h < 10 / z) b = { x: a.p0[0] - 80, y: a.p0[1] - 40, w: 160, h: 80 };
      const e = nuevo(conEstilo({ tipo: 'caja', x: r1(b.x), y: r1(b.y), w: r1(b.w), h: r1(b.h), texto: '', color: E.estilo.color }), true);
      E.herramienta = 'sel'; svg.style.cursor = 'default'; editar(e); guardar(); return;
    }
    case 'flecha': {
      const B = anclaEn(a.p1, a.desde);
      if (!B && Math.hypot(a.p1[0] - a.p0[0], a.p1[1] - a.p0[1]) < (a.conector ? 30 : 12) / z) break;
      if (a.conector && !B) {
        // soltado en un espacio vacío: caja nueva con el estilo de la de origen, ya conectada y lista para escribir
        const src = porId(a.desde), base = src && src.tipo === 'caja' ? src : null;
        const antes = foto(); // el paso de deshacer lo guarda terminarEdicion (caja + flecha + texto juntos)
        const nueva = base ? { ...JSON.parse(JSON.stringify(base)), texto: '' } : conEstilo({ tipo: 'caja', color: E.estilo.color, texto: '' });
        Object.assign(nueva, { id: nid(), tipo: 'caja', w: base ? base.w : 160, h: base ? base.h : 80 });
        delete nueva.valor; delete nueva.url; // el estilo sí, los datos de la otra caja no
        nueva.x = r1(a.p1[0] - nueva.w / 2); nueva.y = r1(a.p1[1] - nueva.h / 2);
        E.doc.elementos.push(nueva, { id: nid(), tipo: 'flecha', desde: a.desde, hasta: nueva.id, texto: '', grosor: 2 }); cambio();
        E.sel = new Set([nueva.id]); creado = { e: nueva, antes }; editar(nueva); guardar(); return;
      }
      const e = conEstilo({ tipo: 'flecha', desde: a.desde, hasta: B?.id || null, color: a.conector ? undefined : E.estilo.color, texto: '' });
      if (!a.desde) e.p1 = a.p0;
      if (!B) e.p2 = a.p1;
      nuevo(e); E.sel.clear(); guardar(); break;
    }
    case 'crearMarco': {
      let b = rect(a.p0, a.p1);
      if (b.w < 40 / z || b.h < 40 / z) b = { x: a.p0[0], y: a.p0[1], w: 480, h: 320 };
      const e = nuevo({ tipo: 'marco', x: r1(b.x), y: r1(b.y), w: r1(b.w), h: r1(b.h), texto: '', color: E.estilo.color }, true);
      E.herramienta = 'sel'; svg.style.cursor = 'default'; editar(e); guardar(); return;
    }
    case 'dibujar': if (a.e.puntos.length) { a.e.puntos = simplificar(a.e.puntos, 0.75 / z); cambio(); guardar(); } break;
    case 'borrar': if (a.algo) { historial(a.antes); guardar(); } break;
  }
  render();
});

svg.addEventListener('wheel', ev => {
  ev.preventDefault();
  if (E.editando) terminarEdicion();
  const r = zonaRect();
  if (ev.ctrlKey || ev.metaKey) zoomEn(ev.clientX - r.left, ev.clientY - r.top, E.vista.z * Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.002)));
  else { E.vista.x -= ev.deltaX; E.vista.y -= ev.deltaY; pedirVista(); }
  guardarVista();
}, { passive: false });

// ───────────────────────── acciones ─────────────────────────
// enSitio: ⌥+arrastrar (la copia nace en el mismo lugar, queda seleccionada y es la que se mueve; el paso de deshacer
// lo guarda el movimiento)
function duplicar(enSitio = false) {
  if (!E.sel.size) return;
  if (!enSitio) historial();
  const mapa = new Map(), nuevos = [], d = enSitio ? 0 : 24;
  for (const id of E.sel) mapa.set(id, nid());
  for (const e0 of seleccionados()) {
    const e = JSON.parse(JSON.stringify(e0)); e.id = mapa.get(e0.id);
    if ('x' in e) { e.x += d; e.y += d; }
    if (e.tipo === 'trazo') e.puntos = e.puntos.map(q => [q[0] + d, q[1] + d]);
    if (e.tipo === 'flecha') {
      if (mapa.has(e.desde)) e.desde = mapa.get(e.desde); else if (!e.desde && e.p1) e.p1 = [e.p1[0] + d, e.p1[1] + d];
      if (mapa.has(e.hasta)) e.hasta = mapa.get(e.hasta); else if (!e.hasta && e.p2) e.p2 = [e.p2[0] + d, e.p2[1] + d];
    }
    nuevos.push(e);
  }
  E.doc.elementos.push(...nuevos); cambio(); E.sel = new Set(nuevos.map(e => e.id)); render(); guardar();
}
let ultimoPuntero = null; // último punto del puntero sobre el lienzo (ahí se pega)
function ordenarTodo() {
  const antes = foto();
  ordenarEspacios(null, true);
  if (foto() === antes) return aviso('Ya estaba ordenado');
  historial(antes); render(); guardar(); aviso('Espacios ordenados · ⌘Z lo deshace');
}
// alinear y repartir: lo seleccionado que tiene x, y y no está bloqueado (2 o más; 3 o más para repartir)
const alineables = () => seleccionados().filter(e => CON_XY.includes(e.tipo) && !e.bloqueado);
function alinearSeleccion(modo) {
  const els = alineables(); if (els.length < 2) return;
  historial(); alinear(els, modo); cambio(); render(); guardar();
}
function repartirSeleccion(eje) {
  const els = alineables(); if (els.length < 3) return;
  historial(); repartir(els, eje); cambio(); render(); guardar();
}
function capas(alFrente) {
  const ids = E.sel; if (!ids.size) return;
  historial();
  const mov = E.doc.elementos.filter(e => ids.has(e.id)), resto = E.doc.elementos.filter(e => !ids.has(e.id));
  E.doc.elementos = alFrente ? [...resto, ...mov] : [...mov, ...resto]; cambio();
  render(); guardar(); aviso(alFrente ? 'Al frente' : 'Atrás');
}
function bloquear() {
  const els = seleccionados(); if (!els.length) return;
  historial();
  const poner = !els.every(e => e.bloqueado);
  els.forEach(e => { if (poner) e.bloqueado = true; else delete e.bloqueado; });
  cambio(); render(); guardar(); aviso(poner ? 'Bloqueado: no se mueve ni se borra' : 'Desbloqueado');
}
// Acomodar como árbol lo seleccionado (ver acomodar en espacios.js): un solo paso de deshacer, y después los espacios
// de lo movido para que no quede encima de lo que no estaba seleccionado.
function acomodarSeleccion(dir = 'der') {
  const els = seleccionados().filter(e => ANCLABLES.includes(e.tipo) && !e.bloqueado);
  if (els.length < 2) { aviso('Selecciona 2 o más cajas para acomodarlas (⌘A selecciona todo)'); return false; }
  const antes = foto();
  ordenarEspacios(new Set(acomodar(els, dir)));
  if (foto() === antes) { aviso('Ya estaba acomodado'); return false; }
  historial(antes); render(); guardar();
  aviso((dir === 'abajo' ? 'Acomodado de arriba abajo' : 'Acomodado de izquierda a derecha') + ' · ⌘Z lo deshace');
  return true;
}
// Enlace de un elemento (⌘+clic): solo http(s), en otra pestaña y sin acceso a esta (noopener).
function abrirEnlace(url) {
  if (!urlOk(url)) return false;
  window.open(url, '_blank', 'noopener');
  return true;
}
// Botones de acción del panel (data-acc).
function accionPanel(a) {
  if (a === 'acomodar-der') return acomodarSeleccion('der');
  if (a === 'acomodar-abajo') return acomodarSeleccion('abajo');
  if (a === 'enderezar') { historial(); seleccionados().forEach(e => { delete e.ajuste; delete e.ladoDesde; delete e.ladoHasta; }); cambio(); render(); guardar(); return; }
  if (a === 'duplicar') return duplicar();
  if (a === 'borrar') return borrarSeleccion();
  if (a === 'frente') return capas(true);
  if (a === 'fondo') return capas(false);
  if (a === 'bloquear') return bloquear();
  if (a === 'rep-h') return repartirSeleccion('h');
  if (a === 'rep-v') return repartirSeleccion('v');
  if (a.startsWith('al-')) return alinearSeleccion(a);
}

// ───────────────────────── copiar, cortar, pegar e imágenes ─────────────────────────
// Campo invisible que tiene el teclado mientras se usa el lienzo: en WebKit ⌘C, ⌘X y ⌘V solo se activan si hay un
// campo de texto con algo seleccionado.
const sumidero = $('sumidero');
// Campos donde se escribe de verdad (título, nombres de perfil, el texto de un elemento): conservan su deshacer,
// copiar y pegar propios.
const esCampoTexto = t => t !== sumidero && (t === editor || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && ['text', 'search', 'url', 'number', ''].includes(t.type)));
// Deja el teclado en el campo invisible, con su espacio seleccionado (así WebKit habilita copiar, cortar y pegar).
function enfocarSumidero() {
  if (E.editando) return;
  const a = document.activeElement;
  if (a && a !== document.body && a !== sumidero && (esCampoTexto(a) || a.closest('.menu, .perfiles, .atajos'))) return;
  sumidero.value = ' '; sumidero.focus({ preventScroll: true }); sumidero.select();
}
sumidero.addEventListener('input', () => { sumidero.value = ' '; sumidero.select(); });
sumidero.addEventListener('blur', () => setTimeout(() => { if (document.activeElement === document.body && document.hasFocus()) enfocarSumidero(); }, 0));
// La selección más el contenido de sus marcos; las flechas que quedan con un extremo afuera se copian sueltas.
function paraCopiar() {
  const ids = new Set();
  for (const e of seleccionados()) { ids.add(e.id); if (e.tipo === 'marco') contenidos(e).forEach(x => ids.add(x.id)); }
  for (const e of E.doc.elementos) if (e.tipo === 'flecha' && ids.has(e.desde) && ids.has(e.hasta)) ids.add(e.id);
  return E.doc.elementos.filter(e => ids.has(e.id)).map(e => {
    const c = JSON.parse(JSON.stringify(e));
    if (c.tipo === 'flecha') { const [a, b] = extremos(e); if (c.desde && !ids.has(c.desde)) { c.desde = null; c.p1 = a.map(r1); delete c.ladoDesde; } if (c.hasta && !ids.has(c.hasta)) { c.hasta = null; c.p2 = b.map(r1); delete c.ladoHasta; } }
    delete c.bloqueado;
    return c;
  });
}
// Lo copiado se guarda también en un portapapeles propio, compartido entre pizarras (mismo navegador), porque el
// navegador de Gentle Shell no siempre convierte ⌘C/⌘V en copiar y pegar.
function copiarSeleccion(cortar = false, clipboardData = null) {
  if (!E.sel.size) return false;
  const els = paraCopiar(), texto = JSON.stringify({ pizarra: 1, elementos: els });
  recordar.poner('pizarra.portapapeles', texto);
  if (clipboardData) clipboardData.setData('text/plain', texto);
  else try { navigator.clipboard && navigator.clipboard.writeText(texto).catch(() => { }); } catch { }
  if (cortar) { borrarSeleccion(); aviso('Cortado · ⌘V lo pega'); }
  else aviso(els.length === 1 ? 'Copiado · ⌘V lo pega aquí o en otra pizarra' : `${els.length} elementos copiados · ⌘V los pega`);
  return true;
}
let ultimoPegado = 0;
document.addEventListener('copy', ev => {
  if (esCampoTexto(ev.target) || E.editando || !E.sel.size) return;
  ev.preventDefault(); copiarSeleccion(false, ev.clipboardData);
});
document.addEventListener('cut', ev => {
  if (esCampoTexto(ev.target) || E.editando || !E.sel.size) return;
  ev.preventDefault(); copiarSeleccion(true, ev.clipboardData);
});
const esDeLaPizarra = d => d && d.pizarra === 1 && Array.isArray(d.elementos); // { pizarra: 1, elementos } de copiarSeleccion
// Pegar varias veces seguidas corre cada copia 20 px más; la cuenta vuelve a cero 4 s después del último pegado.
let pegadasSeguidas = 0, tPegadas = null;
function pegarSeguido(els) { pegar(els); pegadasSeguidas++; clearTimeout(tPegadas); tPegadas = setTimeout(() => pegadasSeguidas = 0, 4000); }
function pegarPropio() {
  const txt = recordar.leer('pizarra.portapapeles'); if (!txt) return aviso('No hay nada copiado');
  try { const d = JSON.parse(txt); if (esDeLaPizarra(d)) pegarSeguido(d.elementos); } catch { }
}
function puntoPegado() {
  const r = zonaRect(), c = [(r.width / 2 - E.vista.x) / E.vista.z, (r.height / 2 - E.vista.y) / E.vista.z];
  return ultimoPuntero || c;
}
// Pega elementos (de esta u otra pizarra) bajo el puntero, con ids nuevos y las flechas entre ellos.
function pegar(els) {
  // lo pegado viene de afuera (otra pizarra, otra app): se limpia antes de usarlo
  els = normalizar({ elementos: JSON.parse(JSON.stringify(els)) }).elementos;
  const mapa = new Map(els.map(e => [e.id, nid()]));
  const sinFlechas = els.filter(e => e.tipo !== 'flecha');
  const cs = sinFlechas.map(e => e.tipo === 'trazo' ? caja(e) : { x: e.x, y: e.y, w: e.w || 0, h: e.h || 0 });
  const bx = cs.length ? Math.min(...cs.map(c => c.x)) : 0, by = cs.length ? Math.min(...cs.map(c => c.y)) : 0;
  const bw = cs.length ? Math.max(...cs.map(c => c.x + c.w)) - bx : 0, bh = cs.length ? Math.max(...cs.map(c => c.y + c.h)) - by : 0;
  const q = puntoPegado(), dx = q[0] - (bx + bw / 2) + pegadasSeguidas * 20, dy = q[1] - (by + bh / 2) + pegadasSeguidas * 20;
  historial();
  const nuevos = els.map(e0 => {
    const e = JSON.parse(JSON.stringify(e0)); e.id = mapa.get(e0.id) || nid();
    if (e.x != null) { e.x = r1(e.x + dx); e.y = r1(e.y + dy); }
    if (e.puntos) e.puntos = e.puntos.map(p => [r1(p[0] + dx), r1(p[1] + dy)]);
    if (e.tipo === 'flecha') {
      e.desde = e.desde && mapa.get(e.desde) || null; e.hasta = e.hasta && mapa.get(e.hasta) || null;
      if (e.p1) e.p1 = [r1(e.p1[0] + dx), r1(e.p1[1] + dy)]; if (e.p2) e.p2 = [r1(e.p2[0] + dx), r1(e.p2[1] + dy)];
    }
    return e;
  });
  E.doc.elementos.push(...normalizar({ elementos: nuevos }).elementos); cambio();
  E.sel = new Set(nuevos.map(e => e.id)); E.herramienta = 'sel'; ordenarEspacios(new Set(nuevos.map(e => e.id)));
  render(); guardar();
}
document.addEventListener('paste', ev => {
  if (esCampoTexto(ev.target) || E.editando) return;
  ultimoPegado = Date.now();
  const dt = ev.clipboardData; if (!dt) return;
  const imgs = [...dt.files].filter(f => f.type.startsWith('image/'));
  if (imgs.length) { ev.preventDefault(); imgs.forEach((f, i) => insertarImagen(f, i * 30)); return; }
  const txt = dt.getData('text/plain');
  let datos = null; try { datos = JSON.parse(txt); } catch { }
  if (esDeLaPizarra(datos)) { ev.preventDefault(); pegarSeguido(datos.elementos); return; }
  if (txt && txt.trim()) {
    ev.preventDefault();
    const q = puntoPegado();
    nuevo(conEstilo({ tipo: 'texto', x: r1(q[0]), y: r1(q[1]), texto: txt.trim().slice(0, 2000), color: E.estilo.color }));
    E.herramienta = 'sel'; render(); guardar();
  }
});
// Imagen: se achica si es muy grande, se sube al servidor (una vez por contenido) y queda en el lienzo.
async function insertarImagen(archivo, corrimiento = 0, punto = null) {
  try {
    const bmp = await createImageBitmap(archivo);
    let w = bmp.width, h = bmp.height, blob = archivo;
    if (Math.max(w, h) > 1800 || archivo.size > 2e6) {
      const k = Math.min(1, 1800 / Math.max(w, h)), c = document.createElement('canvas');
      c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88)); w = c.width; h = c.height;
    }
    const r = await fetch('/api/imagen', { method: 'POST', headers: { 'X-Pizarra': '1', 'Content-Type': blob.type || 'image/png' }, body: blob });
    const j = await r.json(); if (!r.ok) throw new Error(j.error);
    const k = Math.min(1, 480 / w), W = r1(w * k), H = r1(h * k), q = punto || puntoPegado();
    nuevo({ tipo: 'imagen', src: j.src, x: r1(q[0] - W / 2 + corrimiento), y: r1(q[1] - H / 2 + corrimiento), w: W, h: H });
    E.herramienta = 'sel'; render(); guardar();
  } catch (err) { aviso('No se pudo agregar la imagen'); }
}
svg.addEventListener('dragover', ev => { if ([...ev.dataTransfer.items].some(i => i.kind === 'file')) ev.preventDefault(); });
svg.addEventListener('drop', ev => {
  const imgs = [...ev.dataTransfer.files].filter(f => f.type.startsWith('image/')); if (!imgs.length) return;
  ev.preventDefault(); const p = aMundo(ev);
  imgs.forEach((f, i) => insertarImagen(f, i * 30, p));
});
$('btnImagen').onclick = () => $('archivoImagen').click();
$('archivoImagen').onchange = ev => { [...ev.target.files].forEach((f, i) => insertarImagen(f, i * 30)); ev.target.value = ''; ev.target.blur(); };

// ───────────────────────── menús de la barra ─────────────────────────
export function cerrarMenus(volverFoco = false) {
  if (!$('menuExp').hidden) { $('menuExp').hidden = true; $('btnExp').setAttribute('aria-expanded', 'false'); if (volverFoco) $('btnExp').focus(); }
  if (!$('atajos').hidden) { $('atajos').hidden = true; $('btnAyuda').setAttribute('aria-expanded', 'false'); if (volverFoco) $('btnAyuda').focus(); }
  if (!$('historial').hidden) { $('historial').hidden = true; $('btnHist').setAttribute('aria-expanded', 'false'); if (volverFoco) $('btnHist').focus(); }
  if (!$('perfiles').hidden) { $('perfiles').hidden = true; renombrando = null; $('btnPerfil').setAttribute('aria-expanded', 'false'); if (volverFoco) $('btnPerfil').focus(); }
}
function alternar(idPanel, idBoton) {
  const abierto = $(idPanel).hidden;
  cerrarMenus();
  $(idPanel).hidden = !abierto; $(idBoton).setAttribute('aria-expanded', String(abierto));
  if (abierto && idPanel === 'menuExp') $('menuExp').querySelector('button').focus();
}
$('btnExp').onclick = ev => { ev.stopPropagation(); alternar('menuExp', 'btnExp'); };
$('btnAyuda').onclick = ev => { ev.stopPropagation(); alternar('atajos', 'btnAyuda'); };
$('btnPerfil').onclick = ev => { ev.stopPropagation(); renombrando = null; pintarPerfiles(); alternar('perfiles', 'btnPerfil'); };
document.addEventListener('click', ev => { if (!ev.target.closest('.menu, .atajos, .perfiles, #btnExp, #btnAyuda, #btnPerfil, #btnHist')) cerrarMenus(); });
$('btnOrdenar').onclick = () => ordenarTodo();
$('btnHist').onclick = ev => { ev.stopPropagation(); alternar('historial', 'btnHist'); if (!$('historial').hidden) pintarHistorial(); };
$('historial').addEventListener('click', ev => {
  ev.stopPropagation();
  const b = ev.target.closest('button[data-v]'); if (!b) return;
  restaurarVersion(b.dataset.v);
});
$('menuExp').addEventListener('keydown', ev => {
  const items = [...$('menuExp').querySelectorAll('button')], i = items.indexOf(document.activeElement);
  if (ev.key === 'ArrowDown') { ev.preventDefault(); items[(i + 1) % items.length].focus(); }
  if (ev.key === 'ArrowUp') { ev.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
});

// ───────────────────────── teclado ─────────────────────────
// ⌘Z / ⌘Y (y ⇧⌘Z) en fase de captura: llegan aunque el foco esté en un botón, el selector de color o un menú.
// Solo los campos de texto (título, nombres de perfil, texto que se está escribiendo) conservan su deshacer propio.
document.addEventListener('keydown', ev => {
  if (!(ev.metaKey || ev.ctrlKey) || ev.altKey) return;
  const k = ev.key.toLowerCase();
  if (k !== 'z' && k !== 'y') return;
  if (esCampoTexto(ev.target)) return;
  ev.preventDefault(); ev.stopPropagation();
  if (k === 'y' || ev.shiftKey) rehacer(); else deshacer();
}, true);
document.addEventListener('keydown', ev => {
  if (E.editando) {
    if (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.metaKey || ev.ctrlKey)) || (ev.key === 'Enter' && E.editando.tipo === 'flecha')) { ev.preventDefault(); terminarEdicion(); }
    return;
  }
  if (ev.key === 'Escape' && (!$('menuExp').hidden || !$('atajos').hidden || !$('perfiles').hidden || !$('historial').hidden)) { cerrarMenus(true); return; }
  if ((ev.metaKey || ev.ctrlKey) && !ev.altKey && !ev.shiftKey && ev.key.toLowerCase() === 'f') { ev.preventDefault(); abrirBusqueda(); return; }
  if (ev.target.tagName === 'INPUT') {
    // Esc en un campo del panel (Valor, Enlace) lo deja como estaba
    if (ev.key === 'Escape' && ev.target.dataset && ev.target.dataset.entrada && ev.target.defaultValue != null) ev.target.value = ev.target.defaultValue;
    if (ev.key === 'Enter' || ev.key === 'Escape') ev.target.blur();
    return;
  }
  // en el campo invisible las teclas no escriben: son atajos
  if (ev.target === sumidero && !ev.metaKey && !ev.ctrlKey && (ev.key.length === 1 || ['Backspace', 'Delete', 'Enter'].includes(ev.key))) ev.preventDefault();
  const m = ev.metaKey || ev.ctrlKey, k = ev.key.toLowerCase();
  if (m && k === 'z') { ev.preventDefault(); ev.shiftKey ? rehacer() : deshacer(); return; }
  if (m && k === 'y') { ev.preventDefault(); rehacer(); return; }
  if (m && ev.shiftKey && k === 'a') { ev.preventDefault(); acomodarSeleccion('der'); return; }
  if (m && k === 'a') { ev.preventDefault(); E.herramienta = 'sel'; E.sel = new Set(E.doc.elementos.map(e => e.id)); render(); return; }
  if (m && k === 'd') { ev.preventDefault(); duplicar(); return; }
  if (m && k === 's') { ev.preventDefault(); guardarYa(); return; }
  if (m && k === 'b') { ev.preventDefault(); const con = seleccionados().filter(e => BASE[e.tipo]); ponerCampo('negrita', String(!(con.length ? con.every(e => e.negrita) : E.estilo.negrita))); return; }
  if (m && ev.shiftKey && k === 'c') { ev.preventDefault(); copiarImagen(); return; }
  if (m && !ev.shiftKey && (k === 'c' || k === 'x') && E.sel.size) { ev.preventDefault(); copiarSeleccion(k === 'x'); return; }
  if (m && !ev.shiftKey && k === 'v') {
    // se deja pasar el pegado normal (imágenes y texto de otras apps); si no llega, se pega lo copiado en la pizarra
    const t0 = Date.now(); setTimeout(() => { if (ultimoPegado < t0) pegarPropio(); }, 180);
    return;
  }
  if (m && ev.shiftKey && k === 'l') { ev.preventDefault(); bloquear(); return; }
  if (m && ev.shiftKey && k === 'o') { ev.preventDefault(); ordenarTodo(); return; }
  if (m && ev.key === ']') { ev.preventDefault(); capas(true); return; }
  if (m && ev.key === '[') { ev.preventDefault(); capas(false); return; }
  if (m) return;
  if (ev.target.closest && ev.target.closest('button') && (ev.key === 'Enter' || ev.key === ' ')) return;
  if (ev.key === 'Delete' || ev.key === 'Backspace') { borrarSeleccion(); return; }
  if (ev.key === ' ') { if (!espacio) { espacio = true; svg.style.cursor = 'grab'; } ev.preventDefault(); return; }
  if (ev.key === 'Escape') { E.sel.clear(); ponerHerramienta('sel'); return; }
  if (ev.key === 'Enter' && E.sel.size === 1) { ev.preventDefault(); editar(porId([...E.sel][0])); return; }
  if (ev.key === '?') { alternar('atajos', 'btnAyuda'); return; }
  if (ev.key === '1') { ajustar(); render(); guardarVista(); return; }
  const mapa = { z: 'texto', x: 'caja', c: 'flecha', v: 'borrador', b: 'lapiz', n: 'nota', m: 'sel', f: 'marco' };
  if (mapa[k]) ponerHerramienta(mapa[k]);
});
document.addEventListener('keyup', ev => { if (ev.key === ' ') { espacio = false; svg.style.cursor = CURSORES[E.herramienta]; } });

// ───────────────────────── buscar (⌘F) ─────────────────────────
// Caja de búsqueda en la barra de arriba: ↵ siguiente, ⇧↵ anterior, Esc cierra y le devuelve el teclado al lienzo.
// Cada paso selecciona el elemento y lo centra en la pantalla (el zoom no cambia, salvo que no entre). Mientras se
// escribe, las teclas no llegan a los atajos (las letras no cambian de herramienta).
let buscadoId = null;
const buscarTxt = $('buscarTxt');
function abrirBusqueda() {
  if (E.editando) terminarEdicion();
  cerrarMenus();
  $('buscador').hidden = false; $('btnBuscar').setAttribute('aria-expanded', 'true');
  buscarTxt.focus(); buscarTxt.select();
  pintarCuenta();
}
function cerrarBusqueda() {
  $('buscador').hidden = true; $('btnBuscar').setAttribute('aria-expanded', 'false');
  buscarTxt.blur(); enfocarSumidero();
}
function pintarCuenta(i = 0, n = 0) {
  $('buscarCuenta').textContent = !buscarTxt.value.trim() ? '' : n ? `${i} de ${n}` : 'Sin resultados';
}
// Centra la vista en un elemento; el zoom solo cambia si no entra en la pantalla (con 40 px de margen).
function centrarEn(e) {
  const b = e.tipo === 'flecha' ? limites([e]) : caja(e), W = zona.clientWidth, H = zona.clientHeight;
  let z = E.vista.z;
  if (b.w * z > W - 80 || b.h * z > H - 80) z = Math.max(0.1, Math.min(5, (W - 80) / (b.w || 1), (H - 80) / (b.h || 1)));
  E.vista = { z, x: W / 2 - (b.x + b.w / 2) * z, y: H / 2 - (b.y + b.h / 2) * z };
  guardarVista();
}
// d: 1 siguiente, -1 anterior, 0 el actual (si sigue coincidiendo) o el primero. Devuelve { actual, total, id, ids }.
function buscarPaso(d = 1) {
  const lista = coincidencias(buscarTxt.value, E.doc.elementos), n = lista.length;
  if (!n) { buscadoId = null; pintarCuenta(); return { actual: 0, total: 0, id: null, ids: [] }; }
  let i = lista.findIndex(e => e.id === buscadoId);
  i = i < 0 ? (d < 0 ? n - 1 : 0) : (i + d + n) % n;
  const e = lista[i]; buscadoId = e.id;
  E.herramienta = 'sel'; E.sel = new Set([e.id]); centrarEn(e); render();
  pintarCuenta(i + 1, n);
  return { actual: i + 1, total: n, id: e.id, ids: lista.map(x => x.id) };
}
buscarTxt.addEventListener('input', () => buscarPaso(0));
buscarTxt.addEventListener('keydown', ev => {
  ev.stopPropagation(); // que no lleguen a los atajos del documento (⌘Z del campo lo resuelve el propio campo)
  if (ev.key === 'Enter') { ev.preventDefault(); buscarPaso(ev.shiftKey ? -1 : 1); }
  else if (ev.key === 'Escape') { ev.preventDefault(); cerrarBusqueda(); }
  else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'f') { ev.preventDefault(); buscarTxt.select(); }
});
$('btnBuscar').onclick = ev => { ev.stopPropagation(); if ($('buscador').hidden) abrirBusqueda(); else cerrarBusqueda(); };
$('buscarSig').onclick = () => buscarPaso(1);
$('buscarAnt').onclick = () => buscarPaso(-1);
$('buscarCerrar').onclick = () => cerrarBusqueda();
// pz.buscar(q): escribe q en la caja (abriéndola) y va a la primera coincidencia
function buscar(q) { abrirBusqueda(); buscarTxt.value = String(q ?? ''); buscadoId = null; return buscarPaso(0); }

// ───────────────────────── exportar ─────────────────────────
const nombreArchivo = ext => slug(E.doc.titulo || 'diagrama', 'diagrama') + '.' + ext;
// Con algo seleccionado se exporta solo eso (más el contenido de sus marcos); si no, todo el diagrama.
async function svgExport() {
  const ids = E.sel.size ? new Set(paraCopiar().map(e => e.id)) : null;
  const els = ordenDibujo().filter(e => !ids || ids.has(e.id));
  const b = limites(els);
  if (!b) { aviso('El diagrama está vacío'); return null; }
  return armarSvg(els, b, $('expClaro').checked ? CLARO : OSCURO);
}
function descargar(blob, nombre) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  aviso('Descargado: ' + nombre);
}
// El SVG exportado pasado a un <canvas> (para PNG, PDF y copiar imagen), a la escala pedida.
function aLienzo(ex, escala) {
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = ex.w * escala; c.height = ex.h * escala;
      const g = c.getContext('2d'); g.scale(escala, escala); g.drawImage(img, 0, 0);
      ok(c);
    };
    img.onerror = mal;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ex.s);
  });
}
async function copiarImagen() {
  const ex = await svgExport(); if (!ex) return;
  try {
    const c = await aLienzo(ex, 2);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    aviso(E.sel.size ? 'Imagen de lo seleccionado copiada · pégala con ⌘V' : 'Imagen del diagrama copiada · pégala con ⌘V');
  } catch (err) { aviso('No se pudo copiar la imagen: usa Exportar → PNG'); }
}
async function exportar(formato) {
  cerrarMenus(true);
  if (formato === 'copiar') return copiarImagen();
  const ex = await svgExport(); if (!ex) return;
  if (formato === 'svg') return descargar(new Blob([ex.s], { type: 'image/svg+xml' }), nombreArchivo('svg'));
  const c = await aLienzo(ex, 2);
  if (formato === 'png') return c.toBlob(b => descargar(b, nombreArchivo('png')), 'image/png');
  const jpg = Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.95).split(',')[1]), ch => ch.charCodeAt(0));
  descargar(pdfConImagen(jpg, c.width, c.height, ex.w * 0.75, ex.h * 0.75), nombreArchivo('pdf'));
}

// ───────────────────────── arranque ─────────────────────────
document.querySelectorAll('nav [data-h]').forEach(b => b.onclick = () => ponerHerramienta(b.dataset.h));
$('deshacer').onclick = deshacer; $('rehacer').onclick = rehacer;
document.querySelectorAll('[data-exp]').forEach(b => b.onclick = () => exportar(b.dataset.exp));
$('expClaro').checked = recordar.leer('pizarra.expClaro') !== '0';
$('expClaro').onchange = () => recordar.poner('pizarra.expClaro', $('expClaro').checked ? '1' : '0');

// ───────────────────────── perfiles de estilo ─────────────────────────
// Un perfil guarda la configuración del panel derecho. Lo que se cambia en el panel se guarda solo en el perfil activo.
let perfilActivo = 'Predeterminado', renombrando = null, tPerfil = null;
function perfiles() { if (!E.config.perfiles || !Object.keys(E.config.perfiles).length) E.config.perfiles = { 'Predeterminado': { ...ESTILO_BASE } }; return E.config.perfiles; }
function guardarPerfiles() { clearTimeout(tPerfil); tPerfil = setTimeout(() => guardarConfig({ perfiles: E.config.perfiles, perfilActivo }), 300); }
function guardarPerfil() { perfiles()[perfilActivo] = { ...E.estilo }; pintarBotonPerfil(); if (!$('perfiles').hidden) pintarPerfiles(); guardarPerfiles(); }
function pintarBotonPerfil() { $('perfilNombre').textContent = perfilActivo; $('perfilPunto').style.setProperty('--c', E.estilo.color); $('btnPerfil').title = 'Perfil de estilo: ' + perfilActivo; }
function aplicarEstilo(e, est) {
  e.color = e.tipo === 'nota' ? est.papel : est.color;
  if (e.tipo === 'caja') { if (est.relleno == null) delete e.relleno; else e.relleno = est.relleno; }
  if (['caja', 'flecha', 'trazo'].includes(e.tipo)) { e.grosor = est.grosor; if (est.punteada) e.punteada = true; else delete e.punteada; }
  if (BASE[e.tipo]) { e.tam = Math.round(BASE[e.tipo] * (TAMANOS.find(x => x[0] === est.nivel) || TAMANOS[1])[1]); if (est.negrita) e.negrita = true; else delete e.negrita; }
  if (e.tipo === 'caja') { if (est.forma && est.forma !== 'rect') e.forma = est.forma; else delete e.forma; }
  if (e.tipo === 'flecha') { if (est.ruta && est.ruta !== 'recta') e.ruta = est.ruta; else delete e.ruta; }
}
function usarPerfil(nombre, aplicarASeleccion = true) {
  perfilActivo = nombre; E.estilo = { ...ESTILO_BASE, ...perfiles()[nombre] };
  const els = aplicarASeleccion ? seleccionados() : [];
  if (els.length) { historial(); els.forEach(e => aplicarEstilo(e, E.estilo)); cambio(); guardar(); }
  guardarPerfiles(); pintarBotonPerfil(); pintarPerfiles(); clavePanel = ''; render();
}
function pintarPerfiles() {
  const P = perfiles(), varios = Object.keys(P).length > 1;
  let h = '<h3>Perfiles de estilo</h3>';
  for (const n of Object.keys(P)) {
    const p = { ...ESTILO_BASE, ...P[n] }, act = n === perfilActivo, en = esc(n);
    if (renombrando === n) {
      h += `<div class="perfil activo"><input data-renombrar="${en}" value="${en}" maxlength="40" aria-label="Nuevo nombre para ${en}"><button class="mini" data-ok="${en}" aria-label="Guardar el nombre" title="Guardar">✓</button></div>`;
      continue;
    }
    const detalle = [p.nivel, (GROSORES.find(g => g[0] === p.grosor) || [, ''])[1], p.punteada ? 'punteada' : '', p.negrita ? 'negrita' : ''].filter(Boolean).join(' · ');
    h += `<div class="perfil${act ? ' activo' : ''}"><button class="usar" data-usar="${en}" aria-pressed="${act}" title="${act ? 'Perfil activo' : 'Usar este perfil'}"><span class="punto" style="--c:${esc(p.color)}"></span><span class="punto" style="--c:${esc(p.papel)}"></span><span class="n">${en}</span><small>${detalle}</small></button>` +
      `<button class="mini" data-ren="${en}" aria-label="Renombrar ${en}" title="Renombrar"><svg width="15" height="15" aria-hidden="true"><use href="#i-lapiz"/></svg></button>` +
      (varios ? `<button class="mini borrar" data-del="${en}" aria-label="Borrar ${en}" title="Borrar"><svg width="15" height="15" aria-hidden="true"><use href="#i-basura"/></svg></button>` : '') + '</div>';
  }
  h += `<form class="nuevo"><input id="perfilNuevo" placeholder="Nombre del perfil nuevo" aria-label="Nombre del perfil nuevo" maxlength="40"><button class="btn" type="submit">Crear</button></form>` +
    `<p class="ayudita">El perfil nuevo copia la configuración actual. Lo que cambies en el panel derecho se guarda solo en el perfil activo. Al elegir un perfil con elementos seleccionados, también se les aplica.</p>`;
  $('perfiles').innerHTML = h;
  const r = $('perfiles').querySelector('[data-renombrar]'); if (r) { r.focus(); r.select(); }
}
function renombrar(viejo, nuevo) {
  nuevo = (nuevo || '').trim().slice(0, 40); renombrando = null;
  const P = perfiles();
  if (nuevo && nuevo !== viejo && !(nuevo in P)) {
    const P2 = {}; for (const k of Object.keys(P)) P2[k === viejo ? nuevo : k] = P[k];
    E.config.perfiles = P2; if (perfilActivo === viejo) perfilActivo = nuevo;
    guardarPerfiles(); pintarBotonPerfil();
  }
  pintarPerfiles();
}
$('perfiles').addEventListener('click', ev => {
  ev.stopPropagation();
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.usar != null) return usarPerfil(b.dataset.usar);
  if (b.dataset.ren != null) { renombrando = b.dataset.ren; return pintarPerfiles(); }
  if (b.dataset.ok != null) return renombrar(b.dataset.ok, $('perfiles').querySelector('[data-renombrar]').value);
  if (b.dataset.del != null) {
    const P = perfiles(); delete P[b.dataset.del];
    if (perfilActivo === b.dataset.del) return usarPerfil(Object.keys(P)[0], false);
    guardarPerfiles(); pintarPerfiles();
  }
});
$('perfiles').addEventListener('submit', ev => {
  ev.preventDefault();
  let n = $('perfilNuevo').value.trim().slice(0, 40); if (!n) return $('perfilNuevo').focus();
  const P = perfiles(); let k = 2; const base = n; while (n in P) n = base + ' ' + k++;
  P[n] = { ...E.estilo }; perfilActivo = n; guardarPerfiles(); pintarBotonPerfil(); pintarPerfiles(); clavePanel = ''; render();
  aviso('Perfil «' + n + '» creado');
});
$('perfiles').addEventListener('keydown', ev => {
  ev.stopPropagation(); // que las letras no cambien de herramienta mientras se escribe un nombre
  const r = ev.target.dataset && ev.target.dataset.renombrar;
  if (r != null && ev.key === 'Enter') { ev.preventDefault(); renombrar(r, ev.target.value); }
  else if (r != null && ev.key === 'Escape') { renombrando = null; pintarPerfiles(); }
  else if (ev.key === 'Escape') cerrarMenus(true);
});

// ───────────────────────── escala de la interfaz y zoom ─────────────────────────
// Escala de la interfaz: de 70 % a 140 %, de a 10; se recuerda.
let escala = Math.min(1.4, Math.max(0.7, parseFloat(recordar.leer('pizarra.escala')) || 1));
function ponerEscala(v, guardarla = true) {
  escala = Math.round(Math.min(1.4, Math.max(0.7, v)) * 10) / 10;
  document.documentElement.style.setProperty('--escala', escala);
  $('escTxt').textContent = Math.round(escala * 100) + '%';
  $('escMenos').disabled = escala <= 0.7; $('escMas').disabled = escala >= 1.4;
  recordar.poner('pizarra.escala', String(escala));
  if (guardarla) guardarConfig({ escala });
  render();
}
$('escMas').onclick = () => ponerEscala(escala + 0.1);
$('escMenos').onclick = () => ponerEscala(escala - 0.1);
ponerEscala(escala, false);
$('zMas').onclick = () => zoomEn(zona.clientWidth / 2, zona.clientHeight / 2, E.vista.z * 1.2);
$('zMenos').onclick = () => zoomEn(zona.clientWidth / 2, zona.clientHeight / 2, E.vista.z / 1.2);
$('zAjustar').onclick = () => { ajustar(); render(); guardarVista(); };
$('titulo').addEventListener('input', () => { E.doc.titulo = $('titulo').value; document.title = (E.doc.titulo || 'Pizarra') + ' · Pizarra'; guardar(); });
window.addEventListener('resize', render);

// Para depurar y para las pruebas del agente en el navegador (con módulos, las funciones ya no son globales).
// No es una API para el usuario: puede cambiar con la pizarra.
window.pz = {
  get doc() { return E.doc; }, get vista() { return E.vista; }, set vista(v) { E.vista = v; },
  get sel() { return E.sel; }, set sel(v) { E.sel = v; }, get herramienta() { return E.herramienta; }, set herramienta(v) { E.herramienta = v; },
  get hoverId() { return E.hoverId; }, get editando() { return E.editando; }, get accion() { return E.accion; },
  get pilaDeshacer() { return E.pilaDeshacer; }, get pilaRehacer() { return E.pilaRehacer; }, get versionDoc() { return E.versionDoc; },
  render, pintarVista, pintarUI, ajustar, caja, tamVisible, rutaFlecha, extremos, conectores, papelera, asasFlecha, elementoEn,
  ordenarEspacios, ordenarTodo, pegar, deshacer, rehacer, editar, terminarEdicion, ponerCampo, accionPanel, guardarYa, svgExport,
  aLienzo, enfocarSumidero, normalizar,
  // fase 3
  acomodar: acomodarSeleccion, buscar, buscarPaso, abrirBusqueda, cerrarBusqueda, centrarEn, abrirEnlace,
  tasa: x => tasa(typeof x === 'string' ? porId(x) : x), etiquetaFlecha: x => etiquetaFlecha(typeof x === 'string' ? porId(x) : x), formatoValor,
};

if (!RUTA) location.href = '/';
else fetch('/api/config').then(r => r.json()).catch(() => ({})).then(c => {
  E.config = c || {};
  if (typeof E.config.escala === 'number') ponerEscala(E.config.escala, false);
  else if (escala !== 1) guardarConfig({ escala }); // pasa al archivo la escala que ya había elegido en este navegador
  const P = perfiles();
  perfilActivo = E.config.perfilActivo in P ? E.config.perfilActivo : Object.keys(P)[0];
  E.estilo = { ...ESTILO_BASE, ...P[perfilActivo] }; pintarBotonPerfil();
  cargar(true).then(() => enfocarSumidero());
});
