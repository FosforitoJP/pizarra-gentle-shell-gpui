// La pizarra entera (js/pizarra.js y lo que importa) con el DOM falso de dom-falso.mjs: dibujo por capas, puntero,
// panel, pegar, deshacer y window.pz. Necesita `node --experimental-vm-modules` (tests/correr.sh lo pasa).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargarPizarra, evPuntero, contador } from './dom-falso.mjs';
import { chico, encimadas, grande, sinGrande, espera, MALO, sinInyeccion, docMalo } from './ayuda.mjs';

const pantalla = (p, q) => [q[0] * p.pz.vista.z + p.pz.vista.x, q[1] * p.pz.vista.z + p.pz.vista.y];
const porId = (p, id) => p.m.estado.porId(id);

// ── 1. vista sin reconstruir #capaEls ──
test('1 zoom y rueda no reescriben #capaEls y juntan el dibujo en un cuadro', { skip: sinGrande }, async () => {
  const p = await cargarPizarra({ doc: grande() });
  const svg = p.el('lienzo'), antes = contador.porId.capaEls || 0;
  for (let i = 0; i < 10; i++) svg.dispatch('wheel', evPuntero(600, 400, { ctrlKey: true, deltaY: -2 }));
  for (let i = 0; i < 10; i++) svg.dispatch('wheel', evPuntero(600, 400, { deltaX: 3, deltaY: 1 }));
  assert.equal(p.colaRaf.length, 1, 'un solo cuadro pedido para 20 eventos');
  p.flush();
  assert.equal(contador.porId.capaEls || 0, antes, '#capaEls no se tocó');
  const { x, y, z } = p.pz.vista;
  assert.equal(p.el('mundo').getAttribute('transform'), `translate(${x} ${y}) scale(${z})`);
  assert.equal(p.el('puntos').getAttribute('patternTransform'), `translate(${x} ${y}) scale(${z})`);
  assert.equal(p.el('zoomTxt').textContent, Math.round(z * 100) + '%');
});
test('1 zoom con selección repinta #capaUI (grosores en px de pantalla)', async () => {
  const p = await cargarPizarra({ doc: chico() });
  p.pz.sel = new Set(['a', 'b']); p.pz.render();
  const ui0 = p.el('capaUI').innerHTML;
  p.el('lienzo').dispatch('wheel', evPuntero(600, 400, { ctrlKey: true, deltaY: -20 })); p.flush();
  assert.notEqual(p.el('capaUI').innerHTML, ui0);
});
test('1 arrastrar reescribe solo los elementos que cambiaron y el resultado es igual a dibujar todo', { skip: sinGrande }, async () => {
  const p = await cargarPizarra({ doc: grande() });
  const { pz } = p, svg = p.el('lienzo');
  pz.vista = { x: 40, y: 40, z: 0.5 }; pz.render(); p.flush();
  const f = pz.doc.elementos.find(e => e.tipo === 'flecha' && e.desde && e.hasta), b = pz.caja(porId(p, f.desde));
  const q = pantalla(p, [b.x + b.w / 2, b.y + b.h / 2]);
  svg.dispatch('pointermove', evPuntero(q[0], q[1])); svg.dispatch('pointerdown', evPuntero(q[0], q[1])); p.flush();
  const b0 = contador.bytes;
  for (let i = 1; i <= 10; i++) { svg.dispatch('pointermove', evPuntero(q[0] + i * 7, q[1] + i)); p.flush(); }
  const porPaso = (contador.bytes - b0) / 10;
  assert.ok(porPaso < 20000, 'bytes escritos por paso: ' + porPaso);
  const esperado = p.m.estado.ordenDibujo().map(e => '<g>' + p.m.dibujo.svgElemento(e) + '</g>').join('');
  assert.equal(p.el('capaEls').children.map(h => '<g>' + h.innerHTML + '</g>').join(''), esperado);
  svg.dispatch('pointerup', evPuntero(q[0] + 70, q[1] + 10)); p.flush();
});

test('2 al cambiar el texto, el dibujo de la caja usa las líneas nuevas', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const a = porId(p, 'a'); a.texto = 'x\ny\nz\nw\nv\nu\nt\ns\nr\nq\np'; a.tam = 30; p.pz.render();
  assert.equal((p.el('capaEls').innerHTML.match(/<tspan/g) || []).length, 11 + 1, '11 líneas (+1 de la caja B)');
});

// ── 3. índice por id ──
test('3 porId y seleccionados siguen al documento tras pegar, borrar, deshacer y rehacer', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const { pz } = p;
  pz.sel = new Set(['a']);
  pz.pegar([{ id: 'q', tipo: 'caja', x: 1, y: 1, w: 160, h: 80, texto: 'Q' }]);
  const nuevoId = [...pz.sel][0];
  assert.equal(porId(p, nuevoId).texto, 'Q', 'lo pegado se encuentra');
  p.m.pizarra.borrarIds(new Set(['a']));
  assert.equal(porId(p, 'a'), undefined, 'lo borrado ya no está');
  assert.equal(porId(p, 'f'), undefined, 'su flecha tampoco');
  pz.deshacer(); assert.equal(porId(p, nuevoId), undefined, 'deshacer el pegado');
  assert.equal(porId(p, 'a').texto, 'A');
  pz.rehacer(); assert.equal(porId(p, nuevoId).texto, 'Q', 'rehacer');
  pz.sel = new Set(['a', 'b', 'nada']);
  // rehacer volvió al estado de después de borrar 'a' (el borrado directo no pasó por el historial)
  assert.equal(JSON.stringify(p.m.estado.seleccionados().map(e => e.id)), '["b"]');
});

// ── 4. hover ──
test('4 el hover que cambia de elemento repinta solo #capaUI', { skip: sinGrande }, async () => {
  const p = await cargarPizarra({ doc: grande() });
  p.pz.vista = { x: 40, y: 40, z: 0.5 }; p.pz.render(); p.flush();
  const cajas = p.pz.doc.elementos.filter(e => e.tipo === 'caja').slice(0, 6);
  const els0 = contador.porId.capaEls || 0, ui0 = contador.porId.capaUI || 0;
  for (const c of cajas) { const b = p.pz.caja(c), q = pantalla(p, [b.x + b.w / 2, b.y + b.h / 2]); p.el('lienzo').dispatch('pointermove', evPuntero(q[0], q[1])); p.flush(); assert.equal(p.pz.hoverId, c.id); }
  assert.equal(contador.porId.capaEls || 0, els0, '#capaEls intacto');
  assert.ok((contador.porId.capaUI || 0) > ui0, '#capaUI repintado');
});

// ── 5. rutas de codo ──
test('5 el caché de rutas de codo sobrevive al hover y al zoom', { skip: sinGrande }, async () => {
  const p = await cargarPizarra({ doc: grande() });
  const { cacheRuta } = p.m.rutas;
  p.pz.render(); const n = cacheRuta.size; assert.ok(n > 0);
  p.el('lienzo').dispatch('pointermove', evPuntero(300, 300)); p.el('lienzo').dispatch('wheel', evPuntero(300, 300, { ctrlKey: true, deltaY: 2 })); p.flush();
  p.pz.elementoEn([100, 100]);
  assert.equal(cacheRuta.size, n);
});

// ── 6. ordenar al cambiar el estilo ──
test('6 cambiar color/papel/relleno/grosor/punteada/ruta no reordena; tamaño, negrita y forma sí', async () => {
  const p = await cargarPizarra({ doc: encimadas() });
  const { pz } = p, pos = () => JSON.stringify(pz.doc.elementos.map(e => [e.x, e.y]));
  pz.sel = new Set(['b']); const p0 = pos();
  for (const [c, v] of [['color', '#ff6b5e'], ['relleno', '#3b1f1e'], ['grosor', '3.5'], ['punteada', 'true'], ['papel', '#ffb4a8']]) { pz.ponerCampo(c, v); assert.equal(pos(), p0, c + ' no mueve'); }
  pz.sel = new Set(['f']); pz.ponerCampo('ruta', 'codo'); assert.equal(pos(), p0, 'ruta no mueve');
  pz.sel = new Set(['b']); pz.ponerCampo('negrita', 'true'); assert.notEqual(pos(), p0, 'negrita sí ordena');
  const p1 = pos(); pz.sel = new Set(['d']); pz.ponerCampo('nivel', 'L'); assert.notEqual(pos(), p1, 'tamaño sí ordena');
});

// ── 7. panel ──
test('7 el panel se repinta cuando cambia el documento o la selección, y no si nada cambió', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const { pz } = p;
  pz.sel = new Set(['a']); pz.render();
  assert.equal(p.el('panel').hidden, false);
  assert.ok(p.el('panel').innerHTML.includes('«A»'));
  const n0 = contador.porId.panel; p.m.pizarra.pintarPanel(); assert.equal(contador.porId.panel, n0, 'sin cambios no se reescribe');
  pz.ponerCampo('color', '#ff6b5e');
  assert.ok(/data-v="#ff6b5e" aria-pressed="true"/.test(p.el('panel').innerHTML), 'muestra el color nuevo');
  pz.sel = new Set(['b']); pz.render(); assert.ok(p.el('panel').innerHTML.includes('«B»'), 'otra selección');
  pz.sel = new Set(); pz.render(); assert.equal(p.el('panel').hidden, true);
});
test('alinear, repartir, enderezar, capas y bloquear desde el panel dejan un paso de deshacer cada uno', async () => {
  const p = await cargarPizarra({ doc: encimadas() });
  const { pz } = p;
  pz.sel = new Set(['a', 'c', 'd']);
  pz.accionPanel('al-arriba'); assert.deepEqual(['a', 'c', 'd'].map(id => porId(p, id).y), [0, 0, 0]); // (arreglos armados acá: mismo contexto)
  pz.accionPanel('rep-h'); assert.deepEqual(['a', 'c', 'd'].map(id => porId(p, id).x), [0, 305, 610], 'mismo hueco entre los tres');
  pz.accionPanel('fondo'); assert.equal(pz.doc.elementos.slice(0, 3).map(e => e.id).join(), 'a,c,d');
  pz.accionPanel('bloquear'); assert.ok(porId(p, 'a').bloqueado);
  pz.accionPanel('al-izq'); assert.equal(porId(p, 'c').x, 305, 'lo bloqueado no se alinea');
  assert.equal(pz.pilaDeshacer.length, 4);
  pz.sel = new Set(['f']); porId(p, 'f').ajuste = [10, 10]; pz.accionPanel('enderezar'); assert.equal(porId(p, 'f').ajuste, undefined);
});

// ── 10. inyección de código al pegar o restaurar ──
test('10 pegar una nota con un color que cierra el atributo no inyecta nada', async () => {
  const p = await cargarPizarra({ doc: chico() });
  p.pz.pegar([{ id: 'x', tipo: 'nota', x: 0, y: 0, w: 200, h: 150, texto: 'hola', color: MALO }]);
  sinInyeccion(p.el('capaEls').innerHTML, 'tras pegar');
  // el mismo pegado por el evento paste del documento
  p.documento.dispatch('paste', { target: p.el('sumidero'), preventDefault() { }, clipboardData: { files: [], getData: () => JSON.stringify({ pizarra: 1, elementos: docMalo().elementos }) } });
  sinInyeccion(p.el('capaEls').innerHTML, 'tras el evento paste');
});
test('10 restaurar una versión del historial la normaliza', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const real = p.srv.fetch;
  p.srv.fetch = async (url, op) => new URL(url, 'http://x').pathname === '/api/version' ? { ok: true, status: 200, json: async () => ({ doc: docMalo() }) } : real(url, op);
  p.el('historial').dispatch('click', { stopPropagation() { }, target: { closest: () => ({ dataset: { v: '20261224-120000.json' } }) } });
  await espera(20);
  assert.equal(porId(p, 'n').color, '#f5d565');
  sinInyeccion(p.el('capaEls').innerHTML, 'tras restaurar');
  assert.equal(pz_pila(p), 1, 'restaurar deja un paso de deshacer');
});
const pz_pila = p => p.pz.pilaDeshacer.length;

test('pegar seguido corre cada copia 20 px más', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const pegarPorEvento = () => p.documento.dispatch('paste', { target: p.el('sumidero'), preventDefault() { }, clipboardData: { files: [], getData: () => JSON.stringify({ pizarra: 1, elementos: [{ id: 'x', tipo: 'caja', x: 0, y: 0, w: 100, h: 50 }] }) } });
  pegarPorEvento(); const x1 = porId(p, [...p.pz.sel][0]).x;
  pegarPorEvento(); const x2 = porId(p, [...p.pz.sel][0]).x;
  assert.equal(x2 - x1, 20);
});

// ── 17. deshacer sin ruido ──
const tecla = (p, key) => p.documento.dispatch('keydown', { key, target: p.el('editor'), metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, preventDefault() { }, stopPropagation() { } });
const escribir = (p, t) => { p.el('editor').value = t; p.el('editor').dispatch('input', {}); };
test('17 crear caja, nota o texto y escribir es un solo ⌘Z', async () => {
  for (const h of ['caja', 'nota', 'texto']) {
    const p = await cargarPizarra({ doc: chico() });
    const { pz } = p, svg = p.el('lienzo'), n0 = pz.doc.elementos.length;
    p.m.pizarra.ponerHerramienta(h);
    const q = pantalla(p, [100, 400]);
    svg.dispatch('pointerdown', evPuntero(q[0], q[1])); svg.dispatch('pointerup', evPuntero(q[0], q[1]));
    assert.ok(pz.editando, h + ': editando');
    escribir(p, 'hola'); tecla(p, 'Escape');
    assert.equal(pz.doc.elementos.length, n0 + 1);
    assert.equal(pz.pilaDeshacer.length, 1, h + ': una sola entrada');
    pz.deshacer();
    assert.equal(pz.doc.elementos.length, n0, h + ': ⌘Z lo quita entero');
  }
});
test('17 soltar un conector en vacío y escribir es un solo ⌘Z', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const { pz } = p, svg = p.el('lienzo');
  const b = pz.caja(porId(p, 'a')), q0 = pantalla(p, [b.x + b.w / 2, b.y + b.h / 2]);
  svg.dispatch('pointermove', evPuntero(q0[0], q0[1])); p.flush();
  const c = pz.conectores(porId(p, 'a'))[2], qc = pantalla(p, c), q1 = pantalla(p, [c[0], c[1] + 300]);
  svg.dispatch('pointerdown', evPuntero(qc[0], qc[1])); svg.dispatch('pointermove', evPuntero(q1[0], q1[1])); svg.dispatch('pointerup', evPuntero(q1[0], q1[1]));
  assert.ok(pz.editando && pz.editando.tipo === 'caja');
  escribir(p, 'nueva'); tecla(p, 'Escape');
  assert.equal(pz.pilaDeshacer.length, 1);
  pz.deshacer(); assert.equal(pz.doc.elementos.length, 3, 'sin la caja ni su flecha');
});
test('17 doble clic en vacío + Esc no deja entradas ni borra el rehacer', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const { pz } = p, svg = p.el('lienzo');
  p.m.estado.historial(); porId(p, 'a').texto = 'cambio'; pz.deshacer();
  assert.equal(pz.pilaRehacer.length, 1);
  const q = pantalla(p, [100, 500]);
  svg.dispatch('pointerdown', evPuntero(q[0], q[1])); svg.dispatch('pointerup', evPuntero(q[0], q[1]));
  svg.dispatch('pointerdown', evPuntero(q[0], q[1]));
  assert.ok(pz.editando && pz.editando.tipo === 'texto', 'doble clic crea un texto para escribir');
  tecla(p, 'Escape');
  assert.equal(pz.doc.elementos.length, 3, 'el texto vacío se fue');
  assert.equal(pz.pilaDeshacer.length, 0); assert.equal(pz.pilaRehacer.length, 1, 'el rehacer sigue');
  pz.rehacer(); assert.equal(porId(p, 'a').texto, 'cambio');
});
test('⌘Z en fase de captura: deshace con el foco en un botón, no en un campo de texto', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const ev = target => ({ key: 'z', target, metaKey: true, ctrlKey: false, altKey: false, shiftKey: false, preventDefault() { }, stopPropagation() { } });
  p.m.estado.historial(); porId(p, 'a').texto = 'cambio';
  p.documento.dispatch('keydown', ev(p.el('titulo-falso-input'))); // un div cualquiera (un botón): deshace
  assert.equal(porId(p, 'a').texto, 'A');
  p.m.estado.historial(); porId(p, 'a').texto = 'otra';
  const campo = p.el('titulo'); campo.tagName = 'INPUT'; campo.type = 'text';
  p.documento.dispatch('keydown', ev(campo));
  assert.equal(porId(p, 'a').texto, 'otra', 'en el título se queda el deshacer del campo');
});

// ── window.pz ──
test('window.pz expone el estado y las funciones para depurar', async () => {
  const p = await cargarPizarra({ doc: chico() });
  const { pz } = p;
  for (const k of ['doc', 'vista', 'sel', 'herramienta', 'hoverId', 'editando', 'accion', 'pilaDeshacer', 'pilaRehacer', 'versionDoc'])
    assert.ok(Object.getOwnPropertyDescriptor(pz, k).get, 'getter ' + k);
  for (const k of ['render', 'pintarVista', 'pintarUI', 'ajustar', 'caja', 'tamVisible', 'rutaFlecha', 'extremos', 'conectores', 'papelera', 'asasFlecha', 'elementoEn',
    'ordenarEspacios', 'ordenarTodo', 'pegar', 'deshacer', 'rehacer', 'editar', 'terminarEdicion', 'ponerCampo', 'accionPanel', 'guardarYa', 'svgExport', 'aLienzo', 'enfocarSumidero', 'normalizar'])
    assert.equal(typeof pz[k], 'function', k);
  assert.equal(pz.doc, p.E.doc); assert.equal(pz.versionDoc, p.E.versionDoc);
  const ex = await pz.svgExport(); assert.match(ex.s, /^<svg /);
  pz.ordenarTodo(); assert.match(p.el('aviso').textContent, /Espacios ordenados|Ya estaba ordenado/);
});
