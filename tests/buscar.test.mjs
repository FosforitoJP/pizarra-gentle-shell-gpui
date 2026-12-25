// Fase 3, punto 4: búsqueda en el diagrama (js/buscar.js), sin DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usar } from './ayuda.mjs';
import { E } from '../js/estado.js';
import { coincidencias, plano } from '../js/buscar.js';

test('busca en cajas, notas, textos, etiquetas de flechas y títulos de marcos, sin mayúsculas ni tildes, en orden de lectura', () => {
  usar({ elementos: [
    { id: 'c2', tipo: 'caja', x: 500, y: 0, texto: 'Campaña de CONVERSIÓN' },
    { id: 'c1', tipo: 'caja', x: 0, y: 0, texto: 'conversion web' },
    { id: 'n', tipo: 'nota', x: 0, y: 400, texto: 'Revisar la conversión' },
    { id: 't', tipo: 'texto', x: 0, y: 200, texto: 'Título: conversiones' },
    { id: 'f', tipo: 'flecha', desde: 'c1', hasta: 'c2', texto: 'Conversión' },
    { id: 'm', tipo: 'marco', x: -40, y: -100, w: 900, h: 700, texto: 'Etapa de conversión' },
    { id: 'i', tipo: 'imagen', src: '/img/0123456789abcdef0123.png', x: 0, y: 0 },
    { id: 's', tipo: 'trazo', puntos: [[0, 0], [1, 1]], texto: 'conversion' },
    { id: 'otra', tipo: 'caja', x: 0, y: 600, texto: 'Leads' },
  ] });
  const ids = coincidencias('CONVERSION', E.doc.elementos).map(e => e.id);
  assert.deepEqual(ids, ['m', 'c1', 'c2', 'f', 't', 'n']);
  assert.deepEqual(coincidencias('campana', E.doc.elementos).map(e => e.id), ['c2'], 'la ñ sin tilde también');
  assert.deepEqual(coincidencias('  ', E.doc.elementos), [], 'vacío: nada');
  assert.deepEqual(coincidencias('zzz', E.doc.elementos), []);
  assert.equal(plano('ÁéÍõÜ'), 'aeiou');
});
