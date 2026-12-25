#!/usr/bin/env python3
"""Pizarra: servidor local para la pizarra de diagramas.

Solo librería estándar. Escucha en 127.0.0.1 y sirve:
  /                      lista de diagramas de ~/.pizarra/diagramas (o $PIZARRA_DATOS/diagramas)
  /?f=/ruta/abs.json     la pizarra con ese diagrama
  /js/<nombre>.js        los módulos de la página (solo los archivos de js/ con nombre [a-z0-9-]+.js)
  GET  /api/doc?f=...    el JSON del diagrama (vacío si todavía no existe)
  POST /api/doc?f=...    guarda el JSON (exige la cabecera X-Pizarra: 1)
  GET  /api/mtime?f=...  fecha de modificación (para recargar si otro lo editó)
  GET  /api/list         diagramas de la carpeta por defecto
  GET  /api/ping         {ok, app, version}: version = fecha de server.py al arrancar (el lanzador reinicia si cambió)

Seguridad:
- Solo responde si el Host es 127.0.0.1 o localhost (evita DNS rebinding).
- De js/ sirve solo la lista cerrada de archivos que hay ahí con nombre [a-z0-9-]+.js (nunca una ruta armada con lo
  que pide la URL), como text/javascript y sin caché (el navegador de Gentle Shell guardaba versiones viejas).
- Solo lee y escribe .json dentro de la carpeta del usuario (o de DATOS/diagramas) que todavía no existen o que ya
  son diagramas de la pizarra (un objeto con la lista "elementos"). Cualquier otro .json se rechaza.
- Guardar exige la cabecera X-Pizarra, así que otra web no puede guardar sin pasar el preflight de CORS,
  y el preflight solo se acepta desde la propia pizarra. El origen "null" (marcos aislados) ya no se acepta:
  cualquier web podía abrir un iframe aislado y leer o escribir pizarras. Las páginas HTML no llevan CORS.
- Cuerpos de hasta 20 MB (imágenes 15 MB, y solo png, jpg, webp o gif de verdad: se miran los bytes del inicio).

Datos: todo lo del usuario (diagramas/, imagenes/, .historial/, config.json) vive en DATOS = $PIZARRA_DATOS o
~/.pizarra, fuera del paquete: actualizarlo no lo toca y el servidor nunca escribe junto a server.py.
Puerto: $PIZARRA_PUERTO (4777).

Escrituras: un candado por archivo alrededor de «revisar la versión + escribir», y cada escritura va a un temporal
único en la misma carpeta que después reemplaza al archivo (os.replace), así dos guardados a la vez no se pisan.
"""
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

AQUI = Path(__file__).resolve().parent   # código (index.html, lista.html, js/)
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
JS = AQUI / "js"   # módulos ES de index.html y lista.html
JS_OK = re.compile(r"^[a-z0-9-]+\.js$")
MAX_IMAGEN = 15 * 1024 * 1024
MAX_CUERPO = 20 * 1024 * 1024
CADA_RESPALDO = 300   # segundos de edición entre una copia automática y la siguiente
MAX_RESPALDOS = 30    # copias que se guardan por diagrama
# copias del historial: AAAAMMDD-HHMMSS[-mmm][-conflicto].json (las viejas no tienen los milisegundos)
VERSION_OK = re.compile(r"^\d{8}-\d{6}(-\d{3})?(-conflicto)?\.json$")
# versión = fecha de modificación de este archivo al arrancar: el lanzador la compara con la del disco y, si
# server.py cambió desde que arrancó el servidor, lo reinicia
VERSION = str(int(Path(__file__).stat().st_mtime))
HOSTS = {f"127.0.0.1:{PUERTO}", f"localhost:{PUERTO}"}
ORIGENES = {f"http://127.0.0.1:{PUERTO}", f"http://localhost:{PUERTO}"}


def modulos_js():
    """Nombres de los módulos que se pueden servir: los archivos que hay en js/ con nombre [a-z0-9-]+.js."""
    try:
        return {p.name for p in JS.iterdir() if JS_OK.match(p.name) and p.is_file()}
    except OSError:
        return set()


def doc_vacio(titulo):
    return {"version": 1, "titulo": titulo, "elementos": []}


# ── escrituras seguras ──
_candados = {}
_candados_lock = threading.Lock()
CANDADO_CONFIG = threading.Lock()


def candado(p):
    """Un candado por archivo (todos los hilos del servidor comparten el mismo para la misma ruta)."""
    with _candados_lock:
        return _candados.setdefault(str(p), threading.Lock())


def escribir_atomico(p, datos):
    """Escribe en un temporal único de la misma carpeta y lo cambia por el archivo de una vez."""
    p.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=str(p.parent), prefix="." + p.name + ".", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(datos)
            f.flush()
            os.fsync(f.fileno())
        try:
            modo = p.stat().st_mode & 0o777
        except FileNotFoundError:
            modo = 0o644
        os.chmod(tmp, modo)
        os.replace(tmp, p)
    except BaseException:
        try:
            os.unlink(tmp)
        except OSError:
            pass
        raise


def tipo_por_bytes(datos):
    """Tipo real de una imagen según sus primeros bytes (no se confía en el Content-Type)."""
    if datos.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if datos.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if datos[:4] == b"RIFF" and datos[8:12] == b"WEBP":
        return "image/webp"
    if datos[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    return None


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


def nombre_respaldo(d, sufijo):
    """AAAAMMDD-HHMMSS-mmm: con milisegundos, para que dos copias del mismo segundo no se pisen."""
    for _ in range(2000):
        t = time.time()
        nombre = time.strftime("%Y%m%d-%H%M%S", time.localtime(t)) + f"-{int(t * 1000) % 1000:03d}" + sufijo + ".json"
        if not (d / nombre).exists():
            return nombre
        time.sleep(0.001)
    raise RuntimeError("no hay nombre libre para la copia")


def respaldar(p, contenido=None, sufijo=""):
    d = carpeta_historial(p)
    d.mkdir(parents=True, exist_ok=True)
    datos = contenido if contenido is not None else p.read_bytes()
    with candado(d):
        escribir_atomico(d / nombre_respaldo(d, sufijo), datos)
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


# Validación guardada por (st_mtime_ns, st_size): el sondeo de /api/mtime (cada 1,5 s por pestaña) no vuelve a
# parsear el archivo entero si no cambió.
_cache_valida = {}


def valida_en_disco(p):
    st = p.stat()
    clave = (st.st_mtime_ns, st.st_size)
    c = _cache_valida.get(str(p))
    if c and c[0] == clave:
        return c[1]
    try:
        ok = es_diagrama(json.loads(p.read_text("utf-8")))
    except Exception:
        ok = False
    _cache_valida[str(p)] = (clave, ok)
    return ok


def ruta_valida(valor):
    """Ruta .json dentro de HOME (o de DATOS/diagramas, aunque PIZARRA_DATOS esté fuera de HOME) que no existe
    todavía o que ya es un diagrama."""
    if not valor:
        return None
    p = Path(os.path.expanduser(valor))
    if not p.is_absolute():
        p = CARPETA / p
    p = p.resolve()
    if p.suffix != ".json" or (HOME not in p.parents and CARPETA not in p.parents):
        return None
    try:
        if p.exists() and not valida_en_disco(p):
            return None
    except OSError:
        return None
    return p


# /api/list: título y cantidad de elementos de cada archivo, con un solo parseo y guardados por (mtime, tamaño)
_cache_lista = {}


def resumen(p):
    st = p.stat()
    clave = (st.st_mtime_ns, st.st_size)
    c = _cache_lista.get(str(p))
    if c and c[0] == clave:
        return c[1], st
    try:
        obj = json.loads(p.read_text("utf-8"))
        titulo = (obj.get("titulo") if isinstance(obj, dict) else None) or p.stem
        n = len(obj.get("elementos", [])) if isinstance(obj, dict) and isinstance(obj.get("elementos"), list) else 0
    except Exception:
        titulo, n = p.stem, 0
    _cache_lista[str(p)] = (clave, (titulo, n))
    return (titulo, n), st


class Largo(Exception):
    """Content-Length inválido (400) o demasiado grande (413)."""

    def __init__(self, codigo, mensaje):
        super().__init__(mensaje)
        self.codigo = codigo


class Manejador(BaseHTTPRequestHandler):
    timeout = 15  # una conexión que no manda nada no ocupa un hilo para siempre

    def log_message(self, *args):
        pass

    def cabeceras_cors(self):
        origen = self.headers.get("Origin")
        if origen in ORIGENES:
            self.send_header("Access-Control-Allow-Origin", origen)
            self.send_header("Vary", "Origin")

    def responder(self, codigo, cuerpo, tipo="application/json; charset=utf-8", cors=True):
        datos = cuerpo if isinstance(cuerpo, bytes) else cuerpo.encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", tipo)
        self.send_header("Content-Length", str(len(datos)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if cors:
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

    def leer_cuerpo(self, maximo):
        valor = self.headers.get("Content-Length")
        try:
            largo = int(valor)
        except (TypeError, ValueError):
            raise Largo(400, "falta un Content-Length válido")
        if largo < 0:
            raise Largo(400, "Content-Length inválido")
        if largo > maximo:
            raise Largo(413, f"demasiado grande (máximo {maximo // (1024 * 1024)} MB)")
        return self.rfile.read(largo)

    def atrapar(self, metodo):
        """Cualquier error inesperado responde 500 en JSON en vez de cortar la conexión."""
        try:
            metodo()
        except Largo as err:
            self.close_connection = True  # el cuerpo no se leyó: la conexión no se reusa
            try:
                self.json(err.codigo, {"error": str(err)})
            except OSError:
                pass
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        except Exception as err:
            self.close_connection = True
            try:
                self.json(500, {"error": f"error interno: {type(err).__name__}"})
            except OSError:
                pass

    def do_OPTIONS(self):
        self.atrapar(self._options)

    def do_GET(self):
        self.atrapar(self._get)

    def do_POST(self):
        self.atrapar(self._post)

    def _options(self):
        if not self.host_ok():
            return
        if self.headers.get("Origin") not in ORIGENES:
            self.send_response(403)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        self.send_response(204)
        self.cabeceras_cors()
        self.send_header("Access-Control-Allow-Methods", "GET, POST")
        self.send_header("Access-Control-Allow-Headers", "X-Pizarra, X-Base-Mtime")
        self.send_header("Access-Control-Max-Age", "600")
        self.end_headers()

    def _get(self):
        if not self.host_ok():
            return
        url = urlparse(self.path)
        q = parse_qs(url.query)
        f = q.get("f", [None])[0]
        if url.path in ("/", "/index.html"):
            nombre = "index.html" if f else "lista.html"
            return self.responder(200, (AQUI / nombre).read_bytes(), "text/html; charset=utf-8", cors=False)
        if url.path.startswith("/js/"):
            nombre = url.path[4:]
            if nombre not in modulos_js():
                return self.json(404, {"error": "no existe"})
            return self.responder(200, (JS / nombre).read_bytes(), "text/javascript; charset=utf-8", cors=False)
        if url.path == "/api/ping":
            return self.json(200, {"ok": True, "app": "pizarra", "version": VERSION})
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
            self.send_header("X-Content-Type-Options", "nosniff")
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
            for p in CARPETA.glob("*.json"):
                try:
                    (titulo, n), st = resumen(p)
                except OSError:
                    continue
                d = carpeta_historial(p)
                items.append({"ruta": str(p), "titulo": titulo, "mtime": st.st_mtime, "elementos": n,
                              "versiones": len(list(d.glob("*.json"))) if d.exists() else 0})
            items.sort(key=lambda x: x["mtime"], reverse=True)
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
            with candado(p):  # que no se lea a mitad de un guardado (mtime y contenido del mismo momento)
                st = p.stat()
                texto = p.read_text("utf-8")
            return self.json(200, {"ruta": str(p), "mtime": st.st_mtime, "doc": json.loads(texto)})
        self.json(404, {"error": "no existe"})

    def _post(self):
        if not self.host_ok():
            return
        url = urlparse(self.path)
        if url.path not in ("/api/doc", "/api/config", "/api/borrar", "/api/imagen"):
            return self.json(404, {"error": "no existe"})
        if self.headers.get("X-Pizarra") != "1":
            return self.json(403, {"error": "falta la cabecera X-Pizarra"})
        if url.path == "/api/imagen":
            datos = self.leer_cuerpo(MAX_IMAGEN)
            tipo = tipo_por_bytes(datos) if datos else None
            if not tipo:
                return self.json(400, {"error": "imagen no admitida (png, jpg, webp o gif de hasta 15 MB)"})
            nombre = hashlib.sha1(datos).hexdigest()[:20] + TIPOS_IMAGEN[tipo]
            destino = IMAGENES / nombre
            with candado(destino):
                if not destino.exists():
                    escribir_atomico(destino, datos)
            return self.json(200, {"src": "/img/" + nombre})
        if url.path == "/api/config":
            # preferencias de la interfaz compartidas por todas las pizarras (solo números conocidos)
            cuerpo = self.leer_cuerpo(MAX_CUERPO)
            try:
                nuevo = json.loads(cuerpo.decode("utf-8"))
                if not isinstance(nuevo, dict):
                    raise ValueError
            except Exception:
                return self.json(400, {"error": "JSON inválido"})
            with CANDADO_CONFIG:
                try:
                    actual = json.loads(CONFIG.read_text("utf-8")) if CONFIG.exists() else {}
                    if not isinstance(actual, dict):
                        actual = {}
                except Exception:
                    actual = {}
                for k in ("escala", "zoomInicial"):
                    if isinstance(nuevo.get(k), (int, float)) and not isinstance(nuevo.get(k), bool):
                        actual[k] = max(0.1, min(5.0, float(nuevo[k])))
                if isinstance(nuevo.get("perfiles"), dict):
                    actual["perfiles"] = limpiar_perfiles(nuevo["perfiles"])
                if isinstance(nuevo.get("perfilActivo"), str):
                    actual["perfilActivo"] = nuevo["perfilActivo"][:40]
                escribir_atomico(CONFIG, json.dumps(actual, indent=2).encode("utf-8"))
            return self.json(200, actual)
        p = ruta_valida(parse_qs(url.query).get("f", [None])[0])
        if not p:
            return self.json(400, {"error": "ruta inválida"})
        if url.path == "/api/borrar":
            # a la Papelera (se puede recuperar), nunca un borrado definitivo; el historial se conserva
            with candado(p):
                if not p.exists():
                    return self.json(404, {"error": "no existe"})
                papelera = HOME / ".Trash"   # macOS; en otros sistemas queda en ~/.Trash
                papelera.mkdir(exist_ok=True)
                destino = papelera / p.name
                if destino.exists():
                    destino = papelera / f"{p.stem} {time.strftime('%H.%M.%S')}{p.suffix}"
                shutil.move(str(p), str(destino))
            return self.json(200, {"ok": True, "papelera": str(destino)})
        cuerpo = self.leer_cuerpo(MAX_CUERPO)
        try:
            doc = json.loads(cuerpo.decode("utf-8"))
        except Exception:
            return self.json(400, {"error": "JSON inválido"})
        if not es_diagrama(doc):
            return self.json(400, {"error": "no es un diagrama de la pizarra"})
        cuerpo = json.dumps(doc, ensure_ascii=False, indent=2).encode("utf-8")
        if parse_qs(url.query).get("respaldo", [""])[0] == "1":
            # la versión de una pestaña que perdió un conflicto: va al historial, no pisa el archivo
            respaldar(p, cuerpo, "-conflicto")
            return self.json(200, {"ok": True})
        # Conflicto: la pestaña dice sobre qué versión trabajó (fecha de modificación que leyó).
        # Si el archivo cambió entretanto (otra pestaña, el agente), no se pisa. Revisar y escribir van juntos,
        # bajo el candado del archivo: dos guardados a la vez no pueden pasar los dos la revisión.
        try:
            base = float(self.headers.get("X-Base-Mtime", "-1"))
        except ValueError:
            base = -1.0
        with candado(p):
            if p.exists() and abs(p.stat().st_mtime - base) > 1e-3:
                return self.json(409, {"error": "conflicto", "mtime": p.stat().st_mtime})
            respaldo_si_toca(p)
            escribir_atomico(p, cuerpo)
            st = p.stat()
            _cache_valida[str(p)] = ((st.st_mtime_ns, st.st_size), True)
        self.json(200, {"ok": True, "mtime": st.st_mtime, "guardado": time.strftime("%H:%M:%S")})


def main():
    CARPETA.mkdir(parents=True, exist_ok=True)
    srv = ThreadingHTTPServer(("127.0.0.1", PUERTO), Manejador)
    srv.daemon_threads = True
    print(f"pizarra en http://127.0.0.1:{PUERTO}", flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    sys.exit(main())
