// Recorrido de las flechas (sin DOM): recta, curva o con codo que esquiva cajas; lados donde se pegan las puntas y
// arrastre de una punta. Las rutas de codo automáticas y los obstáculos se guardan por versión del documento.
import { E, porId } from './estado.js';
import { ANCLABLES, r1 } from './comun.js';
import { caja, centro, borde, dentro } from './geometria.js';

// Lados de un elemento donde se puede pegar una punta de flecha.
const LADOS = { arriba: [0, -1], abajo: [0, 1], izq: [-1, 0], der: [1, 0] };
const OPUESTO = { arriba: 'abajo', abajo: 'arriba', izq: 'der', der: 'izq' };
const esHoriz = l => l === 'izq' || l === 'der';
export function puntoLado(e, l, pad = 6) { const b = caja(e), c = centro(b), [x, y] = LADOS[l]; return [c[0] + x * (b.w / 2 + pad), c[1] + y * (b.h / 2 + pad)]; }
function ladoHacia(de, hacia) { const dx = hacia[0] - de[0], dy = hacia[1] - de[1]; return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'der' : 'izq') : (dy >= 0 ? 'abajo' : 'arriba'); }
function muestrear(f, n = 24) { const pts = []; for (let i = 0; i <= n; i++) pts.push(f(i / n)); return pts; }
// Recorrido de una flecha: recta, con codo o curva.
//   ladoDesde / ladoHasta: lado fijo donde se pega cada punta (si no hay, se elige solo).
//   ajuste: [dx, dy] que el usuario dio al arrastrar el puntito del medio (relativo al medio, así sigue a las cajas).
// Devuelve pts (la línea), medio (etiqueta y puntito), base (el medio sin ajuste) y factor (qué ejes se pueden ajustar).
export function rutaFlecha(e, sinAjuste = false) {
  const A = e.desde && porId(e.desde), B = e.hasta && porId(e.hasta);
  const ca = A ? centro(caja(A)) : (e.p1 || [0, 0]), cb = B ? centro(caja(B)) : (e.p2 || [0, 0]);
  const ruta = e.ruta || 'recta', aj = !sinAjuste && e.ajuste ? e.ajuste : null;
  if (ruta === 'recta') {
    const punta = (X, lado, c, hacia) => X ? (lado ? puntoLado(X, lado) : borde(X, hacia)) : c;
    const a0 = punta(A, e.ladoDesde, ca, cb), b0 = punta(B, e.ladoHasta, cb, ca), base = [(a0[0] + b0[0]) / 2, (a0[1] + b0[1]) / 2];
    if (!aj) return { pts: [a0, b0], medio: base, base, factor: [1, 1] };
    // con ajuste la recta se curva y pasa justo por el puntito del medio
    const H = [base[0] + aj[0], base[1] + aj[1]];
    const a = punta(A, e.ladoDesde, ca, H), b = punta(B, e.ladoHasta, cb, H);
    const Q = [2 * H[0] - (a[0] + b[0]) / 2, 2 * H[1] - (a[1] + b[1]) / 2];
    return { pts: muestrear(t => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * Q[0] + t * t * b[0], u * u * a[1] + 2 * u * t * Q[1] + t * t * b[1]]; }), medio: H, base, factor: [1, 1] };
  }
  let la = A ? (e.ladoDesde || ladoHacia(ca, cb)) : null, lb = B ? (e.ladoHasta || ladoHacia(cb, ca)) : null;
  if (!la) la = lb ? OPUESTO[lb] : ladoHacia(ca, cb);
  if (!lb) lb = OPUESTO[la];
  const a = A ? puntoLado(A, la) : ca, b = B ? puntoLado(B, lb) : cb;
  if (ruta === 'codo') return rutaCodo(e, A, B, a, b, la, lb, aj);
  const k = Math.max(40, Math.hypot(b[0] - a[0], b[1] - a[1]) / 2), da = LADOS[la], db = LADOS[lb], ox = aj ? aj[0] : 0, oy = aj ? aj[1] : 0;
  const c1 = [a[0] + da[0] * k, a[1] + da[1] * k], c2 = [b[0] + db[0] * k, b[1] + db[1] * k];
  const base = [(a[0] + 3 * c1[0] + 3 * c2[0] + b[0]) / 8, (a[1] + 3 * c1[1] + 3 * c2[1] + b[1]) / 8];
  c1[0] += ox; c1[1] += oy; c2[0] += ox; c2[1] += oy;
  const pts = muestrear(t => { const u = 1 - t; return [u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0], u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1]]; });
  return { pts, medio: pts[12], base, factor: [4 / 3, 4 / 3] };
}
export function extremos(e) { const p = rutaFlecha(e).pts; return [p[0], p[p.length - 1]]; }

// ── Flechas de codo: recorrido por el medio (3 tramos) o por arriba/abajo (5 tramos), y que esquiven lo que hay en el camino.
// Se calcula en un eje "principal" (x si las puntas salen por los costados; si salen por arriba/abajo se intercambian x e y).
// Obstáculos y rutas automáticas se guardan para una versión del documento (versionDoc): hover, zoom y desplazar las reusan.
let cacheObst = null, cacheVer = -1;
export const cacheRuta = new Map();
function cachesAlDia() { if (cacheVer !== E.versionDoc) { cacheVer = E.versionDoc; cacheObst = null; cacheRuta.clear(); } }
export function obstaculos() {
  cachesAlDia();
  if (!cacheObst) cacheObst = E.doc.elementos.filter(o => ANCLABLES.includes(o.tipo)).map(caja);
  return cacheObst;
}
// ¿El tramo p→q (en cualquier dirección) pasa por dentro del rectángulo r? (rozar el borde no cuenta). Liang–Barsky.
export function cruza(p, q, r) {
  const m = 1, x0 = r.x + m, x1 = r.x + r.w - m, y0 = r.y + m, y1 = r.y + r.h - m;
  if (x1 <= x0 || y1 <= y0) return false;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  let t0 = 0, t1 = 1;
  for (const [pp, qq] of [[-dx, p[0] - x0], [dx, x1 - p[0]], [-dy, p[1] - y0], [dy, y1 - p[1]]]) {
    if (pp === 0) { if (qq <= 0) return false; continue; }
    const t = qq / pp;
    if (pp < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
  }
  return t1 - t0 > 1e-6;
}
const largoRuta = pts => pts.slice(1).reduce((t, q, i) => t + Math.abs(q[0] - pts[i][0]) + Math.abs(q[1] - pts[i][1]), 0);
const sinRepetidos = pts => pts.filter((q, i) => i === 0 || Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 0.5);
// Cuántas veces la línea atraviesa cajas, notas, imágenes o textos.
export function choquesRuta(pts) {
  // lo que está fuera de la caja de la ruta no puede cruzarla: se descarta antes de cruza()
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pts) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
  let n = 0;
  for (const r of obstaculos()) {
    if (r.x + r.w <= x0 || r.x >= x1 || r.y + r.h <= y0 || r.y >= y1) continue;
    for (let i = 0; i < pts.length - 1; i++) if (cruza(pts[i], pts[i + 1], r)) n++;
  }
  return n;
}
// Geometría de un codo con las dos puntas en el mismo eje. El tramo del medio nunca pasa más allá de las puntas
// (si no, la flecha "vuelve" y la punta queda al revés).
function geoCodo(a, b, la, lb) {
  const sw = !esHoriz(la), T = q => sw ? [q[1], q[0]] : q, S = 24;
  const a2 = T(a), b2 = T(b), da = T(LADOS[la]), db = T(LADOS[lb]);
  const m = (a2[0] + b2[0]) / 2, mv = (a2[1] + b2[1]) / 2;
  const s1 = a2[0] + da[0] * S, s2 = b2[0] + db[0] * S, lo = Math.min(s1, s2), hi = Math.max(s1, s2);
  const r3 = x => { if (lo < hi) x = Math.max(lo, Math.min(hi, x)); return [a2, [x, a2[1]], [x, b2[1]], b2]; };
  const r5 = y => [a2, [s1, a2[1]], [s1, y], [s2, y], [s2, b2[1]], b2];
  const salida = pts => {
    const medio = pts.length === 4 ? [pts[1][0], mv] : [(pts[2][0] + pts[3][0]) / 2, pts[2][1]];
    return { pts: sinRepetidos(pts.map(T)), medio: T(medio), base: T([m, mv]), factor: [1, 1] };
  };
  return { T, a2, b2, m, mv, S, r3, r5, salida };
}
// Recorrido automático: el más corto que no atraviesa cajas, notas, imágenes ni textos.
function rutaCodoAuto(e, A, B, a, b, la, lb) {
  cachesAlDia();
  const clave = A && B ? e.id + '|' + a + '|' + b + '|' + la + '|' + lb : null;
  if (clave && cacheRuta.has(clave)) return cacheRuta.get(clave);
  let res;
  if (esHoriz(la) !== esHoriz(lb)) { const q = esHoriz(la) ? [b[0], a[1]] : [a[0], b[1]]; res = { pts: [a, q, b], medio: q, base: q, factor: [1, 1] }; }
  else {
    const g = geoCodo(a, b, la, lb);
    let pts = g.r3(g.m);
    if (A && B) {
      let mc = choquesRuta(pts.map(g.T));
      if (mc) {
        const cands = [];
        for (let i = 1; i < 10; i++) cands.push(g.r3(g.a2[0] + (g.b2[0] - g.a2[0]) * i / 10));
        // obstáculos en el eje principal (con las puntas arriba/abajo se intercambian x e y, como en geoCodo)
        const obst = obstaculos().map(r => esHoriz(la) ? r : { x: r.y, y: r.x, w: r.h, h: r.w });
        const x0 = Math.min(g.a2[0], g.b2[0]) - g.S, x1 = Math.max(g.a2[0], g.b2[0]) + g.S, enMedio = obst.filter(r => r.x < x1 && r.x + r.w > x0);
        cands.push(g.r5(Math.min(...enMedio.map(r => r.y)) - 20), g.r5(Math.max(...enMedio.map(r => r.y + r.h)) + 20));
        let ml = largoRuta(pts);
        for (const c of cands) { const n = choquesRuta(c.map(g.T)), l = largoRuta(c); if (n < mc || (n === mc && l < ml)) { pts = c; mc = n; ml = l; } }
      }
    }
    res = g.salida(pts);
  }
  if (clave) cacheRuta.set(clave, res);
  return res;
}
// Recorrido a mano (rombo del medio). En un codo de una sola esquina, el rombo agrega un escalón que se mueve en las dos direcciones.
function rutaCodoMano(a, b, la, lb, aj) {
  if (esHoriz(la) !== esHoriz(lb)) {
    const q = esHoriz(la) ? [b[0], a[1]] : [a[0], b[1]], H = [q[0] + aj[0], q[1] + aj[1]];
    const pts = esHoriz(la) ? [a, [H[0], a[1]], H, [b[0], H[1]], b] : [a, [a[0], H[1]], H, [H[0], b[1]], b];
    return { pts: sinRepetidos(pts), medio: H, base: q, factor: [1, 1] };
  }
  const g = geoCodo(a, b, la, lb), j = g.T(aj), H = [g.m + j[0], g.mv + j[1]];
  const lo = Math.min(g.a2[1], g.b2[1]) - 24, hi = Math.max(g.a2[1], g.b2[1]) + 24;
  return g.salida(H[1] < lo || H[1] > hi ? g.r5(H[1]) : g.r3(H[0]));
}
// Manda lo que dejó el usuario, salvo que (por haber movido cajas) ahora atraviese algo y el automático no:
// ahí se usa el automático (el ajuste queda guardado y vuelve si deja de chocar). Mientras arrastra el rombo, manda la mano.
function rutaCodo(e, A, B, a, b, la, lb, aj) {
  const auto = rutaCodoAuto(e, A, B, a, b, la, lb);
  if (!aj) return auto;
  const mano = rutaCodoMano(a, b, la, lb, aj);
  if ((E.accion && E.accion.tipo === 'medioFlecha' && E.accion.e === e) || !A || !B) return mano;
  return choquesRuta(mano.pts) > choquesRuta(auto.pts) ? auto : mano;
}
// Arrastrar una punta: sobre un elemento se pega (al lado donde la sueltes, o al que convenga si la sueltas en el centro);
// en un espacio vacío queda suelta. Devuelve el elemento al que quedó pegada (o null).
export function moverPunta(e, cual, p) {
  const kId = cual, kP = cual === 'desde' ? 'p1' : 'p2', kL = cual === 'desde' ? 'ladoDesde' : 'ladoHasta', otro = cual === 'desde' ? e.hasta : e.desde;
  const m = 14 / E.vista.z;
  let X = null;
  for (let i = E.doc.elementos.length - 1; i >= 0 && !X; i--) { const o = E.doc.elementos[i]; if (ANCLABLES.includes(o.tipo) && o.id !== otro && dentro(p, caja(o), m)) X = o; }
  if (X) {
    const b = caja(X), c = centro(b), rx = (p[0] - c[0]) / (b.w / 2 || 1), ry = (p[1] - c[1]) / (b.h / 2 || 1);
    e[kId] = X.id; delete e[kP];
    if (Math.abs(rx) < 0.5 && Math.abs(ry) < 0.5) delete e[kL];
    else e[kL] = Math.abs(rx) >= Math.abs(ry) ? (rx > 0 ? 'der' : 'izq') : (ry > 0 ? 'abajo' : 'arriba');
  } else { e[kId] = null; e[kP] = [r1(p[0]), r1(p[1])]; delete e[kL]; }
  return X;
}
