// DOM falso mínimo para correr los módulos de js/ en node (sin navegador), cada pizarra en su propio contexto vm con
// su propio documento, servidor falso y copia de los módulos (vm.SourceTextModule: hace falta
// `node --experimental-vm-modules`; tests/correr.sh ya lo pasa).
//   const p = await cargarPizarra({ doc });   p.pz = window.pz, p.m.<módulo> = sus exportaciones
// measureText es SIMULADO (ancho = letras × tamaño × factor): no mide fuentes reales ni cuesta lo que cuesta en WebKit.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const leer = f => fs.readFileSync(path.resolve(RAIZ, f), 'utf8');

// Cuenta lo que se escribe en el DOM: es lo que en WebKit cuesta (parsear y armar nodos).
export const contador = { escrituras: 0, bytes: 0, porId: {} };

// Medidor de texto simulado (el mismo que el canvas falso): sirve también para probar los módulos puros.
export const medidorSimulado = () => ({
  font: '400 16px x',
  measureText(t) { const m = /^(\d+) ([\d.]+)px/.exec(this.font) || [0, 400, 16]; return { width: String(t).length * +m[2] * (+m[1] >= 700 ? 0.6 : 0.55) }; },
});

function hijosDe(html) {
  // separa el HTML en sus nodos de primer nivel (solo para lo que el script lee con .children)
  const out = []; let prof = 0, ini = -1;
  const re = /<(\/?)([a-zA-Z][\w-]*)[^>]*?(\/?)>/g; let m;
  while ((m = re.exec(html))) {
    const cierre = m[1] === '/', auto = m[3] === '/';
    if (!cierre && prof === 0) ini = m.index;
    if (cierre) prof--; else if (!auto) prof++;
    if (prof === 0 && ini >= 0) { out.push(html.slice(ini, re.lastIndex)); ini = -1; }
  }
  return out;
}

function crearDocumento() {
  const porId = new Map();
  class Elemento {
    constructor(id = '', tag = 'div') {
      this.id = id; this.tagName = tag.toUpperCase(); this.atributos = {}; this.estilo = {};
      this.style = new Proxy(this.estilo, { get: (o, k) => k === 'setProperty' ? (a, b) => { o[a] = b; } : o[k], set: (o, k, v) => { o[k] = v; return true; } });
      this.dataset = {}; this.oyentes = {}; this._html = ''; this._hijos = null; this.hidden = false; this.disabled = false;
      this.value = ''; this.checked = false; this.title = ''; this.textContent = ''; this.type = '';
      this.classList = { toggle() { }, add() { }, remove() { }, contains() { return false; } };
      this.clientWidth = 1200; this.clientHeight = 800;
    }
    get innerHTML() {
      // si ya se leyeron (y quizá reescribieron) los hijos, el contenido es el de ellos
      if (this._hijos) return this._hijos.map(h => h.abre != null ? h.abre + h._html + h.cierra : h._html).join('');
      return this._html;
    }
    set innerHTML(v) {
      v = String(v); this._html = v; this._hijos = null;
      contador.escrituras++; contador.bytes += v.length; contador.porId[this.id || this.tagName] = (contador.porId[this.id || this.tagName] || 0) + v.length;
    }
    get children() {
      // cada hijo guarda su contenido (sin su propia etiqueta), como innerHTML en el navegador
      if (!this._hijos) this._hijos = hijosDe(this._html).map(h => {
        const e = new Elemento('', 'g'); e.parent = this;
        if (/\/>$/.test(h) && !/<\//.test(h)) { e._html = h; e.abre = null; return e; } // autocerrado: se guarda entero
        e.abre = /^<[^>]*>/.exec(h)[0]; e.cierra = /<\/[^>]+>$/.exec(h)[0]; e._html = h.slice(e.abre.length, h.length - e.cierra.length);
        return e;
      });
      return this._hijos;
    }
    get firstChild() { return this.children[0] || null; }
    setAttribute(k, v) { this.atributos[k] = String(v); }
    getAttribute(k) { return this.atributos[k] ?? null; }
    removeAttribute(k) { delete this.atributos[k]; }
    addEventListener(t, f) { (this.oyentes[t] ||= []).push(f); }
    removeEventListener() { }
    dispatch(t, ev) { for (const f of this.oyentes[t] || []) f(ev); }
    focus() { documento.activeElement = this; }
    blur() { if (documento.activeElement === this) documento.activeElement = documento.body; }
    select() { }
    click() { this.dispatch('click', { target: this, stopPropagation() { }, preventDefault() { } }); }
    contains(x) { return x === this; }
    closest() { return null; }
    querySelector() { return null; }
    querySelectorAll() { return []; }
    getBoundingClientRect() { return { left: 0, top: 0, width: 1200, height: 800, right: 1200, bottom: 800 }; }
    setPointerCapture() { }
    append() { } appendChild(x) { return x; } remove() { }
    replaceChildren() { this._hijos = []; this._html = ''; }
  }
  const documento = {
    activeElement: null, hidden: false, title: '', oyentes: {},
    body: new Elemento('body', 'body'), documentElement: new Elemento('html', 'html'),
    getElementById(id) { if (!porId.has(id)) porId.set(id, new Elemento(id, id === 'editor' || id === 'sumidero' ? 'textarea' : 'div')); return porId.get(id); },
    createElement(tag) {
      const e = new Elemento('', tag);
      if (tag === 'canvas') e.getContext = medidorSimulado;
      return e;
    },
    createElementNS(_, tag) { return new Elemento('', tag); },
    querySelectorAll() { return []; },
    addEventListener(t, f) { (this.oyentes[t] ||= []).push(f); },
    dispatch(t, ev) { for (const f of this.oyentes[t] || []) f(ev); },
    hasFocus() { return true; },
  };
  documento.activeElement = documento.body;
  return documento;
}

// Carga js/<entrada> y lo que importa dentro del contexto ctx; devuelve las exportaciones de cada módulo por nombre.
async function cargarModulos(ctx, entrada, raiz = RAIZ) {
  const mods = new Map();
  const nombreDe = spec => spec.replace(/^(\.\/|\/js\/)/, '');
  const modulo = nombre => {
    if (!mods.has(nombre)) mods.set(nombre, new vm.SourceTextModule(fs.readFileSync(path.join(raiz, 'js', nombre), 'utf8'), { context: ctx, identifier: path.join(raiz, 'js', nombre) }));
    return mods.get(nombre);
  };
  const raizMod = modulo(entrada);
  await raizMod.link(spec => modulo(nombreDe(spec)));
  await raizMod.evaluate();
  const m = {};
  for (const [n, mod] of mods) m[n.replace(/\.js$/, '')] = mod.namespace;
  return m;
}

// Servidor falso: guarda en memoria y responde como server.py (409 si X-Base-Mtime no coincide).
function servidorFalso(docInicial, ruta, mtime = 1000) {
  const s = { doc: JSON.parse(JSON.stringify(docInicial)), mtime, posts: [], respaldos: [], activos: 0, maxActivos: 0, fallar: 0, demora: 0 };
  s.fetch = async (url, op = {}) => {
    const u = new URL(url, 'http://127.0.0.1:4790');
    const json = (status, obj) => ({ ok: status < 400, status, json: async () => obj, text: async () => JSON.stringify(obj) });
    if (u.pathname === '/api/config') return json(200, {});
    if (u.pathname === '/api/mtime') return json(200, { mtime: s.mtime });
    if (u.pathname === '/api/doc' && (!op.method || op.method === 'GET')) return json(200, { ruta, mtime: s.mtime, doc: JSON.parse(JSON.stringify(s.doc)) });
    if (u.pathname === '/api/doc' && op.method === 'POST') {
      if (u.searchParams.get('respaldo') === '1') { s.respaldos.push(JSON.parse(op.body)); return json(200, { ok: true }); }
      s.activos++; s.maxActivos = Math.max(s.maxActivos, s.activos);
      s.posts.push({ base: op.headers['X-Base-Mtime'], keepalive: !!op.keepalive, largo: op.body.length });
      if (s.demora) await new Promise(r => setTimeout(r, s.demora));
      s.activos--;
      if (s.fallar > 0) { s.fallar--; throw new Error('red caída'); }
      if (Math.abs(+op.headers['X-Base-Mtime'] - s.mtime) > 1e-3) return json(409, { error: 'conflicto', mtime: s.mtime });
      s.doc = JSON.parse(op.body); s.mtime += 1;
      return json(200, { ok: true, mtime: s.mtime, guardado: '12:00:00' });
    }
    return json(404, { error: 'no existe' });
  };
  return s;
}

function contexto(documento, extra) {
  const ctx = {
    document: documento, console, URL, URLSearchParams, JSON, Math, Date, Map, Set, WeakMap, Promise, Array, Object, String, Number, Blob, TextEncoder,
    performance, setTimeout, clearTimeout, structuredClone,
    ...extra,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  return ctx;
}

// mtime: el del archivo (0 = todavía no existe, como un documento nuevo); query: más parámetros de la URL ('&titulo=…')
export async function cargarPizarra({ doc, ruta = path.join(os.tmpdir(), 'pizarra-prueba', 'd', 'prueba.json'), raiz = RAIZ, mtime = 1000, query = '' }) {
  contador.escrituras = 0; contador.bytes = 0; contador.porId = {};
  const documento = crearDocumento();
  const srv = servidorFalso(doc, ruta, mtime);
  const colaRaf = [], intervalos = [], almacen = new Map(), ventanaOyentes = {};
  const ctx = contexto(documento, {
    setInterval: (f) => { intervalos.push(f); return intervalos.length; }, clearInterval() { },
    requestAnimationFrame: f => { colaRaf.push(f); return colaRaf.length; }, cancelAnimationFrame() { },
    location: { search: '?f=' + encodeURIComponent(ruta) + query, href: '' },
    localStorage: { getItem: k => almacen.has(k) ? almacen.get(k) : null, setItem: (k, v) => almacen.set(k, String(v)), removeItem: k => almacen.delete(k) },
    navigator: { clipboard: { writeText: async () => { } } },
    fetch: (...a) => srv.fetch(...a),
  });
  // window.open queda anotado en abiertos (⌘+clic en un enlace)
  const abiertos = [];
  ctx.window = { addEventListener: (t, f) => (ventanaOyentes[t] ||= []).push(f), open: (...a) => { abiertos.push(a); return null; } };
  const m = await cargarModulos(ctx, 'pizarra.js', raiz);
  const E = m.estado.E;
  // espera a que termine cargar(true)
  for (let i = 0; i < 50 && !(E.doc.elementos.length || i > 5); i++) await new Promise(r => setTimeout(r, 5));
  await new Promise(r => setTimeout(r, 20));
  const flush = () => { while (colaRaf.length) colaRaf.shift()(performance.now()); };
  flush();
  const pz = ctx.window.pz;
  return { pz, m, E, srv, flush, colaRaf, intervalos, contador, ventanaOyentes, almacen, abiertos, el: id => documento.getElementById(id), documento, ctx };
}

// lista.html (js/lista.js) con un /api/list falso
export async function cargarLista({ lista, raiz = RAIZ }) {
  const documento = crearDocumento();
  const ctx = contexto(documento, {
    location: { search: '', href: '' },
    fetch: async u => ({ ok: true, status: 200, json: async () => (String(u).startsWith('/api/list') ? lista : {}) }),
  });
  const m = await cargarModulos(ctx, 'lista.js', raiz);
  await new Promise(r => setTimeout(r, 20));
  return { ctx, m, el: id => documento.getElementById(id), documento };
}

export function evPuntero(x, y, extra = {}) {
  return { clientX: x, clientY: y, button: 0, pointerId: 1, shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, deltaX: 0, deltaY: 0, preventDefault() { }, stopPropagation() { }, ...extra };
}
