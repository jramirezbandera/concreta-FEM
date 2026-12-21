"""Fase ZT2 (docs/fem3d/comprobaciones.md §8.49, ZT2-1): el núcleo con su zapata corrida mallada como losa
(validacion/zt/opensees-zt2-nucleo.json, de oraculo_nucleo.ts), en OpenSeesPy 3.8 con ASDShellQ4 (monta el modelo
validacion/lc/oraculo_balasto.py). El momento medio de la base de cada tramo, de las fuerzas nodales de las láminas
de muro que llegan a ella, y el asiento, van a src/compilador/__fixtures__/opensees-zt2-nucleo.json.

Uso: .venv312/Scripts/python.exe validacion/zt/oraculo_nucleo.py
"""
import json
import math
import os
import sys

import openseespy.opensees as ops

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, os.path.join(RAIZ, "validacion", "lc"))
from oraculo_balasto import calcular  # noqa: E402

e = json.load(open(os.path.join(AQUI, "opensees-zt2-nucleo.json"), encoding="utf-8"))
m = e["modelo"]
N = m["nudos"]
base = lambda n: abs(N[n]["z"] - e["cotaBase"]) < 1e-6  # noqa: E731
salida = {}
for k, caso in enumerate(m["casos"]):
    calcular(e, k)
    ops.reactions()
    M = []
    for A, B in zip(e["puntos"], e["puntos"][1:]):
        L = math.dist(A, B)
        u = ((B[0] - A[0]) / L, (B[1] - A[1]) / L)
        d = lambda n: abs((N[n]["x"] - A[0]) * u[1] - (N[n]["y"] - A[1]) * u[0])  # noqa: E731
        s = 0.0
        for i, l in enumerate(m["laminas"]):
            ns = l["nudos"]
            if all(base(n) for n in ns) or not all(d(n) < 1e-6 for n in ns) or not any(base(n) for n in ns):
                continue
            g = ops.eleForce(i + 1)
            # La componente del momento según el eje del muro (la que lo dobla fuera de su plano)
            s += sum(g[6 * j + 3] * u[0] + g[6 * j + 4] * u[1] for j, n in enumerate(ns) if base(n))
        M.append(s / L)
    salida[caso["id"]] = {"M": M, "uz": min(ops.nodeDisp(n + 1, 3) for n in e["cimentacion"]["L"]["nudos"])}
    print("OpenSees, losa mallada, h 0.4", caso["id"], " ".join(f"{x:8.2f}" for x in M), f"uz {salida[caso['id']]['uz'] * 1000:.4f} mm")
json.dump(salida, open(os.path.join(RAIZ, "src", "compilador", "__fixtures__", "opensees-zt2-nucleo.json"), "w", encoding="utf-8", newline=""), indent=1)
