// Ordenar espacios, imán, alinear y repartir en node, sin DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usar, encimadas } from './ayuda.mjs';
import { E, porId } from '../js/estado.js';
import { caja } from '../js/geometria.js';
import { ordenarEspacios, imanar, alinear, repartir, acomodar } from '../js/espacios.js';

test('6 ordenar con afectados separa lo afectado (64 px si los une una flecha) y no toca lo demás', () => {
  usar(encimadas());
  ordenarEspacios(new Set(['b']));
  const a = caja(porId('a')), b = caja(porId('b'));
  assert.ok(b.x - (a.x + a.w) >= 64 - 0.5 || b.y - (a.y + a.h) >= 64 - 0.5, 'a y b separados 64: ' + JSON.stringify([a, b]));
  assert.equal(porId('c').x, 600); assert.equal(porId('d').x, 610, 'c y d (no afectados) quedan como estaban');
  ordenarEspacios(null);
  const c = caja(porId('c')), d = caja(porId('d'));
  assert.ok(d.x - (c.x + c.w) >= 40 - 0.5 || d.y - (c.y + c.h) >= 40 - 0.5, 'sin afectados ordena todo (40 sin flecha)');
});

test('6 dentro de un marco el contenido queda a 24 px del borde y debajo del título, y el marco crece', () => {
  usar({ elementos: [{ id: 'm', tipo: 'marco', x: 0, y: 0, w: 200, h: 120 }, { id: 'a', tipo: 'caja', x: 2, y: 2, w: 160, h: 80 }] });
  ordenarEspacios(null);
  const a = porId('a'), m = porId('m');
  assert.deepEqual([a.x, a.y], [24, 44]);
  assert.deepEqual([m.w, m.h], [208, 148]);
});

test('imán: se pega al borde de otro elemento a menos de 7 px de pantalla', () => {
  usar(encimadas());
  const r = imanar({ x: 0, y: 200, w: 160, h: 80 }, 595, 0, new Set(['a']));
  assert.equal(r.dx, 600, 'borde izquierdo con el de C'); assert.equal(r.guias.length, 1);
  E.vista = { x: 0, y: 0, z: 0.5 };
  assert.equal(imanar({ x: 0, y: 200, w: 160, h: 80 }, 588, 0, new Set(['a'])).dx, 600, 'con zoom 50 % la tolerancia es de 14 px del lienzo');
});

test('alinear y repartir', () => {
  usar(encimadas());
  const els = ['a', 'b', 'c'].map(porId);
  alinear(els, 'al-arriba'); assert.deepEqual(els.map(e => e.y), [0, 0, 0]);
  alinear(els, 'al-der'); assert.deepEqual(els.map(e => e.x), [600, 600, 600]);
  els[0].x = 0; els[1].x = 100; els[2].x = 1000;
  repartir(els, 'h'); assert.deepEqual(els.map(e => e.x), [0, 500, 1000]);
});

// ── fase 3: acomodar como árbol ──
const caj = (id, x, y, extra = {}) => ({ id, tipo: 'caja', x, y, w: 160, h: 80, texto: id, ...extra });
const fl = (desde, hasta, extra = {}) => ({ id: desde + '>' + hasta, tipo: 'flecha', desde, hasta, ...extra });
const cs = ids => ids.map(id => caja(porId(id)));
const centroY = b => b.y + b.h / 2, centroX = b => b.x + b.w / 2;
const seEnciman = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('acomodar →: niveles por el camino más largo, 96 px entre niveles y 40 entre hermanos, hijos centrados', () => {
  // r → a, b, c; a → d; r → d (camino corto) : d queda en el nivel 2 (el más largo)
  usar({ elementos: [caj('d', 900, 900), caj('c', 50, 700), caj('a', 300, 10), caj('b', 600, 400), caj('r', 100, 100), fl('r', 'a'), fl('r', 'b'), fl('r', 'c'), fl('a', 'd'), fl('r', 'd')] });
  const movidos = acomodar(['r', 'a', 'b', 'c', 'd'].map(porId), 'der');
  assert.deepEqual(new Set(movidos), new Set(['r', 'a', 'b', 'c', 'd']));
  const [r, a, b, c, d] = cs(['r', 'a', 'b', 'c', 'd']);
  assert.equal(a.x, r.x + r.w + 96); assert.equal(b.x, a.x); assert.equal(c.x, a.x);
  assert.equal(d.x, a.x + a.w + 96, 'd en el nivel 2 (camino más largo)');
  // hermanos a 40 px, en el orden de su posición actual (a arriba, b, c abajo)
  assert.deepEqual([a.y, b.y, c.y].map(y => y - a.y), [0, 120, 240]);
  // hijos centrados respecto del padre
  assert.ok(Math.abs((centroY(a) + centroY(b) + centroY(c)) / 3 - centroY(r)) < 0.6, 'el bloque de hijos centrado en r');
  assert.ok(Math.abs(centroY(d) - (centroY(a) + centroY(r)) / 2) < 0.6, 'd centrado entre sus dos padres');
  // conserva la esquina superior izquierda (la mínima de los acomodados: x 50, y 10)
  const todos = [r, a, b, c, d];
  assert.equal(Math.min(...todos.map(q => q.x)), 50); assert.equal(Math.min(...todos.map(q => q.y)), 10);
  // las flechas no cambian
  assert.equal(porId('r>a').ruta, undefined); assert.equal(porId('r>a').desde, 'r');
});

test('acomodar ↓: los niveles van de arriba abajo y los hermanos de izquierda a derecha', () => {
  usar({ elementos: [caj('r', 0, 0), caj('a', 500, 300), caj('b', 0, 300), fl('r', 'a'), fl('r', 'b')] });
  acomodar(['r', 'a', 'b'].map(porId), 'abajo');
  const [r, a, b] = cs(['r', 'a', 'b']);
  assert.equal(a.y, r.y + r.h + 96); assert.equal(b.y, a.y);
  assert.equal(a.x, b.x + b.w + 40, 'b a la izquierda (posición actual), a 40 px');
  assert.ok(Math.abs((centroX(a) + centroX(b)) / 2 - centroX(r)) < 0.6);
});

test('acomodar: el baricentro de los padres ordena cada nivel (menos cruces)', () => {
  // p1 arriba, p2 abajo; h2 es hijo de p1 y h1 de p2, pero h1 está más arriba ahora: el baricentro lo baja
  usar({ elementos: [caj('p1', 0, 0), caj('p2', 0, 200), caj('h1', 400, 0), caj('h2', 400, 200), fl('p1', 'h2'), fl('p2', 'h1')] });
  acomodar(['p1', 'p2', 'h1', 'h2'].map(porId), 'der');
  const [p1, p2, h1, h2] = cs(['p1', 'p2', 'h1', 'h2']);
  assert.ok(p1.y < p2.y); assert.ok(h2.y < h1.y, 'h2 (hijo de p1) queda arriba: las flechas no se cruzan');
});

test('acomodar: los ciclos se rompen por posición actual y los sueltos van en una fila aparte al final', () => {
  usar({ elementos: [caj('b', 500, 0), caj('a', 0, 0), caj('c', 900, 300), caj('s1', 300, 900), caj('s2', 100, 950), fl('a', 'b'), fl('b', 'c'), fl('c', 'a')] });
  acomodar(['a', 'b', 'c', 's1', 's2'].map(porId), 'der');
  const [a, b, c, s1, s2] = cs(['a', 'b', 'c', 's1', 's2']);
  assert.ok(a.x < b.x && b.x < c.x, 'a (el primero por posición) es la raíz: a → b → c');
  assert.equal(s1.y, s2.y, 'los sueltos en una fila'); assert.equal(s2.y, a.y + a.h + 96, 'debajo del árbol');
  assert.equal(s1.x, s2.x + s2.w + 40, 'en el orden de su posición actual');
  assert.equal(s2.x, a.x, 'empiezan donde el árbol');
});

test('acomodar respeta el tamaño visible, ignora lo bloqueado y lo que no es caja, nota, texto o imagen', () => {
  usar({ elementos: [caj('r', 0, 0), caj('g', 300, 0, { w: 300, h: 200 }), caj('x', 300, 400), caj('k', 50, 50, { bloqueado: true }),
    { id: 'm', tipo: 'marco', x: -100, y: -100, w: 50, h: 50 }, fl('r', 'g'), fl('r', 'x'), fl('r', 'k')] });
  const movidos = acomodar(['r', 'g', 'x', 'k', 'm'].map(porId), 'der');
  assert.deepEqual(new Set(movidos), new Set(['r', 'g', 'x']));
  const [g, x] = cs(['g', 'x']);
  assert.equal(x.y, g.y + g.h + 40, 'el alto de la caja grande cuenta');
  assert.equal(x.x, g.x + (g.w - x.w) / 2, 'centrado en la columna del nivel');
  assert.deepEqual([porId('k').x, porId('m').x], [50, -100], 'bloqueado y marco no se movieron');
  assert.deepEqual(acomodar([porId('r')], 'der'), [], 'con menos de 2 no hace nada');
});
