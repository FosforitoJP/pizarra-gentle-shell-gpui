// Carga, guardado en cola, sondeo y conflictos (js/persistencia.js) con el DOM y el servidor falsos.
// Necesita `node --experimental-vm-modules` (tests/correr.sh lo pasa).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargarPizarra } from './dom-falso.mjs';
import { chico, encimadas, espera } from './ayuda.mjs';

const porId = (p, id) => p.m.estado.porId(id);
const caja = (p, id) => p.pz.caja(porId(p, id));

// ── 13. bandera ordenar ──
const separadas = (p, x, y) => { const a = caja(p, x), b = caja(p, y); return b.x >= a.x + a.w + 39 || a.x >= b.x + b.w + 39 || b.y >= a.y + a.h + 39 || a.y >= b.y + b.h + 39; };
test('13 ordenar: true da espacios a todo y la bandera se borra del archivo', async () => {
  const d = encimadas(); d.ordenar = true;
  const p = await cargarPizarra({ doc: d });
  assert.ok(separadas(p, 'c', 'd') && separadas(p, 'a', 'b'));
  assert.equal('ordenar' in p.pz.doc, false);
  await espera(650);
  assert.equal('ordenar' in p.srv.doc, false, 'guardado sin la bandera');
});
test('13 ordenar: [ids] solo acomoda lo nuevo', async () => {
  const d = encimadas(); d.ordenar = ['b', 'no-existe', 5];
  const p = await cargarPizarra({ doc: d });
  assert.ok(separadas(p, 'a', 'b'));
  assert.equal(porId(p, 'c').x, 600); assert.equal(porId(p, 'd').x, 610, 'c y d no se tocaron');
  assert.equal('ordenar' in p.pz.doc, false);
});
test('13 con la pestaña abierta (cargar(false)) también se aplica y se borra la bandera', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const d = encimadas(); d.ordenar = ['d']; p.srv.doc = d; p.srv.mtime += 5;
  await p.intervalos[0](); await espera(20);
  assert.ok(separadas(p, 'c', 'd'));
  assert.equal(porId(p, 'a').x, 0); assert.equal(porId(p, 'b').x, 20, 'a y b no se tocaron');
  await espera(650);
  assert.equal('ordenar' in p.srv.doc, false, 'guardado sin la bandera');
});

// ── 14. cambio hecho desde afuera ──
const cambioAfuera = (p, f) => { const d = JSON.parse(JSON.stringify(p.srv.doc)); f(d); p.srv.doc = d; p.srv.mtime += 7; };
test('14 un cambio de afuera vacía deshacer/rehacer y avisa; ⌘Z ya no lo revierte', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const { pz, m } = p;
  m.estado.historial(); porId(p, 'a').texto = 'local'; pz.render();
  await espera(5);
  assert.equal(pz.pilaDeshacer.length, 1);
  cambioAfuera(p, d => { d.elementos[1].texto = 'del agente'; });
  await p.intervalos[0](); await espera(10);
  assert.equal(porId(p, 'b').texto, 'del agente');
  assert.equal(pz.pilaDeshacer.length, 0); assert.equal(pz.pilaRehacer.length, 0);
  assert.match(p.el('aviso').textContent, /cambió afuera/);
  pz.deshacer();
  assert.equal(porId(p, 'b').texto, 'del agente', '⌘Z no trae la versión de antes');
  assert.equal(m.persistencia.sucio, false, 'y no guarda nada');
});
test('14 si el usuario empieza a editar mientras llega el sondeo, no se recarga encima', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const { pz, m } = p;
  cambioAfuera(p, d => { d.elementos[0].texto = 'de afuera'; });
  // el sondeo sale con todo quieto; antes de que vuelva la respuesta el usuario empieza a escribir en B
  const real = p.srv.fetch;
  p.srv.fetch = async (u, o) => { const r = await real(u, o); if (String(u).includes('/api/mtime')) pz.editar(porId(p, 'b')); return r; };
  await p.intervalos[0](); await espera(10);
  assert.equal(porId(p, 'a').texto, 'A', 'no recargó');
  assert.ok(pz.editando, 'sigue editando');
  // y dentro de cargar(false): la respuesta del documento llega con una edición en curso
  p.srv.fetch = real; pz.terminarEdicion(); await espera(650);
  p.srv.fetch = async (u, o) => { const r = await real(u, o); if (String(u).includes('/api/doc') && (!o || !o.method)) pz.editar(porId(p, 'b')); return r; };
  cambioAfuera(p, d => { d.elementos[0].texto = 'otra vez'; });
  const cargo = await m.persistencia.cargar(false);
  assert.equal(cargo, false); assert.equal(porId(p, 'a').texto, 'A');
});

// ── 15. guardado ──
test('15 cola: nunca dos POST a la vez y el segundo sale con el mtime nuevo', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const { pz, m } = p;
  p.srv.demora = 60;
  porId(p, 'a').texto = 'uno'; m.persistencia.guardar(); const g1 = pz.guardarYa();
  await espera(10);
  porId(p, 'a').texto = 'dos'; m.persistencia.guardar(); pz.guardarYa();
  await g1; await espera(150);
  assert.equal(p.srv.maxActivos, 1, 'uno a la vez');
  assert.equal(p.srv.posts.length, 2);
  assert.equal(p.srv.posts[1].base, String(p.srv.mtime - 1), 'segundo POST con el mtime que devolvió el primero');
  assert.equal(p.srv.doc.elementos[0].texto, 'dos');
  assert.equal(p.srv.respaldos.length, 0, 'sin conflictos');
  assert.equal(m.persistencia.sucio, false);
});
test('15 si falla, reintenta a 1 s y 2 s y termina guardando', async () => {
  const p = await cargarPizarra({ doc: chico() });
  p.srv.fallar = 2;
  porId(p, 'a').texto = 'x'; p.m.persistencia.guardar(); await p.pz.guardarYa();
  assert.match(p.el('estado').innerHTML, /reintento en 1 s/);
  await espera(1100); assert.match(p.el('estado').innerHTML, /reintento en 2 s/);
  await espera(2100);
  assert.equal(p.srv.doc.elementos[0].texto, 'x'); assert.equal(p.m.persistencia.sucio, false);
  assert.match(p.el('estado').innerHTML, /Guardado/);
});
test('15 en el 409 respalda el documento ACTUAL (con lo hecho durante el guardado) y carga el del archivo', async () => {
  const p = await cargarPizarra({ doc: chico() });
  cambioAfuera(p, d => { d.elementos[1].texto = 'del agente'; });
  p.srv.demora = 40;
  porId(p, 'a').texto = 'antes del POST'; p.m.persistencia.guardar(); const g = p.pz.guardarYa();
  await espera(10); porId(p, 'a').texto = 'durante el POST';
  await g; await espera(20);
  assert.equal(p.srv.respaldos.length, 1);
  assert.equal(p.srv.respaldos[0].elementos[0].texto, 'durante el POST');
  assert.equal(porId(p, 'b').texto, 'del agente', 'cargó la del archivo');
  assert.equal(p.m.persistencia.guardando, false); assert.equal(p.m.persistencia.sucio, false);
});
test('15 al cerrar: pagehide y visibilitychange guardan; keepalive solo con menos de 60 KB', async () => {
  const p = await cargarPizarra({ doc: chico() });
  porId(p, 'a').texto = 'chico'; p.m.persistencia.guardar();
  for (const f of p.ventanaOyentes.pagehide) f({});
  await espera(10);
  assert.equal(p.srv.posts.at(-1).keepalive, true);
  porId(p, 'a').texto = 'x'.repeat(70000); p.m.persistencia.guardar();
  p.documento.hidden = true; p.documento.dispatch('visibilitychange', {});
  await espera(10);
  assert.equal(p.srv.posts.length, 2); assert.equal(p.srv.posts.at(-1).keepalive, false, 'grande: fetch normal');
  assert.ok(p.srv.posts.at(-1).largo > 70000);
});
test('la vista vieja del archivo se usa al abrir y no se vuelve a guardar', async () => {
  const d = chico(); d.vista = { x: 11, y: 22, z: 0.75 };
  const p = await cargarPizarra({ doc: d });
  assert.equal(JSON.stringify(p.pz.vista), '{"x":11,"y":22,"z":0.75}');
  porId(p, 'a').texto = 'x'; p.m.persistencia.guardar(); await p.pz.guardarYa();
  assert.equal('vista' in p.srv.doc, false);
});

// ── 16. flechas a ids que no existen ──
test('16 las flechas sueltas al cargar se avisan una vez y quedan arregladas en el archivo', async () => {
  const d = chico();
  d.elementos.push({ id: 'g', tipo: 'flecha', desde: 'a', hasta: 'fantasma', ladoHasta: 'izq' }, { id: 'h', tipo: 'flecha', desde: 'nadie', hasta: 'b' }, { id: 'k', tipo: 'flecha', desde: 'x1', hasta: 'x2' });
  const p = await cargarPizarra({ doc: d });
  assert.match(p.el('aviso').textContent, /^3 flechas apuntaban a elementos que no existen/);
  await espera(650);
  assert.equal(p.srv.doc.elementos.find(e => e.id === 'g').hasta, null, 'quedó arreglado en el archivo');
  p.el('aviso').textContent = '';
  await p.m.persistencia.cargar(false); assert.equal(p.el('aviso').textContent.includes('no existen'), false, 'no se repite');
  p.pz.render(); assert.ok(!/NaN/.test(p.el('capaEls').innerHTML));
});

// ── fase 3, 5a: crear desde la lista ──
test('5a pizarra nueva desde la lista: el título escrito se aplica y el archivo se guarda enseguida', async () => {
  // así responde el servidor por un archivo que todavía no existe: titulo = nombre del archivo y mtime 0
  const p = await cargarPizarra({ doc: { version: 1, titulo: 'embudo-tienda', elementos: [] }, mtime: 0, query: '&titulo=' + encodeURIComponent('Embudo Tienda') });
  await espera(30);
  assert.equal(p.pz.doc.titulo, 'Embudo Tienda');
  assert.equal(p.el('titulo').value, 'Embudo Tienda');
  assert.equal(p.srv.posts.length, 1, 'guardado ya, sin esperar a que se dibuje algo');
  assert.equal(p.srv.posts[0].base, '0');
  assert.equal(p.srv.doc.titulo, 'Embudo Tienda');
});
test('5a una pizarra que ya existe no cambia de título aunque la URL traiga ?titulo=', async () => {
  const p = await cargarPizarra({ doc: { version: 1, titulo: 'Original', elementos: [] }, mtime: 1000, query: '&titulo=Otro' });
  await espera(30);
  assert.equal(p.pz.doc.titulo, 'Original'); assert.equal(p.srv.posts.length, 0);
});
