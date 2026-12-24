"""VS6 (docs/fem3d/viento-sismo.md §15): los modos con la masa en los nudos y su respuesta espectral,
con OpenSeesPy 3.8 y LAPACK, en los modelos de validacion/vs6/opensees-modelos.json
(bun validacion/vs6/modelos-oraculo.ts).

El modelo analítico se monta como en VS2 (validacion/vs2/oraculo_opensees.py: barras de
Euler–Bernoulli, ASDShellQ4, rigidLink, diafragmas), con los diafragmas sin masa, y aquí la masa
(la misma en X y en Y) va en cada nudo. OpenSees da la flexibilidad con una solución estática por GDL
con masa; los modos, TODOS, salen de LAPACK: λ = 1/ω² de √m·F·√m. No usa el Krylov del motor, ni
trunca, ni tiene masa residual.

Con ellos y el espectro de la NCSE-02 programado aparte (del texto de la norma), la combinación
cuadrática completa de todos los modos: el cortante en la base y el desplazamiento de unos nudos.

Con --vertical, además, la masa también en Z (el motor sólo la pone en horizontal, como en VS2): lo
que se desprecia.

Uso: .venv312/Scripts/python.exe validacion/vs6/oraculo_nudos.py [--vertical]
Escribe src/motor/__fixtures__/opensees-vs6.json y validacion/vs6/out_opensees.txt.
"""
import contextlib
import io
import json
import os
import sys
import time
from concurrent.futures import ProcessPoolExecutor

import numpy as np

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(AQUI))
sys.path.insert(0, os.path.join(RAIZ, "validacion", "vs2"))
import oraculo_opensees as vs2  # noqa: E402
import openseespy.opensees as ops  # noqa: E402


def flexibilidad(gdl):
    """F[i, j]: el desplazamiento del GDL i con una fuerza unidad en el j. Una sola factorización."""
    n = len(gdl)
    ops.wipeAnalysis()
    ops.constraints("Lagrange")
    ops.numberer("RCM")
    ops.system("SuperLU")
    ops.algorithm("Linear", "-factorOnce")
    ops.integrator("LoadControl", 1.0)
    ops.analysis("Static")
    ops.timeSeries("Constant", 1)
    F = np.zeros((n, n))
    for j, (nudo, g) in enumerate(gdl):
        ops.pattern("Plain", j + 1, 1)
        c = [0.0] * 6
        c[g - 1] = 1.0
        ops.load(nudo, *c)
        with contextlib.redirect_stdout(io.StringIO()):
            if ops.analyze(1) != 0:
                raise RuntimeError("OpenSees no converge")
        F[:, j] = [ops.nodeDisp(v, h) for v, h in gdl]
        ops.remove("loadPattern", j + 1)
    return F


def acelerador(e, eje, g):
    """NCSE-02, 2.2, 2.3 y 3.6.2.2: la ordenada de cálculo de un modo, m/s²."""
    ab, rho, C, K = e["ab"], e["rho"], e["C"], e["K"]
    p = rho * ab
    S = C / 1.25 if p <= 0.1 else (1.0 if p >= 0.4 else C / 1.25 + 3.33 * (p - 0.1) * (1 - C / 1.25))
    ac = S * p * g
    TA, TB = K * C / 10, K * C / 2.5
    beta = (5 / e["omega"]) ** 0.4 / e["mu"][eje]

    def a(T):
        alfa = 2.5 * beta if T >= TA else 1 + (2.5 * beta - 1) * T / TA
        return ac * (alfa if T <= TB else 2.5 * beta * TB / T)

    return a


def cqc(x, T, z=0.05):
    f = np.minimum(T[:, None], T[None, :]) / np.maximum(T[:, None], T[None, :])
    r = 8 * z * z * (1 + f) * f**1.5 / ((1 - f * f) ** 2 + 4 * z * z * f * (1 + f) ** 2)
    return float(np.sqrt(max(0.0, x @ r @ x)))


def resolver(x, vertical=False):
    vs2.construir({**x, "handler": "Lagrange"})
    direcciones = (1, 2, 3) if vertical else (1, 2)
    masas = [(n + 1, m) for n, m in zip(x["nudos"], x["masas"])]
    gdl = [(n, d) for d in direcciones for n, _ in masas]
    F = flexibilidad(gdl)
    asim = np.abs(F - F.T).max() / np.abs(F).max()
    assert asim < 1e-7, f"la flexibilidad no es simétrica ({asim:.1e})"
    r = np.sqrt(np.array([m for _ in direcciones for _, m in masas]))
    lam, V = np.linalg.eigh(r[:, None] * (0.5 * (F + F.T)) * r[None, :])
    orden = np.argsort(-lam)
    lam, V = lam[orden], V[:, orden]
    vale = lam > 1e-12 * lam[0]
    lam, V = lam[vale], V[:, vale]
    T = 2 * np.pi * np.sqrt(lam)
    nm = len(masas)
    total = float(sum(m for _, m in masas))
    salida = {"periodos": T.tolist(), "masa": [], "basal": [], "u": []}
    for eje in (0, 1):
        unos = np.zeros(len(gdl))
        unos[eje * nm : (eje + 1) * nm] = 1
        gamma = V.T @ (r * unos)
        a = np.array([acelerador(x["espectro"], eje, x["g"])(t) for t in T])
        salida["masa"].append((gamma**2 / total).tolist())
        salida["basal"].append(cqc(gamma**2 * a, T))
        us = []
        for n in x["variables"]:
            i = eje * nm + x["nudos"].index(n)
            us.append(cqc(gamma * a * lam * V[i] / r[i], T))
        salida["u"].append(us)
    return salida


def uno(par):
    """Un modelo, en su proceso: su línea (y la de la masa en Z) y lo suyo del fixture."""
    nombre, x, vertical = par
    t = time.perf_counter()
    o = resolver(x)
    # Para la batería: los modos con más del 0,1 % de la masa en alguna dirección
    fuertes = [i for i in range(len(o["periodos"])) if max(o["masa"][0][i], o["masa"][1][i]) > 1e-3]
    fixture = {
        "periodos": [o["periodos"][i] for i in fuertes],
        "masa": [[o["masa"][d][i] for i in fuertes] for d in (0, 1)],
        "basal": o["basal"],
        "u": o["u"],
    }
    m = x["motor"]
    dv = [m["basal"][d] / o["basal"][d] - 1 for d in (0, 1)]
    du = [a / b - 1 for d in (0, 1) for a, b in zip(m["u"][d], o["u"][d])]
    lineas = [
        f"{nombre} | {len(x['nudos'])} | {len(m['periodos'])} / {len(o['periodos'])} | {100 * m['residual'][0]:.2f} %, {100 * m['residual'][1]:.2f} % | "
        f"{m['basal'][0]:.2f} / {o['basal'][0]:.2f} ({100 * dv[0]:+.2f} %) | {m['basal'][1]:.2f} / {o['basal'][1]:.2f} ({100 * dv[1]:+.2f} %) | {100 * min(du):+.2f} % … {100 * max(du):+.2f} %"
    ]
    if vertical and x.get("vertical"):
        v = resolver(x, True)
        dv = [v["basal"][d] / o["basal"][d] - 1 for d in (0, 1)]
        du = [a / b - 1 for d in (0, 1) for a, b in zip(v["u"][d], o["u"][d])]
        lineas.append(f"{nombre}, con la masa también en Z (OpenSees frente a OpenSees) | | | | {100 * dv[0]:+.2f} % | {100 * dv[1]:+.2f} % | {100 * min(du):+.2f} % … {100 * max(du):+.2f} %")
    return nombre, lineas, fixture, time.perf_counter() - t


def main():
    entrada = json.load(open(os.path.join(AQUI, "opensees-modelos.json"), encoding="utf-8"))
    lineas = [
        "# VS6: la masa en los nudos, el motor frente a OpenSeesPy 3.8 + LAPACK (todos los modos)",
        "",
        "Cortante en la base (kN) y desplazamiento horizontal de unos nudos, por espectros (NCSE-02, CQC). El motor, con los modos que mueven el 95 % de la masa y la respuesta residual; las láminas de OpenSees son ASDShellQ4.",
        "",
        "modelo | nudos con masa | modos motor / OpenSees | masa residual X, Y | V X motor / OpenSees (dif.) | V Y motor / OpenSees (dif.) | desplazamientos: de … a …",
    ]
    fixture = {}
    with ProcessPoolExecutor(3) as ex:
        for nombre, ls, fx, t in ex.map(uno, [(n, x, "--vertical" in sys.argv) for n, x in entrada.items()]):
            fixture[nombre] = fx
            lineas += ls
            print(f"{t:.1f} s", *ls, sep="\n", flush=True)
    open(os.path.join(AQUI, "out_opensees.txt"), "w", encoding="utf-8", newline="").write("\n".join(lineas) + "\n")
    ruta = os.path.join(RAIZ, "src", "motor", "__fixtures__", "opensees-vs6.json")
    json.dump(fixture, open(ruta, "w", encoding="utf-8", newline=""), indent=1)
    print("escrito", ruta)


if __name__ == "__main__":
    sys.exit(main())
