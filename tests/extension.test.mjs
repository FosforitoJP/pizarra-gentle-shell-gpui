// Herramienta `pizarra` de extensions/pizarra.ts (accion 'escribir') con un pi y un fetch falsos. No toca la red ni
// el disco. Node quita los tipos de TypeScript solo (no hace falta compilar).
// Lo propio del paquete: la carpeta de datos sale de PIZARRA_DATOS, el puerto de PIZARRA_PUERTO y el lanzador es el
// `pizarra` del paquete, corrido con bash.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DATOS = path.join(os.tmpdir(), 'pizarra-extension-prueba');
process.env.PIZARRA_DATOS = DATOS;
process.env.PIZARRA_PUERTO = '4797';
const mod = await import(new URL('../extensions/pizarra.ts', import.meta.url));
let herramienta = null, comando = null;
const ejecutados = [];
const pi = {
  registerCommand(n, c) { comando = c; }, registerTool(t) { herramienta = t; },
  exec: async (cmd, args) => { ejecutados.push([cmd, ...args]); return { code: 0, stdout: '', stderr: '' }; },
};
mod.default(pi);
const LANZADOR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'pizarra');
const urls = [];

const archivos = new Map(); // ruta → { mtime, doc }
const posts = [];
globalThis.fetch = async (url, op = {}) => {
  urls.push(String(url));
  const u = new URL(url), f = u.searchParams.get('f'), a = archivos.get(f);
  const json = (status, obj) => ({ ok: status < 400, status, json: async () => obj });
  if (u.pathname === '/api/doc' && op.method !== 'POST') return json(200, a ? { mtime: a.mtime, doc: a.doc } : { mtime: 0, doc: { elementos: [] } });
  if (u.pathname === '/api/mtime') return json(200, { mtime: a ? a.mtime : 0 });
  if (u.pathname === '/api/doc' && op.method === 'POST') {
    const doc = JSON.parse(op.body); posts.push({ doc, base: op.headers['X-Base-Mtime'] });
    archivos.set(f, { mtime: (a ? a.mtime : 0) + 1, doc });
    return json(200, { ok: true, mtime: 1 });
  }
  return json(404, { error: 'no existe' });
};
const escribir = p => herramienta.execute('x', { accion: 'escribir', ...p });

test('13 pizarra nueva: ordenar true', async () => {
  const r = await escribir({ nombre: 'zz prueba', elementos: [{ id: 'a', tipo: 'caja', x: 0, y: 0 }, { tipo: 'caja', x: 5, y: 5 }] });
  assert.match(r.content[0].text, /Guardada \(2 elementos\)/);
  const { doc, base } = posts.at(-1);
  assert.equal(doc.ordenar, true); assert.equal(base, '0');
  assert.ok(doc.elementos.every(e => e.id), 'todos con id');
});
test('13 sin reemplazar: no pisa', async () => {
  const n = posts.length;
  const r = await escribir({ nombre: 'zz prueba', elementos: [] });
  assert.match(r.content[0].text, /ya existe/); assert.equal(posts.length, n);
});
test('13 reemplazar: ordenar con los ids que no existían', async () => {
  const antes = posts.at(-1).doc.elementos.map(e => e.id);
  await escribir({ nombre: 'zz prueba', reemplazar: true, elementos: [{ id: 'a', tipo: 'caja', x: 0, y: 0 }, { id: antes[1], tipo: 'caja' }, { id: 'nueva', tipo: 'caja' }, { tipo: 'nota' }] });
  const { doc, base } = posts.at(-1);
  assert.equal(base, '1', 'manda la versión leída');
  assert.equal(doc.ordenar.length, 2);
  assert.equal(doc.ordenar[0], 'nueva');
  assert.equal(doc.ordenar[1], doc.elementos[3].id, 'la nota sin id recibió uno y cuenta como nueva');
});

test('paquete: la ruta va a PIZARRA_DATOS/diagramas y el servidor a PIZARRA_PUERTO', async () => {
  urls.length = 0;
  await escribir({ nombre: 'Embudo Tienda', elementos: [{ id: 'a', tipo: 'caja', x: 0, y: 0 }] });
  assert.ok(urls.length > 0);
  for (const u of urls) {
    const x = new URL(u);
    assert.equal(x.origin, 'http://127.0.0.1:4797', u);
    assert.equal(x.searchParams.get('f'), path.join(DATOS, 'diagramas', 'embudo-tienda.json'));
  }
});
test('paquete: el lanzador es el `pizarra` del paquete, corrido con bash', async () => {
  ejecutados.length = 0;
  await comando.handler('embudo', { ui: { notify() { } } });
  assert.deepEqual(ejecutados.at(-1), ['bash', LANZADOR, 'embudo']);
  await herramienta.execute('x', { accion: 'abrir' });
  assert.ok(ejecutados.some(e => e.join(' ') === `/usr/bin/env PIZARRA_NO_ABRIR=1 bash ${LANZADOR}`), JSON.stringify(ejecutados));
  assert.deepEqual(ejecutados.at(-1), ['bash', LANZADOR]);
});
test('paquete: la descripción del formato trae valor, tasa y url', () => {
  for (const s of ['valor?', 'url?', 'tasa?:false', 'hasta÷desde']) assert.ok(herramienta.description.includes(s), s);
});
