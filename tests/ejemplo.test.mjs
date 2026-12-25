// El ejemplo del paquete (ejemplos/embudo-tienda-ejemplo.json) se limpia sin cambios de forma y muestra lo nuevo:
// valor en cada etapa con sus tasas, flechas de codo y marcos. Sin DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { usar } from './ayuda.mjs';
import { porId } from '../js/estado.js';
import { etiquetaFlecha } from '../js/valores.js';

const crudo = JSON.parse(fs.readFileSync(new URL('../ejemplos/embudo-tienda-ejemplo.json', import.meta.url), 'utf8'));

test('el ejemplo es un diagrama válido y normalizar no le quita nada', () => {
  const doc = usar(structuredClone(crudo));
  assert.equal(doc.elementos.length, crudo.elementos.length);
  assert.ok(doc.elementos.some(e => e.tipo === 'marco'), 'tiene marco');
  assert.ok(doc.elementos.some(e => e.tipo === 'flecha' && e.ruta === 'codo'), 'tiene flecha de codo');
  assert.equal(porId('anuncios').url, 'https://example.com/informe-anuncios');
});

test('el ejemplo muestra las tasas del embudo y oculta las de los canales', () => {
  usar(structuredClone(crudo));
  assert.equal(etiquetaFlecha(porId('f4')), '8 %');
  assert.equal(etiquetaFlecha(porId('f5')), '50 %');
  assert.equal(etiquetaFlecha(porId('f6')), 'pagan · 35 %');
  assert.equal(etiquetaFlecha(porId('f1')), '', 'tasa: false');
  assert.equal(etiquetaFlecha(porId('f3')), 'boletín');
});
