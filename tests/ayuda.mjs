// Lo que comparten las pruebas: diagramas de ejemplo y cómo preparar los módulos puros en node (sin DOM).
import assert from 'node:assert/strict';
import { E, cambio } from '../js/estado.js';
import { ponerMedidor } from '../js/geometria.js';
import { normalizar } from '../js/normalizar.js';
import { medidorSimulado } from './dom-falso.mjs';

// Diagrama grande inventado (606 elementos) para las pruebas de rendimiento y de equivalencia: siempre el mismo,
// sin leer nada del disco. 15×14 cajas en grilla, flechas a la derecha y hacia abajo (rectas, de codo y curvas),
// notas, textos, marcos por fila y trazos.
export function grandeSintetico() {
  const el = [], cols = 15, filas = 14, dx = 260, dy = 200, colores = ['#6aa2ff', '#4fd17f', '#ff9f43', '#8b80ff', '#ff6b5e'];
  const id = (c, f) => `c${f}-${c}`;
  for (let f = 0; f < filas; f += 2) el.push({ id: `m${f}`, tipo: 'marco', x: -40, y: f * dy - 60, w: cols * dx + 40, h: 2 * dy + 20, texto: `Etapa ${f / 2 + 1}`, color: colores[f % 5] });
  for (let f = 0; f < filas; f++) for (let c = 0; c < cols; c++) {
    el.push({ id: id(c, f), tipo: 'caja', x: c * dx, y: f * dy, w: 160, h: 80, texto: `Paso ${f * cols + c + 1} de la tienda`, color: colores[(c + f) % 5], ...(c % 4 === 0 ? { forma: 'rombo' } : {}), ...(c % 7 === 3 ? { negrita: true } : {}) });
  }
  let n = 0;
  for (let f = 0; f < filas; f++) for (let c = 0; c < cols - 1; c++) el.push({ id: `fd${n++}`, tipo: 'flecha', desde: id(c, f), hasta: id(c + 1, f), ...(c % 3 === 0 ? { ruta: 'codo' } : c % 5 === 0 ? { ruta: 'curva' } : {}), ...(c % 6 === 0 ? { texto: 'sigue' } : {}) });
  for (let f = 0; f < filas - 1; f++) for (let c = 0; c < cols; c += 2) el.push({ id: `fa${n++}`, tipo: 'flecha', desde: id(c, f), hasta: id(c, f + 1), ...(c % 4 === 0 ? { ruta: 'codo' } : {}) });
  let k = 0;
  while (el.length < 606 - 30) { const c = k % cols, f = Math.floor(k / cols) % filas; el.push({ id: `n${k}`, tipo: k % 2 ? 'nota' : 'texto', x: c * dx + 170, y: f * dy + 100, ...(k % 2 ? { w: 80, h: 60 } : {}), texto: `Idea ${k}` }); k++; }
  for (let i = 0; el.length < 606; i++) el.push({ id: `s${i}`, tipo: 'trazo', puntos: [[i * 120, filas * dy + 40], [i * 120 + 40, filas * dy + 70], [i * 120 + 80, filas * dy + 40]], color: '#ff6b5e', grosor: 3.5 });
  return { version: 1, titulo: 'Grande de prueba', elementos: el };
}
export const sinGrande = false;
export const grande = () => grandeSintetico();
export const espera = ms => new Promise(r => setTimeout(r, ms));

export const chico = () => ({
  version: 1, titulo: 'Chico', elementos: [
    { id: 'a', tipo: 'caja', x: 0, y: 0, w: 160, h: 80, texto: 'A' },
    { id: 'b', tipo: 'caja', x: 400, y: 0, w: 160, h: 80, texto: 'B' },
    { id: 'f', tipo: 'flecha', desde: 'a', hasta: 'b' },
  ],
});
export const encimadas = () => ({ version: 1, elementos: [
  { id: 'a', tipo: 'caja', x: 0, y: 0, w: 160, h: 80, texto: 'A' },
  { id: 'b', tipo: 'caja', x: 20, y: 10, w: 160, h: 80, texto: 'B' },
  { id: 'c', tipo: 'caja', x: 600, y: 0, w: 160, h: 80, texto: 'C' },
  { id: 'd', tipo: 'caja', x: 610, y: 5, w: 160, h: 80, texto: 'D' },
  { id: 'f', tipo: 'flecha', desde: 'a', hasta: 'b' },
] });

// ── inyección de código (XSS) ──
export const MALO = '#fff"/><image href="nada" onerror="alert(1)"/>';
// inyectado = el atributo se cerró y apareció una etiqueta o un onerror de verdad (escapado como &quot; no cuenta)
export const sinInyeccion = (s, donde) => { assert.ok(!/onerror="|onload="|<image href="nada"|<script|<b>/i.test(s), donde + ': ' + s.slice(0, 300)); };
export const docMalo = () => ({ version: 1, titulo: 123, elementos: [
  { id: 'n', tipo: 'nota', x: 0, y: 0, texto: 'nota', color: MALO },
  { id: 'c', tipo: 'caja', x: '10"/><script>', y: 0, w: 'x', h: null, texto: 'c', color: MALO, relleno: MALO, grosor: '2"><b>', forma: 'rombo"/>', tam: 'enorme' },
  { id: 't', tipo: 'texto', x: 0, y: 100, texto: '<b>hola</b>', color: MALO, negrita: 'si' },
  { id: 'm', tipo: 'marco', x: 0, y: 0, color: MALO },
  { id: 'i', tipo: 'imagen', src: 'javascript:alert(1)" onload="x' },
  { id: 'i2', tipo: 'imagen', src: '/img/0123456789abcdef0123.png' },
  { id: 'f', tipo: 'flecha', desde: 'c', hasta: 'n', color: MALO, ruta: 'codo" x="', ladoDesde: 'cualquiera', ajuste: ['a', 2], p1: [1, NaN] },
  { id: 's', tipo: 'trazo', puntos: [[0, 0], ['1"/>', 2], [3, 4], 'nada'], color: MALO, grosor: Infinity },
  7, null, 'texto suelto',
] });

// Módulos puros en node: medidor simulado y un documento normalizado en el estado compartido, sin nada seleccionado.
ponerMedidor(medidorSimulado());
export function usar(doc, vista = { x: 0, y: 0, z: 1 }) {
  E.doc = normalizar(doc); E.vista = vista; E.sel = new Set(); E.accion = null; E.editando = null; E.hoverId = null; E.herramienta = 'sel';
  E.pilaDeshacer = []; E.pilaRehacer = [];
  cambio();
  return E.doc;
}
