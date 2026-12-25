// Dibujo (sin DOM): el SVG de cada elemento como texto, colores y temas, los íconos de la interfaz sobre el lienzo, y la
// exportación (SVG completo y PDF de una página). Todo lo interpolado en el SVG va con esc().
import { E } from './estado.js';
import { esc, r1, FUENTE } from './comun.js';
import { tamVisible, medidaTexto, caja } from './geometria.js';
import { rutaFlecha } from './rutas.js';
import { etiquetaFlecha } from './valores.js';

export const OSCURO = { bg: '#121317', texto: '#ececf1', flecha: '#b8bbc6', oscuro: true };
export const CLARO = { bg: '#ffffff', texto: '#1f2328', flecha: '#57606a', oscuro: false };
export const ACENTO = '#8b80ff';

function hexRgb(h) { h = (h || '#000').replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function luz(h) { const [r, g, b] = hexRgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }
export function mezclar(h, con, t) { const a = hexRgb(h), b = hexRgb(con); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join(''); }
// Color de papel para una nota a partir de un color de la paleta (los oscuros pasan a amarillo, los medios se aclaran).
export function colorNota(c) { if (luz(c) < 0.2) return '#f5d565'; return luz(c) > 0.75 ? c : mezclar(c, '#ffffff', 0.55); }
export function tintaSobre(fondo) { return luz(fondo) > 0.55 ? '#1f2328' : '#ffffff'; }
// Un color que no se leería sobre el fondo del tema se cambia por el texto del tema.
export function legible(c, t) { if (!c) return t.texto; const l = luz(c); if (t.oscuro && l < 0.22) return t.texto; if (!t.oscuro && l > 0.85) return t.texto; return c; }

function svgTexto(lineas, x, yPrimera, tam, tinta, ancla = 'start', peso = 400, extra = '') {
  // todo lo interpolado va con esc(): un color o un número raro en el archivo no puede cerrar el atributo e inyectar código
  return `<text font-family='${FUENTE}' font-size="${esc(tam)}" font-weight="${esc(peso)}" fill="${esc(tinta)}" text-anchor="${esc(ancla)}"${extra}>` +
    lineas.map((l, i) => `<tspan x="${esc(r1(x))}" y="${esc(r1(yPrimera + i * tam * 1.3))}">${esc(l) || ' '}</tspan>`).join('') + '</text>';
}
const raya = (e, g) => e.punteada ? ` stroke-dasharray="${esc(r1(g * 3))} ${esc(r1(g * 2.5))}"` : '';

let imagenesExport = {}; // src → data URL, solo mientras se exporta
// SVG de un elemento con el tema t. Al exportar, las imágenes van como data URL y el marco sin título no dice «Sin
// título»; fuera de la exportación, el texto del elemento que se está escribiendo no se dibuja (lo muestra el editor)
// y un elemento con enlace (url) lleva el ícono de enlace en la esquina inferior derecha.
export function svgElemento(e, t = OSCURO, exportar = false) {
  const s = svgBase(e, t, exportar);
  return e.url && !exportar && s ? s + svgEnlace(e) : s;
}
// Ícono de enlace: adentro de la esquina en cajas, notas e imágenes; al costado en un texto suelto.
export function svgEnlace(e) {
  const b = caja(e), [x, y] = e.tipo === 'texto' ? [b.x + b.w + 12, b.y + b.h - 9] : [b.x + b.w - 13, b.y + b.h - 13];
  return `<g transform="translate(${esc(r1(x))} ${esc(r1(y))})"><circle r="9" fill="#24262d" fill-opacity=".92" stroke="${ACENTO}" stroke-width="1.2"/>` +
    `<path d="M-0.8 2.9l-1.3 1.3a2.2 2.2 0 0 1-3.1-3.1l2-2a2.2 2.2 0 0 1 3.1 0 M0.8 -2.9l1.3-1.3a2.2 2.2 0 0 1 3.1 3.1l-2 2a2.2 2.2 0 0 1-3.1 0 M-1.9 1.9l3.8-3.8" fill="none" stroke="#ececf1" stroke-width="1.4" stroke-linecap="round"/></g>`;
}
function svgBase(e, t, exportar) {
  const ocultarTexto = !exportar && E.editando === e;
  if (e.tipo === 'caja') {
    const tam = e.tam || 16, peso = e.negrita ? 700 : 500, col = legible(e.color, t), g = e.grosor || 2;
    let fondo, tinta = t.texto;
    if (e.relleno === 'none') fondo = 'none';
    else if (e.relleno) { fondo = e.relleno; tinta = tintaSobre(e.relleno); }
    else fondo = mezclar(col, t.bg, t.oscuro ? 0.8 : 0.88);
    const { w, h } = tamVisible(e), m = medidaTexto(e);
    let ls = ocultarTexto ? [] : m.lineas, y0 = e.y + h / 2 - ls.length * tam * 1.3 / 2 + tam * 0.95, lv = '';
    if (m.valor) {
      // con valor: el texto y debajo, en su propia línea y más tenue, el valor; los dos juntos centrados en la caja
      const n = e.texto ? m.lineas.length : 0, tv = m.tamValor, top = e.y + h / 2 - (n * tam * 1.3 + tv * 1.3) / 2;
      ls = ocultarTexto || !n ? [] : m.lineas; y0 = top + tam * 0.95;
      lv = svgTexto([m.valor], e.x + w / 2, top + n * tam * 1.3 + tv * 0.95, tv, tinta, 'middle', peso, ' fill-opacity=".62"');
    }
    const atr = `fill="${esc(fondo)}" stroke="${esc(col)}" stroke-width="${esc(g)}"${raya(e, g)}`;
    let forma;
    if (e.forma === 'elipse') forma = `<ellipse cx="${esc(r1(e.x + w / 2))}" cy="${esc(r1(e.y + h / 2))}" rx="${esc(r1(w / 2))}" ry="${esc(r1(h / 2))}" ${atr}/>`;
    else if (e.forma === 'rombo') forma = `<polygon points="${esc(r1(e.x + w / 2))},${esc(e.y)} ${esc(r1(e.x + w))},${esc(r1(e.y + h / 2))} ${esc(r1(e.x + w / 2))},${esc(r1(e.y + h))} ${esc(e.x)},${esc(r1(e.y + h / 2))}" stroke-linejoin="round" ${atr}/>`;
    else forma = `<rect x="${esc(e.x)}" y="${esc(e.y)}" width="${esc(w)}" height="${esc(h)}" rx="8" ${atr}/>`;
    return `<g>${forma}` + svgTexto(ls, e.x + w / 2, y0, tam, tinta, 'middle', peso) + lv + '</g>';
  }
  if (e.tipo === 'nota') {
    const tam = e.tam || 16, fondo = e.color || '#f5d565', peso = e.negrita ? 700 : 400;
    const { w, h } = tamVisible(e), m = medidaTexto(e);
    const ls = ocultarTexto ? [] : m.lineas;
    const lv = m.valor ? svgTexto([m.valor], e.x + 14, e.y + 14 + (e.texto ? m.lineas.length : 0) * tam * 1.3 + m.tamValor * 0.95, m.tamValor, tintaSobre(fondo), 'start', peso, ' fill-opacity=".62"') : '';
    return `<g><rect x="${esc(e.x + 3)}" y="${esc(e.y + 5)}" width="${esc(w)}" height="${esc(h)}" rx="4" fill="#000" fill-opacity="${t.oscuro ? 0.35 : 0.1}"/>` +
      `<rect x="${esc(e.x)}" y="${esc(e.y)}" width="${esc(w)}" height="${esc(h)}" rx="4" fill="${esc(fondo)}"/>` +
      svgTexto(ls, e.x + 14, e.y + 14 + tam * 0.95, tam, tintaSobre(fondo), 'start', peso) + lv + '</g>';
  }
  if (e.tipo === 'imagen') {
    const src = exportar ? (imagenesExport[e.src] || e.src) : e.src;
    return `<image href="${esc(src)}" x="${esc(e.x)}" y="${esc(e.y)}" width="${esc(e.w)}" height="${esc(e.h)}" preserveAspectRatio="none"/>`;
  }
  if (e.tipo === 'marco') {
    const c = legible(e.color, t), titulo = ocultarTexto ? '' : (e.texto || (exportar ? '' : 'Sin título'));
    return `<g><rect x="${esc(e.x)}" y="${esc(e.y)}" width="${esc(e.w)}" height="${esc(e.h)}" rx="12" fill="${esc(c)}" fill-opacity="${t.oscuro ? 0.07 : 0.06}" stroke="${esc(c)}" stroke-opacity=".5" stroke-width="1.5"/>` +
      (titulo ? svgTexto([titulo], e.x + 14, e.y + 24, 14, c, 'start', 700, e.texto ? '' : ' opacity=".45"') : '') + '</g>';
  }
  if (e.tipo === 'texto') {
    if (ocultarTexto) return '';
    const tam = e.tam || 20;
    return svgTexto(String(e.texto || '').split('\n'), e.x, e.y + tam * 0.95, tam, legible(e.color, t), 'start', e.negrita ? 700 : 400);
  }
  if (e.tipo === 'trazo') {
    const p = e.puntos; if (!p.length) return '';
    let d = `M${p[0][0]} ${p[0][1]}`;
    if (p.length === 1) d += ` L${p[0][0] + 0.1} ${p[0][1]}`;
    for (let i = 1; i < p.length - 1; i++) d += ` Q${p[i][0]} ${p[i][1]} ${r1((p[i][0] + p[i + 1][0]) / 2)} ${r1((p[i][1] + p[i + 1][1]) / 2)}`;
    if (p.length > 1) d += ` L${p[p.length - 1][0]} ${p[p.length - 1][1]}`;
    const g = e.grosor || 2;
    return `<path d="${esc(d)}" fill="none" stroke="${esc(legible(e.color, t))}" stroke-width="${esc(g)}" stroke-linecap="round" stroke-linejoin="round"${raya(e, g)}/>`;
  }
  if (e.tipo === 'flecha') {
    const r = rutaFlecha(e), pts = r.pts, g = e.grosor || 2, c = e.color ? legible(e.color, t) : t.flecha;
    const b = pts[pts.length - 1], pa = pts[pts.length - 2];
    const ang = Math.atan2(b[1] - pa[1], b[0] - pa[0]), L = 10 + g * 2, W = 0.45;
    const punta = [b, [b[0] - L * Math.cos(ang - W), b[1] - L * Math.sin(ang - W)], [b[0] - L * Math.cos(ang + W), b[1] - L * Math.sin(ang + W)]];
    const linea = [...pts.slice(0, -1), [b[0] - L * 0.8 * Math.cos(ang), b[1] - L * 0.8 * Math.sin(ang)]];
    let s = `<g><polyline points="${esc(linea.map(q => q.map(r1).join(',')).join(' '))}" fill="none" stroke="${esc(c)}" stroke-width="${esc(g)}" stroke-linecap="round" stroke-linejoin="round"${raya(e, g)}/>` +
      `<polygon points="${esc(punta.map(q => q.map(r1).join(',')).join(' '))}" fill="${esc(c)}"/>`;
    // la etiqueta: el texto de la flecha, la tasa entre sus extremos («32 %») o los dos («texto · 32 %»)
    const et = ocultarTexto ? '' : etiquetaFlecha(e);
    if (et) {
      const tam = e.tam || 13;
      s += svgTexto([et], r.medio[0], r.medio[1] + tam * 0.35, tam, t.texto, 'middle', e.negrita ? 700 : 500,
        ` stroke="${esc(t.bg)}" stroke-width="6" stroke-linejoin="round" paint-order="stroke"`);
    }
    return s + '</g>';
  }
  return '';
}

// ── íconos y marcas de la interfaz sobre el lienzo (k = 1 / zoom, para que midan lo mismo en pantalla) ──
export function svgCandado(q, k) {
  return `<g transform="translate(${q[0]} ${q[1]}) scale(${k * 0.8})"><title>Bloqueado</title><circle r="10" fill="#24262d" stroke="#a6a9b4" stroke-width="1.2"/>` +
    `<path d="M-4 -1h8v6h-8z M-2.5 -1v-2.5a2.5 2.5 0 0 1 5 0V-1" fill="none" stroke="#ececf1" stroke-width="1.3" stroke-linejoin="round"/></g>`;
}
export function svgPapelera(q, k) {
  return `<g transform="translate(${q[0]} ${q[1]}) scale(${k * 0.72})"><title>Borrar</title><circle r="10" fill="#2a1d1f" stroke="#ff6b5e" stroke-width="1.2"/>` +
    `<path d="M-5 -3.5H5 M-2 -3.5V-5.5H2V-3.5 M-3.8 -3.5L-3 5.5H3L3.8 -3.5 M-1 -1V3 M1 -1V3" fill="none" stroke="#ff6b5e" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}
// Recuadro de color alrededor de un elemento (destino de una flecha, punta que se está arrastrando).
export function resaltar(e) { const b = caja(e), m = 6 / E.vista.z; return `<rect x="${b.x - m}" y="${b.y - m}" width="${b.w + 2 * m}" height="${b.h + 2 * m}" rx="${8 / E.vista.z}" fill="${ACENTO}" fill-opacity=".1" stroke="${ACENTO}" stroke-width="${1.5 / E.vista.z}"/>`; }

// ── exportación ──
// SVG completo de los elementos els (en orden de dibujo), con sus límites b y el tema t. Las imágenes van dentro del
// archivo (si no, no se ven al convertir a PNG o PDF): se bajan y pasan a data URL.
export async function armarSvg(els, b, t) {
  imagenesExport = {};
  for (const e of els) if (e.tipo === 'imagen' && !imagenesExport[e.src]) {
    try { const bl = await (await fetch(e.src)).blob(); imagenesExport[e.src] = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(bl); }); } catch { }
  }
  const pad = 40, x = b.x - pad, y = b.y - pad, w = Math.ceil(b.w + 2 * pad), h = Math.ceil(b.h + 2 * pad);
  const cuerpo = els.map(e => svgElemento(e, t, true)).join('');
  imagenesExport = {};
  return { w, h, s: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${t.bg}"/>${cuerpo}</svg>` };
}
// PDF mínimo de una página con la imagen JPEG a página completa.
export function pdfConImagen(jpg, pxW, pxH, W, H) {
  const enc = new TextEncoder(), partes = [], offs = []; let largo = 0;
  const add = x => { const b = typeof x === 'string' ? enc.encode(x) : x; partes.push(b); largo += b.length; };
  const obj = (n, cuerpo) => { offs[n] = largo; add(`${n} 0 obj\n`); for (const c of cuerpo) add(c); add('\nendobj\n'); };
  W = W.toFixed(2); H = H.toFixed(2);
  const contenido = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
  add('%PDF-1.4\n');
  obj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
  obj(2, ['<< /Type /Pages /Kids [3 0 R] /Count 1 >>']);
  obj(3, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`]);
  obj(4, [`<< /Type /XObject /Subtype /Image /Width ${pxW} /Height ${pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, jpg, '\nendstream']);
  obj(5, [`<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`]);
  const xref = largo;
  add('xref\n0 6\n0000000000 65535 f \n' + [1, 2, 3, 4, 5].map(n => String(offs[n]).padStart(10, '0') + ' 00000 n \n').join(''));
  add(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(partes, { type: 'application/pdf' });
}
