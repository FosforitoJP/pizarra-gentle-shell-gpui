# Cambios

## [2.0.1] - 2026-12-25

- El repositorio pasa a llamarse `pizarra-gentle-shell-gpui` (antes `extensiones-gentle-shell`). La dirección vieja
  redirige sola, así que las instalaciones existentes siguen funcionando; para instalar de cero usa
  `pi install git:github.com/FosforitoJP/pizarra-gentle-shell-gpui`.

## [2.0.0] - 2026-12-25

Esta versión corrige tres fallas de seguridad de la 1.0.0. Actualiza cuanto antes: al abrir la pizarra, el comando
reinicia solo el servidor viejo.

### Seguridad

- Otras páginas web ya no pueden acceder a tus pizarras, y las páginas de la pizarra ya no se comparten con otros
  sitios.
- Lo que entra a la pizarra (archivo, portapapeles, historial) se limpia antes de dibujarse, así que abrir o pegar
  un diagrama de otra persona es seguro.
- El servidor limita el tamaño de lo que recibe, revisa que las imágenes sean imágenes de verdad, corta las conexiones
  que no mandan nada y responde los errores inesperados sin caerse.

### Datos

- Guardar ya no puede dejar un archivo a medias ni pisar otro guardado que llegó al mismo tiempo.
- El guardado va en cola y reintenta si falla; al cerrar o esconder la pestaña se guarda lo pendiente.
- En un conflicto, tu versión va al historial antes de cargar la del archivo; las copias del historial ya no se pisan
  aunque se hagan en el mismo segundo.
- Un cambio de afuera (el agente, otra pestaña) no recarga encima de lo que estás escribiendo.
- Cuando el agente reemplaza una pizarra, solo se acomoda lo nuevo: lo que ya ordenaste no se mueve.
- Las flechas que apuntan a elementos que no existen quedan sueltas, con aviso, en vez de perderse.
- Crear y escribir un texto es un solo paso de deshacer; crear una pizarra desde la lista guarda el título que
  escribiste y la deja en la lista enseguida.

### Rendimiento

- Zoom, desplazamiento y pasar el mouse ya no redibujan el diagrama; arrastrar redibuja solo lo que se movió.
- Ordenar espacios en un diagrama de 600 elementos pasa de un cuarto de segundo a unos milisegundos.
- El deshacer tiene un tope de memoria además de los 150 pasos.

### Nuevas funciones

- **Valor y tasa:** pon un número en cada etapa (cajas y notas) y las flechas muestran solas el porcentaje de paso
  («32 %»), que se recalcula al cambiar un valor.
- **Acomodar como árbol** (⇧⌘A o el panel), de izquierda a derecha o de arriba abajo, siguiendo las flechas.
- **Enlace** en cajas, notas, textos e imágenes, que se abre con ⌘+clic.
- **Buscar** (⌘F) en todos los textos, con «n de N» y saltos con ↵ / ⇧↵.
- La herramienta del agente conoce `valor`, `tasa` y `url`, y marca qué acomodar al crear o reemplazar una pizarra.
- El ejemplo `embudo-tienda-ejemplo` muestra valores con tasas, flechas de codo y marcos.

### Estructura

- La pizarra pasa de un archivo enorme a módulos en `js/`, servidos por el mismo servidor (sigue sin dependencias ni
  compilación).
- El comando reinicia solo el servidor cuando el paquete se actualiza (`/api/ping` dice qué versión corre).
- Pruebas automáticas (`tests/correr.sh`) para los módulos, la pizarra, el servidor, el comando y la extensión; quedan
  en el repositorio y no se instalan con el paquete.

## [1.0.0] - 2026-12-23

- Primera versión pública: pizarra de diagramas, comando `/pizarra` y herramienta `pizarra` para el agente.
