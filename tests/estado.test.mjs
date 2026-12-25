// Estado compartido en node, sin DOM: índice por id y tope del deshacer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usar, chico } from './ayuda.mjs';
import { E, porId, seleccionados, cambio, historial, ordenDibujo } from '../js/estado.js';

test('8 el deshacer guarda hasta 150 pasos y no más de ~20 MB', () => {
  usar(chico());
  for (let i = 0; i < 200; i++) historial('[' + i + ']');
  assert.equal(E.pilaDeshacer.length, 150);
  assert.equal(E.pilaDeshacer[149], '[199]', 'queda lo más nuevo');
  const grande = 'x'.repeat(3 * 1024 * 1024);
  for (let i = 0; i < 12; i++) historial(grande + i);
  const total = E.pilaDeshacer.reduce((t, f) => t + f.length, 0);
  assert.ok(total <= 20 * 1024 * 1024, 'total ' + total);
  assert.ok(E.pilaDeshacer.length >= 6, 'quedan las fotos que entran: ' + E.pilaDeshacer.length);
  assert.equal(E.pilaDeshacer[E.pilaDeshacer.length - 1], grande + 11);
  historial('y'.repeat(25 * 1024 * 1024));
  assert.equal(E.pilaDeshacer.length, 1, 'una foto enorme sola igual se guarda');
});

test('3 porId sigue al documento aunque se reemplace la lista o cambie su largo', () => {
  usar(chico());
  assert.equal(porId('a').texto, 'A');
  E.doc.elementos.push({ id: 'z', tipo: 'caja', x: 0, y: 0, w: 1, h: 1 });
  assert.equal(porId('z').id, 'z', 'cambió el largo');
  E.doc.elementos = E.doc.elementos.filter(e => e.id !== 'a');
  assert.equal(porId('a'), undefined, 'otra lista');
  E.doc.elementos[0].id = 'b2'; cambio();
  assert.equal(porId('b2').texto, 'B', 'cambio() invalida');
  E.sel = new Set(['b2', 'nada']); assert.deepEqual(seleccionados().map(e => e.id), ['b2']);
});

test('los marcos se dibujan primero', () => {
  usar({ elementos: [{ id: 'a', tipo: 'caja' }, { id: 'm', tipo: 'marco' }, { id: 'b', tipo: 'nota' }] });
  assert.deepEqual(ordenDibujo().map(e => e.id), ['m', 'a', 'b']);
});
