// Extensión de Pi / Gentle Shell para la pizarra de diagramas.
// - Comando /pizarra: abre la pantalla de inicio de pizarras en el panel de la derecha de Gentle Shell.
//     /pizarra            pantalla de inicio (crear, abrir, historial, borrar)
//     /pizarra <nombre>   abre o crea ese diagrama
// - Herramienta `pizarra` para el agente: leer, escribir y abrir diagramas. Sus pautas le dicen al agente que la use
//   antes que el diagrama de gentle_ui para cualquier diagrama, flujo, embudo o arquitectura.
// El comando no usa el modelo. Los diagramas viven en ~/.pizarra/diagramas (o $PIZARRA_DATOS/diagramas),
// fuera del paquete, así que actualizarlo no los toca.
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = typeof __dirname !== "undefined" ? __dirname : dirname(fileURLToPath(import.meta.url));
const LANZADOR = join(AQUI, "..", "pizarra");
const DATOS = process.env.PIZARRA_DATOS || join(homedir(), ".pizarra");
const CARPETA = join(DATOS, "diagramas");
const URL_BASE = `http://127.0.0.1:${process.env.PIZARRA_PUERTO || "4777"}`;
const CAB = { "X-Pizarra": "1" };

const slug = (s: string) =>
	s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\.json$/, "")
		.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sin-titulo";

const FORMATO =
	"Elementos (coordenadas en px, y hacia abajo; x,y = esquina superior izquierda; id corto y único para unir flechas): " +
	"caja {id,tipo:'caja',x,y,w?=160,h?=80,texto,color?,relleno?,forma?:'rect'|'elipse'|'rombo',negrita?,tam?=16,punteada?,valor?,url?}; " +
	"nota {id,tipo:'nota',x,y,w?=200,h?=150,texto,color?='#f5d565',valor?,url?}; texto {id,tipo:'texto',x,y,texto,tam?=20,negrita?,color?,url?}; " +
	"flecha {id,tipo:'flecha',desde:idOrigen,hasta:idDestino,texto?,ruta?:'recta'|'codo'|'curva',punteada?,color?,tasa?:false}; " +
	"valor = número ≥ 0 (visitas, leads, ventas…; se muestra debajo del texto); una flecha entre dos elementos con valor muestra sola la tasa hasta÷desde ('32 %', junto a su texto), tasa:false la oculta: para embudos pon valor en cada etapa y no escribas el % a mano. " +
	"url = enlace http(s):// del elemento (informe, campaña, anuncio; se abre con ⌘+clic); imagen también acepta url. " +
	"marco {id,tipo:'marco',x,y,w,h,texto:'Título de la etapa',color?} (fondo para agrupar una etapa; va detrás); " +
	"trazo {id,tipo:'trazo',puntos:[[x,y],...],color?,grosor?}. " +
	"Colores sobre fondo oscuro: #ececf1 blanco, #ff6b5e rojo, #ff9f43 naranja, #f5d565 amarillo, #4fd17f verde, #6aa2ff azul, #8b80ff violeta, #ff6fc8 rosa, #8f93a0 gris. " +
	"Deja ~100 px entre cajas; al abrirla, la pizarra asegura 40 px entre elementos (64 si los une una flecha) y 24 px dentro de los marcos, y las cajas crecen solas si el texto no cabe.";

export default function pizarra(pi: any) {
	async function servidor() {
		// prende el servidor si está apagado, sin abrir nada
		await pi.exec("/usr/bin/env", ["PIZARRA_NO_ABRIR=1", "bash", LANZADOR], { timeout: 15000 });
	}
	async function abrir(nombre?: string) {
		return pi.exec("bash", [LANZADOR, ...(nombre ? [nombre] : [])], { timeout: 15000 });
	}

	pi.registerCommand("pizarra", {
		description: "Abrir tus pizarras de diagramas en el panel derecho (/pizarra o /pizarra <nombre>)",
		handler: async (args: string, ctx: any) => {
			const nombre = (args || "").trim();
			const r = await abrir(nombre || undefined);
			if (r.code === 0) ctx.ui.notify(nombre ? `Pizarra «${nombre}» abierta` : "Pizarras abiertas", "info");
			else ctx.ui.notify(`No pude abrir la pizarra: ${(r.stderr || r.stdout || "").trim().slice(0, 200)}`, "error");
		},
	});

	pi.registerTool({
		name: "pizarra",
		label: "Pizarra",
		description:
			"La pizarra de diagramas del usuario: se abre en el panel derecho de Gentle Shell y el usuario la edita a mano. " +
			"accion 'listar' devuelve sus pizarras; 'leer' devuelve el JSON de una; 'escribir' crea o reemplaza una con titulo y elementos y la abre; " +
			"'abrir' solo la muestra (sin nombre abre la pantalla de inicio). " + FORMATO,
		promptSnippet: "Crear, leer y abrir diagramas en la pizarra propia del usuario (panel derecho)",
		promptGuidelines: [
			"Para cualquier diagrama, flujo, embudo, arquitectura, mapa de causa raíz, estructura de campañas o lluvia de ideas visual, usa la herramienta `pizarra` (accion 'escribir') ANTES que gentle_ui kind diagram: es la herramienta del usuario y la prefiere. gentle_ui sigue siendo para tablas, gráficos, checklists, formularios y revisiones.",
			"Antes de cambiar una pizarra existente, léela con accion 'leer' y conserva lo que el usuario dibujó; usa reemplazar: true solo al reescribirla a propósito (cada guardado deja copia en su historial).",
			"Para abrirle la pizarra al usuario usa accion 'abrir' (no gentle-open): queda visible en el panel derecho.",
		],
		parameters: {
			type: "object",
			additionalProperties: false,
			required: ["accion"],
			properties: {
				accion: { type: "string", enum: ["listar", "leer", "escribir", "abrir"] },
				nombre: { type: "string", description: "Nombre de la pizarra (se usa como archivo, p. ej. 'embudo de ventas')" },
				titulo: { type: "string", description: "Título visible (escribir)" },
				elementos: { type: "array", items: { type: "object", additionalProperties: true }, description: "Elementos del diagrama (escribir)" },
				reemplazar: { type: "boolean", description: "Permite sobrescribir una pizarra que ya existe (escribir)" },
			},
		},
		async execute(_id: string, p: any) {
			const txt = (t: string) => ({ content: [{ type: "text", text: t }], details: undefined });
			try {
				await servidor();
				if (p.accion === "listar") {
					const j = await (await fetch(`${URL_BASE}/api/list`)).json();
					return txt(JSON.stringify(j.diagramas.map((d: any) => ({ nombre: d.ruta.split("/").pop().replace(/\.json$/, ""), titulo: d.titulo, elementos: d.elementos }))));
				}
				if (p.accion === "abrir") {
					const r = await abrir(p.nombre ? slug(p.nombre) : undefined);
					return txt(r.code === 0 ? "Abierta en el panel derecho." : `No se pudo abrir: ${r.stderr || r.stdout}`);
				}
				if (!p.nombre) return txt("Falta 'nombre'.");
				const f = join(CARPETA, slug(p.nombre) + ".json"), q = "?f=" + encodeURIComponent(f);
				if (p.accion === "leer") {
					const r = await fetch(`${URL_BASE}/api/doc${q}`), j = await r.json();
					return txt(r.ok ? JSON.stringify(j.doc) : `Error: ${j.error}`);
				}
				if (p.accion === "escribir") {
					const r0 = await fetch(`${URL_BASE}/api/doc${q}`), anterior = await r0.json();
					if (!r0.ok) return txt(`No se pudo leer la pizarra: ${anterior.error}`);
					const mtime = anterior.mtime || 0;
					if (mtime && !p.reemplazar) return txt(`La pizarra «${slug(p.nombre)}» ya existe. Léela y vuelve a escribirla con reemplazar: true, o usa otro nombre.`);
					// cada elemento con id, para poder decirle a la pizarra cuáles son nuevos
					const elementos = (p.elementos || []).map((e: any) =>
						e && typeof e === "object" && !e.id ? { ...e, id: "n" + Math.random().toString(36).slice(2, 9) } : e);
					// La pizarra le da los espacios al abrirla: a todo si es nueva; si reemplaza una que existe, solo a lo que
					// no estaba antes (lo que el usuario ya acomodó no se mueve).
					let ordenar: true | string[] = true;
					if (mtime) {
						const antes = new Set((anterior.doc?.elementos || []).map((e: any) => e && String(e.id)));
						ordenar = elementos.filter((e: any) => e && e.id != null && !antes.has(String(e.id))).map((e: any) => String(e.id));
					}
					const doc = { version: 1, titulo: p.titulo || p.nombre, elementos, ordenar };
					const r = await fetch(`${URL_BASE}/api/doc${q}`, { method: "POST", headers: { ...CAB, "X-Base-Mtime": String(mtime || 0) }, body: JSON.stringify(doc) });
					if (!r.ok) return txt(`No se pudo guardar: ${(await r.json()).error}`);
					await abrir(slug(p.nombre));
					return txt(`Guardada (${doc.elementos.length} elementos) y abierta en el panel derecho.`);
				}
				return txt("Acción desconocida.");
			} catch (err: any) {
				return txt(`Error de la pizarra: ${err?.message || err}`);
			}
		},
	});
}
