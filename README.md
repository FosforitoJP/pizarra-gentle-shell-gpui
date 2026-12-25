# Pizarra para Gentle Shell (gentle-shell-gpui)

Pizarra de diagramas para la app de escritorio [Gentle Shell](https://gentlemanprogramming.com/gentle-shell-desktop/)
([gentle-shell-gpui](https://github.com/Gentleman-Programming/gentle-shell-gpui)); también funciona con Pi y con
Gentle Shell en la terminal, abriéndose en el navegador. En la app de escritorio se abre en el panel
derecho, la editas a mano como una pizarra y el agente la puede leer y escribir: le pides «hazme un
diagrama del flujo de compra» y aparece dibujado, listo para que lo muevas y lo corrijas.

- Cajas, notas tipo post-it, textos, flechas pegadas a las cajas (rectas, de codo que esquivan o curvas), marcos para
  agrupar etapas, lápiz e imágenes.
- Embudos con números: pon un **valor** en cada etapa y las flechas muestran solas la **tasa** de paso («8 %»).
- Enlaces por elemento (⌘+clic), buscar (⌘F), acomodar como árbol (⇧⌘A), ordenar espacios, alinear y repartir.
- Guarda sola, tiene historial por pizarra y no pisa cambios si el agente y tú editan a la vez.
- Exporta a PNG, PDF y SVG, o copia como imagen.
- Sin dependencias ni compilación: un servidor en Python con solo la librería estándar y páginas HTML con módulos ES.

## Requisitos

- Gentle Shell (o Pi) con soporte de paquetes.
- `python3` (3.9 o más) y `curl` en el `PATH`.
- macOS o Linux. Borrar una pizarra la manda a `~/.Trash` (en macOS, la Papelera; en Linux se crea esa carpeta).

## Instalación

```bash
pi install git:github.com/FosforitoJP/pizarra-gentle-shell-gpui
```

Reinicia Gentle Shell para que cargue la extensión.

Para usar el comando `pizarra` también en la terminal (opcional), enlázalo en tu `PATH`:

```bash
ln -s "<carpeta donde quedó el paquete>/pizarra" /usr/local/bin/pizarra
```

Al actualizar el paquete no tienes que hacer nada más: si `server.py` cambió, el comando reinicia el servidor solo
(ver [Variables y servidor](#variables-y-servidor)).

## Uso

En el chat de Gentle Shell:

- `/pizarra` abre la pantalla de inicio (crear, abrir, buscar, historial y borrar).
- `/pizarra <nombre>` abre o crea esa pizarra.

En la terminal (si enlazaste el comando):

```bash
pizarra                    # pantalla de inicio (lista de diagramas)
pizarra embudo-ventas      # abre o crea ~/.pizarra/diagramas/embudo-ventas.json
pizarra ./docs/flujo.json  # abre o crea ese archivo (cualquier carpeta dentro de tu usuario)
pizarra parar              # apaga el servidor
```

En Gentle Shell la pizarra se abre con `gentle-browser` en una pestaña con nombre del panel derecho; si no está, con
`gentle-open`, y fuera de la app con `open` (macOS) o `xdg-open` (Linux).

**Pantalla de inicio:** crear (el nombre pasa a archivo sin tildes ni espacios y no pisa uno que exista; el título que
escribes queda como título de la pizarra), abrir, buscar (aparece desde 6 pizarras), abrir el historial de una y
mandarla a la papelera (se puede recuperar; su historial se conserva).

### La herramienta del agente

La extensión le da al agente la herramienta `pizarra` con las acciones:

- `listar`: tus pizarras (nombre, título y cantidad de elementos).
- `leer`: el JSON de una pizarra.
- `escribir`: crea una pizarra con `titulo` y `elementos` y la abre. Para cambiar una que existe tiene que leerla
  primero y escribirla con `reemplazar: true`; así no pisa lo que dibujaste. Escribe por el servidor, así que cada
  cambio deja copia en el historial y respeta los conflictos. En una pizarra nueva marca `ordenar: true` (al abrirla se
  le dan los espacios a todo); al reemplazar, `ordenar` lleva solo los ids nuevos, así lo que ya acomodaste no se mueve.
- `abrir`: solo la muestra (sin nombre, la pantalla de inicio).

Sus pautas le dicen que la use para diagramas, flujos, embudos y arquitecturas antes que el diagrama de `gentle_ui`, y
que para embudos ponga `valor` en cada etapa en vez de escribir los porcentajes a mano. Ejemplos de lo que le puedes
pedir:

- «Dibuja en la pizarra el embudo de mi tienda: anuncios, página del producto, carrito y compra, con estas visitas».
- «Lee la pizarra embudo-tienda-ejemplo y agrégale una etapa de recompra».

### Ejemplo con datos ficticios

`ejemplos/embudo-tienda-ejemplo.json` es el embudo de una tienda inventada: valor en cada etapa (las flechas del
embudo muestran «8 %», «50 %» y «pagan · 35 %»), flechas de codo, dos marcos, un enlace y una nota. Para verlo:

```bash
mkdir -p ~/.pizarra/diagramas
cp ejemplos/embudo-tienda-ejemplo.json ~/.pizarra/diagramas/
```

y luego `/pizarra embudo-tienda-ejemplo`.

## Funciones

Barra arriba (título, estado del guardado, buscar, Ordenar, historial, perfil, Exportar, atajos), herramientas a la
izquierda en el orden de las teclas y panel de propiedades a la derecha, que aparece con algo seleccionado o con una
herramienta de dibujo activa.

### Herramientas (riel de la izquierda)

| Tecla | Herramienta |
|---|---|
| Z | texto suelto (también doble clic en un espacio vacío) |
| X | caja: clic = 160×80, arrastrar = a medida |
| C | flecha: arrastrar de un elemento a otro la deja pegada a los dos; si un extremo cae en vacío, queda suelto |
| V | borrador: borra lo que toca al pasar por encima |
| B | lápiz a mano alzada (al soltar se simplifica: misma forma, muchos menos puntos) |
| N | nota tipo post-it |
| F | marco de fondo para una etapa (clic = 480×320, arrastrar = a medida) |
| — | imagen (botón del riel; también ⌘V o arrastrar un archivo al lienzo) |
| M · Esc | seleccionar y mover |

Debajo: deshacer, rehacer y la **escala de la interfaz** (− y +, de 70 % a 140 %): agranda o achica todo lo de
alrededor, no el diagrama. Se recuerda para todas las pizarras.

### Seleccionar, mover y editar

- Clic selecciona; ⇧+clic suma o quita; arrastrar en vacío hace un marco de selección (lo bloqueado no entra).
  ⌘A selecciona todo.
- Arrastrar mueve; ⌥+arrastrar duplica y mueve la copia. Un marco arrastra lo que tiene adentro. **Imán:** al mover,
  los bordes y centros se alinean con los de otros elementos (guías rosadas); ⌘ mientras arrastras lo apaga.
- Al soltar, lo que quedó encimado se separa (ver Ordenar); soltar con ⌘ lo deja pegado.
- Doble clic o ↵ escribe en el elemento (caja, nota, texto, título del marco o etiqueta de la flecha); Esc o ⌘↵
  termina (en una flecha, ↵ también). Un texto que queda vacío se borra. Crear y escribir es un solo paso de deshacer.
- Manija de la esquina inferior derecha (cajas, notas, imágenes y marcos): cambia el tamaño; la imagen mantiene la
  proporción salvo con ⇧. Las cajas y notas crecen solas si el texto no entra y vuelven a su tamaño si se achica.
- **Conectar:** con el mouse encima (o seleccionada) una caja, nota, texto o imagen muestra 4 puntitos; arrastrar uno
  hasta otro elemento crea una flecha pegada a ambos, y soltarlo en vacío crea una caja nueva conectada (con el estilo
  de la de origen) lista para escribir.
- **Papelera:** al pasar el mouse (o con uno seleccionado) sale una papelera roja en la esquina del elemento (en las
  flechas, al costado del trazo) que lo borra con un clic. ⌫ o Supr borran lo seleccionado.
- **Flechas:** seleccionada una flecha, sus **puntas** se arrastran: sobre un elemento quedan pegadas al lado donde las
  sueltes (en el centro, el lado se elige solo); en vacío quedan sueltas. El **rombo del medio** le da forma: curva una
  recta, mueve el tramo de un codo o abre una curva. Doble clic en el rombo, o **Enderezar flecha** en el panel, vuelve
  al recorrido automático. Las flechas de codo esquivan solas cajas, notas, textos e imágenes; si el recorrido a mano
  pasa a atravesar algo (por mover cajas), se usa el automático hasta que deje de chocar.
- **Capas:** ⌘] al frente, ⌘[ atrás (los marcos siempre van al fondo). **Bloquear:** ⇧⌘L (no se mueve, ni se borra, ni
  entra en el marco de selección; un candado lo indica).
- **Alinear y repartir** (panel, con 2 o más seleccionados; repartir con 3 o más): izquierda, centro, derecha, arriba,
  medio, abajo; repartir ↔ y ↕ deja el mismo hueco entre cada uno.
- **Ordenar** (botón de la barra o ⇧⌘O): separa lo que está pegado (40 px entre cajas, notas e imágenes; 64 px si las une
  una flecha; 20 px con un texto suelto), deja el contenido de los marcos a 24 px del borde y debajo del título
  (agrandando el marco si hace falta) y pasa a codo las flechas rectas o curvas que atraviesan cajas, si así ya no
  atraviesan nada. Se deshace con ⌘Z.
- **Acomodar como árbol** (panel, con 2 o más cajas, notas, textos o imágenes seleccionados; ⇧⌘A = de izquierda a
  derecha): «Acomodar →» y «Acomodar ↓» siguen las flechas entre lo seleccionado. Las raíces son lo que no tiene
  flechas entrantes dentro de la selección; cada nivel es el camino más largo desde una raíz y, dentro de cada nivel,
  el orden busca la menor cantidad de cruces. 96 px entre niveles y 40 px entre hermanos, los hijos centrados respecto
  de sus padres y el conjunto en la misma esquina superior izquierda. Lo seleccionado sin flechas va aparte. No cambia
  el estilo de las flechas; lo bloqueado, los marcos y los trazos no se mueven. Un ⌘Z lo deshace.
- **Enlace:** un elemento con enlace (campo «Enlace» del panel) lleva un ícono en la esquina inferior derecha (no sale
  en la exportación). ⌘+clic lo abre en otra pestaña; un clic normal lo selecciona y ⌘+arrastrar lo sigue moviendo sin
  imán.

### Panel de propiedades

Color (9 + libre), color del papel en notas, forma de las cajas (caja, círculo, rombo), relleno de cajas (suave según
el borde, sin relleno, 8 oscuros o libre), grosor, línea continua o punteada, recorrido de las flechas (recta, codo,
curva), tamaño de texto S–XL y negrita (⌘B), más duplicar, borrar, frente, atrás y bloquear. Lo que elijas queda como
estilo de lo próximo que dibujes. Cambiar el tamaño, la negrita o la forma acomoda los espacios; el color, el grosor o
el recorrido no mueven nada.

**Valor, tasa y enlace** (lo que no es estilo: no va al perfil):

- **Valor** (cajas y notas): un número ≥ 0 (visitas, leads, ventas…). Puedes escribir `10000`, `10.000`, `1,5`,
  `1,5 M` o `2k`; vacío = sin valor. Se muestra debajo del texto, más tenue (`10.000`, `3.200`, `1,5 M` desde un
  millón), y cuenta para el tamaño de la caja.
- **Tasa** (flechas): si los dos extremos tienen valor y el de origen es > 0, la etiqueta muestra `hasta ÷ desde` como
  porcentaje («32 %»; con un decimal por debajo de 10 %: «3,2 %»), o «texto · 32 %» si la flecha tiene texto. Se
  recalcula sola al cambiar un valor y sale en la exportación. La casilla «Mostrar tasa» la oculta.
- **Enlace** (cajas, notas, textos e imágenes): solo `http://` o `https://` (si falta, se completa `https://`; lo
  demás no se acepta).

**Perfiles de estilo** (botón con el punto de color, junto a Exportar): un perfil guarda la configuración del panel.
Lo que cambias en el panel se guarda solo en el perfil activo; elegir otro perfil carga su configuración y, si hay
elementos seleccionados, se la aplica. Se crean, renombran y borran ahí mismo y valen para todas las pizarras.

### Copiar, pegar, imágenes y exportar

- ⌘C / ⌘X / ⌘V copian, cortan y pegan elementos, también entre pizarras. Lo pegado se limpia, cae bajo el puntero y,
  si pegas varias veces seguidas, cada copia se corre 20 px. Pegar texto de otra app crea un texto; pegar una imagen
  la agrega. ⌘D duplica.
- Imágenes: se achican a 1800 px (o si pesan más de 2 MB) y se guardan una sola vez por contenido.
- **Exportar:** Copiar imagen (⇧⌘C, para pegar en un chat o una presentación), PNG (2x), PDF (una página) y SVG. Con
  algo seleccionado sale solo eso (más el contenido de sus marcos); si no, todo. La casilla «Exportar con fondo claro»
  (prendida por defecto) cambia el fondo oscuro por blanco y ajusta los colores que no se leerían.

### Vista, guardado e historial

- **Buscar** (⌘F o la lupa de la barra): busca en el texto de cajas, notas, textos, etiquetas de flechas y títulos de
  marcos, sin distinguir mayúsculas ni tildes, en orden de lectura. Muestra «2 de 5»; ↵ = siguiente, ⇧↵ = anterior:
  selecciona el elemento y lo centra (el zoom solo cambia si no entra). Esc la cierra.
- Dos dedos o Espacio+arrastrar mueven el lienzo; pellizcar o ⌘+rueda hace zoom (10 %–500 %); `1` o «Ver todo»
  encuadra el diagrama. La vista se recuerda en el navegador, por diagrama, sin tocar el archivo; los diagramas nuevos
  abren con el último zoom usado.
- Guarda sola medio segundo después de cada cambio (⌘S guarda ya), en cola: nunca dos guardados a la vez; si falla,
  reintenta a 1, 2, 5 y 10 s. Al cerrar o esconder la pestaña guarda lo pendiente.
- Si el archivo cambia afuera (el agente, otra pestaña), la página lo recarga en ~1,5 s, salvo a mitad de una edición,
  y el deshacer empieza de nuevo. **Conflictos:** si el archivo cambió mientras editabas, tu versión va al historial
  como copia «conflicto» y se carga la del archivo. Nadie pisa a nadie.
- **Historial** (botón del reloj): antes de sobrescribir, si la última copia tiene más de 5 minutos, se guarda la
  versión anterior (las últimas 30 por pizarra). Restaurar se deshace con ⌘Z.
- Deshacer: ⌘Z; rehacer: ⌘Y o ⇧⌘Z (hasta 150 pasos y ~20 MB).

## Atajos

| Atajo | Qué hace |
|---|---|
| Z X C V B N F M | herramientas (texto, caja, flecha, borrador, lápiz, nota, marco, seleccionar) |
| Esc | soltar la selección y volver a seleccionar; terminar de escribir; cerrar un menú |
| Doble clic · ↵ | escribir en el elemento (doble clic en vacío: texto nuevo) |
| ⌘Z · ⇧⌘Z · ⌘Y | deshacer · rehacer |
| ⌘C · ⌘X · ⌘V | copiar · cortar · pegar (también entre pizarras) |
| ⇧⌘C | copiar como imagen |
| ⌘D · ⌥+arrastrar | duplicar |
| ⌘A | seleccionar todo |
| ⌘B | negrita |
| ⌘] · ⌘[ | al frente · atrás |
| ⇧⌘L | bloquear o desbloquear |
| ⇧⌘O | ordenar espacios |
| ⇧⌘A | acomodar como árbol, de izquierda a derecha |
| ⌘F · ↵ · ⇧↵ | buscar · siguiente · anterior |
| ⌘+clic | abrir el enlace del elemento |
| ⌘S | guardar ya |
| ⌘ al arrastrar · al soltar | mover sin imán · dejarlo pegado (sin correr a los vecinos) |
| ⌫ · Supr | borrar lo seleccionado |
| ⇧+clic · marco | seleccionar varios |
| Espacio+arrastrar · dos dedos | mover el lienzo |
| ⌘+rueda · pellizcar | zoom |
| 1 | ver todo |
| ? | lista completa de atajos |

## Formato del archivo

Para escribirlo a mano o desde un agente:

```json
{
  "version": 1,
  "titulo": "Nombre visible",
  "elementos": [
    {"id": "web", "tipo": "caja", "x": 0, "y": 0, "w": 160, "h": 80, "texto": "Web", "color": "#6aa2ff", "valor": 10000, "url": "https://example.com"},
    {"id": "api", "tipo": "caja", "x": 300, "y": 0, "texto": "API", "forma": "rombo", "relleno": "#17311f", "negrita": true, "valor": 3200},
    {"id": "f1", "tipo": "flecha", "desde": "web", "hasta": "api", "texto": "pide datos", "ruta": "codo", "punteada": true},
    {"id": "f2", "tipo": "flecha", "desde": "api", "hasta": "web", "tasa": false, "ladoDesde": "abajo", "ladoHasta": "abajo", "ajuste": [0, 40]},
    {"id": "n1", "tipo": "nota", "x": 0, "y": 160, "texto": "Ojo con esto", "color": "#f5d565"},
    {"id": "t1", "tipo": "texto", "x": 0, "y": -60, "texto": "Título", "tam": 28, "negrita": true},
    {"id": "m1", "tipo": "marco", "x": -40, "y": -100, "w": 560, "h": 320, "texto": "Etapa 1", "color": "#8b80ff"},
    {"id": "i1", "tipo": "imagen", "src": "/img/0123456789abcdef0123.png", "x": 600, "y": 0, "w": 240, "h": 180},
    {"id": "s1", "tipo": "trazo", "puntos": [[0, 300], [40, 320], [80, 300]], "color": "#ff6b5e", "grosor": 3.5, "bloqueado": true}
  ]
}
```

- Coordenadas en píxeles del lienzo; `y` crece hacia abajo; `x`, `y` = esquina superior izquierda.
- `id`: opcional (se genera solo), pero conviene ponerlo para unir flechas; uno repetido recibe uno nuevo.
- Comunes: `color` (`#rgb` a `#rrggbbaa`), `texto`, `tam` (tamaño de letra), `negrita: true`, `bloqueado: true`
  (no se mueve ni se borra).
- `valor` (caja y nota): número finito ≥ 0; se dibuja debajo del texto («10.000», «1,5 M») y agranda la caja si hace
  falta.
- `url` (caja, nota, texto e imagen): enlace `http://` o `https://` (⌘+clic lo abre).
- `tasa: false` (flecha): no mostrar la tasa `hasta ÷ desde` que sale sola cuando los dos extremos tienen `valor` (en
  el ejemplo, `f1` dice «pide datos · 32 %» y `f2` no muestra la suya).
- `caja`: `w`/`h` (por defecto 160×80) son el tamaño elegido; si el texto no cabe, se dibuja más grande sin tocar
  `w`/`h`. `color` = borde; sin `relleno`, el fondo es un tono suave de ese color; `relleno` = color sólido o
  `"none"`. `forma`: `"rect"` (por defecto), `"elipse"` (círculo) o `"rombo"`. `tam` 16. `grosor` (2, 3.5 o 6 desde
  el panel) y `punteada: true`.
- `nota`: `w`/`h` (200×150), `color` = papel (por defecto `#f5d565`), `tam` 16.
- `texto`: `tam` (20), `color`; `\n` para varias líneas.
- `flecha`: `desde`/`hasta` = ids de caja, nota, texto o imagen; un extremo suelto lleva `p1`/`p2` = `[x, y]`.
  `ruta`: `"recta"` (por defecto), `"codo"` o `"curva"`. **Lados:** `ladoDesde`/`ladoHasta` = `"arriba"`, `"abajo"`,
  `"izq"` o `"der"` (lado fijo de la punta; si falta, se elige solo). `ajuste`: `[dx, dy]` que dio el rombo del medio
  (relativo al medio). `texto` = etiqueta del medio (`tam` 13), más `color`, `grosor` y `punteada`.
- `marco`: `x`, `y`, `w`, `h` (480×320), `texto` = título de la etapa, `color`. Va siempre detrás y arrastra lo que
  tiene entero adentro.
- `imagen`: `src` solo `/img/<20 hex>.<png|jpg|webp|gif>` (las que guardó el servidor), `w`/`h` (240×180).
- `trazo`: `puntos` = `[[x, y], …]`, más `color`, `grosor` y `punteada`.
- `ordenar` (en el documento; lo pone la herramienta del agente): `true` = al abrirla se le dan los espacios a todo;
  una lista de ids = solo a esos (lo nuevo al reemplazar una pizarra). La página lo aplica una vez y lo borra del
  archivo, también con la pestaña ya abierta.
- Al cargar, pegar o restaurar, todo se limpia: lo que no tiene la forma esperada vuelve al valor por defecto
  (colores, números, `forma`, `ruta`, lados, banderas; `valor` solo en cajas y notas, `tasa` solo `false` en flechas,
  `url` solo `http(s)://`) y una imagen con otro `src` se descarta. Una flecha a un id que no existe queda suelta junto
  al otro extremo y la página avisa una vez.

## Dónde quedan tus datos

Todo lo tuyo vive en `~/.pizarra` (o en `$PIZARRA_DATOS`), fuera del paquete, así que actualizarlo no lo toca y el
servidor nunca escribe junto a su código:

- `diagramas/`: tus pizarras (un `.json` por pizarra).
- `.historial/`: las últimas 30 copias de cada pizarra.
- `imagenes/`: las imágenes que pegues (una vez por contenido).
- `config.json`: escala de la interfaz, último zoom y perfiles de estilo.
- `.server.log`: la salida del servidor.

## Variables y servidor

| Variable | Por defecto | Para qué |
|---|---|---|
| `PIZARRA_DATOS` | `~/.pizarra` | Carpeta de datos |
| `PIZARRA_PUERTO` | `4777` | Puerto del servidor local (lo usan el comando, el servidor y la extensión) |
| `PIZARRA_NO_ABRIR` | (vacía) | Con `1`, el comando solo imprime la URL |

El servidor escucha en `http://127.0.0.1:4777` y se prende solo la primera vez. `/api/ping` dice qué versión de
`server.py` está corriendo; si el archivo cambió desde que arrancó (por ejemplo, al actualizar el paquete), `pizarra`
lo reinicia.

### API

| Ruta | Qué hace |
|---|---|
| `GET /` | pantalla de inicio (`lista.html`) |
| `GET /?f=/ruta/abs.json` | la pizarra con ese diagrama (`index.html`) |
| `GET /js/<nombre>.js` | módulos de la página (solo los de `js/` con nombre `[a-z0-9-]+.js`), sin caché |
| `GET /img/<hash>.<ext>` | imágenes pegadas (caché larga: el nombre es el hash del contenido) |
| `GET /api/doc?f=…` | `{ruta, mtime, doc}` (un documento vacío si el archivo todavía no existe) |
| `POST /api/doc?f=…` | guarda (`X-Pizarra: 1`, `X-Base-Mtime`: la versión leída; 409 si cambió) |
| `POST /api/doc?respaldo=1&f=…` | manda un documento al historial como `-conflicto`, sin tocar el archivo |
| `GET /api/mtime?f=…` | fecha de modificación (el sondeo de cambios) |
| `GET /api/list` | diagramas de `diagramas/`: título, fecha, elementos y versiones |
| `GET /api/historial?f=…` · `GET /api/version?f=…&v=…` | copias del historial · una copia |
| `GET /api/config` · `POST /api/config` | preferencias: `escala`, `zoomInicial` (0,1–5), `perfiles` (hasta 30), `perfilActivo` |
| `POST /api/borrar?f=…` | manda el diagrama a `~/.Trash` |
| `POST /api/imagen` | guarda una imagen y devuelve `{src}` |
| `GET /api/ping` | `{ok, app, version}`: `version` = fecha de `server.py` al arrancar |

## Seguridad

- El servidor escucha solo en `127.0.0.1` y responde solo si el `Host` es `127.0.0.1` o `localhost` con su puerto
  (evita DNS rebinding).
- Solo lee y escribe `.json` dentro de tu carpeta personal (o de `diagramas/` de tu carpeta de datos, aunque
  `PIZARRA_DATOS` esté fuera de ella) que todavía no existen o que ya son pizarras (un objeto con la lista
  `elementos`); cualquier otro `.json` se rechaza.
- Guardar exige la cabecera `X-Pizarra`, así que otra página web no puede escribir sin pasar el preflight de CORS, y el
  preflight solo se acepta desde la propia pizarra. No se aceptan orígenes `null` (marcos aislados) y las páginas y
  los módulos no llevan CORS.
- De `js/` sirve solo la lista cerrada de módulos que hay ahí; nunca una ruta armada con lo que pide la URL.
- Cuerpos de hasta 20 MB (imágenes 15 MB); las imágenes se validan por sus bytes (png, jpg, webp o gif) y se sirven
  con `nosniff`; las conexiones tienen tiempo límite y los errores inesperados responden 500 en JSON.
- Cada escritura va a un temporal que reemplaza al archivo de una vez, con un candado por archivo: dos guardados a la
  vez no se pisan ni dejan un archivo a medias.
- En la página, todo lo que entra (archivo, portapapeles, historial) se limpia antes de dibujarse y el SVG escapa cada
  atributo.

## Arquitectura

```
index.html ──<script type="module">── js/pizarra.js ─┬─ persistencia.js ── normalizar.js
lista.html ──<script type="module">── js/lista.js    ├─ espacios.js ─┐
                                                     ├─ puntero.js ──┤
                                                     ├─ dibujo.js ───┼─ rutas.js ⇄ geometria.js
                                                     ├─ buscar.js ───┤        └─ valores.js
                                                     └───────────────┴─ estado.js, comun.js
```

| Archivo | Qué hace | DOM |
|---|---|---|
| `extensions/pizarra.ts` | la extensión: comando `/pizarra` y herramienta `pizarra` del agente | — |
| `pizarra` | el comando (prende, reinicia por versión y abre) | — |
| `server.py` | el servidor local (Python, solo librería estándar) | — |
| `js/comun.js` | `$`, `esc`, `slug`, `cuando`, `recordar`, `aviso` y constantes compartidas; lo usa también `lista.js` | solo al llamar `$`/`aviso` |
| `js/estado.js` | el estado compartido `E` (documento, vista, selección, herramienta, estilo, pilas de deshacer, `versionDoc`), `cambio()`, índice `porId` e historial con tope | no |
| `js/geometria.js` | medir textos (con caché y medidor inyectable), tamaños, bordes, límites, contenidos de marcos, simplificar trazos | no |
| `js/rutas.js` | recorrido de las flechas (recta, curva, codo que esquiva), extremos, lados y choques; caché por versión | no |
| `js/puntero.js` | qué hay bajo el puntero (grilla de 256 px por versión), asas de flecha, conectores, papelera, manija | no |
| `js/espacios.js` | ordenar espacios, imán, alinear, repartir y acomodar como árbol | no |
| `js/valores.js` | valor de cajas y notas y tasa de las flechas | no |
| `js/buscar.js` | coincidencias de la búsqueda (sin mayúsculas ni tildes, en orden de lectura) | no |
| `js/dibujo.js` | el SVG de cada elemento (todo escapado), colores y temas, íconos, exportación SVG y PDF | no |
| `js/normalizar.js` | limpia lo que viene de afuera y las flechas a ids que no existen | no |
| `js/persistencia.js` | cargar, guardar en cola con reintentos, sondeo de cambios, conflictos, vista, historial y preferencias | sí |
| `js/pizarra.js` | la página: dibujo por capas y por cuadro, puntero y teclado, edición, panel, perfiles, portapapeles, imágenes, menús, exportar y `window.pz` | sí |
| `js/lista.js` | la pantalla de inicio | sí |

- **Estado:** todo lo compartido vive en `E` (`estado.js`). `cambio()` sube la versión del documento; con eso se
  invalidan el índice por id, las rutas de codo guardadas y la grilla del puntero. El hover, el zoom y el
  desplazamiento no redibujan los elementos: el dibujo se junta en un cuadro (`requestAnimationFrame`).
- **Dibujo:** `#capaEls` (un `<g>` por elemento; si cambió poco, se reescriben solo esos) y `#capaUI` (selección,
  puntitos, guías) tienen `pointer-events: none`: todo el puntero llega al fondo, que nunca se redibuja (si no, WebKit
  pierde el gesto de zoom). Qué hay bajo el puntero lo calcula `puntero.js`.
- **Teclado en WebKit:** el foco queda en un `<textarea id="sumidero">` invisible; si no, el navegador de Gentle Shell
  no dispara ⌘C, ⌘X ni ⌘V. El doble clic se detecta a mano (el `dblclick` nativo no llega en ese navegador).
- Los módulos sin DOM se importan en node tal cual; las pruebas les ponen un medidor de texto simulado.
- **`window.pz`**: getters del estado y funciones de la página para depurar desde la consola del navegador. No es una
  API estable: puede cambiar con la pizarra.

## Cómo correr las pruebas

Con `node` (22.18 o más: importa la extensión `.ts` sin compilar) y `python3`, sin dependencias. Todo lo temporal va a `$TMPDIR`: los datos de las pruebas van a
carpetas temporales (con `PIZARRA_DATOS` o un `HOME` falso), nunca a tu `~/.pizarra`, y los servidores de prueba se
apagan al terminar.

```bash
tests/correr.sh                  # todo: sintaxis, node --test, servidor (puertos 4791 y 4793) y lanzador (4792 y 4794)
tests/correr.sh rapido           # sin el servidor ni el lanzador
node --test tests/geometria.test.mjs      # una prueba de los módulos puros (no hace falta ningún DOM)
node --experimental-vm-modules --test tests/pizarra.test.mjs   # la pizarra entera con el DOM falso
node --experimental-vm-modules tests/rendimiento.mjs           # números de rendimiento (diagrama de 606 elementos)
python3 -I tests/servidor.py -k paquete   # pruebas del servidor que tengan «paquete» en el nombre
```

- `tests/*.test.mjs` con `node --test`: los módulos puros se importan directo; `pizarra`, `persistencia`, `lista` y
  `fase3` cargan los módulos de verdad con el DOM y el servidor falsos de `tests/dom-falso.mjs`. `extension` prueba la
  herramienta del agente (incluidos `PIZARRA_DATOS`, `PIZARRA_PUERTO` y el lanzador del paquete) y `ejemplo`, el
  diagrama de `ejemplos/`. El diagrama grande de las pruebas de rendimiento se genera en `tests/ayuda.mjs`.
- `tests/servidor.py`: el servidor de verdad en una copia temporal, con los datos en `PIZARRA_DATOS`; comprueba
  también el valor por defecto `~/.pizarra`, el puerto por variable y que no escriba nada junto a `server.py`.
- `tests/lanzador.sh`: el comando en una copia temporal: reinicio por versión, puerto y datos por variable, y nada
  escrito junto al código. `tests/revisar.sh`: sintaxis de todo.
- Puertos: cambia los de las pruebas con `PIZARRA_PUERTO_PRUEBA`, `PIZARRA_PUERTO_PRUEBA_2`, `PIZARRA_PUERTO_LANZADOR`
  y `PIZARRA_PUERTO_LANZADOR_2` si están ocupados.

## Licencia

MIT.
