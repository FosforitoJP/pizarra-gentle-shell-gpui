// Estado compartido de la pizarra (sin DOM): el documento, la vista, la selección, lo que se está haciendo y las pilas
// de deshacer. Todos los módulos leen y escriben el mismo objeto E; en node las pruebas lo arman a mano.

export const ESTILO_BASE = { color: '#ececf1', papel: '#f5d565', relleno: null, grosor: 2, punteada: false, nivel: 'M', negrita: false, forma: 'rect', ruta: 'recta' };

export const E = {
  doc: { version: 1, titulo: '', elementos: [] },
  vista: { x: 0, y: 0, z: 1 },          // traslación y zoom del lienzo
  herramienta: 'sel',
  estilo: { ...ESTILO_BASE },           // estilo de lo próximo que se dibuje (el del perfil activo)
  sel: new Set(),                       // ids seleccionados
  pilaDeshacer: [], pilaRehacer: [],    // fotos del documento (JSON de los elementos)
  accion: null,                         // gesto en curso (mover, redimensionar, dibujar…)
  previa: '',                           // SVG provisorio del gesto en curso (marco de selección, caja nueva…)
  editando: null,                       // elemento cuyo texto se está escribiendo
  hoverId: null,                        // elemento bajo el mouse
  config: {},                           // config.json: escala, zoomInicial, perfiles, perfilActivo
  // Versión del documento: sube con cada cambio (cambio()), y con ella se invalidan el índice por id, las rutas de codo
  // guardadas y las cajas del hit-testing. render() también la sube: todo cambio del dibujo termina en un render, y lo
  // que no cambia el documento (hover, zoom, desplazar) ya no pasa por render().
  versionDoc: 0,
};

export function cambio() { E.versionDoc++; }

let indice = new Map(), indiceVer = -1, indiceArr = null, indiceLen = -1;
export function porId(id) {
  const els = E.doc.elementos;
  if (indiceVer !== E.versionDoc || indiceArr !== els || indiceLen !== els.length) {
    indice = new Map();
    for (const e of els) if (!indice.has(e.id)) indice.set(e.id, e);
    indiceVer = E.versionDoc; indiceArr = els; indiceLen = els.length;
  }
  return id == null ? undefined : indice.get(id);
}
export function seleccionados() { const out = []; for (const id of E.sel) { const e = porId(id); if (e) out.push(e); } return out; }
export function limpiarSel() { E.sel = new Set([...E.sel].filter(porId)); }
// Los marcos se dibujan siempre al fondo; el resto respeta el orden de la lista (capas).
export const ordenDibujo = () => [...E.doc.elementos.filter(e => e.tipo === 'marco'), ...E.doc.elementos.filter(e => e.tipo !== 'marco')];

// ── deshacer ──
export const foto = () => JSON.stringify(E.doc.elementos);
// Tope del deshacer: 150 pasos y unos 20 MB de fotos entre las dos pilas (con diagramas grandes, 150 fotos pesan mucho).
// Se descartan primero los pasos más viejos; siempre queda al menos el último.
const MAX_PASOS = 150, MAX_BYTES_PILAS = 20 * 1024 * 1024;
export function recortarPilas() {
  while (E.pilaDeshacer.length > MAX_PASOS) E.pilaDeshacer.shift();
  let total = 0;
  for (const f of E.pilaDeshacer) total += f.length;
  for (const f of E.pilaRehacer) total += f.length;
  while (total > MAX_BYTES_PILAS && E.pilaDeshacer.length > 1) total -= E.pilaDeshacer.shift().length;
  while (total > MAX_BYTES_PILAS && E.pilaRehacer.length > 1) total -= E.pilaRehacer.shift().length;
}
// Guarda un paso de deshacer (la foto de antes del cambio) y borra el rehacer.
export function historial(f = foto()) { cambio(); E.pilaDeshacer.push(f); E.pilaRehacer = []; recortarPilas(); }
