// Búsqueda en el diagrama (sin DOM): en el texto de cajas, notas, textos, etiquetas de flechas y títulos de marcos,
// sin distinguir mayúsculas ni tildes. La caja de búsqueda (⌘F) vive en pizarra.js.
import { caja } from './geometria.js';

const BUSCABLES = new Set(['caja', 'nota', 'texto', 'flecha', 'marco']);
// «Canción» → «cancion»: minúsculas y sin marcas diacríticas (la ñ también pasa a n).
export const plano = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Elementos cuyo texto contiene q, en orden de lectura (de arriba abajo y de izquierda a derecha).
export function coincidencias(q, els) {
  const b = plano(q).trim();
  if (!b) return [];
  const out = [];
  for (const e of els) if (BUSCABLES.has(e.tipo) && e.texto && plano(e.texto).includes(b)) { const c = caja(e); out.push({ e, y: c.y, x: c.x }); }
  return out.sort((a, b) => a.y - b.y || a.x - b.x).map(o => o.e);
}
