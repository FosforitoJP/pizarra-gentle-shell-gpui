// Fase 3, punto 1: valor en cajas y notas, tasa automática en las flechas (js/valores.js y su dibujo), sin DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usar } from './ayuda.mjs';
import { E, porId, ordenDibujo } from '../js/estado.js';
import { tamVisible, limites } from '../js/geometria.js';
import { svgElemento, armarSvg, CLARO } from '../js/dibujo.js';
import { numeroEs, formatoValor, formatoTasa, leerValor, tasa, tasaPosible, etiquetaFlecha } from '../js/valores.js';

const embudo = () => ({ version: 1, elementos: [
  { id: 'v', tipo: 'caja', x: 0, y: 0, w: 160, h: 80, texto: 'Visitas', valor: 10000 },
  { id: 'l', tipo: 'caja', x: 400, y: 0, w: 160, h: 80, texto: 'Leads', valor: 3200 },
  { id: 'c', tipo: 'nota', x: 800, y: 0, texto: 'Compras', valor: 96 },
  { id: 's', tipo: 'caja', x: 0, y: 300, w: 160, h: 80, texto: 'Sin valor' },
  { id: 'f1', tipo: 'flecha', desde: 'v', hasta: 'l' },
  { id: 'f2', tipo: 'flecha', desde: 'l', hasta: 'c', texto: 'compran' },
  { id: 'f3', tipo: 'flecha', desde: 'v', hasta: 's' },
] });

test('formato es: miles con punto, decimales con coma, millones con M', () => {
  assert.equal(formatoValor(10000), '10.000');
  assert.equal(formatoValor(3200), '3.200');
  assert.equal(formatoValor(999), '999');
  assert.equal(formatoValor(1.5), '1,5');
  assert.equal(formatoValor(1500000), '1,5 M');
  assert.equal(formatoValor(2000000), '2 M');
  assert.equal(formatoValor(0), '0');
  assert.equal(numeroEs(1234567.891, 2), '1.234.567,89');
});

test('tasa: sin decimales desde 10 %, con uno por debajo', () => {
  assert.equal(formatoTasa(32), '32 %');
  assert.equal(formatoTasa(3.2), '3,2 %');
  assert.equal(formatoTasa(3), '3 %');
  assert.equal(formatoTasa(9.96), '10 %', 'redondeado a 10 ya va sin decimales');
  assert.equal(formatoTasa(150), '150 %');
  assert.equal(formatoTasa(0), '0 %');
});

test('leerValor entiende lo que se escribe en el panel', () => {
  for (const [s, v] of [['10000', 10000], ['10.000', 10000], ['1,5', 1.5], ['3.5', 3.5], ['1,5 M', 1500000], ['2k', 2000], [' 0 ', 0], ['1.234.567', 1234567]]) assert.equal(leerValor(s), v, s);
  assert.equal(leerValor(''), null); assert.equal(leerValor('   '), null);
  for (const s of ['-5', 'abc', '1,2,3', '1e5', 'NaN', 'Infinity']) assert.ok(Number.isNaN(leerValor(s)), s);
});

test('la flecha muestra hasta ÷ desde, con o sin texto propio; tasa:false la oculta', () => {
  usar(embudo());
  assert.equal(tasa(porId('f1')), '32 %');
  assert.equal(etiquetaFlecha(porId('f1')), '32 %');
  assert.equal(etiquetaFlecha(porId('f2')), 'compran · 3 %', '96 ÷ 3200');
  assert.equal(tasaPosible(porId('f3')), false, 'un extremo sin valor'); assert.equal(etiquetaFlecha(porId('f3')), '');
  porId('f1').tasa = false;
  assert.equal(etiquetaFlecha(porId('f1')), ''); assert.equal(tasaPosible(porId('f1')), true, 'aplica aunque esté oculta');
  porId('v').valor = 0; porId('f1').tasa = undefined;
  assert.equal(tasaPosible(porId('f1')), false, 'origen 0: no hay tasa');
  // una punta suelta no tiene tasa
  assert.equal(tasa({ tipo: 'flecha', desde: 'l', hasta: null, p2: [0, 0] }), '');
});

test('la tasa se recalcula sola al cambiar un valor y sale en el dibujo y la exportación', async () => {
  usar(embudo());
  const f1 = porId('f1');
  assert.match(svgElemento(f1), />32 %<\/tspan>/);
  porId('l').valor = 500;
  assert.match(svgElemento(f1), />5 %<\/tspan>/);
  porId('l').valor = 320;
  assert.match(svgElemento(f1), />3,2 %<\/tspan>/);
  const ex = await armarSvg(ordenDibujo(), limites(), CLARO);
  assert.match(ex.s, />3,2 %<\/tspan>/); assert.match(ex.s, />compran · 30 %<\/tspan>/);
  assert.match(ex.s, />10.000<\/tspan>/, 'el valor de la caja también se exporta');
});

test('el valor va debajo del texto, en su línea, más tenue, y suma al tamaño visible', () => {
  usar(embudo());
  const v = porId('v'), s = svgElemento(v);
  const ys = [...s.matchAll(/<tspan x="[^"]+" y="([^"]+)">([^<]*)<\/tspan>/g)].map(m => [m[2], +m[1]]);
  assert.deepEqual(ys.map(x => x[0]), ['Visitas', '10.000']);
  assert.ok(ys[1][1] > ys[0][1], 'el valor está debajo');
  assert.match(s, /fill-opacity="\.62"[^>]*><tspan[^>]*>10.000/, 'más tenue');
  // una caja chica crece para que entren texto + valor
  v.h = 30; const alto = tamVisible(v).h;
  delete v.valor; assert.ok(tamVisible(v).h < alto, 'sin valor vuelve a su alto');
  // ancho: un valor largo agranda la caja
  const n = porId('c'); n.w = 40; n.texto = ''; n.valor = 123456789;
  assert.ok(tamVisible(n).w > 40);
  assert.match(svgElemento(n), />123,5 M</);
});

test('sin valor no hay línea de valor; mientras se escribe, el valor sigue a la vista', () => {
  usar(embudo());
  const s = porId('s');
  assert.ok(!/fill-opacity="\.62"/.test(svgElemento(s)));
  E.editando = porId('v');
  assert.ok(!svgElemento(porId('v')).includes('>Visitas<'), 'mientras se escribe, el texto no se dibuja');
  assert.ok(svgElemento(porId('v')).includes('>10.000<'), 'el valor sí');
  E.editando = null;
});
