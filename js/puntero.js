// Qué hay bajo el puntero (sin DOM): hit-testing con grilla, y los controles que salen sobre los elementos (puntas y
// medio de flecha, conectores, papelera, manija de tamaño). Las tolerancias están en px de pantalla (÷ zoom).
import { E, porId, ordenDibujo } from './estado.js';
import { ANCLABLES } from './comun.js';
import { medir, caja, dentro, distSeg, puntoEnRuta } from './geometria.js';
import { rutaFlecha } from './rutas.js';
import { etiquetaFlecha } from './valores.js';

// Un marco se agarra por el borde o por el título; su interior queda libre para seleccionar y dibujar encima.
function tocaMarco(e, p, tol) {
  const b = caja(e); if (!dentro(p, b, tol)) return false;
  const enBorde = p[0] < b.x + tol || p[0] > b.x + b.w - tol || p[1] < b.y + tol || p[1] > b.y + b.h - tol;
  const enTitulo = p[1] < b.y + 34 && p[0] < b.x + Math.max(120, medir(e.texto || 'Sin título', 14, 700) + 32);
  return enBorde || enTitulo;
}
export function tocaElemento(e, p, tol, ruta = null) {
  if (e.tipo === 'trazo') {
    const t = tol + (e.grosor || 2) / 2;
    for (let i = 0; i < e.puntos.length - 1; i++) if (distSeg(p, e.puntos[i], e.puntos[i + 1]) < t) return true;
    return e.puntos.length === 1 && Math.hypot(p[0] - e.puntos[0][0], p[1] - e.puntos[0][1]) < t;
  }
  if (e.tipo === 'flecha') {
    const r = ruta || rutaFlecha(e);
    for (let i = 0; i < r.pts.length - 1; i++) if (distSeg(p, r.pts[i], r.pts[i + 1]) < tol + 2) return true;
    const et = etiquetaFlecha(e);
    if (et) { const tam = e.tam || 13, w = medir(et, tam) / 2 + 8; return Math.abs(p[0] - r.medio[0]) < w && Math.abs(p[1] - r.medio[1]) < tam; }
    return false;
  }
  if (e.tipo === 'marco') return tocaMarco(e, p, Math.max(tol, 8 / E.vista.z));
  return dentro(p, caja(e), tol);
}
// ── Hit-testing: las cajas (y las rutas de las flechas) se calculan una vez por versión del documento y se reparten en
// una grilla de 256 px: cada consulta mira solo lo que cae en las celdas cercanas.
const CELDA = 256;
let geoCache = null;
const geoValido = () => geoCache && geoCache.ver === E.versionDoc && geoCache.arr === E.doc.elementos && geoCache.len === E.doc.elementos.length ? geoCache : null;
function geo() {
  const g0 = geoValido(); if (g0) return g0;
  const orden = ordenDibujo(), cajas = new Map(), bbs = [], rutas = new Map(), grilla = new Map(), grandes = [];
  orden.forEach((e, i) => {
    let b;
    if (e.tipo === 'flecha') {
      const r = rutaFlecha(e); rutas.set(e, r);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const q of r.pts) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
      const et = etiquetaFlecha(e);
      if (et) { const tam = e.tam || 13, w = medir(et, tam) / 2 + 8; x0 = Math.min(x0, r.medio[0] - w); x1 = Math.max(x1, r.medio[0] + w); y0 = Math.min(y0, r.medio[1] - tam); y1 = Math.max(y1, r.medio[1] + tam); }
      b = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    } else { b = caja(e); cajas.set(e, b); }
    bbs[i] = b;
    const cx0 = Math.floor(b.x / CELDA), cx1 = Math.floor((b.x + b.w) / CELDA), cy0 = Math.floor(b.y / CELDA), cy1 = Math.floor((b.y + b.h) / CELDA);
    if (!Number.isFinite(cx0 + cx1 + cy0 + cy1) || (cx1 - cx0 + 1) * (cy1 - cy0 + 1) > 400) { grandes.push(i); return; }
    for (let cx = cx0; cx <= cx1; cx++) for (let cy = cy0; cy <= cy1; cy++) { const k = cx + ',' + cy; let l = grilla.get(k); if (!l) grilla.set(k, l = []); l.push(i); }
  });
  return geoCache = { ver: E.versionDoc, arr: E.doc.elementos, len: E.doc.elementos.length, orden, cajas, bbs, rutas, grilla, grandes };
}
// índices (en orden de dibujo, de arriba hacia abajo) de lo que puede estar a menos de r del punto
function candidatos(g, p, r) {
  const out = new Set(g.grandes);
  for (let cx = Math.floor((p[0] - r) / CELDA); cx <= Math.floor((p[0] + r) / CELDA); cx++)
    for (let cy = Math.floor((p[1] - r) / CELDA); cy <= Math.floor((p[1] + r) / CELDA); cy++) for (const i of g.grilla.get(cx + ',' + cy) || []) out.add(i);
  return [...out].filter(i => dentro(p, g.bbs[i], r)).sort((a, b) => b - a);
}
// Ruta de una flecha: la guardada si el documento no cambió desde que se armó la grilla; si no, se calcula.
function rutaDe(e) { const g = geoValido(); return (g && g.rutas.get(e)) || rutaFlecha(e); }
export function elementoEn(p) {
  const tol = 6 / E.vista.z, g = geo();
  for (const i of candidatos(g, p, Math.max(tol, 8 / E.vista.z) + 4)) { const e = g.orden[i]; if (tocaElemento(e, p, tol, g.rutas.get(e))) return e; }
  return null;
}
// Elemento al que se puede pegar una flecha bajo el punto (sin contar 'excepto').
export function anclaEn(p, excepto) {
  // los anclables no son marcos, así que su orden relativo es el mismo en el dibujo y en la lista
  const g = geo(), m = 4 / E.vista.z;
  for (const i of candidatos(g, p, m)) {
    const e = g.orden[i];
    if (ANCLABLES.includes(e.tipo) && e.id !== excepto && dentro(p, g.cajas.get(e), m)) return e;
  }
  return null;
}

// Puntitos de una flecha seleccionada: las dos puntas y, si se puede ajustar, el del medio.
export function asasFlecha() {
  if (E.sel.size !== 1 || E.herramienta !== 'sel' || E.editando) return null;
  const e = porId([...E.sel][0]); if (!e || e.tipo !== 'flecha' || e.bloqueado) return null;
  const r = rutaDe(e), asas = [{ cual: 'desde', q: r.pts[0] }, { cual: 'hasta', q: r.pts[r.pts.length - 1] }];
  if (r.factor[0] || r.factor[1]) asas.push({ cual: 'medio', q: r.medio });
  return { e, asas };
}
export function asaEn(p) { const a = asasFlecha(); if (!a) return null; for (const s of a.asas) if (Math.hypot(p[0] - s.q[0], p[1] - s.q[1]) < 9 / E.vista.z) return { e: a.e, cual: s.cual }; return null; }

// Conectores: 4 puntitos alrededor de la caja, nota o texto bajo el mouse o seleccionado; se arrastran para unir.
const anclable = e => !!e && ANCLABLES.includes(e.tipo);
export function conectores(e) { const b = caja(e), d = 14 / E.vista.z; return [[b.x + b.w / 2, b.y - d], [b.x + b.w + d, b.y + b.h / 2], [b.x + b.w / 2, b.y + b.h + d], [b.x - d, b.y + b.h / 2]]; }
export function conConectores() {
  if (E.herramienta !== 'sel' || E.editando || (E.accion && E.accion.tipo !== 'flecha')) return [];
  const ids = new Set(); if (E.hoverId) ids.add(E.hoverId); if (E.sel.size === 1) ids.add([...E.sel][0]);
  return [...ids].map(porId).filter(anclable);
}
export function conectorEn(p) { for (const e of conConectores()) for (const q of conectores(e)) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 9 / E.vista.z) return { e, q }; return null; }
// Papelera: un mini ícono en la esquina del elemento bajo el mouse (o seleccionado) que lo borra con un clic.
export function papelera(e) {
  const k = 1 / E.vista.z;
  if (e.tipo === 'flecha') {
    const pts = rutaDe(e).pts, [x, y, i] = puntoEnRuta(pts, 0.75), a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [x - (b[1] - a[1]) / L * 16 * k, y + (b[0] - a[0]) / L * 16 * k];
  }
  const c = caja(e); return [c.x + c.w + 14 * k, c.y - 14 * k];
}
export function conPapelera() {
  if (E.herramienta !== 'sel' || E.editando || E.accion) return [];
  const id = E.hoverId || (E.sel.size === 1 ? [...E.sel][0] : null), e = id && porId(id);
  return e && !e.bloqueado ? [e] : [];
}
export function papeleraEn(p) { for (const e of conPapelera()) { const q = papelera(e); if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 8.2 / E.vista.z) return e; } return null; }
// Manija de tamaño (esquina inferior derecha) del único elemento seleccionado, si se puede agrandar.
export function manija() {
  if (E.sel.size !== 1) return null;
  const e = porId([...E.sel][0]);
  if (!e || e.bloqueado || !['caja', 'nota', 'imagen', 'marco'].includes(e.tipo)) return null;
  const b = caja(e); return [b.x + b.w + 6 / E.vista.z, b.y + b.h + 6 / E.vista.z];
}
