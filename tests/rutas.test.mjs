// Rutas de flechas en node, sin DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usar, chico, grande, sinGrande } from './ayuda.mjs';
import { E, cambio, porId } from '../js/estado.js';
import { rutaFlecha, extremos, obstaculos, cruza, choquesRuta, moverPunta } from '../js/rutas.js';

test('5 choquesRuta con descarte por caja da lo mismo que probar todos los obstáculos', { skip: sinGrande }, () => {
  usar(grande());
  const obst = obstaculos();
  const bruto = pts => { let n = 0; for (let i = 0; i < pts.length - 1; i++) for (const r of obst) if (cruza(pts[i], pts[i + 1], r)) n++; return n; };
  let rutas = 0;
  for (const f of E.doc.elementos.filter(e => e.tipo === 'flecha')) {
    for (const ruta of ['recta', 'codo', 'curva']) { const r0 = f.ruta; f.ruta = ruta; cambio(); const pts = rutaFlecha(f).pts; assert.equal(choquesRuta(pts), bruto(pts)); f.ruta = r0; rutas++; }
  }
  // tramos horizontales y verticales exactos (caja de la ruta sin alto o sin ancho)
  for (const r of obst.slice(0, 50)) { const y = r.y + r.h / 2, x = r.x + r.w / 2; for (const pts of [[[r.x - 50, y], [r.x + r.w + 50, y]], [[x, r.y - 50], [x, r.y + r.h + 50]], [[r.x - 50, r.y], [r.x + r.w + 50, r.y]]]) assert.equal(choquesRuta(pts), bruto(pts)); }
  assert.ok(rutas > 500);
});

test('cruza: atravesar cuenta, rozar el borde no', () => {
  const r = { x: 0, y: 0, w: 100, h: 50 };
  assert.equal(cruza([-10, 25], [110, 25], r), true);
  assert.equal(cruza([-10, 0], [110, 0], r), false, 'por el borde');
  assert.equal(cruza([-10, -5], [110, -5], r), false, 'por afuera');
  assert.equal(cruza([50, -10], [50, 60], r), true, 'vertical');
});

test('flecha recta entre dos cajas: sale y llega por el contorno; codo esquiva lo que hay en el medio', () => {
  usar(chico());
  assert.deepEqual(extremos(porId('f')), [[166, 40], [394, 40]]);
  E.doc.elementos.push({ id: 'm', tipo: 'caja', x: 200, y: 0, w: 120, h: 80, texto: 'M' }); cambio();
  porId('f').ruta = 'codo'; cambio();
  assert.equal(choquesRuta(rutaFlecha(porId('f')).pts), 0, 'el codo rodea la caja del medio');
});

test('moverPunta pega la punta al lado más cercano o la deja suelta', () => {
  usar(chico());
  const f = porId('f');
  assert.equal(moverPunta(f, 'hasta', [400, 40]).id, 'b'); assert.equal(f.ladoHasta, 'izq');
  assert.equal(moverPunta(f, 'hasta', [480, 40]).id, 'b'); assert.equal(f.ladoHasta, undefined, 'en el centro: lado automático');
  assert.equal(moverPunta(f, 'hasta', [900, 900]), null); assert.equal(f.hasta, null); assert.deepEqual(f.p2, [900, 900]);
});
