#!/bin/bash
# Prueba del lanzador `pizarra` del paquete, en carpetas temporales (nunca en tu ~/.pizarra):
# - si server.py cambió desde que arrancó el servidor, lo reinicia; si no, lo deja;
# - el puerto sale de PIZARRA_PUERTO y los datos (diagramas/, .server.log) de PIZARRA_DATOS;
# - sin PIZARRA_DATOS usa ~/.pizarra (con un HOME falso);
# - no escribe nada junto al código (la carpeta del paquete queda igual).
# Puertos 4792 y 4794 (PIZARRA_PUERTO_LANZADOR, PIZARRA_PUERTO_LANZADOR_2). Al final apaga los servidores y borra
# las carpetas temporales.
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
tmp="$(cd "$tmp" && pwd -P)"
casa="$tmp/casa" DIR="$tmp/paquete" DATOS="$tmp/datos"
mkdir -p "$casa" "$DIR"
export HOME="$casa" PIZARRA_NO_ABRIR=1
unset PIZARRA_DATOS PIZARRA_PUERTO
P1="${PIZARRA_PUERTO_LANZADOR:-4792}" P2="${PIZARRA_PUERTO_LANZADOR_2:-4794}"
cp "$RAIZ/server.py" "$RAIZ/index.html" "$RAIZ/lista.html" "$RAIZ/pizarra" "$DIR/"
cp -R "$RAIZ/js" "$DIR/js"
fin() {
  PIZARRA_PUERTO="$P1" bash "$DIR/pizarra" parar >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap fin EXIT
mal=0
lanzar() { PIZARRA_PUERTO="$P1" PIZARRA_DATOS="$DATOS" bash "$DIR/pizarra" "$@"; }
ver() { curl -sf "http://127.0.0.1:$1/api/ping" | python3 -I -c 'import sys,json;print(json.load(sys.stdin).get("version",""))'; }
pid() { lsof -tiTCP:"$1" -sTCP:LISTEN; }
disco() { python3 -I -c 'import os,sys;print(int(os.stat(sys.argv[1]).st_mtime))' "$DIR/server.py"; }
revisar() { if [ "$1" = "$2" ]; then echo "ok   $3"; else echo "MAL  $3 ($1 != $2)"; mal=1; fi; }
listado() { (cd "$DIR" && find . | sort); }
codigo0="$(listado)"

url="$(lanzar embudo-tienda)"
revisar "$(ver "$P1")" "$(disco)" "arranca y /api/ping trae la versión de server.py"
revisar "$url" "http://127.0.0.1:$P1/?f=$(python3 -I -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1]))' "$DATOS/diagramas/embudo-tienda.json")" \
  "PIZARRA_PUERTO y PIZARRA_DATOS: la URL usa ese puerto y el diagrama queda en DATOS/diagramas"
revisar "$([ -d "$DATOS/diagramas" ] && [ -f "$DATOS/.server.log" ] && echo si)" si "diagramas/ y .server.log en PIZARRA_DATOS"
p1="$(pid "$P1")"
lanzar >/dev/null
revisar "$(pid "$P1")" "$p1" "si la versión coincide no lo reinicia"
python3 -I -c 'import os,sys,time;t=time.time()+60;os.utime(sys.argv[1],(t,t))' "$DIR/server.py"
lanzar >/dev/null
revisar "$(ver "$P1")" "$(disco)" "server.py cambió: reinicia y queda la versión nueva"
if [ "$(pid "$P1")" != "$p1" ]; then echo "ok   es otro proceso"; else echo "MAL  sigue el mismo proceso"; mal=1; fi
lanzar parar >/dev/null

# sin PIZARRA_DATOS: ~/.pizarra del HOME (falso)
url="$(PIZARRA_PUERTO="$P2" bash "$DIR/pizarra" otra)"
revisar "$url" "http://127.0.0.1:$P2/?f=$(python3 -I -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1]))' "$casa/.pizarra/diagramas/otra.json")" \
  "sin PIZARRA_DATOS: ~/.pizarra/diagramas"
carpeta="$(curl -sf "http://127.0.0.1:$P2/api/list" | python3 -I -c 'import sys,json;print(json.load(sys.stdin)["carpeta"])')"
revisar "$carpeta" "$casa/.pizarra/diagramas" "el servidor usa la misma carpeta"
PIZARRA_PUERTO="$P2" bash "$DIR/pizarra" parar >/dev/null

revisar "$(listado)" "$codigo0" "nada escrito junto al código del paquete"
exit $mal
