// Fase 3 en la pizarra entera (DOM falso): panel de valor, tasa y enlace; ⌘+clic; acomodar (⇧⌘A); buscar (⌘F);
// window.pz. Necesita `node --experimental-vm-modules` (tests/correr.sh lo pasa).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargarPizarra, evPuntero } from './dom-falso.mjs';
import { sinInyeccion } from './ayuda.mjs';

const porId = (p, id) => p.m.estado.porId(id);
const pantalla = (p, q) => [q[0] * p.pz.vista.z + p.pz.vista.x, q[1] * p.pz.vista.z + p.pz.vista.y];
const centro = (p, id) => { const b = p.pz.caja(porId(p, id)); return pantalla(p, [b.x + b.w / 2, b.y + b.h / 2]); };
const embudo = () => ({ version: 1, titulo: 'Embudo', elementos: [
  { id: 'v', tipo: 'caja', x: 0, y: 0, w: 160, h: 80, texto: 'Visitas', valor: 10000 },
  { id: 'l', tipo: 'caja', x: 400, y: 0, w: 160, h: 80, texto: 'Leads' },
  { id: 'f', tipo: 'flecha', desde: 'v', hasta: 'l', texto: 'form' },
  { id: 't', tipo: 'texto', x: 0, y: 300, texto: 'Nota suelta' },
] });
const teclaDoc = (p, key, extra = {}) => p.documento.dispatch('keydown', { key, target: p.el('sumidero'), metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, preventDefault() { }, stopPropagation() { }, ...extra });

// ── 1. valor y tasa ──
test('panel: campo «Valor» en cajas y notas; cambiarlo recalcula la tasa de la flecha y es un solo ⌘Z', async () => {
  const p = await cargarPizarra({ doc: embudo() });
  const { pz } = p;
  pz.sel = new Set(['l']); pz.render();
  assert.match(p.el('panel').innerHTML, /<legend><label for="campoValor">Valor<\/label><\/legend><input class="campo" id="campoValor" data-entrada="valor"[^>]*value=""/);
  assert.equal(pz.etiquetaFlecha('f'), 'form', 'sin valor en el destino: sin tasa');
  pz.ponerCampo('valor', '3.200');
  assert.equal(porId(p, 'l').valor, 3200);
  assert.equal(pz.tasa('f'), '32 %'); assert.equal(pz.etiquetaFlecha('f'), 'form · 32 %');
  assert.match(p.el('capaEls').innerHTML, />form · 32 %<\/tspan>/, 'se dibujó sola');
  assert.match(p.el('capaEls').innerHTML, />3.200<\/tspan>/, 'el valor en la caja');
  assert.match(p.el('panel').innerHTML, /value="3200"/);
  assert.equal(pz.pilaDeshacer.length, 1);
  // el mismo valor no deja otro paso; lo inválido no cambia nada y avisa
  pz.ponerCampo('valor', '3200'); assert.equal(pz.pilaDeshacer.length, 1);
  pz.ponerCampo('valor', 'mucho'); assert.equal(porId(p, 'l').valor, 3200); assert.match(p.el('aviso').textContent, /Valor inválido/);
  pz.ponerCampo('valor', '-3'); assert.equal(porId(p, 'l').valor, 3200); assert.equal(pz.pilaDeshacer.length, 1);
  // por el evento change del panel (lo que hace el campo de verdad), y vacío = sin valor
  p.el('panel').dispatch('change', { target: { dataset: { entrada: 'valor' }, type: 'text', value: '' } });
  assert.equal('valor' in porId(p, 'l'), false); assert.equal(pz.etiquetaFlecha('f'), 'form');
  pz.deshacer(); assert.equal(porId(p, 'l').valor, 3200, '⌘Z vuelve al valor anterior');
  // el perfil de estilo no guarda valores
  assert.equal('valor' in p.E.estilo, false);
});

test('panel: «Mostrar tasa» solo si la flecha tiene tasa; apagarla guarda tasa:false y oculta la tasa', async () => {
  const p = await cargarPizarra({ doc: embudo() });
  const { pz } = p;
  pz.sel = new Set(['f']); pz.render();
  assert.ok(!p.el('panel').innerHTML.includes('Mostrar tasa'), 'sin tasa posible no aparece');
  porId(p, 'l').valor = 500; pz.render();
  assert.match(p.el('panel').innerHTML, /<input type="checkbox" data-entrada="tasa" checked> Mostrar tasa \(5 %\)/);
  p.el('panel').dispatch('change', { target: { dataset: { entrada: 'tasa' }, type: 'checkbox', checked: false } });
  assert.equal(porId(p, 'f').tasa, false); assert.equal(pz.etiquetaFlecha('f'), 'form');
  assert.match(p.el('panel').innerHTML, /data-entrada="tasa"> Mostrar tasa/, 'casilla apagada');
  pz.ponerCampo('tasa', 'true'); assert.equal('tasa' in porId(p, 'f'), false);
  assert.equal(pz.pilaDeshacer.length, 2);
  // sale en la exportación
  const ex = await pz.svgExport(); assert.match(ex.s, />form · 5 %<\/tspan>/);
});

// ── 3. enlace ──
test('panel: «Enlace» acepta http(s), completa https:// y rechaza javascript:', async () => {
  const p = await cargarPizarra({ doc: embudo() });
  const { pz } = p;
  pz.sel = new Set(['t']); pz.render();
  assert.match(p.el('panel').innerHTML, /<input class="campo" id="campoUrl" data-entrada="url" type="url"/);
  pz.ponerCampo('url', 'javascript:alert(1)');
  assert.equal('url' in porId(p, 't'), false); assert.match(p.el('aviso').textContent, /https:\/\//); assert.equal(pz.pilaDeshacer.length, 0);
  pz.ponerCampo('url', 'example.com/informe');
  assert.equal(porId(p, 't').url, 'https://example.com/informe');
  assert.match(p.el('panel').innerHTML, /value="https:\/\/example.com\/informe"/);
  pz.ponerCampo('url', '"><script>alert(1)</script>');
  assert.equal(porId(p, 't').url, 'https://example.com/informe', 'lo raro no entra');
  sinInyeccion(p.el('panel').innerHTML, 'panel');
  pz.ponerCampo('url', ''); assert.equal('url' in porId(p, 't'), false);
  assert.equal(pz.pilaDeshacer.length, 2);
});

test('con enlace: ícono en la esquina (no en la exportación); ⌘+clic lo abre, clic normal selecciona, ⌘+arrastrar mueve sin abrir', async () => {
  const d = embudo(); d.elementos[1].url = 'https://example.com';
  const p = await cargarPizarra({ doc: d });
  const { pz } = p, svg = p.el('lienzo');
  const sinIcono = p.m.dibujo.svgElemento({ ...porId(p, 'l'), url: undefined });
  assert.ok(p.m.dibujo.svgElemento(porId(p, 'l')).startsWith(sinIcono), 'el elemento igual que siempre, más el ícono');
  assert.match(p.el('capaEls').innerHTML, /<circle r="9" fill="#24262d"/);
  const ex = await pz.svgExport(); assert.ok(!/<circle r="9" fill="#24262d"/.test(ex.s), 'el ícono no se exporta');
  const q = centro(p, 'l');
  // clic normal: selecciona y no abre
  svg.dispatch('pointerdown', evPuntero(q[0], q[1])); svg.dispatch('pointerup', evPuntero(q[0], q[1]));
  assert.deepEqual([...pz.sel], ['l']); assert.equal(p.abiertos.length, 0);
  await new Promise(r => setTimeout(r, 500)); // que no cuente como doble clic
  // ⌘+clic (con 2 px de temblor): abre en otra pestaña con noopener y no mueve nada
  const x0 = porId(p, 'l').x;
  svg.dispatch('pointerdown', evPuntero(q[0], q[1], { metaKey: true })); svg.dispatch('pointermove', evPuntero(q[0] + 2, q[1] + 1, { metaKey: true })); svg.dispatch('pointerup', evPuntero(q[0] + 2, q[1] + 1, { metaKey: true }));
  assert.deepEqual(p.abiertos, [['https://example.com', '_blank', 'noopener']]);
  assert.equal(porId(p, 'l').x, x0); assert.equal(pz.pilaDeshacer.length, 0);
  await new Promise(r => setTimeout(r, 500));
  // ⌘+arrastrar: mueve (sin imán ni ordenar) y no abre
  svg.dispatch('pointerdown', evPuntero(q[0], q[1], { metaKey: true }));
  for (let i = 1; i <= 5; i++) svg.dispatch('pointermove', evPuntero(q[0] + i * 10, q[1], { metaKey: true }));
  svg.dispatch('pointerup', evPuntero(q[0] + 50, q[1], { metaKey: true }));
  assert.equal(p.abiertos.length, 1, 'no abrió otra vez'); assert.ok(Math.abs(porId(p, 'l').x - (x0 + 50 / pz.vista.z)) < 0.2, 'se movió'); assert.equal(pz.pilaDeshacer.length, 1);
  // ⌘+clic sobre algo sin enlace no abre nada
  await new Promise(r => setTimeout(r, 500));
  const qv = centro(p, 'v');
  svg.dispatch('pointerdown', evPuntero(qv[0], qv[1], { metaKey: true })); svg.dispatch('pointerup', evPuntero(qv[0], qv[1], { metaKey: true }));
  assert.equal(p.abiertos.length, 1);
  assert.equal(pz.abrirEnlace('javascript:alert(1)'), false, 'abrirEnlace tampoco abre lo que no es http(s)');
});

// ── 2. acomodar ──
test('⇧⌘A acomoda lo seleccionado de izquierda a derecha en un solo ⌘Z y después da espacio a lo de afuera', async () => {
  const p = await cargarPizarra({ doc: { version: 1, elementos: [
    { id: 'r', tipo: 'caja', x: 0, y: 0, w: 160, h: 80, texto: 'r' }, { id: 'a', tipo: 'caja', x: 0, y: 300, w: 160, h: 80, texto: 'a' },
    { id: 'b', tipo: 'caja', x: 0, y: 600, w: 160, h: 80, texto: 'b' }, { id: 'fuera', tipo: 'caja', x: 256, y: 0, w: 160, h: 80, texto: 'fuera' },
    { id: 'f1', tipo: 'flecha', desde: 'r', hasta: 'a', ruta: 'codo' }, { id: 'f2', tipo: 'flecha', desde: 'r', hasta: 'b' },
  ] } });
  const { pz } = p;
  pz.sel = new Set(['r', 'a', 'b', 'f1', 'f2']); pz.render();
  assert.match(p.el('panel').innerHTML, /data-acc="acomodar-der"[^>]*>Acomodar → \(izquierda a derecha\)</);
  assert.match(p.el('panel').innerHTML, /data-acc="acomodar-abajo"[^>]*>Acomodar ↓ \(de arriba abajo\)</);
  const antes = JSON.stringify(pz.doc.elementos);
  teclaDoc(p, 'A', { metaKey: true, shiftKey: true });
  const [r, a, b, fuera] = ['r', 'a', 'b', 'fuera'].map(id => pz.caja(porId(p, id)));
  assert.equal(a.x, r.x + r.w + 96); assert.equal(b.x, a.x); assert.equal(b.y, a.y + a.h + 40);
  const libres = (u, w) => u.x + u.w + 40 <= w.x || w.x + w.w + 40 <= u.x || u.y + u.h + 40 <= w.y || w.y + w.h + 40 <= u.y;
  for (const q of [r, a, b]) assert.ok(libres(q, fuera) , 'no quedó encima de lo que no estaba seleccionado');
  assert.equal(porId(p, 'f1').ruta, 'codo'); assert.equal(porId(p, 'f2').ruta, undefined, 'el estilo de las flechas no cambia');
  assert.equal(pz.pilaDeshacer.length, 1);
  assert.equal(pz.sel.size, 5, '⇧⌘A no cambia la selección (no es ⌘A)');
  pz.deshacer(); assert.equal(JSON.stringify(pz.doc.elementos), antes, 'un solo ⌘Z lo deshace');
  // desde el panel, de arriba abajo
  pz.sel = new Set(['r', 'a', 'b']); pz.accionPanel('acomodar-abajo');
  const [r2, a2, b2] = ['r', 'a', 'b'].map(id => pz.caja(porId(p, id)));
  assert.equal(a2.y, r2.y + r2.h + 96); assert.equal(b2.y, a2.y);
  // con uno solo no hace nada y avisa
  pz.sel = new Set(['r']); assert.equal(pz.acomodar('der'), false); assert.match(p.el('aviso').textContent, /2 o más/);
});

// ── 4. buscar ──
test('⌘F abre la búsqueda; ↵ y ⇧↵ recorren «n de N», seleccionan y centran sin cambiar el zoom; Esc cierra y devuelve el teclado', async () => {
  const p = await cargarPizarra({ doc: { version: 1, elementos: [
    { id: 'a', tipo: 'caja', x: 0, y: 0, w: 160, h: 80, texto: 'Campaña Conversión' },
    { id: 'b', tipo: 'caja', x: 2000, y: 1500, w: 160, h: 80, texto: 'conversion' },
    { id: 'f', tipo: 'flecha', desde: 'a', hasta: 'b', texto: 'CONVERSIONES' },
    { id: 'm', tipo: 'marco', x: -50, y: 3000, w: 400, h: 200, texto: 'Etapa conversión' },
    { id: 'x', tipo: 'caja', x: 0, y: 600, w: 160, h: 80, texto: 'Leads' },
  ] } });
  const { pz } = p, txt = p.el('buscarTxt'), z0 = pz.vista.z;
  let previno = false;
  teclaDoc(p, 'f', { metaKey: true, preventDefault() { previno = true; } });
  assert.ok(previno, '⌘F hace preventDefault'); assert.equal(p.el('buscador').hidden, false);
  assert.equal(p.documento.activeElement, txt, 'el foco va a la caja de búsqueda');
  const tecla = (key, extra = {}) => txt.dispatch('keydown', { key, target: txt, metaKey: false, shiftKey: false, ctrlKey: false, altKey: false, preventDefault() { }, stopPropagation() { }, ...extra });
  txt.value = 'conversion'; txt.dispatch('input', {});
  assert.equal(p.el('buscarCuenta').textContent, '1 de 4');
  assert.deepEqual([...pz.sel], ['a']);
  const cen = id => { const b = id === 'f' ? p.m.geometria.limites([porId(p, id)]) : pz.caja(porId(p, id)); return pantalla(p, [b.x + b.w / 2, b.y + b.h / 2]); };
  assert.deepEqual(cen('a'), [600, 400], 'centrado en la pantalla (1200×800)');
  tecla('Enter'); assert.equal(p.el('buscarCuenta').textContent, '2 de 4'); assert.deepEqual([...pz.sel], ['f']);
  tecla('Enter'); assert.deepEqual([...pz.sel], ['b']); assert.deepEqual(cen('b'), [600, 400]); assert.equal(pz.vista.z, z0, 'el zoom no cambia');
  tecla('Enter'); assert.deepEqual([...pz.sel], ['m']); tecla('Enter'); assert.deepEqual([...pz.sel], ['a'], 'da la vuelta');
  tecla('Enter', { shiftKey: true }); assert.deepEqual([...pz.sel], ['m'], '⇧↵ = anterior'); assert.equal(p.el('buscarCuenta').textContent, '4 de 4');
  // las letras no cambian de herramienta (no llegan a los atajos del documento)
  const h0 = pz.herramienta; tecla('x'); tecla('n'); assert.equal(pz.herramienta, h0);
  // un elemento que no entra en la pantalla cambia el zoom
  porId(p, 'm').w = 50000; p.m.estado.cambio(); txt.value = 'etapa'; txt.dispatch('input', {});
  assert.ok(pz.vista.z < z0, 'lo achica para que entre');
  txt.value = 'nada parecido'; txt.dispatch('input', {}); assert.equal(p.el('buscarCuenta').textContent, 'Sin resultados');
  tecla('Escape');
  assert.equal(p.el('buscador').hidden, true); assert.equal(p.documento.activeElement, p.el('sumidero'), 'el teclado vuelve al lienzo');
  // pz.buscar
  const r = pz.buscar('LEADS'); assert.deepEqual([r.actual, r.total, r.id], [1, 1, 'x']);
});

test('window.pz expone acomodar, buscar y tasa', async () => {
  const p = await cargarPizarra({ doc: embudo() });
  for (const k of ['acomodar', 'buscar', 'buscarPaso', 'tasa', 'etiquetaFlecha', 'abrirEnlace', 'centrarEn', 'abrirBusqueda', 'cerrarBusqueda', 'formatoValor'])
    assert.equal(typeof p.pz[k], 'function', k);
  assert.equal(p.pz.formatoValor(1500000), '1,5 M');
});

test('normalizar al pegar: valor, url y tasa raros no entran', async () => {
  const p = await cargarPizarra({ doc: embudo() });
  p.pz.pegar([{ id: 'q', tipo: 'caja', x: 0, y: 0, texto: 'q', valor: '1"/><script>', url: 'javascript:alert(1)', tasa: 'x' }]);
  const e = porId(p, [...p.pz.sel][0]);
  assert.deepEqual(['valor' in e, 'url' in e, 'tasa' in e], [false, false, false]);
  sinInyeccion(p.el('capaEls').innerHTML, 'tras pegar');
});

test('la caja nueva que sale de un conector copia el estilo, no el valor ni el enlace', async () => {
  const d = embudo(); Object.assign(d.elementos[0], { url: 'https://a.com', relleno: '#17311f' });
  const p = await cargarPizarra({ doc: d });
  const { pz } = p, svg = p.el('lienzo');
  const q0 = centro(p, 'v'); svg.dispatch('pointermove', evPuntero(q0[0], q0[1])); p.flush();
  const c = pz.conectores(porId(p, 'v'))[2], qc = pantalla(p, c), q1 = pantalla(p, [c[0], c[1] + 300]);
  svg.dispatch('pointerdown', evPuntero(qc[0], qc[1])); svg.dispatch('pointermove', evPuntero(q1[0], q1[1])); svg.dispatch('pointerup', evPuntero(q1[0], q1[1]));
  const n = pz.editando;
  assert.ok(n && n.tipo === 'caja'); assert.equal(n.relleno, '#17311f');
  assert.equal('valor' in n, false); assert.equal('url' in n, false);
});
