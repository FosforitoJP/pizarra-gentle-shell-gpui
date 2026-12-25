// Espacios y posiciones (sin DOM): imán al mover, ordenar espacios, alinear y repartir.
import { E, cambio, seleccionados } from './estado.js';
import { ANCLABLES, r1 } from './comun.js';
import { caja, centro, dentro, limites, contenidos } from './geometria.js';
import { rutaFlecha, choquesRuta } from './rutas.js';

// Lo que se mueve: la selección (sin lo bloqueado) más lo que está dentro de los marcos seleccionados.
export function aMover() {
  const ids = new Set();
  for (const e of seleccionados()) { if (e.bloqueado) continue; ids.add(e.id); if (e.tipo === 'marco') contenidos(e).forEach(x => ids.add(x.id)); }
  return E.doc.elementos.filter(e => ids.has(e.id));
}
export const posicion = e => JSON.parse(JSON.stringify({ x: e.x, y: e.y, puntos: e.puntos, p1: e.p1, p2: e.p2 }));
// Imán: corrige el desplazamiento (dx, dy) de la caja b para que sus bordes o su centro coincidan con los de otro
// elemento a menos de 7 px de pantalla, y devuelve las guías que hay que dibujar.
export function imanar(b, dx, dy, excluir) {
  const tol = 7 / E.vista.z, guias = [];
  let mx = null, my = null;
  const xs = [b.x + dx, b.x + dx + b.w / 2, b.x + dx + b.w], ys = [b.y + dy, b.y + dy + b.h / 2, b.y + dy + b.h];
  for (const o of E.doc.elementos) {
    if (excluir.has(o.id) || o.tipo === 'flecha' || o.tipo === 'trazo') continue;
    const c = caja(o), oxs = [c.x, c.x + c.w / 2, c.x + c.w], oys = [c.y, c.y + c.h / 2, c.y + c.h];
    for (const x of xs) for (const ox of oxs) { const d = ox - x; if (Math.abs(d) < tol && (!mx || Math.abs(d) < Math.abs(mx.d))) mx = { d, v: ox, c }; }
    for (const y of ys) for (const oy of oys) { const d = oy - y; if (Math.abs(d) < tol && (!my || Math.abs(d) < Math.abs(my.d))) my = { d, v: oy, c }; }
  }
  if (mx) dx += mx.d;
  if (my) dy += my.d;
  if (mx) guias.push([mx.v, Math.min(b.y + dy, mx.c.y) - 12, mx.v, Math.max(b.y + dy + b.h, mx.c.y + mx.c.h) + 12]);
  if (my) guias.push([Math.min(b.x + dx, my.c.x) - 12, my.v, Math.max(b.x + dx + b.w, my.c.x + my.c.w) + 12, my.v]);
  return { dx, dy, guias };
}
// ── Espacios armoniosos: distancia mínima entre elementos y margen dentro de los marcos ──
// Entre cajas, notas e imágenes 40 px; si las une una flecha, 64 px (para que la flecha y su etiqueta se lean);
// con un texto suelto, 20 px. Dentro de un marco, el contenido queda a 24 px del borde y por debajo del título.
// Siempre se corre lo que está más abajo o más a la derecha. Con «afectados», solo se acomoda lo que toca a esos
// elementos (y lo que se va corriendo en cadena); sin «afectados», todo el diagrama (botón Ordenar).
const ESP = { normal: 40, flecha: 64, texto: 20, borde: 24, titulo: 44 };
const ESPACIABLES = ANCLABLES; // reciben espacio los mismos tipos a los que se pegan las flechas
function desplazar(e, dx, dy) {
  if (e.x != null) { e.x = r1(e.x + dx); e.y = r1(e.y + dy); }
  if (e.puntos) e.puntos = e.puntos.map(q => [r1(q[0] + dx), r1(q[1] + dy)]);
  if (e.tipo === 'flecha') { if (!e.desde && e.p1) e.p1 = [r1(e.p1[0] + dx), r1(e.p1[1] + dy)]; if (!e.hasta && e.p2) e.p2 = [r1(e.p2[0] + dx), r1(e.p2[1] + dy)]; }
}
// cajaDe: caja de cada elemento, guardada y actualizada al mover; unidos(a, b): si una flecha los une (Set de pares).
// Con «afectados» se compara cada afectado contra el resto, no todos contra todos.
function separarGrupo(items, afectados, mover, cajaDe, unidos) {
  const pos = new Map(items.map((e, i) => [e, i]));
  const resolver = (A, B) => {
    const a = cajaDe(A), b = cajaDe(B);
    const g = A.tipo === 'texto' || B.tipo === 'texto' ? ESP.texto : unidos(A.id, B.id) ? ESP.flecha : ESP.normal;
    const solX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), solY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (solX <= -g || solY <= -g) return false;            // ya hay espacio suficiente en algún eje
    if (solX <= 0 && solY <= 0) return false;              // en diagonal: no se tocan
    const eje = solX > 0 && solY > 0 ? (solX < solY ? 'x' : 'y') : (solY > 0 ? 'x' : 'y');
    const [, despues, ca, cd] = eje === 'x' ? (a.x + a.w / 2 <= b.x + b.w / 2 ? [A, B, a, b] : [B, A, b, a]) : (a.y + a.h / 2 <= b.y + b.h / 2 ? [A, B, a, b] : [B, A, b, a]);
    const d = eje === 'x' ? ca.x + ca.w + g - cd.x : ca.y + ca.h + g - cd.y;
    if (d <= 0.5) return false;
    mover(despues, eje === 'x' ? d : 0, eje === 'y' ? d : 0);
    if (afectados) afectados.add(despues.id);
    return true;
  };
  for (let vuelta = 0; vuelta < 60; vuelta++) {
    let movio = false;
    if (afectados) {
      for (const A of items.filter(e => afectados.has(e.id))) for (const B of items) {
        if (A === B || (afectados.has(B.id) && pos.get(B) < pos.get(A))) continue; // ese par ya se miró desde B
        if (pos.get(A) < pos.get(B) ? resolver(A, B) : resolver(B, A)) movio = true;
      }
    } else {
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) if (resolver(items[i], items[j])) movio = true;
    }
    if (!movio) break;
  }
}
// afectados: Set de ids (se le agregan los que se corren) o null para todo. rectas: además, las flechas rectas o
// curvas que atraviesan cajas pasan a codo si así dejan de atravesarlas (botón Ordenar).
export function ordenarEspacios(afectados = null, rectas = false) {
  cambio();
  const marcos = E.doc.elementos.filter(e => e.tipo === 'marco' && !e.bloqueado);
  const area = m => m.w * m.h;
  // pares unidos por una flecha (antes se recorría todo el documento por cada par) y cajas guardadas
  const pares = new Set();
  for (const f of E.doc.elementos) if (f.tipo === 'flecha' && f.desde && f.hasta) { pares.add(f.desde + '|' + f.hasta); pares.add(f.hasta + '|' + f.desde); }
  const unidos = (a, b) => pares.has(a + '|' + b);
  const cajas = new Map(), cajaDe = e => { let b = cajas.get(e); if (!b) cajas.set(e, b = caja(e)); return b; };
  const mover1 = (e, dx, dy) => { desplazar(e, dx, dy); cajas.delete(e); };
  const marcoDe = new Map(), arrastra = new Map(marcos.map(m => [m.id, []]));
  for (const e of E.doc.elementos) {
    if (e.tipo === 'marco' || e.tipo === 'flecha' || e.bloqueado) continue;
    const c = centro(cajaDe(e)); let mejor = null;
    for (const m of marcos) if (dentro(c, cajaDe(m)) && (!mejor || area(m) < area(mejor))) mejor = m;
    if (mejor) { marcoDe.set(e.id, mejor.id); arrastra.get(mejor.id).push(e); }
  }
  const mover = (e, dx, dy) => { mover1(e, dx, dy); if (e.tipo === 'marco') for (const x of arrastra.get(e.id) || []) mover1(x, dx, dy); };
  for (const m of [...marcos].sort((x, y) => area(x) - area(y))) {
    const items = arrastra.get(m.id).filter(e => ESPACIABLES.includes(e.tipo));
    if (!items.length || (afectados && !items.some(e => afectados.has(e.id)) && !afectados.has(m.id))) continue;
    separarGrupo(items, afectados, mover, cajaDe, unidos);
    const b = limites(items), dx = Math.max(0, m.x + ESP.borde - b.x), dy = Math.max(0, m.y + ESP.titulo - b.y);
    if (dx || dy) arrastra.get(m.id).forEach(x => mover1(x, dx, dy));
    const b2 = limites(items), w = r1(Math.max(m.w, b2.x + b2.w + ESP.borde - m.x)), h = r1(Math.max(m.h, b2.y + b2.h + ESP.borde - m.y));
    if (w !== m.w || h !== m.h) { m.w = w; m.h = h; cajas.delete(m); if (afectados) afectados.add(m.id); }
  }
  if (afectados) for (const [id, mid] of marcoDe) if (afectados.has(id)) afectados.add(mid);
  const arriba = [...marcos, ...E.doc.elementos.filter(e => ESPACIABLES.includes(e.tipo) && !e.bloqueado && !marcoDe.has(e.id))];
  separarGrupo(arriba, afectados, mover, cajaDe, unidos);
  cambio();
  if (rectas) for (const f of E.doc.elementos) {
    if (f.tipo !== 'flecha' || f.ruta === 'codo' || !f.desde || !f.hasta) continue;
    const n = choquesRuta(rutaFlecha(f).pts); if (!n) continue;
    const ruta0 = f.ruta, aj0 = f.ajuste; f.ruta = 'codo'; delete f.ajuste; cambio();
    if (choquesRuta(rutaFlecha(f).pts) >= n) { if (ruta0) f.ruta = ruta0; else delete f.ruta; if (aj0) f.ajuste = aj0; }
    cambio();
  }
}

// ── acomodar como árbol ──
// Acomoda los elementos els (cajas, notas, textos e imágenes sin bloquear; lo demás se ignora) como un árbol con las
// flechas que hay entre ellos. dir: 'der' (niveles de izquierda a derecha) o 'abajo' (de arriba abajo).
//   - raíces: sin flechas entrantes dentro de la selección; si hay ciclos, el primero por posición actual pasa a raíz
//     (se ignoran sus flechas entrantes desde lo que falta ubicar);
//   - nivel de cada uno = el camino más largo desde una raíz;
//   - dentro de cada nivel, orden por baricentro de los padres (menos cruces), desempate por posición actual;
//   - 96 px entre niveles y 40 px entre hermanos, con el tamaño visible de cada uno; los hijos centrados respecto de
//     sus padres (bajada, subida para centrar a los padres sobre sus hijos y otra bajada);
//   - lo que no tiene flechas va en una fila (o columna) aparte al final;
//   - el conjunto conserva la esquina superior izquierda que tenía.
// No toca las flechas. Devuelve los ids que movió ([] si hay menos de 2 elementos).
export const ACOMODO = { nivel: 96, hermano: 40 };
// Coloca en fila (en el orden de lista) elementos de tamaño tam(id) con un hueco gap, lo más cerca posible de su
// centro deseado des(id) sin encimarse: los que chocan forman un bloque centrado en el promedio de sus deseos.
function colocarEnFila(lista, des, tam, gap) {
  const bloques = [];
  for (const id of lista) {
    let b = { ids: [id], largo: tam(id), suma: des(id) - tam(id) / 2 };
    b.inicio = b.suma;
    while (bloques.length) {
      const a = bloques[bloques.length - 1];
      if (a.inicio + a.largo + gap <= b.inicio + 1e-6) break;
      const corr = a.largo + gap, suma = a.suma + b.suma - corr * b.ids.length, ids = [...a.ids, ...b.ids];
      bloques.pop(); b = { ids, largo: a.largo + gap + b.largo, suma, inicio: suma / ids.length };
    }
    bloques.push(b);
  }
  const inicio = new Map();
  for (const b of bloques) { let p = b.inicio; for (const id of b.ids) { inicio.set(id, p); p += tam(id) + gap; } }
  return inicio;
}
export function acomodar(els, dir = 'der') {
  const nodos = els.filter(e => ANCLABLES.includes(e.tipo) && !e.bloqueado);
  if (nodos.length < 2) return [];
  const H = dir !== 'abajo', ids = new Set(nodos.map(e => e.id)), C = new Map(nodos.map(e => [e.id, caja(e)]));
  // eje principal (el de los niveles) y eje cruzado (el de los hermanos)
  const pm = id => H ? C.get(id).x : C.get(id).y, pc = id => H ? C.get(id).y : C.get(id).x;
  const sm = id => H ? C.get(id).w : C.get(id).h, sc = id => H ? C.get(id).h : C.get(id).w;
  const x0 = Math.min(...[...C.values()].map(c => c.x)), y0 = Math.min(...[...C.values()].map(c => c.y));
  const hijos = new Map(nodos.map(e => [e.id, []])), padres = new Map(nodos.map(e => [e.id, []])), vistas = new Set();
  for (const f of E.doc.elementos) {
    if (f.tipo !== 'flecha' || !ids.has(f.desde) || !ids.has(f.hasta) || f.desde === f.hasta || vistas.has(f.desde + '|' + f.hasta)) continue;
    vistas.add(f.desde + '|' + f.hasta); hijos.get(f.desde).push(f.hasta); padres.get(f.hasta).push(f.desde);
  }
  const porPos = (a, b) => pm(a) - pm(b) || pc(a) - pc(b);
  const conFlechas = nodos.map(e => e.id).filter(id => hijos.get(id).length || padres.get(id).length).sort(porPos);
  const sueltos = nodos.map(e => e.id).filter(id => !hijos.get(id).length && !padres.get(id).length).sort(porPos);
  // orden topológico (Kahn), rompiendo los ciclos por posición actual
  const grado = new Map(conFlechas.map(id => [id, padres.get(id).length])), hecho = new Set(), orden = [], quitadas = new Set();
  while (orden.length < conFlechas.length) {
    let listos = conFlechas.filter(id => !hecho.has(id) && grado.get(id) === 0);
    if (!listos.length) {
      const r = conFlechas.find(id => !hecho.has(id));
      for (const p of padres.get(r)) if (!hecho.has(p)) quitadas.add(p + '|' + r);
      grado.set(r, 0); listos = [r];
    }
    for (const id of listos) {
      hecho.add(id); orden.push(id);
      for (const h of hijos.get(id)) if (!hecho.has(h) && !quitadas.has(id + '|' + h)) grado.set(h, grado.get(h) - 1);
    }
  }
  const padresV = id => padres.get(id).filter(p => !quitadas.has(p + '|' + id)), hijosV = id => hijos.get(id).filter(h => !quitadas.has(id + '|' + h));
  const nivel = new Map();
  for (const id of orden) nivel.set(id, Math.max(0, ...padresV(id).map(p => nivel.get(p) + 1)));
  const niveles = [];
  for (const id of orden) (niveles[nivel.get(id)] ||= []).push(id);
  // eje cruzado: centro de cada uno (cc) nivel por nivel
  const cc = new Map(), media = l => l.reduce((t, id) => t + cc.get(id), 0) / l.length, g = ACOMODO.hermano;
  const ubicar = (lista, des) => { for (const [id, p] of colocarEnFila(lista, des, sc, g)) cc.set(id, p + sc(id) / 2); };
  if (niveles.length) {
    niveles[0].sort((a, b) => pc(a) - pc(b) || pm(a) - pm(b));
    let p = 0; for (const id of niveles[0]) { cc.set(id, p + sc(id) / 2); p += sc(id) + g; }
    const bajar = ordenar => {
      for (let L = 1; L < niveles.length; L++) {
        const des = new Map(niveles[L].map(id => [id, media(padresV(id))]));
        if (ordenar) niveles[L].sort((a, b) => des.get(a) - des.get(b) || pc(a) - pc(b) || pm(a) - pm(b));
        ubicar(niveles[L], id => des.get(id));
      }
    };
    bajar(true);
    for (let L = niveles.length - 2; L >= 0; L--) {
      const des = new Map(niveles[L].map(id => { const hs = hijosV(id); return [id, hs.length ? media(hs) : cc.get(id)]; }));
      ubicar(niveles[L], id => des.get(id));
    }
    bajar(false);
  }
  // eje principal: cada nivel en su columna (o fila), centrado en ella
  const nuevo = new Map(); let m = 0, crossMin = Infinity, crossMax = -Infinity;
  for (const nv of niveles) {
    const ancho = Math.max(...nv.map(sm));
    for (const id of nv) { const c0 = cc.get(id) - sc(id) / 2; nuevo.set(id, [m + (ancho - sm(id)) / 2, c0]); crossMin = Math.min(crossMin, c0); crossMax = Math.max(crossMax, c0 + sc(id)); }
    m += ancho + ACOMODO.nivel;
  }
  // los sueltos: en una fila (o columna) aparte, después del árbol
  if (sueltos.length) {
    const c0 = niveles.length ? crossMax + ACOMODO.nivel : 0;
    let q = 0; for (const id of sueltos) { nuevo.set(id, [q, c0]); q += sm(id) + g; }
    if (!niveles.length) crossMin = 0;
  }
  let mMin = Infinity; for (const [, [a]] of nuevo) mMin = Math.min(mMin, a);
  for (const [, v] of nuevo) v[1] -= crossMin;
  for (const [, v] of nuevo) v[0] -= mMin;
  for (const e of nodos) {
    const [a, b] = nuevo.get(e.id), c = C.get(e.id), nx = x0 + (H ? a : b), ny = y0 + (H ? b : a);
    e.x = r1(e.x + nx - c.x); e.y = r1(e.y + ny - c.y);
  }
  cambio();
  return nodos.map(e => e.id);
}

// ── alinear y repartir (los elementos ya filtrados: con x, y y sin bloquear) ──
function moverA(e, x, y) { e.x = r1(x); e.y = r1(y); }
// modo: al-izq, al-centro, al-der, al-arriba, al-medio, al-abajo
export function alinear(els, modo) {
  const cs = els.map(caja), x0 = Math.min(...cs.map(c => c.x)), x1 = Math.max(...cs.map(c => c.x + c.w)), y0 = Math.min(...cs.map(c => c.y)), y1 = Math.max(...cs.map(c => c.y + c.h));
  els.forEach((e, i) => {
    const c = cs[i];
    if (modo === 'al-izq') moverA(e, x0, e.y);
    if (modo === 'al-der') moverA(e, x1 - c.w, e.y);
    if (modo === 'al-centro') moverA(e, (x0 + x1) / 2 - c.w / 2, e.y);
    if (modo === 'al-arriba') moverA(e, e.x, y0);
    if (modo === 'al-abajo') moverA(e, e.x, y1 - c.h);
    if (modo === 'al-medio') moverA(e, e.x, (y0 + y1) / 2 - c.h / 2);
  });
}
// eje: 'h' (mismo hueco horizontal entre cada uno) o 'v'
export function repartir(els, eje) {
  const h = eje === 'h', pares = els.map(e => [e, caja(e)]).sort((a, b) => h ? a[1].x - b[1].x : a[1].y - b[1].y);
  const ini = h ? pares[0][1].x : pares[0][1].y, ult = pares[pares.length - 1][1], fin = h ? ult.x + ult.w : ult.y + ult.h;
  const suma = pares.reduce((t, [, c]) => t + (h ? c.w : c.h), 0), hueco = (fin - ini - suma) / (pares.length - 1);
  let pos = ini;
  for (const [e, c] of pares) { if (h) moverA(e, pos, e.y); else moverA(e, e.x, pos); pos += (h ? c.w : c.h) + hueco; }
}
