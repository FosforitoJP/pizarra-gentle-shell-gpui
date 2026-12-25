// normalizar() en node, sin DOM: lo que viene de afuera queda con valores válidos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chico, docMalo } from './ayuda.mjs';
import { normalizar, tomarSueltas } from '../js/normalizar.js';

const porIdDe = d => id => d.elementos.find(e => e.id === id);

test('10 normalizar: colores, números, opciones e imágenes con valores válidos', () => {
  const d = normalizar(docMalo()), el = porIdDe(d);
  assert.equal(d.elementos.length, 7, 'fuera lo que no es objeto y la imagen con src ajeno');
  assert.equal(el('n').color, '#f5d565', 'nota: color por defecto');
  assert.equal(el('c').color, undefined); assert.equal(el('c').relleno, undefined);
  assert.equal(el('c').x, 0); assert.equal(el('c').w, 160); assert.equal(el('c').h, 80);
  assert.equal(el('c').grosor, undefined); assert.equal(el('c').forma, undefined); assert.equal(el('c').tam, undefined);
  assert.equal(el('t').negrita, undefined);
  assert.equal(el('m').w, 480); assert.equal(el('m').h, 320, 'marco sin w/h');
  assert.equal(el('i'), undefined); assert.equal(el('i2').x, 0); assert.equal(el('i2').w, 240, 'imagen sin x ni tamaño');
  assert.equal(el('f').ruta, undefined); assert.equal(el('f').ladoDesde, undefined); assert.equal(el('f').ajuste, undefined); assert.equal(el('f').p1, undefined);
  assert.equal(JSON.stringify(el('s').puntos), '[[0,0],[3,4]]'); assert.equal(el('s').grosor, undefined);
  assert.equal(d.titulo, '123');
});

test('ids repetidos o que faltan reciben uno nuevo', () => {
  const d = normalizar({ elementos: [{ id: 'a', tipo: 'caja' }, { id: 'a', tipo: 'caja' }, { tipo: 'nota' }, { id: 5, tipo: 'texto' }] });
  const ids = d.elementos.map(e => e.id);
  assert.equal(ids[0], 'a'); assert.notEqual(ids[1], 'a'); assert.ok(ids[2]); assert.equal(ids[3], '5');
  assert.equal(new Set(ids).size, 4);
});

test('16 una flecha a un id que no existe queda suelta al lado del otro extremo; tomarSueltas cuenta flechas una vez', () => {
  const doc = chico();
  doc.elementos.push({ id: 'g', tipo: 'flecha', desde: 'a', hasta: 'fantasma', ladoHasta: 'izq' }, { id: 'h', tipo: 'flecha', desde: 'nadie', hasta: 'b' }, { id: 'k', tipo: 'flecha', desde: 'x1', hasta: 'x2' });
  const d = normalizar(doc), el = porIdDe(d), g = el('g'), h = el('h'), k = el('k');
  assert.equal(g.desde, 'a'); assert.equal(g.hasta, null); assert.equal(g.ladoHasta, undefined);
  assert.equal(JSON.stringify(g.p2), '[240,40]', 'a la derecha de A');
  assert.equal(h.desde, null); assert.equal(JSON.stringify(h.p1), '[320,40]', 'a la izquierda de B');
  assert.ok(k.p1 && k.p2 && k.desde === null && k.hasta === null, 'las dos sueltas');
  assert.equal(el('f').desde, 'a', 'la flecha sana no cambia');
  assert.equal(tomarSueltas(), 3); assert.equal(tomarSueltas(), 0, 'se toma una sola vez');
  normalizar(d); assert.equal(tomarSueltas(), 0, 'ya arregladas no cuentan');
});

// ── fase 3: valor, tasa y url ──
test('valor: número finito ≥ 0, solo en cajas y notas', () => {
  const d = normalizar({ elementos: [
    { id: 'a', tipo: 'caja', valor: 10000 }, { id: 'b', tipo: 'caja', valor: '3200' }, { id: 'c', tipo: 'caja', valor: -1 },
    { id: 'd', tipo: 'caja', valor: 'mucho' }, { id: 'e', tipo: 'caja', valor: Infinity }, { id: 'n', tipo: 'nota', valor: 0 },
    { id: 't', tipo: 'texto', valor: 5 }, { id: 'f', tipo: 'flecha', valor: 5 }, { id: 'g', tipo: 'caja', valor: null },
    { id: 'h', tipo: 'caja', valor: true }, { id: 'i', tipo: 'caja', valor: [1] }, { id: 'j', tipo: 'caja', valor: '"/><script>' },
  ] }), el = porIdDe(d);
  assert.equal(el('a').valor, 10000); assert.equal(el('b').valor, 3200); assert.equal(el('n').valor, 0);
  for (const id of ['c', 'd', 'e', 't', 'f', 'g', 'h', 'i', 'j']) assert.equal('valor' in el(id), false, id);
});

test('tasa: solo false en una flecha', () => {
  const d = normalizar({ elementos: [
    { id: 'f', tipo: 'flecha', tasa: false }, { id: 'g', tipo: 'flecha', tasa: true }, { id: 'h', tipo: 'flecha', tasa: 'no' },
    { id: 'c', tipo: 'caja', tasa: false },
  ] }), el = porIdDe(d);
  assert.equal(el('f').tasa, false);
  for (const id of ['g', 'h', 'c']) assert.equal('tasa' in el(id), false, id);
});

test('url: solo http:// y https:// en cajas, notas, textos e imágenes; javascript: y lo demás se descartan', () => {
  const malas = ['javascript:alert(1)', 'JAVASCRIPT:alert(1)', ' javascript:alert(1)', 'data:text/html,<script>', 'file:///etc/passwd',
    'vbscript:x', '//evil.com', 'https://', 'http://exa mple.com', 'https://a.com/\n<script>', 'https://a.com/"onmouseover="x', 'ftp://a.com', 'https://' + 'a'.repeat(2001), 42, ['https://a.com']];
  const d = normalizar({ elementos: [
    { id: 'c', tipo: 'caja', url: 'https://example.com/informe?a=1&b=2' }, { id: 'n', tipo: 'nota', url: 'http://localhost:8080/x' },
    { id: 't', tipo: 'texto', url: 'HTTPS://Meta.com' }, { id: 'i', tipo: 'imagen', src: '/img/0123456789abcdef0123.png', url: 'https://a.com' },
    { id: 'f', tipo: 'flecha', url: 'https://a.com' }, { id: 'm', tipo: 'marco', url: 'https://a.com' },
    ...malas.map((url, k) => ({ id: 'x' + k, tipo: 'caja', url })),
  ] }), el = porIdDe(d);
  assert.equal(el('c').url, 'https://example.com/informe?a=1&b=2'); assert.equal(el('n').url, 'http://localhost:8080/x');
  assert.equal(el('t').url, 'HTTPS://Meta.com'); assert.equal(el('i').url, 'https://a.com');
  assert.equal('url' in el('f'), false); assert.equal('url' in el('m'), false);
  malas.forEach((u, k) => assert.equal('url' in el('x' + k), false, String(u)));
});
