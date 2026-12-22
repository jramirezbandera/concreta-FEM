"""Fase ZT3 (docs/fem3d/comprobaciones.md §8.50): los esfuerzos de la zapata corrida a lo largo del muro, en
OpenSeesPy 3.8 (validacion/zt3/opensees-zt3.json, de validacion/zt3/oraculo.ts). El modelo y el terreno, punto a
punto, son los de validacion/zt/oraculo_corrida_terreno.py, que se reutiliza: aquí sólo se leen las barras.

Escribe src/comprobaciones/__fixtures__/opensees-zt3.json: por caso y barra de zapata, sus fuerzas de extremo en
ejes locales (`localForce`: las que los nudos hacen a la barra), 12 números.

Uso: .venv312/Scripts/python.exe validacion/zt3/oraculo_largo.py
"""
import json
import os
import sys

import openseespy.opensees as ops

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, os.path.join(RAIZ, "validacion", "zt"))
from oraculo_corrida_terreno import calcular  # noqa: E402

entrada = json.load(open(os.path.join(AQUI, "opensees-zt3.json"), encoding="utf-8"))
nl = len(entrada["modelo"]["laminas"])
r = {}
for k, c in enumerate(entrada["modelo"]["casos"]):
    calcular(entrada, k)
    # Las barras van detrás de las láminas, en su orden (el dominio queda como lo deja `calcular`)
    r[c["id"]] = [[round(x, 6) for x in ops.eleResponse(nl + z["barra"] + 1, "localForce")] for z in entrada["zapatas"]]
ruta = os.path.join(RAIZ, "src", "comprobaciones", "__fixtures__", "opensees-zt3.json")
json.dump(r, open(ruta, "w", encoding="utf-8", newline=""), indent=1)
print("escrito", ruta, {k: len(v) for k, v in r.items()})
