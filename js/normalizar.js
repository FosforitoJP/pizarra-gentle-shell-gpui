// Limpia un documento que viene de afuera (archivo, portapapeles, versión del historial), sin DOM: corre al cargar,
// al pegar y al restaurar. Lo que no tiene la forma esperada vuelve al valor por defecto, así nada raro llega al SVG
// (un color como '#fff"/><image onerror=…>' ejecutaba código).
import { CON_XY, r1, nid } from './comun.js';

const COLOR_OK = /^#[0-9a-fA-F]{3,8}$/;
const SRC_OK = /^\/img\/[0-9a-f]{20}\.(png|jpg|webp|gif)$/;
const FORMAS_OK = new Set(['rect', 'elipse', 'rombo']), RUTAS_OK = new Set(['recta', 'codo', 'curva']), LADOS_OK = new Set(['arriba', 'abajo', 'izq', 'der']);
const TAM_DEFECTO = { caja: [160, 80], nota: [200, 150], marco: [480, 320], imagen: [240, 180] };
const num = v => typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? +v : NaN);
const parOk = v => Array.isArray(v) && v.length >= 2 && Number.isFinite(num(v[0])) && Number.isFinite(num(v[1]));
const aId = v => typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? String(v) : null);
const CON_VALOR = new Set(['caja', 'nota']), CON_URL = new Set(['caja', 'nota', 'texto', 'imagen']);
// Enlace de un elemento: solo http:// o https:// (javascript:, data:, file: y lo demás se descartan), sin espacios,
// comillas, <, >, ni caracteres de control (un navegador los manda codificados), hasta 2000 caracteres. Devuelve la URL tal cual o null.
export function urlOk(v) {
  if (typeof v !== 'string' || v.length > 2000 || !/^https?:\/\/[^\s"<>\\^`{|}\u0000-\u001f\u007f]+$/i.test(v)) return null;
  try { const u = new URL(v); return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname ? v : null; } catch { return null; }
}

// Cambia d en el lugar y lo devuelve.
export function normalizar(d) {
  d.elementos = Array.isArray(d.elementos) ? d.elementos.filter(e => e && typeof e === 'object' && !Array.isArray(e)) : [];
  if (d.titulo != null && typeof d.titulo !== 'string') d.titulo = String(d.titulo);
  const ids = new Set(), out = [];
  for (const e of d.elementos) {
    const id = aId(e.id);
    e.id = !id || ids.has(id) ? nid() : id;
    if (e.texto != null && typeof e.texto !== 'string') e.texto = String(e.texto);
    // colores
    if (e.color != null && !(typeof e.color === 'string' && COLOR_OK.test(e.color))) delete e.color;
    if (e.relleno != null && e.relleno !== 'none' && !(typeof e.relleno === 'string' && COLOR_OK.test(e.relleno))) delete e.relleno;
    if (e.color === null) delete e.color;
    if (e.relleno === null) delete e.relleno;
    if (e.tipo === 'nota' && !e.color) e.color = '#f5d565';
    // números
    const def = TAM_DEFECTO[e.tipo];
    for (const k of ['x', 'y']) {
      const v = num(e[k]);
      if (Number.isFinite(v)) e[k] = v; else if (CON_XY.includes(e.tipo)) e[k] = 0; else delete e[k];
    }
    for (const [i, k] of [[0, 'w'], [1, 'h']]) {
      const v = num(e[k]);
      if (Number.isFinite(v) && v > 0) e[k] = v; else if (def) e[k] = def[i]; else delete e[k];
    }
    for (const k of ['tam', 'grosor']) { if (e[k] == null) { delete e[k]; continue; } const v = num(e[k]); if (Number.isFinite(v) && v > 0) e[k] = v; else delete e[k]; }
    for (const k of ['ajuste', 'p1', 'p2']) { if (e[k] == null) { delete e[k]; continue; } if (parOk(e[k])) e[k] = [num(e[k][0]), num(e[k][1])]; else delete e[k]; }
    if (e.tipo === 'trazo') e.puntos = Array.isArray(e.puntos) ? e.puntos.filter(parOk).map(q => [num(q[0]), num(q[1])]) : [];
    else if ('puntos' in e) delete e.puntos;
    // opciones con valores conocidos
    if ('forma' in e && !FORMAS_OK.has(e.forma)) delete e.forma;
    if ('ruta' in e && !RUTAS_OK.has(e.ruta)) delete e.ruta;
    for (const k of ['ladoDesde', 'ladoHasta']) if (k in e && !LADOS_OK.has(e[k])) delete e[k];
    for (const k of ['negrita', 'punteada', 'bloqueado']) if (k in e && e[k] !== true) delete e[k];
    // valor (cajas y notas): número finito ≥ 0; tasa (flechas): solo false la oculta; url: solo http(s)
    if ('valor' in e) { const v = num(e.valor); if (CON_VALOR.has(e.tipo) && e.valor !== null && Number.isFinite(v) && v >= 0) e.valor = v; else delete e.valor; }
    if ('tasa' in e && !(e.tipo === 'flecha' && e.tasa === false)) delete e.tasa;
    if ('url' in e) { const u = CON_URL.has(e.tipo) && urlOk(e.url); if (u) e.url = u; else delete e.url; }
    if (e.tipo === 'flecha') { e.desde = aId(e.desde); e.hasta = aId(e.hasta); }
    // imagen: solo las que guardó este servidor
    if (e.tipo === 'imagen' && !(typeof e.src === 'string' && SRC_OK.test(e.src))) continue;
    ids.add(e.id);
    out.push(e);
  }
  d.elementos = out;
  soltarFlechasRotas(out);
  return d;
}

// Flechas con un extremo pegado a un id que no existe: ese extremo queda suelto, al lado del otro extremo. Cuántas
// fueron (en el último normalizar) lo da tomarSueltas(), que lo vuelve a cero: así el aviso sale una sola vez. Un
// extremo suelto sin punto también recibe uno (si no, salía desde 0,0).
let flechasSueltas = 0;
export function tomarSueltas() { const n = flechasSueltas; flechasSueltas = 0; return n; }
function soltarFlechasRotas(els) {
  flechasSueltas = 0;
  const mapa = new Map(els.map(e => [e.id, e]));
  const lado = (O, sentido) => {
    const w = O.w || 0, h = O.h || 0;
    return [r1(sentido < 0 ? O.x - 80 : O.x + w + 80), r1(O.y + h / 2)];
  };
  for (const e of els) {
    if (e.tipo !== 'flecha') continue;
    for (const [k, kp, kl, otro, otroP, sentido] of [['desde', 'p1', 'ladoDesde', 'hasta', 'p2', -1], ['hasta', 'p2', 'ladoHasta', 'desde', 'p1', 1]]) {
      const roto = e[k] != null && !mapa.has(e[k]);
      if (!roto && !(e[k] == null && !e[kp])) continue;
      if (roto && !(k === 'hasta' && e._rota)) { flechasSueltas++; e._rota = true; } // se cuentan flechas, no extremos
      e[k] = null; delete e[kl];
      if (e[kp]) continue;
      const O = e[otro] != null && mapa.get(e[otro]);
      if (O && Number.isFinite(O.x)) e[kp] = lado(O, sentido);
      else { const q = e[otroP] || [0, 0]; e[kp] = [r1(q[0] + sentido * 120), r1(q[1])]; }
    }
    delete e._rota;
  }
}
