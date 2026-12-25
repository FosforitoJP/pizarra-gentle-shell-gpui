// Pantalla de inicio (js/lista.js) con el DOM falso. Necesita `node --experimental-vm-modules`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { cargarLista } from './dom-falso.mjs';

test('18 crear una pizarra nueva usa la ruta absoluta de la carpeta de diagramas', async () => {
  const carpeta = path.join(os.tmpdir(), 'pizarra-prueba', 'diagramas');
  const { ctx, el } = await cargarLista({ lista: { carpeta, diagramas: [{ ruta: carpeta + '/embudo-tienda.json', titulo: 'Embudo', mtime: 1, elementos: 3, versiones: 0 }] } });
  el('nombre').value = 'Embudo Tienda';
  el('nueva').dispatch('submit', { preventDefault() { } });
  const f = new URLSearchParams(ctx.location.href.slice(2)).get('f');
  assert.equal(f, carpeta + '/embudo-tienda-2.json', 'ruta absoluta (y sin pisar la que ya existe): ' + ctx.location.href);
  assert.equal(f, new URLSearchParams(('/?f=' + encodeURIComponent(carpeta + '/embudo-tienda-2.json')).slice(2)).get('f'), 'misma clave que al abrirla desde la lista');
  assert.equal(new URLSearchParams(ctx.location.href.slice(2)).get('titulo'), 'Embudo Tienda');
});

test('la lista muestra cada pizarra con su fecha, elementos y versiones, escapada', async () => {
  const { el } = await cargarLista({ lista: { carpeta: '/c', diagramas: [{ ruta: '/c/a.json', titulo: '<b>Uno</b>', mtime: Date.now() / 1000, elementos: 1, versiones: 2 }] } });
  const h = el('lista').innerHTML;
  assert.ok(h.includes('&lt;b&gt;Uno&lt;/b&gt;'), 'título escapado');
  assert.match(h, /hoy \d\d:\d\d · 1 elemento · 2 versi/);
  assert.equal(el('cuantas').textContent, '1 pizarra');
});

test('5b la lista dice «1 versión» y «3 versiones»', async () => {
  const { el } = await cargarLista({ lista: { carpeta: '/c', diagramas: [
    { ruta: '/c/a.json', titulo: 'Una', mtime: 1, elementos: 2, versiones: 1 },
    { ruta: '/c/b.json', titulo: 'Tres', mtime: 1, elementos: 2, versiones: 3 },
    { ruta: '/c/c.json', titulo: 'Ninguna', mtime: 1, elementos: 2, versiones: 0 },
  ] } });
  const h = el('lista').innerHTML;
  assert.match(h, /· 1 versión</); assert.match(h, /· 3 versiones</);
  assert.ok(!h.includes('versiónes'));
  assert.equal((h.match(/\d+ versi(ón|ones)</g) || []).length, 2, 'sin versiones no dice nada');
});
