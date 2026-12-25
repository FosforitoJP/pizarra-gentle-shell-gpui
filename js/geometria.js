// Geometría sin DOM: medir texto, partirlo en líneas, el tamaño que se ve de cada elemento, su caja y su contorno,
// distancias y límites. medir() usa un medidor inyectable (ponerMedidor): un contexto 2D de canvas en el navegador o
// uno simulado en node; tiene que tener `font` y `measureText(texto).width`.
import { E } from './estado.js';
import { FUENTE, r1 } from './comun.js';
import { rutaFlecha } from './rutas.js';
import { tieneValor, formatoValor, etiquetaFlecha } from './valores.js';

let medidor = null;
// measureText es caro y se llama miles de veces por cuadro con los mismos textos: se memoiza (el tope evita que crezca sin fin).
export const cacheMedir = new Map();
export function ponerMedidor(m) { medidor = m; cacheMedir.clear(); }
export function medir(txt, tam, peso = 400) {
  // los textos muy largos no se guardan: partir() prueba miles de recortes de una palabra larga y llenarían la memoria
  if (txt.length > 200) { medidor.font = `${peso} ${tam}px ${FUENTE}`; return medidor.measureText(txt).width; }
  const k = peso + '|' + tam + '|' + txt;
  let w = cacheMedir.get(k);
  if (w === undefined) {
    if (cacheMedir.size > 50000) cacheMedir.clear();
    medidor.font = `${peso} ${tam}px ${FUENTE}`; w = medidor.measureText(txt).width; cacheMedir.set(k, w);
  }
  return w;
}

export function partir(texto, ancho, tam, peso) {
  const out = [];
  for (const parrafo of String(texto ?? '').split('\n')) {
    let linea = '';
    for (let p of parrafo.split(' ')) {
      while (medir(p, tam, peso) > ancho && p.length > 1) {
        let k = p.length; while (k > 1 && medir(p.slice(0, k), tam, peso) > ancho) k--;
        if (linea) { out.push(linea); linea = ''; }
        out.push(p.slice(0, k)); p = p.slice(k);
      }
      const prueba = linea ? linea + ' ' + p : p;
      if (medir(prueba, tam, peso) <= ancho || !linea) linea = prueba; else { out.push(linea); linea = p; }
    }
    out.push(linea);
  }
  return out;
}

export const PAD = { caja: [32, 24], nota: [28, 28] }; // margen interno total (x, y): caja 16/12 px por lado, nota 14
// Parte del ancho y alto de la caja que usa el texto según la forma (en rombo y círculo entra menos).
const FACTOR_FORMA = { rect: 1, elipse: 0.72, rombo: 0.55 };
const pesoDe = e => e.negrita ? 700 : (e.tipo === 'caja' ? 500 : 400);
export const factorDe = e => e.tipo === 'caja' ? (FACTOR_FORMA[e.forma] || 1) : 1;
// Tamaño que se ve de una caja o nota: el que eligió el usuario (e.w, e.h), agrandado lo justo para que el texto
// no se salga. e.w y e.h no cambian, así que si el texto vuelve a achicarse, el elemento vuelve a su tamaño.
// Se guarda por elemento con una firma de lo que lo afecta (texto, tamaño, negrita, forma, w, h, tipo, valor): si
// cambia cualquiera, se recalcula. También guarda las líneas ya partidas, que usa el dibujo, y la línea del valor
// (`valor`: el texto ya formateado, `tamValor`: su tamaño de letra), que va debajo del texto y suma alto y ancho.
const cacheTexto = new WeakMap();
export const tamDelValor = e => r1((e.tam || 16) * 0.85);
export function medidaTexto(e) {
  const firma = [e.texto, e.tam, !!e.negrita, e.forma, e.w, e.h, e.tipo, e.valor].join('\u0001');
  const c = cacheTexto.get(e);
  if (c && c.firma === firma) return c;
  const tam = e.tam || 16, peso = pesoDe(e), [px, py] = PAD[e.tipo], f = factorDe(e);
  const texto = String(e.texto || '');
  const valor = tieneValor(e) ? formatoValor(e.valor) : '', tv = valor ? tamDelValor(e) : 0;
  let larga = texto ? Math.max(...texto.split(/\s+/).map(p => medir(p, tam, peso))) : 0;
  if (valor) larga = Math.max(larga, medir(valor, tv, peso));
  const w = Math.max(e.w, Math.min((larga + px + 2) / f, 900));
  const lineas = partir(e.texto, w * f - px, tam, peso);
  const n = { firma, tv: { w, h: Math.max(e.h, ((texto ? lineas.length : 0) * tam * 1.3 + (valor ? tv * 1.3 : 0) + py) / f) }, lineas, valor, tamValor: tv };
  cacheTexto.set(e, n);
  return n;
}
export function tamVisible(e) { const t = medidaTexto(e).tv; return { w: t.w, h: t.h }; }

export function caja(e) {
  if (e.tipo === 'caja' || e.tipo === 'nota') return { x: e.x, y: e.y, ...tamVisible(e) };
  if (e.tipo === 'imagen' || e.tipo === 'marco') return { x: e.x, y: e.y, w: e.w, h: e.h };
  if (e.tipo === 'texto') {
    const t = e.tam || 20, ls = String(e.texto || '').split('\n');
    return { x: e.x, y: e.y, w: Math.max(24, ...ls.map(l => medir(l, t, e.negrita ? 700 : 400))), h: ls.length * t * 1.3 };
  }
  if (e.tipo === 'trazo') {
    if (!e.puntos.length) return { x: 0, y: 0, w: 0, h: 0 };
    const xs = e.puntos.map(p => p[0]), ys = e.puntos.map(p => p[1]);
    const g = (e.grosor || 2) / 2, x = Math.min(...xs) - g, y = Math.min(...ys) - g;
    return { x, y, w: Math.max(...xs) + g - x, h: Math.max(...ys) + g - y };
  }
  if (e.tipo === 'flecha') {
    const pts = rutaFlecha(e).pts, xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  return { x: 0, y: 0, w: 0, h: 0 };
}
export const centro = b => [b.x + b.w / 2, b.y + b.h / 2];
// Punto del contorno de un elemento en dirección a 'hacia' (respeta rombo y círculo).
export function borde(e, hacia, pad = 6) {
  const b = caja(e), c = centro(b), dx = hacia[0] - c[0], dy = hacia[1] - c[1];
  if (!dx && !dy) return c;
  const ra = b.w / 2 + pad, rb = b.h / 2 + pad;
  let s;
  if (e.tipo === 'caja' && e.forma === 'elipse') s = 1 / Math.sqrt((dx / ra) ** 2 + (dy / rb) ** 2);
  else if (e.tipo === 'caja' && e.forma === 'rombo') s = 1 / (Math.abs(dx) / ra + Math.abs(dy) / rb);
  else s = Math.min(dx ? ra / Math.abs(dx) : Infinity, dy ? rb / Math.abs(dy) : Infinity);
  const k = Math.min(s, 1);
  return [c[0] + dx * k, c[1] + dy * k];
}
// Punto a una fracción f del largo de una línea quebrada; devuelve [x, y, índice del tramo].
export function puntoEnRuta(pts, f) {
  const L = []; let total = 0;
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); L.push(l); total += l; }
  let obj = total * f;
  for (let i = 0; i < L.length; i++) {
    if (obj <= L[i] || i === L.length - 1) { const t = L[i] ? Math.min(1, obj / L[i]) : 0; return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t, i]; }
    obj -= L[i];
  }
  return [pts[0][0], pts[0][1], 0];
}
export function distSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
export const dentro = (p, b, m = 0) => p[0] >= b.x - m && p[0] <= b.x + b.w + m && p[1] >= b.y - m && p[1] <= b.y + b.h + m;
export const rect = (a, b) => ({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) });
// Caja que encierra a todos los elementos (con la etiqueta de las flechas); null si no hay ninguno.
export function limites(els = E.doc.elementos) {
  if (!els.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of els) {
    const b = caja(e);
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
    const et = e.tipo === 'flecha' ? etiquetaFlecha(e) : '';
    if (et) { const [mx, my] = rutaFlecha(e).medio, tam = e.tam || 13, w = medir(et, tam) / 2 + 8; x0 = Math.min(x0, mx - w); x1 = Math.max(x1, mx + w); y0 = Math.min(y0, my - tam); y1 = Math.max(y1, my + tam); }
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
// Elementos que están enteros dentro de un marco: se mueven, copian y exportan con él.
export function contenidos(m) {
  const b = caja(m);
  return E.doc.elementos.filter(e => {
    if (e.id === m.id || e.tipo === 'marco' || e.tipo === 'flecha' || e.bloqueado) return false;
    const c = caja(e); return c.x >= b.x && c.y >= b.y && c.x + c.w <= b.x + b.w && c.y + c.h <= b.y + b.h;
  });
}
// Ramer–Douglas–Peucker: deja la misma forma con muchos menos puntos (los trazos a mano pesan menos en el archivo).
export function simplificar(pts, eps) {
  if (pts.length < 3) return pts;
  let maxD = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = distSeg(pts[i], pts[0], pts[pts.length - 1]); if (d > maxD) { maxD = d; idx = i; } }
  if (maxD <= eps) return [pts[0], pts[pts.length - 1]];
  return simplificar(pts.slice(0, idx + 1), eps).slice(0, -1).concat(simplificar(pts.slice(idx), eps));
}
