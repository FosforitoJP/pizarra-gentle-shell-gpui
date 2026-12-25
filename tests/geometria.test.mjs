// Geometría y dibujo en node, sin DOM: tamaño que se ve de las cajas, caché de medir() y medidor inyectable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usar, chico } from './ayuda.mjs';
import { ponerMedidor, medir, cacheMedir, tamVisible, medidaTexto, caja, limites, dentro, distSeg, borde } from '../js/geometria.js';
import { svgElemento } from '../js/dibujo.js';
import { porId } from '../js/estado.js';
import { medidorSimulado } from './dom-falso.mjs';

test('2 la caja crece con el texto y vuelve a su tamaño; cambiar w/h/texto invalida', () => {
  usar(chico());
  const a = porId('a'), tv = () => ({ ...tamVisible(a) });
  assert.deepEqual(tv(), { w: 160, h: 80 });
  a.texto = 'una palabra muy larguisimaaaaaaaaaaaaaaaaaaaa y más texto que no entra en una línea '.repeat(3);
  const g = tv(); assert.ok(g.w > 160 && g.h > 80, 'creció: ' + JSON.stringify(g));
  a.texto = 'A'; assert.deepEqual(tv(), { w: 160, h: 80 }, 'volvió');
  a.w = 300; assert.equal(tv().w, 300, 'cambio de w');
  a.h = 200; assert.equal(tv().h, 200, 'cambio de h');
  a.texto = 'x\ny\nz\nw\nv\nu\nt\ns\nr\nq\np'; a.tam = 30; assert.ok(tv().h > 200, 'cambio de tam y líneas');
  assert.equal(medidaTexto(a).lineas.length, 11);
  assert.equal((svgElemento(a).match(/<tspan/g) || []).length, 11, 'el dibujo usa las 11 líneas nuevas');
});

test('2 una palabra larguísima no llena el caché de medir()', () => {
  usar(chico());
  porId('a').texto = 'x'.repeat(20000);
  const t0 = performance.now(); svgElemento(porId('a'));
  assert.ok(cacheMedir.size < 2000, 'entradas: ' + cacheMedir.size);
  assert.ok(performance.now() - t0 < 5000);
});

test('medir() usa el medidor inyectado (y ponerMedidor vacía el caché)', () => {
  const pedidos = [];
  ponerMedidor({ font: '', measureText(t) { pedidos.push(this.font + '|' + t); return { width: 7 * t.length }; } });
  try {
    assert.equal(cacheMedir.size, 0);
    assert.equal(medir('hola', 16, 700), 28);
    assert.equal(medir('hola', 16, 700), 28, 'la segunda vez sale del caché');
    assert.equal(pedidos.length, 1);
    assert.match(pedidos[0], /^700 16px -apple-system.*\|hola$/);
    assert.equal(medir('y'.repeat(300), 10), 2100, 'los textos largos se miden sin guardarse');
    assert.equal(cacheMedir.size, 1);
  } finally { ponerMedidor(medidorSimulado()); }
});

test('caja, límites, borde y distancias', () => {
  usar(chico());
  assert.deepEqual(caja(porId('a')), { x: 0, y: 0, w: 160, h: 80 });
  assert.deepEqual(limites(), { x: 0, y: 0, w: 560, h: 80 });
  assert.equal(limites([]), null);
  assert.ok(dentro([10, 10], { x: 0, y: 0, w: 5, h: 5 }, 5) && !dentro([11, 10], { x: 0, y: 0, w: 5, h: 5 }, 5));
  assert.equal(distSeg([5, 5], [0, 0], [10, 0]), 5);
  assert.deepEqual(borde(porId('a'), [1000, 40]), [166, 40], 'contorno derecho + 6 px');
});
