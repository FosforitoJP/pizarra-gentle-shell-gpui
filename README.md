# Extensiones para Gentle Shell: Pizarra

Pizarra de diagramas para [Gentle Shell](https://gentlemanprogramming.com/gentle-hub/) (y Pi). Se abre en el panel
derecho de la app, la editas a mano como una pizarra y el agente la puede leer y escribir: le pides «hazme un
diagrama del flujo de compra» y aparece dibujado, listo para que lo muevas y lo corrijas.

- Cajas, notas tipo post-it, textos, flechas pegadas a las cajas, marcos para agrupar etapas, lápiz e imágenes.
- Guarda sola, tiene historial por pizarra y no pisa cambios si el agente y tú editan a la vez.
- Exporta a PNG, PDF y SVG.
- Sin dependencias: un servidor en Python con solo la librería estándar y una página HTML.

## Requisitos

- Gentle Shell (o Pi) con soporte de paquetes.
- `python3` (3.9 o más) y `curl` en el `PATH`.
- macOS o Linux. En macOS, borrar una pizarra la manda a la Papelera.

## Instalación

```bash
pi install git:github.com/FosforitoJP/extensiones-gentle-shell
```

Reinicia Gentle Shell para que cargue la extensión.

Para usar el comando `pizarra` también en la terminal (opcional), enlázalo en tu `PATH`:

```bash
ln -s "<carpeta donde quedó el paquete>/pizarra" /usr/local/bin/pizarra
```

## Uso

En el chat de Gentle Shell:

- `/pizarra` abre la pantalla de inicio (crear, abrir, buscar, historial y borrar).
- `/pizarra <nombre>` abre o crea esa pizarra.

El agente recibe la herramienta `pizarra` con las acciones `listar`, `leer`, `escribir` y `abrir`, y la pauta de usarla
para diagramas, flujos, embudos y arquitecturas. Ejemplos de lo que le puedes pedir:

- «Dibuja en la pizarra el embudo de mi tienda: anuncios, página del producto, carrito y compra».
- «Lee la pizarra embudo-tienda-ejemplo y agrégale una etapa de recompra».

En la terminal (si enlazaste el comando):

```bash
pizarra                    # lista de diagramas
pizarra embudo-ventas      # abre o crea ~/.pizarra/diagramas/embudo-ventas.json
pizarra ./docs/flujo.json  # abre o crea ese archivo (cualquier carpeta dentro de tu usuario)
pizarra parar              # apaga el servidor
```

### Ejemplo con datos ficticios

`ejemplos/embudo-tienda-ejemplo.json` es el embudo de una tienda inventada. Para verlo:

```bash
mkdir -p ~/.pizarra/diagramas
cp ejemplos/embudo-tienda-ejemplo.json ~/.pizarra/diagramas/
```

y luego `/pizarra embudo-tienda-ejemplo`.

## Dónde quedan tus datos

Todo lo tuyo vive en `~/.pizarra`, fuera del paquete, así que actualizarlo no lo toca:

- `diagramas/`: tus pizarras (un `.json` por pizarra).
- `.historial/`: las últimas 30 copias de cada pizarra.
- `imagenes/`: las imágenes que pegues.
- `config.json`: tamaño de la interfaz y perfiles de estilo.

Variables de entorno:

| Variable | Por defecto | Para qué |
|---|---|---|
| `PIZARRA_DATOS` | `~/.pizarra` | Carpeta de datos |
| `PIZARRA_PUERTO` | `4777` | Puerto del servidor local |
| `PIZARRA_NO_ABRIR` | (vacía) | Con `1`, el comando solo imprime la URL |

## Seguridad

- El servidor escucha solo en `127.0.0.1` y rechaza otros `Host` (evita DNS rebinding).
- Solo lee y escribe archivos `.json` de pizarra dentro de tu carpeta personal; cualquier otro `.json` se rechaza.
- Guardar exige la cabecera `X-Pizarra`, así que otra página web no puede escribir tus pizarras.

## Atajos

| Tecla | Herramienta |
|---|---|
| Z | texto (también doble clic en un espacio vacío) |
| X | caja |
| C | flecha (arrastrar de una caja a otra) |
| V | borrador |
| B | lápiz |
| N | nota |
| F | marco |
| M · Esc | seleccionar y mover |

⌘Z deshacer, ⇧⌘Z rehacer, ⌘D duplicar, ⌘C/⌘V copiar y pegar (también entre pizarras), ⌘B negrita, Supr borrar,
1 ver todo, ? lista completa de atajos.

## Formato del archivo

Para escribirlo a mano o desde un agente:

```json
{
  "version": 1,
  "titulo": "Nombre visible",
  "elementos": [
    {"id": "web", "tipo": "caja", "x": 0, "y": 0, "w": 160, "h": 80, "texto": "Web", "color": "#6aa2ff"},
    {"id": "api", "tipo": "caja", "x": 300, "y": 0, "texto": "API", "color": "#4fd17f", "negrita": true},
    {"id": "f1", "tipo": "flecha", "desde": "web", "hasta": "api", "texto": "pide datos", "punteada": true},
    {"id": "n1", "tipo": "nota", "x": 0, "y": 160, "texto": "Ojo con esto"},
    {"id": "t1", "tipo": "texto", "x": 0, "y": -60, "texto": "Título", "tam": 28, "negrita": true},
    {"id": "m1", "tipo": "marco", "x": -30, "y": -30, "w": 520, "h": 150, "texto": "Etapa 1"},
    {"id": "s1", "tipo": "trazo", "puntos": [[0, 300], [40, 320], [80, 300]], "color": "#ff6b5e", "grosor": 4}
  ]
}
```

- Coordenadas en píxeles; `y` crece hacia abajo; `x`, `y` son la esquina superior izquierda.
- `caja`: `w`/`h` (160×80), `color` (borde), `relleno`, `forma` (`rect`, `elipse`, `rombo`), `tam`, `negrita`, `punteada`.
- `nota`: `w`/`h` (200×150), `color` (papel).
- `texto`: `tam` (20), `color`, `negrita`; `\n` para varias líneas.
- `flecha`: `desde`/`hasta` (ids), `texto`, `ruta` (`recta`, `codo`, `curva`), `color`, `grosor`, `punteada`.
- `marco`: fondo con título para agrupar una etapa; siempre va detrás.
- `trazo`: lista de puntos, `color`, `grosor`.
- Con `"ordenar": true`, la pizarra separa los elementos que quedaron muy juntos al abrirla.

## Archivos

- `extensions/pizarra.ts`: la extensión (comando `/pizarra` y herramienta del agente).
- `server.py`: el servidor local.
- `index.html`: la pizarra. `lista.html`: la pantalla de inicio.
- `pizarra`: el comando.

## Licencia

MIT.
