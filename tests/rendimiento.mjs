// Mide en node (DOM falso, measureText simulado) lo que cuesta cada evento con un diagrama grande.
//   node --experimental-vm-modules tests/rendimiento.mjs [diagrama.json]
// Los números sirven para comparar antes y después con el mismo arnés; los de WebKit son otros (ahí además se
// parsea el HTML y se arman nodos: por eso también se reporta cuántos bytes se escriben en el DOM por evento).
import fs from 'node:fs';
import { cargarPizarra, evPuntero, contador } from './dom-falso.mjs';
import { grandeSintetico } from './ayuda.mjs';

// sin argumento, el diagrama grande inventado de ayuda.mjs (606 elementos)
const docRuta = process.argv[2];

function medir(nombre, n, paso, tras = () => { }) {
  for (let i = 0; i < 5; i++) { paso(i); tras(); } // calentar
  const b0 = contador.bytes;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) { paso(i); tras(); }
  const ms = (performance.now() - t0) / n, kb = (contador.bytes - b0) / n / 1024;
  return { nombre, ms: +ms.toFixed(3), kbDom: +kb.toFixed(1) };
}

const doc = docRuta ? JSON.parse(fs.readFileSync(docRuta, 'utf8')) : grandeSintetico();
const p = await cargarPizarra({ doc });
const { pz, m, flush } = p;
const svg = p.el('lienzo');
pz.vista = { x: 40, y: 40, z: 0.5 };
pz.render(); flush();
const aPantalla = q => [q[0] * pz.vista.z + pz.vista.x, q[1] * pz.vista.z + pz.vista.y];
const cajas = pz.doc.elementos.filter(e => e.tipo === 'caja');
const centro = e => { const b = pz.caja(e); return [b.x + b.w / 2, b.y + b.h / 2]; };
const res = [];
res.push(medir('render completo', 40, () => pz.render()));
res.push(medir('zoom (⌘+rueda)', 60, i => svg.dispatch('wheel', evPuntero(600, 400, { ctrlKey: true, deltaY: i % 2 ? 3 : -3 })), flush));
res.push(medir('desplazar (rueda)', 60, i => svg.dispatch('wheel', evPuntero(600, 400, { deltaX: i % 2 ? 4 : -4, deltaY: i % 2 ? 2 : -2 })), flush));
// hover: cada movimiento cae sobre otra caja (cambia lo que está bajo el puntero)
const objetivos = cajas.slice(0, 40).map(e => aPantalla(centro(e)));
res.push(medir('hover (cambia el elemento)', 80, i => { const q = objetivos[i % objetivos.length]; svg.dispatch('pointermove', evPuntero(q[0], q[1])); }, flush));
res.push(medir('hover (mismo elemento)', 80, i => { const q = objetivos[0]; svg.dispatch('pointermove', evPuntero(q[0] + (i % 3), q[1])); }, flush));
// primer hover después de un cambio del documento (reconstruye las cajas del hit-testing), sin contar el render
let extra = 0;
medir('', 20, i => { pz.render(); const q = objetivos[i % objetivos.length]; const t = performance.now(); svg.dispatch('pointermove', evPuntero(q[0], q[1])); flush(); extra += performance.now() - t; });
res.push({ nombre: 'hover tras un cambio del documento (sin el render)', ms: +(extra / 25).toFixed(3) });
pz.sel = new Set(pz.doc.elementos.map(e => e.id)); pz.render(); flush();
res.push(medir(`zoom con los ${pz.doc.elementos.length} seleccionados`, 30, i => svg.dispatch('wheel', evPuntero(600, 400, { ctrlKey: true, deltaY: i % 2 ? 3 : -3 })), flush));
pz.sel = new Set(); pz.render(); flush();
// arrastre de una caja conectada
const f = pz.doc.elementos.find(e => e.tipo === 'flecha' && e.desde && e.hasta);
const A = pz.doc.elementos.find(e => e.id === f.desde);
const q0 = aPantalla(centro(A));
svg.dispatch('pointermove', evPuntero(q0[0], q0[1])); flush();
svg.dispatch('pointerdown', evPuntero(q0[0], q0[1])); flush();
res.push(medir('arrastre (un paso)', 60, i => svg.dispatch('pointermove', evPuntero(q0[0] + 3 + i * 2, q0[1] + (i % 5))), flush));
const t0 = performance.now(); svg.dispatch('pointerup', evPuntero(q0[0] + 200, q0[1])); flush();
res.push({ nombre: 'soltar (ordenar afectados + render)', ms: +(performance.now() - t0).toFixed(3) });
const t1 = performance.now(); m.espacios.ordenarEspacios(null, true); res.push({ nombre: 'ordenarEspacios(todo)', ms: +(performance.now() - t1).toFixed(1) });
// fase 3: buscar (un paso: coincidencias + seleccionar + centrar + render) y acomodar todo como árbol
const q = (cajas.find(e => e.texto) || {}).texto?.split(/\s+/)[0] || 'a';
pz.buscar(q); res.push(medir('buscar (↵ siguiente)', 20, () => pz.buscarPaso(1)));
pz.cerrarBusqueda();
pz.sel = new Set(pz.doc.elementos.map(e => e.id));
const t2 = performance.now(); pz.acomodar('der'); res.push({ nombre: `acomodar árbol con ⌘A (${pz.sel.size} seleccionados, entre marcos: caso extremo, con ordenar)`, ms: +(performance.now() - t2).toFixed(1) });
console.log(JSON.stringify({ elementos: pz.doc.elementos.length, resultados: res }, null, 1));
process.exit(0);
