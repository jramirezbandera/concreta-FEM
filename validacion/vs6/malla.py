"""VS6: el lado de OpenSees de validacion/vs6/malla.ts (ver su cabecera)."""
import contextlib
import io
import json
import os

import oraculo_nudos as o

AQUI = os.path.dirname(os.path.abspath(__file__))
ops = o.ops
lineas = ["# VS6: DKMQ24 frente a ASDShellQ4 en la planta semirrígida, por malla (desplazamiento medio con una aceleración uniforme, motor / OpenSees − 1)", "", "modelo | nudos | según X | según Y"]
for nombre, x in json.load(open(os.path.join(AQUI, "opensees-malla.json"), encoding="utf-8")).items():
    d = []
    for eje in (0, 1):
        o.vs2.construir({**x, "handler": "Lagrange"})
        ops.timeSeries("Constant", 1)
        ops.pattern("Plain", 1, 1)
        for n, m in zip(x["nudos"], x["masas"]):
            ops.load(n + 1, *[m if g == eje else 0.0 for g in range(6)])
        with contextlib.redirect_stdout(io.StringIO()):
            assert ops.analyze(1) == 0
        u = sum(m * ops.nodeDisp(n + 1, eje + 1) for n, m in zip(x["nudos"], x["masas"])) / sum(x["masas"])
        d.append(x["u"][eje] / u - 1)
    lineas.append(f"{nombre} | {len(x['modelo']['nudos'])} | {100 * d[0]:+.2f} % | {100 * d[1]:+.2f} %")
    print(lineas[-1], flush=True)
open(os.path.join(AQUI, "out_malla.txt"), "w", encoding="utf-8", newline="").write("\n".join(lineas) + "\n")
