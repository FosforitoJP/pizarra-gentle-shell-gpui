#!/usr/bin/env python3
"""Pruebas del servidor (solo librería estándar).

    python3 -I tests/servidor.py            # todas
    python3 -I tests/servidor.py -k origen  # las que tengan 'origen' en el nombre

Copia el código (server.py, las páginas y js/) a una carpeta temporal y lo corre con un HOME falso (otra carpeta
temporal), PIZARRA_DATOS dentro de ese HOME y el puerto PIZARRA_PUERTO_PRUEBA (4791). Los diagramas de prueba se
escriben en ese HOME con nombres zz-prueba-*.json. Al terminar apaga los servidores y borra sus carpetas temporales.
Lo propio del paquete (test_p_*, test_zz_*): datos en PIZARRA_DATOS o ~/.pizarra, puerto por PIZARRA_PUERTO y nada
escrito junto a server.py.
"""
import http.client
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
# /var → /private/var en macOS: resuelta, como la ve el servidor
CASA = Path(tempfile.mkdtemp(prefix="pizarra-casa-")).resolve()
DATOS = CASA / "datos"
PUERTO = int(os.environ.get("PIZARRA_PUERTO_PRUEBA", "4791"))
PUERTO_2 = int(os.environ.get("PIZARRA_PUERTO_PRUEBA_2", "4793"))  # el que arranca sin PIZARRA_DATOS
PUERTO_3 = int(os.environ.get("PIZARRA_PUERTO_PRUEBA_3", "4796"))  # el de PIZARRA_DATOS fuera de HOME
HOST = f"127.0.0.1:{PUERTO}"
D = CASA / "d"
D.mkdir(parents=True, exist_ok=True)


def pedir(metodo, ruta, cuerpo=None, cab=None, timeout=10, puerto=None):
    puerto = puerto or PUERTO
    c = http.client.HTTPConnection("127.0.0.1", puerto, timeout=timeout)
    h = {"Host": f"127.0.0.1:{puerto}"}
    h.update(cab or {})
    c.request(metodo, ruta, body=cuerpo, headers=h)
    r = c.getresponse()
    datos = r.read()
    c.close()
    return r.status, dict((k.lower(), v) for k, v in r.getheaders()), datos


def f(nombre):
    return "/api/doc?f=" + str(D / nombre)


class Servidor(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="pizarra-srv-")).resolve()  # el código, como quedaría instalado
        for n in ("index.html", "lista.html"):
            shutil.copy(RAIZ / n, cls.tmp / n)
        (cls.tmp / "js").mkdir()
        for m in (RAIZ / "js").glob("*.js"):
            shutil.copy(m, cls.tmp / "js" / m.name)
        (cls.tmp / "js" / "notas.txt").write_text("no es un módulo", "utf-8")
        (cls.tmp / "secreto.js").write_text("fuera de js/", "utf-8")
        # PIZARRA_SERVIDOR_PRUEBA: otro server.py (por ejemplo, la versión anterior) para comparar
        shutil.copy(os.environ.get("PIZARRA_SERVIDOR_PRUEBA", str(RAIZ / "server.py")), cls.tmp / "server.py")
        cls.codigo = sorted(str(x.relative_to(cls.tmp)) for x in cls.tmp.rglob("*"))
        cls.procs = []
        cls.proc = cls.prender(PUERTO, PIZARRA_DATOS=str(DATOS))

    @classmethod
    def prender(cls, puerto, **extra):
        env = {k: v for k, v in os.environ.items() if not k.startswith("PIZARRA_")}
        env.update(HOME=str(CASA), PIZARRA_PUERTO=str(puerto), **extra)
        proc = subprocess.Popen([sys.executable, "-I", str(cls.tmp / "server.py")], env=env,
                                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        cls.procs.append(proc)
        for _ in range(100):
            try:
                if pedir("GET", "/api/ping", timeout=1, puerto=puerto)[0] == 200:
                    return proc
            except OSError:
                time.sleep(0.05)
        raise RuntimeError(f"el servidor no arrancó en el puerto {puerto}")

    @classmethod
    def tearDownClass(cls):
        for proc in cls.procs:
            proc.terminate()
            proc.wait(5)
        shutil.rmtree(cls.tmp, ignore_errors=True)  # carpetas temporales propias de la prueba
        shutil.rmtree(CASA, ignore_errors=True)

    def nuevo(self, nombre, doc=None):
        p = D / nombre
        p.write_text(json.dumps(doc or {"version": 1, "titulo": nombre, "elementos": []}), "utf-8")
        return p

    # ── 9. origen "null" y CORS ──
    def test_9_origen_null_no_lee_ni_escribe(self):
        self.nuevo("zz-prueba-origen.json")
        st, cab, _ = pedir("GET", f("zz-prueba-origen.json"), cab={"Origin": "null"})
        self.assertNotIn("access-control-allow-origin", cab)
        st, _, _ = pedir("OPTIONS", f("zz-prueba-origen.json"), cab={"Origin": "null", "Access-Control-Request-Method": "POST"})
        self.assertEqual(st, 403)
        st, cab, _ = pedir("OPTIONS", f("zz-prueba-origen.json"), cab={"Origin": f"http://{HOST}"})
        self.assertEqual(st, 204)
        self.assertEqual(cab.get("access-control-allow-origin"), f"http://{HOST}")

    def test_9_html_sin_cors(self):
        for ruta in ("/", "/?f=" + str(D / "zz-prueba-origen.json")):
            st, cab, _ = pedir("GET", ruta, cab={"Origin": f"http://{HOST}"})
            self.assertEqual(st, 200)
            self.assertNotIn("access-control-allow-origin", cab)
            self.assertTrue(cab["content-type"].startswith("text/html"))

    # ── 19. módulos de js/ ──
    def test_19_modulos_js(self):
        for n in sorted(p.name for p in (RAIZ / "js").glob("*.js")):
            st, cab, datos = pedir("GET", "/js/" + n)
            self.assertEqual(st, 200, n)
            self.assertEqual(cab["content-type"], "text/javascript; charset=utf-8")
            self.assertEqual(cab["cache-control"], "no-store")
            self.assertEqual(cab["x-content-type-options"], "nosniff")
            self.assertNotIn("access-control-allow-origin", cab)
            self.assertEqual(datos, (RAIZ / "js" / n).read_bytes())

    def test_19_js_solo_la_lista_cerrada(self):
        for ruta in ("/js/notas.txt", "/js/no-existe.js", "/js/Pizarra.js", "/js/../secreto.js", "/js/..%2Fsecreto.js",
                     "/js/%2e%2e/secreto.js", "/js/", "/js/sub/pizarra.js", "/js/pizarra.js.map", "/js//pizarra.js"):
            st, cab, _ = pedir("GET", ruta)
            self.assertEqual(st, 404, ruta)
        st, _, _ = pedir("GET", "/js/pizarra.js", cab={"Host": "evil.com"})
        self.assertEqual(st, 403, "mismo control de Host que el resto")

    def test_19_paginas_cargan_los_modulos(self):
        self.assertIn(b'<script type="module" src="/js/pizarra.js"></script>', pedir("GET", "/?f=" + str(D / "zz-prueba-origen.json"))[2])
        self.assertIn(b'<script type="module" src="/js/lista.js"></script>', pedir("GET", "/")[2])

    # ── 11. escrituras, límites y errores ──
    def test_11_cuatro_guardados_a_la_vez(self):
        p = self.nuevo("zz-prueba-carrera.json")
        base = str(p.stat().st_mtime)
        cuerpo = json.dumps({"version": 1, "titulo": "x", "elementos": [{"id": "a", "tipo": "caja", "x": 0, "y": 0, "texto": "x" * 200000}]})
        res, errores = [], []
        listo = threading.Barrier(4)

        def uno():
            try:
                listo.wait()
                res.append(pedir("POST", f("zz-prueba-carrera.json"), cuerpo, {"X-Pizarra": "1", "X-Base-Mtime": base})[0])
            except Exception as err:
                errores.append(repr(err))
        hilos = [threading.Thread(target=uno) for _ in range(4)]
        [h.start() for h in hilos]
        [h.join() for h in hilos]
        self.assertEqual(errores, [])
        self.assertEqual(sorted(res), [200, 409, 409, 409])
        self.assertTrue(json.loads(p.read_text("utf-8"))["elementos"])
        self.assertEqual([x.name for x in D.glob(".zz-prueba-carrera*")], [], "sin temporales sueltos")

    def test_11_config_a_la_vez(self):
        res = []
        hilos = [threading.Thread(target=lambda i=i: res.append(pedir("POST", "/api/config", json.dumps({"escala": 1 + i / 10}), {"X-Pizarra": "1"})[0])) for i in range(8)]
        [h.start() for h in hilos]
        [h.join() for h in hilos]
        self.assertEqual(res, [200] * 8)
        conf = json.loads((DATOS / "config.json").read_text("utf-8"))
        self.assertIn(conf["escala"], [1 + i / 10 for i in range(8)])
        self.assertEqual([x.name for x in DATOS.glob(".config.json*")], [])

    def crudo(self, texto):
        s = socket.create_connection(("127.0.0.1", PUERTO), timeout=5)
        s.sendall(texto.encode())
        datos = b""
        while True:
            b = s.recv(65536)
            if not b:
                break
            datos += b
        s.close()
        return int(datos.split(b" ", 2)[1]), datos

    def test_11_content_length(self):
        self.nuevo("zz-prueba-largo.json")
        ruta = f("zz-prueba-largo.json")
        base = f"POST {ruta} HTTP/1.1\r\nHost: {HOST}\r\nX-Pizarra: 1\r\n"
        st, datos = self.crudo(base + "Content-Length: abc\r\n\r\n")
        self.assertEqual(st, 400)
        self.assertIn(b"Content-Length", datos)
        self.assertEqual(self.crudo(base + "Content-Length: -5\r\n\r\n")[0], 400)
        self.assertEqual(self.crudo(base + "\r\n")[0], 400)
        self.assertEqual(self.crudo(base + f"Content-Length: {21 * 1024 * 1024}\r\n\r\n")[0], 413)
        img = f"POST /api/imagen HTTP/1.1\r\nHost: {HOST}\r\nX-Pizarra: 1\r\nContent-Type: image/png\r\nContent-Length: {16 * 1024 * 1024}\r\n\r\n"
        self.assertEqual(self.crudo(img)[0], 413)

    def test_11_imagen_por_bytes_y_nosniff(self):
        png = b"\x89PNG\r\n\x1a\n" + os.urandom(64)
        st, _, datos = pedir("POST", "/api/imagen", png, {"X-Pizarra": "1", "Content-Type": "image/png"})
        self.assertEqual(st, 200)
        src = json.loads(datos)["src"]
        self.assertTrue(src.endswith(".png"))
        st, cab, cuerpo = pedir("GET", src)
        self.assertEqual((st, cab.get("x-content-type-options"), cab.get("content-type"), cuerpo), (200, "nosniff", "image/png", png))
        falso = b"<svg onload=alert(1)>" + os.urandom(16)
        st, _, _ = pedir("POST", "/api/imagen", falso, {"X-Pizarra": "1", "Content-Type": "image/png"})
        self.assertEqual(st, 400)
        gif = b"GIF89a" + os.urandom(32)
        st, _, datos = pedir("POST", "/api/imagen", gif, {"X-Pizarra": "1", "Content-Type": "image/png"})
        self.assertEqual(st, 200)
        self.assertTrue(json.loads(datos)["src"].endswith(".gif"), "el tipo sale de los bytes, no del Content-Type")

    def test_11_error_inesperado_responde_500_en_json(self):
        p = self.nuevo("zz-prueba-500.json")
        import hashlib
        d = DATOS / ".historial" / f"{p.stem}-{hashlib.sha1(str(p).encode()).hexdigest()[:8]}"
        d.mkdir(parents=True, exist_ok=True)
        (d / "20261224-120000.json").write_text("{esto no es json", "utf-8")
        st, cab, datos = pedir("GET", "/api/version?f=" + str(p) + "&v=20261224-120000.json")
        self.assertEqual(st, 500)
        self.assertIn("error", json.loads(datos))
        self.assertEqual(pedir("GET", "/api/ping")[0], 200, "el servidor sigue vivo")

    def test_11_validacion_y_lista_siguen_al_archivo(self):
        p = self.nuevo("zz-prueba-cache.json", {"titulo": "Uno", "elementos": [1, 2]})
        self.assertEqual(pedir("GET", f("zz-prueba-cache.json"))[0], 200)
        lista = lambda: {x["ruta"]: x for x in json.loads(pedir("GET", "/api/list")[2])["diagramas"]}
        self.assertNotIn(str(p), lista(), "la lista es de la carpeta del servidor, no de este HOME")
        p.write_text(json.dumps({"otra": "cosa"}), "utf-8")
        os.utime(p, ns=(time.time_ns(), time.time_ns() + 5_000_000))
        self.assertEqual(pedir("GET", "/api/mtime?f=" + str(p))[0], 400, "ya no es un diagrama")
        p.write_text(json.dumps({"titulo": "Dos", "elementos": []}), "utf-8")
        self.assertEqual(pedir("GET", "/api/mtime?f=" + str(p))[0], 200)
        # lista: un diagrama dentro de la carpeta del servidor
        carpeta = DATOS / "diagramas"
        q = carpeta / "zz-lista.json"
        q.write_text(json.dumps({"titulo": "Primero", "elementos": [1]}), "utf-8")
        self.assertEqual((lista()[str(q)]["titulo"], lista()[str(q)]["elementos"]), ("Primero", 1))
        q.write_text(json.dumps({"titulo": "Segundo título", "elementos": [1, 2, 3]}), "utf-8")
        self.assertEqual((lista()[str(q)]["titulo"], lista()[str(q)]["elementos"]), ("Segundo título", 3))

    def test_11_respaldos_con_milisegundos(self):
        p = self.nuevo("zz-prueba-respaldo.json")
        for i in range(3):
            st, _, _ = pedir("POST", "/api/doc?respaldo=1&f=" + str(p), json.dumps({"elementos": [i]}), {"X-Pizarra": "1"})
            self.assertEqual(st, 200)
        vs = json.loads(pedir("GET", "/api/historial?f=" + str(p))[2])["versiones"]
        self.assertEqual(len(vs), 3, "tres copias del mismo segundo no se pisan")
        import re
        for v in vs:
            self.assertRegex(v["v"], r"^\d{8}-\d{6}-\d{3}-conflicto\.json$")
            st, _, datos = pedir("GET", "/api/version?f=" + str(p) + "&v=" + v["v"])
            self.assertEqual(st, 200)

    # ── lo propio del paquete ──
    def test_p_datos_en_pizarra_datos(self):
        lista = json.loads(pedir("GET", "/api/list")[2])
        self.assertEqual(lista["carpeta"], str(DATOS / "diagramas"))
        self.assertEqual(pedir("POST", "/api/config", json.dumps({"escala": 1.2}), {"X-Pizarra": "1"})[0], 200)
        self.assertTrue((DATOS / "config.json").exists(), "config.json en DATOS")
        png = b"\x89PNG\r\n\x1a\n" + os.urandom(32)
        src = json.loads(pedir("POST", "/api/imagen", png, {"X-Pizarra": "1"})[2])["src"]
        self.assertTrue((DATOS / "imagenes" / src.rsplit("/", 1)[1]).exists(), "imágenes en DATOS")
        p = self.nuevo("zz-prueba-datos.json")
        st = pedir("POST", "/api/doc?respaldo=1&f=" + str(p), json.dumps({"elementos": []}), {"X-Pizarra": "1"})[0]
        self.assertEqual(st, 200)
        self.assertTrue(list((DATOS / ".historial").glob("zz-prueba-datos-*/*.json")), "historial en DATOS")

    def test_p_puerto_por_variable(self):
        st, _, datos = pedir("GET", "/api/ping")
        self.assertEqual((st, json.loads(datos)["app"]), (200, "pizarra"))
        st, _, _ = pedir("GET", "/api/ping", cab={"Host": "127.0.0.1:4777"})
        self.assertEqual(st, 403, "el Host tiene que traer el puerto de PIZARRA_PUERTO")

    def test_p_sin_pizarra_datos_usa_home_punto_pizarra(self):
        self.prender(PUERTO_2)
        lista = json.loads(pedir("GET", "/api/list", puerto=PUERTO_2)[2])
        self.assertEqual(lista["carpeta"], str(CASA / ".pizarra" / "diagramas"))
        self.assertTrue((CASA / ".pizarra" / "diagramas").is_dir())

    def test_p_datos_fuera_de_home(self):
        # PIZARRA_DATOS puede estar fuera de la carpeta personal: sus diagramas igual se leen y se guardan
        fuera = Path(tempfile.mkdtemp(prefix="pizarra-fuera-")).resolve()
        self.addCleanup(shutil.rmtree, fuera, True)
        proc = self.prender(PUERTO_3, PIZARRA_DATOS=str(fuera))
        self.addCleanup(proc.terminate)
        q = fuera / "diagramas" / "zz-fuera.json"
        ruta = "/api/doc?f=" + str(q)
        self.assertEqual(pedir("GET", ruta, puerto=PUERTO_3)[0], 200)
        cuerpo = json.dumps({"version": 1, "titulo": "Fuera", "elementos": []})
        self.assertEqual(pedir("POST", ruta, cuerpo, {"X-Pizarra": "1", "X-Base-Mtime": "0"}, puerto=PUERTO_3)[0], 200)
        self.assertEqual(json.loads(q.read_text("utf-8"))["titulo"], "Fuera")
        # fuera de HOME, solo lo de DATOS/diagramas: el resto sigue rechazado
        otro = fuera / "otro.json"
        self.assertEqual(pedir("GET", "/api/doc?f=" + str(otro), puerto=PUERTO_3)[0], 400)
        self.assertEqual(pedir("GET", "/api/doc?f=" + str(fuera / "diagramas" / ".." / "otro.json"), puerto=PUERTO_3)[0], 400)

    def test_p_borrar_va_a_la_papelera(self):
        p = self.nuevo("zz-prueba-borrar.json")
        st, _, _ = pedir("POST", "/api/borrar?f=" + str(p), b"", {"X-Pizarra": "1"})
        self.assertEqual(st, 200)
        self.assertFalse(p.exists())
        self.assertTrue((CASA / ".Trash" / "zz-prueba-borrar.json").exists(), "se crea ~/.Trash si no estaba")

    def test_zz_nada_junto_al_codigo(self):
        # corre al final (orden alfabético): después de todas las escrituras, la carpeta del código sigue igual
        self.assertEqual(sorted(str(x.relative_to(self.tmp)) for x in self.tmp.rglob("*")), self.codigo)


if __name__ == "__main__":
    filtro = sys.argv[sys.argv.index("-k") + 1] if "-k" in sys.argv else ""
    cargador = unittest.TestLoader()
    if filtro:
        cargador.testNamePatterns = [f"*{filtro}*"]
    r = unittest.TextTestRunner(verbosity=2).run(cargador.loadTestsFromTestCase(Servidor))
    sys.exit(0 if r.wasSuccessful() else 1)
