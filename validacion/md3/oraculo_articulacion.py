"""Oráculo de la articulación (MD3): los modelos de articulacion.json en OpenSeesPy, con equalDOF(1, 2, 3) y el giro de su eje.

Usa el `resolver` de E1 y le añade las articulaciones. Con cadenas sólo vale Lagrange (E1-1).
Uso: .venv312/Scripts/python.exe validacion/md3/oraculo_articulacion.py
Escribe src/motor/__fixtures__/opensees-md3.json.
"""
import json
import os
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, os.path.join(RAIZ, "validacion", "e1"))
import oraculo_opensees as e1  # noqa: E402

ops = e1.ops


def main():
    modelos = json.load(open(os.path.join(AQUI, "articulacion.json"), encoding="utf-8"))
    salida = {}
    serie = ops.timeSeries
    for nombre, m in modelos.items():
        arts = [r for r in m["restricciones"] if r["tipo"] == "articulacion"]
        resto = {**m, "restricciones": [r for r in m["restricciones"] if r["tipo"] != "articulacion"]}

        # Las articulaciones se añaden justo antes de la serie, con el resto del modelo ya montado
        def con_articulaciones(*a, _arts=arts):
            for r in _arts:
                for s in r["esclavos"]:
                    # el eje, sólo paralelo a X, Y o Z: su giro es un GDL
                    ops.equalDOF(r["maestro"] + 1, s + 1, 1, 2, 3, *[4 + k for k, v in enumerate(r.get("eje", [])) if v])
            return serie(*a)

        ops.timeSeries = con_articulaciones
        salida[nombre] = {}
        for c in m["casos"]:
            u, r = e1.resolver(resto, c, "Lagrange")
            salida[nombre][c["id"]] = {"u": u, "reacciones": r}
    ops.timeSeries = serie
    json.dump(salida, open(os.path.join(RAIZ, "src", "motor", "__fixtures__", "opensees-md3.json"), "w", encoding="utf-8"))


main()
