#!/usr/bin/env python3
"""Pizarra: servidor local para la pizarra de diagramas.

Solo librería estándar. Escucha en 127.0.0.1 y sirve:
  /                      lista de diagramas de ~/.pizarra/diagramas (o $PIZARRA_DATOS/diagramas)
  /?f=/ruta/abs.json     la pizarra con ese diagrama
  GET  /api/doc?f=...    el JSON del diagrama (vacío si todavía no existe)
  POST /api/doc?f=...    guarda el JSON (exige la cabecera X-Pizarra: 1)
  GET  /api/mtime?f=...  fecha de modificación (para recargar si otro lo editó)
  GET  /api/list         diagramas de la carpeta por defecto
  GET  /api/ping

Seguridad:
- Solo responde si el Host es 127.0.0.1 o localhost (evita DNS rebinding).
- Solo lee y escribe .json dentro de la carpeta del usuario que todavía no existen o que ya son
  diagramas de la pizarra (un objeto con la lista "elementos"). Cualquier otro .json se rechaza.
- Guardar exige la cabecera X-Pizarra, así que otra web no puede guardar sin pasar el preflight de CORS,
  y el preflight solo se acepta desde la propia pizarra o desde un marco aislado (origen "null", que es
  como la muestra el chat de Gentle Shell).
"""
import hashlib
import json
import os
import re
import shutil
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

AQUI = Path(__file__).resolve().parent   # código (index.html, lista.html)
# Datos del usuario, separados del código para que actualizar el paquete no los toque.
DATOS = Path(os.environ.get("PIZARRA_DATOS") or "~/.pizarra").expanduser().resolve()
CARPETA = DATOS / "diagramas"
HOME = Path.home().resolve()
PUERTO = int(os.environ.get("PIZARRA_PUERTO", "4777"))
CONFIG = DATOS / "config.json"
HISTORIAL = DATOS / ".historial"
IMAGENES = DATOS / "imagenes"   # imágenes pegadas en las pizarras, una vez por contenido (nombre = hash)
TIPOS_IMAGEN = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif"}
IMAGEN_OK = re.compile(r"^[0-9a-f]{20}\.(png|jpg|webp|gif)$")
MAX_IMAGEN = 15 * 1024 * 1024
CADA_RESPALDO = 300   # segundos de edición entre una copia automática y la siguiente
MAX_RESPALDOS = 30    # copias que se guardan por diagrama
VERSION_OK = re.compile(r"^\d{8}-\d{6}(-conflicto)?\.json$")
HOSTS = {f"127.0.0.1:{PUERTO}", f"localhost:{PUERTO}"}
ORIGENES = {"null", f"http://127.0.0.1:{PUERTO}", f"http://localhost:{PUERTO}"}


def doc_vacio(titulo):
    return {"version": 1, "titulo": titulo, "elementos": []}


# Perfiles de estilo: solo estos campos, con estos tipos. Un perfil = la configuración del panel derecho.
CAMPOS_PERFIL = {
    "color": str, "papel": str, "relleno": (str, type(None)), "grosor": (int, float),
    "punteada": bool, "nivel": str, "negrita": bool, "forma": str, "ruta": str,
}


def limpiar_perfiles(perfiles):
    limpio = {}
    for nombre, valores in list(perfiles.items())[:30]:
        if not isinstance(nombre, str) or not nombre.strip() or not isinstance(valores, dict):
            continue
        p = {}
        for campo, tipo in CAMPOS_PERFIL.items():
            v = valores.get(campo)
            es_bool = isinstance(v, bool)
            if isinstance(v, tipo) and (tipo is bool or not es_bool) and not (isinstance(v, str) and len(v) > 20):
                p[campo] = v
        limpio[nombre.strip()[:40]] = p
    return limpio


def carpeta_historial(p):
    """Copias de un diagrama, en una carpeta central (no ensucia la carpeta donde vive el diagrama)."""
    return HISTORIAL / f"{p.stem}-{hashlib.sha1(str(p).encode()).hexdigest()[:8]}"


def respaldar(p, contenido=None, sufijo=""):
    d = carpeta_historial(p)
    d.mkdir(parents=True, exist_ok=True)
    nombre = time.strftime("%Y%m%d-%H%M%S") + sufijo + ".json"
    (d / nombre).write_bytes(contenido if contenido is not None else p.read_bytes())
    for viejo in sorted(d.glob("*.json"), key=lambda c: c.stat().st_mtime)[:-MAX_RESPALDOS]:
        viejo.unlink()


def respaldo_si_toca(p):
    """Antes de sobrescribir, guarda la versión anterior si la última copia tiene más de CADA_RESPALDO segundos."""
    if not p.exists():
        return
    d = carpeta_historial(p)
    copias = sorted(d.glob("*.json"), key=lambda c: c.stat().st_mtime) if d.exists() else []
    if not copias or time.time() - copias[-1].stat().st_mtime > CADA_RESPALDO:
        respaldar(p)


def es_diagrama(obj):
    return isinstance(obj, dict) and isinstance(obj.get("elementos"), list)


def ruta_valida(valor):
    """Ruta .json dentro de HOME que no existe todavía o que ya es un diagrama."""
    if not valor:
        return None
    p = Path(os.path.expanduser(valor))
    if not p.is_absolute():
        p = CARPETA / p
    p = p.resolve()
    if p.suffix != ".json" or HOME not in p.parents:
        return None
    if p.exists():
        try:
            if not es_diagrama(json.loads(p.read_text("utf-8"))):
                return None
        except Exception:
            return None
    return p


class Manejador(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def cabeceras_cors(self):
        origen = self.headers.get("Origin")
        if origen in ORIGENES:
            self.send_header("Access-Control-Allow-Origin", origen)
            self.send_header("Vary", "Origin")

    def responder(self, codigo, cuerpo, tipo="application/json; charset=utf-8"):
        datos = cuerpo if isinstance(cuerpo, bytes) else cuerpo.encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(datos)))
        self.send_header("Cache-Control", "no-store")
        self.cabeceras_cors()
        self.end_headers()
        self.wfile.write(datos)

    def json(self, codigo, obj):
        self.responder(codigo, json.dumps(obj, ensure_ascii=False))

    def host_ok(self):
        if self.headers.get("Host") in HOSTS:
            return True
        self.json(403, {"error": "host no permitido"})
        return False

    def do_OPTIONS(self):
        if not self.host_ok():
            return
        if self.headers.get("Origin") not in ORIGENES:
            self.send_response(403)
            self.end_headers()
            return
        self.send_response(204)
        self.cabeceras_cors()
        self.send_header("Access-Control-Allow-Methods", "GET, POST")
        self.send_header("Access-Control-Allow-Headers", "X-Pizarra, X-Base-Mtime")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def do_GET(self):
        if not self.host_ok():
            return
        url = urlparse(self.path)
        q = parse_qs(url.query)
        f = q.get("f", [None])[0]
        if url.path in ("/", "/index.html"):
            nombre = "index.html" if f else "lista.html"
            return self.responder(200, (AQUI / nombre).read_bytes(), "text/html; charset=utf-8")
        if url.path == "/api/ping":
            return self.json(200, {"ok": True, "app": "pizarra"})
        if url.path.startswith("/img/"):
            nombre = url.path[5:]
            if not IMAGEN_OK.match(nombre) or not (IMAGENES / nombre).exists():
                return self.json(404, {"error": "imagen no encontrada"})
            tipo = {v: k for k, v in TIPOS_IMAGEN.items()}["." + nombre.rsplit(".", 1)[1]]
            datos = (IMAGENES / nombre).read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", tipo)
            self.send_header("Content-Length", str(len(datos)))
            self.send_header("Cache-Control", "public, max-age=31536000, immutable")
            self.cabeceras_cors()
            self.end_headers()
            self.wfile.write(datos)
            return
        if url.path == "/api/config":
            try:
                return self.json(200, json.loads(CONFIG.read_text("utf-8")))
            except Exception:
                return self.json(200, {})
        if url.path == "/api/list":
            CARPETA.mkdir(parents=True, exist_ok=True)
            items = []
            for p in sorted(CARPETA.glob("*.json"), key=lambda x: x.stat().st_mtime, reverse=True):
                try:
                    titulo = json.loads(p.read_text("utf-8")).get("titulo") or p.stem
                except Exception:
                    titulo = p.stem
                try:
                    n = len(json.loads(p.read_text("utf-8")).get("elementos", []))
                except Exception:
                    n = 0
                d = carpeta_historial(p)
                items.append({"ruta": str(p), "titulo": titulo, "mtime": p.stat().st_mtime, "elementos": n,
                              "versiones": len(list(d.glob("*.json"))) if d.exists() else 0})
            return self.json(200, {"carpeta": str(CARPETA), "diagramas": items})
        if url.path in ("/api/historial", "/api/version"):
            p = ruta_valida(f)
            if not p:
                return self.json(400, {"error": "ruta inválida"})
            d = carpeta_historial(p)
            if url.path == "/api/historial":
                items = []
                for c in sorted(d.glob("*.json"), key=lambda c: c.stat().st_mtime, reverse=True) if d.exists() else []:
                    try:
                        n = len(json.loads(c.read_text("utf-8")).get("elementos", []))
                    except Exception:
                        continue
                    items.append({"v": c.name, "mtime": c.stat().st_mtime, "elementos": n, "conflicto": "-conflicto" in c.name})
                return self.json(200, {"versiones": items})
            v = q.get("v", [""])[0]
            if not VERSION_OK.match(v) or not (d / v).exists():
                return self.json(404, {"error": "versión no encontrada"})
            return self.json(200, {"doc": json.loads((d / v).read_text("utf-8"))})
        if url.path in ("/api/doc", "/api/mtime"):
            p = ruta_valida(f)
            if not p:
                return self.json(400, {"error": "ruta inválida: tiene que ser un .json de la pizarra dentro de tu carpeta personal"})
            if url.path == "/api/mtime":
                return self.json(200, {"mtime": p.stat().st_mtime if p.exists() else 0})
            if not p.exists():
                return self.json(200, {"ruta": str(p), "mtime": 0, "doc": doc_vacio(p.stem)})
            return self.json(200, {"ruta": str(p), "mtime": p.stat().st_mtime, "doc": json.loads(p.read_text("utf-8"))})
        self.json(404, {"error": "no existe"})

    def do_POST(self):
        if not self.host_ok():
            return
        url = urlparse(self.path)
        if url.path not in ("/api/doc", "/api/config", "/api/borrar", "/api/imagen"):
            return self.json(404, {"error": "no existe"})
        if self.headers.get("X-Pizarra") != "1":
            return self.json(403, {"error": "falta la cabecera X-Pizarra"})
        if url.path == "/api/imagen":
            tipo = (self.headers.get("Content-Type") or "").split(";")[0].strip()
            largo = int(self.headers.get("Content-Length", "0"))
            if tipo not in TIPOS_IMAGEN or not 0 < largo <= MAX_IMAGEN:
                return self.json(400, {"error": "imagen no admitida (png, jpg, webp o gif de hasta 15 MB)"})
            datos = self.rfile.read(largo)
            nombre = hashlib.sha1(datos).hexdigest()[:20] + TIPOS_IMAGEN[tipo]
            IMAGENES.mkdir(parents=True, exist_ok=True)
            if not (IMAGENES / nombre).exists():
                (IMAGENES / nombre).write_bytes(datos)
            return self.json(200, {"src": "/img/" + nombre})
        if url.path == "/api/config":
            # preferencias de la interfaz compartidas por todas las pizarras (solo números conocidos)
            try:
                nuevo = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))).decode("utf-8"))
                actual = json.loads(CONFIG.read_text("utf-8")) if CONFIG.exists() else {}
            except Exception:
                return self.json(400, {"error": "JSON inválido"})
            for k in ("escala", "zoomInicial"):
                if isinstance(nuevo.get(k), (int, float)):
                    actual[k] = max(0.1, min(5.0, float(nuevo[k])))
            if isinstance(nuevo.get("perfiles"), dict):
                actual["perfiles"] = limpiar_perfiles(nuevo["perfiles"])
            if isinstance(nuevo.get("perfilActivo"), str):
                actual["perfilActivo"] = nuevo["perfilActivo"][:40]
            CONFIG.write_text(json.dumps(actual, indent=2), "utf-8")
            return self.json(200, actual)
        p = ruta_valida(parse_qs(url.query).get("f", [None])[0])
        if not p:
            return self.json(400, {"error": "ruta inválida"})
        if url.path == "/api/borrar":
            # a la Papelera (se puede recuperar), nunca un borrado definitivo; el historial se conserva
            if not p.exists():
                return self.json(404, {"error": "no existe"})
            papelera = HOME / ".Trash"   # macOS; en otros sistemas queda en ~/.Trash
            papelera.mkdir(exist_ok=True)
            destino = papelera / p.name
            if destino.exists():
                destino = papelera / f"{p.stem} {time.strftime('%H.%M.%S')}{p.suffix}"
            shutil.move(str(p), str(destino))
            return self.json(200, {"ok": True, "papelera": str(destino)})
        largo = int(self.headers.get("Content-Length", "0"))
        try:
            doc = json.loads(self.rfile.read(largo).decode("utf-8"))
        except Exception:
            return self.json(400, {"error": "JSON inválido"})
        if not es_diagrama(doc):
            return self.json(400, {"error": "no es un diagrama de la pizarra"})
        cuerpo = json.dumps(doc, ensure_ascii=False, indent=2)
        if parse_qs(url.query).get("respaldo", [""])[0] == "1":
            # la versión de una pestaña que perdió un conflicto: va al historial, no pisa el archivo
            respaldar(p, cuerpo.encode("utf-8"), "-conflicto")
            return self.json(200, {"ok": True})
        # Conflicto: la pestaña dice sobre qué versión trabajó (fecha de modificación que leyó).
        # Si el archivo cambió entretanto (otra pestaña, el agente), no se pisa.
        try:
            base = float(self.headers.get("X-Base-Mtime", "-1"))
        except ValueError:
            base = -1.0
        if p.exists() and abs(p.stat().st_mtime - base) > 1e-3:
            return self.json(409, {"error": "conflicto", "mtime": p.stat().st_mtime})
        respaldo_si_toca(p)
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".json.tmp")
        tmp.write_text(cuerpo, "utf-8")
        tmp.replace(p)
        self.json(200, {"ok": True, "mtime": p.stat().st_mtime, "guardado": time.strftime("%H:%M:%S")})


def main():
    CARPETA.mkdir(parents=True, exist_ok=True)
    srv = ThreadingHTTPServer(("127.0.0.1", PUERTO), Manejador)
    print(f"pizarra en http://127.0.0.1:{PUERTO}", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    sys.exit(main())
