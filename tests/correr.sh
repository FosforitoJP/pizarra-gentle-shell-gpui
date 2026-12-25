#!/bin/bash
# Corre todas las pruebas: sintaxis, node --test (módulos puros y la pizarra con DOM falso), el servidor y el
# lanzador. Usa los puertos 4791 y 4793 (servidor), 4792 y 4794 (lanzador), y $TMPDIR para lo temporal: los datos
# van siempre a carpetas temporales (PIZARRA_DATOS o un HOME falso), nunca a tu ~/.pizarra.
#   tests/correr.sh            todo
#   tests/correr.sh rapido     sin el servidor ni el lanzador
set -uo pipefail
cd "$(dirname "$0")/.."
mal=0
paso() { echo; echo "── $1"; shift; "$@" || { echo "MAL: $*"; mal=1; }; }
paso "sintaxis" tests/revisar.sh
paso "node --test" node --no-warnings --experimental-vm-modules --test tests/*.test.mjs
if [ "${1:-}" != "rapido" ]; then
  paso "servidor" python3 -I tests/servidor.py
  paso "lanzador" tests/lanzador.sh
fi
echo
if [ $mal = 0 ]; then echo "todo bien"; else echo "hubo fallas"; fi
exit $mal
