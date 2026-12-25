// Qué hay bajo el puntero, en node, sin DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usar, chico, grande, sinGrande } from './ayuda.mjs';
import { E, ordenDibujo, porId } from '../js/estado.js';
import { ANCLABLES } from '../js/comun.js';
import { caja, dentro, limites } from '../js/geometria.js';
import { elementoEn, anclaEn, tocaElemento, conConectores, conPapelera, asasFlecha, manija } from '../js/puntero.js';

test('4 elementoEn y anclaEn con grilla dan lo mismo que recorrer todo', { skip: sinGrande }, () => {
  usar(grande(), { x: 0, y: 0, z: 0.7 });
  const ref = q => { const o = ordenDibujo(); for (let i = o.length - 1; i >= 0; i--) if (tocaElemento(o[i], q, 6 / 0.7)) return o[i]; return null; };
  const refAncla = q => { const l = E.doc.elementos; for (let i = l.length - 1; i >= 0; i--) { const e = l[i]; if (ANCLABLES.includes(e.tipo) && dentro(q, caja(e), 4 / 0.7)) return e; } return null; };
  const b = limites(); let n = 0, golpes = 0;
  for (let x = b.x - 50; x < b.x + b.w + 50; x += 37) for (let y = b.y - 50; y < b.y + b.h + 50; y += 41) {
    const q = [x, y], a = elementoEn(q), r = ref(q); n++; if (r) golpes++;
    assert.equal(a && a.id, r && r.id, `elementoEn en ${q}`);
    const c = anclaEn(q), rc = refAncla(q); assert.equal(c && c.id, rc && rc.id, `anclaEn en ${q}`);
  }
  assert.ok(n > 500 && golpes > 100, `puntos ${n}, con algo ${golpes}`);
});

test('controles sobre los elementos según la herramienta y la selección', () => {
  usar(chico());
  assert.deepEqual(conConectores(), []); assert.deepEqual(conPapelera(), []);
  E.hoverId = 'a';
  assert.deepEqual(conConectores().map(e => e.id), ['a']); assert.deepEqual(conPapelera().map(e => e.id), ['a']);
  E.herramienta = 'caja'; assert.deepEqual(conConectores(), [], 'solo con la herramienta de seleccionar');
  E.herramienta = 'sel'; E.hoverId = null; E.sel = new Set(['f']);
  assert.deepEqual(asasFlecha().asas.map(s => s.cual), ['desde', 'hasta', 'medio']);
  assert.equal(manija(), null, 'las flechas no tienen manija');
  E.sel = new Set(['b']); assert.deepEqual(manija(), [566, 86]);
  porId('b').bloqueado = true; assert.equal(manija(), null, 'bloqueado: sin manija');
});
