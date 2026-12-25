// Dibujo y exportación en node, sin DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usar, chico, MALO, sinInyeccion, docMalo } from './ayuda.mjs';
import { E, ordenDibujo } from '../js/estado.js';
import { limites } from '../js/geometria.js';
import { svgElemento, armarSvg, OSCURO, CLARO, legible, pdfConImagen } from '../js/dibujo.js';

test('10 svgElemento escapa los atributos aunque el elemento no pase por normalizar', () => {
  usar(chico());
  for (const tipo of ['caja', 'nota', 'texto', 'marco', 'trazo', 'flecha', 'imagen']) {
    const s = svgElemento({ tipo, x: 0, y: 0, w: 100, h: 50, texto: 't', color: MALO, relleno: MALO, puntos: [[0, 0], [5, 5]], src: MALO, p1: [0, 0], p2: [50, 50] });
    sinInyeccion(s, tipo);
  }
});

test('10 un documento malo normalizado se dibuja sin inyección', () => {
  usar(docMalo());
  sinInyeccion(ordenDibujo().map(e => svgElemento(e)).join(''), 'capaEls');
});

test('el texto del elemento que se está escribiendo no se dibuja (salvo al exportar)', () => {
  usar(chico());
  const a = E.doc.elementos[0]; E.editando = a;
  assert.ok(!svgElemento(a).includes('<tspan'));
  assert.ok(svgElemento(a, OSCURO, true).includes('>A</tspan>'));
});

test('exportar: SVG con fondo del tema y colores legibles; PDF de una página', async () => {
  usar(chico());
  const ex = await armarSvg(ordenDibujo(), limites(), CLARO);
  assert.deepEqual([ex.w, ex.h], [640, 160]);
  assert.match(ex.s, /^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="640" height="160" viewBox="-40 -40 640 160"><rect [^>]*fill="#ffffff"\/>/);
  assert.equal(legible('#ffffff', CLARO), CLARO.texto, 'blanco sobre blanco pasa al color del texto');
  const pdf = await pdfConImagen(new Uint8Array([0xff, 0xd8, 0xff]), 2, 2, 10, 10).text();
  assert.match(pdf, /^%PDF-1.4\n/); assert.match(pdf, /%%EOF\n$/);
});
