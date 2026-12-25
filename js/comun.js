// Utilidades compartidas por la pizarra (index.html) y la pantalla de inicio (lista.html). Sin DOM al importar:
// lo que toca la página ($, aviso) lo busca recién cuando se llama.

export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Nombre de archivo a partir de un título: sin tildes, en minúsculas y con guiones.
export const slug = (s, siVacio = 'sin-titulo') =>
  String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || siVacio;
export const r1 = n => Math.round(n * 10) / 10;
export const nid = () => Math.random().toString(36).slice(2, 9);

// Fecha corta de una copia o de una pizarra: «hoy 10:30», «ayer 18:05» o «3 dic 09:12» (con mayúscula si se pide).
export function cuando(seg, mayuscula = false) {
  const f = new Date(seg * 1000), hoy = new Date(), ayer = new Date(Date.now() - 864e5);
  const hora = f.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  if (f.toDateString() === hoy.toDateString()) return (mayuscula ? 'Hoy ' : 'hoy ') + hora;
  if (f.toDateString() === ayer.toDateString()) return (mayuscula ? 'Ayer ' : 'ayer ') + hora;
  return f.toLocaleDateString('es', { day: 'numeric', month: 'short' }) + ' ' + hora;
}

// En el chat de Gentle Shell la página corre aislada y localStorage no existe: que eso no frene la pizarra.
export const recordar = {
  leer(k) { try { return localStorage.getItem(k); } catch { return null; } },
  poner(k, v) { try { localStorage.setItem(k, v); } catch { } },
};

// Mensaje corto abajo de la pantalla (#aviso), que se va solo.
export function aviso(t, ms = 1800) {
  const a = $('aviso'); a.textContent = t; a.style.opacity = 1;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => a.style.opacity = 0, ms);
}

// Tipos con posición propia (x, y): se alinean, reparten y normalizan con x, y.
export const CON_XY = ['caja', 'nota', 'texto', 'imagen', 'marco'];
// Tipos a los que se pega una punta de flecha; son también los que esquivan las flechas de codo y los que
// reciben espacio al ordenar.
export const ANCLABLES = ['caja', 'nota', 'texto', 'imagen'];
export const FUENTE = '-apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif';
