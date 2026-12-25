// Valores de las cajas y tasa de las flechas (sin DOM). Una caja o nota puede llevar `valor` (número ≥ 0: visitas,
// leads, ventas…); una flecha entre dos elementos con valor muestra la tasa `hasta ÷ desde` («32 %») junto a su texto,
// salvo con `tasa: false`. Formato es: miles con punto y decimales con coma.
import { porId } from './estado.js';

const CON_VALOR = new Set(['caja', 'nota']);
export const tieneValor = e => !!e && CON_VALOR.has(e.tipo) && typeof e.valor === 'number' && Number.isFinite(e.valor) && e.valor >= 0;

// 10000 → «10.000», 1.5 → «1,5»; dec = decimales como máximo (sin ceros de más).
export function numeroEs(n, dec = 0) {
  const neg = n < 0, [ent, frac = ''] = Math.abs(n).toFixed(dec).split('.');
  const f = frac.replace(/0+$/, '');
  return (neg ? '-' : '') + ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (f ? ',' + f : '');
}
// Valor de una caja: «10.000» · «3.200» · «1,5 M» (desde 1.000.000).
export function formatoValor(v) { return v >= 1e6 ? numeroEs(v / 1e6, 1) + ' M' : numeroEs(v, 2); }
// Porcentaje: sin decimales desde 10 %, con uno por debajo («32 %», «3,2 %»).
export function formatoTasa(p) {
  const uno = Math.round(p * 10) / 10;
  return (uno >= 10 ? numeroEs(Math.round(p)) : numeroEs(uno, 1)) + ' %';
}
// Si a la flecha le corresponde una tasa (los dos extremos con valor y el de origen > 0), sin mirar la bandera tasa.
export function tasaPosible(f) {
  if (!f || f.tipo !== 'flecha' || !f.desde || !f.hasta) return false;
  const A = porId(f.desde), B = porId(f.hasta);
  return tieneValor(A) && tieneValor(B) && A.valor > 0;
}
// Texto de la tasa de una flecha («32 %») o '' si no aplica o está oculta (tasa: false).
export function tasa(f) {
  if (!tasaPosible(f) || f.tasa === false) return '';
  return formatoTasa(porId(f.hasta).valor / porId(f.desde).valor * 100);
}
// Lo que se lee en el medio de la flecha: su texto, la tasa, o «texto · 32 %».
export function etiquetaFlecha(f) {
  const t = tasa(f);
  return t ? (f.texto ? f.texto + ' · ' + t : t) : (f.texto || '');
}
// Lo que se escribe en el campo «Valor» del panel: «10000», «1,5», «1,5 M», «10.000», «2k». null = vacío (sin valor);
// NaN = no se entiende.
export function leerValor(s) {
  s = String(s ?? '').trim().replace(/\s+/g, '');
  if (!s) return null;
  const m = /^([\d.,]+)([kKmM]?)$/.exec(s);
  if (!m) return NaN;
  let n = m[1];
  if (n.includes(',')) n = n.replace(/\./g, '').replace(',', '.');           // 10.000,5 → coma decimal
  else if (/^\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/\./g, '');           // 10.000 → miles
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(n)) return NaN;
  const v = +n * ({ k: 1e3, m: 1e6 }[m[2].toLowerCase()] || 1);
  return Number.isFinite(v) && v >= 0 ? v : NaN;
}
// Valor para el campo del panel: 10000 → «10000», 1.5 → «1,5».
export const valorEnCampo = v => String(v).replace('.', ',');
