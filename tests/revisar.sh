#!/bin/bash
# Revisión rápida de sintaxis: los módulos de js/ y las pruebas con node --check, server.py y las pruebas del servidor
# con py_compile, y los scripts de bash con bash -n. Todo lo temporal va a $TMPDIR (nada dentro del repositorio).
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
for f in js/*.js tests/*.mjs; do node --check "$f" && echo "ok  $f"; done
for f in server.py tests/servidor.py; do
  python3 -I -c 'import py_compile,sys; py_compile.compile(sys.argv[1], cfile=sys.argv[2], doraise=True)' "$f" "$tmp/x.pyc" && echo "ok  $f"
done
for f in pizarra tests/*.sh; do bash -n "$f" && echo "ok  $f"; done
# index.html y lista.html cargan su módulo y no traen código suelto
for f in index.html lista.html; do
  if grep -q '<script>' "$f"; then echo "MAL $f tiene un <script> sin type=module"; exit 1; fi
  grep -q '<script type="module" src="/js/' "$f" && echo "ok  $f"
done
