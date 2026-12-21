"""Fase ZT2 (docs/fem3d/comprobaciones.md §8.49): dos muros en esquina sobre su zapata corrida excéntrica, con un
pilar que nace en uno, en OpenSeesPy 3.8 (validacion/zt/opensees-zt2.json, de validacion/zt/oraculo.ts).

Los nudos, las láminas (ASDShellQ4, no la DKMQ24 del motor), la barra, los apoyos horizontales y los enlaces son los
del modelo analítico. El terreno se pone aquí por su cuenta, sin las rigideces 6×6 del compilador: la planta de la
zapata de cada muro se cubre con puntos (2 de Gauss a lo largo por 3 a través en cada celda), cada uno con un
muelle vertical k·dA y unido rígido al nudo de la base más cercano a lo largo del muro (el compilador reparte con
funciones lineales; aquí, a trozos: las dos convergen a lo mismo).

Escribe src/compilador/__fixtures__/opensees-zt2.json: por caso, uz, rx y ry de los nudos de la base de cada muro, la
presión de los puntos (la mayor y la menor) y la suma de las fuerzas de los muelles.

Uso: .venv312/Scripts/python.exe validacion/zt/oraculo_corrida_terreno.py
"""
import contextlib
import io
import json
import math
import os

import numpy as np
import openseespy.opensees as ops

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(AQUI))


def corte(poli, A, u, s):
    """El tramo [y0, y1] del polígono convexo en la recta de estación s (y, a la derecha de u)."""
    ys = []
    for i in range(len(poli)):
        P, Q = np.array(poli[i]) - A, np.array(poli[(i + 1) % len(poli)]) - A
        sp, sq = P @ u, Q @ u
        yp, yq = P[0] * u[1] - P[1] * u[0], Q[0] * u[1] - Q[1] * u[0]
        if (sp - s) * (sq - s) < 0:
            ys.append(yp + (s - sp) / (sq - sp) * (yq - yp))
    return (min(ys), max(ys)) if len(ys) >= 2 else None


def puntos_terreno(w, X):
    """(punto, área, nudo de la base al que va) de la zapata de un muro."""
    A = np.array(w["A"], dtype=float)
    B = np.array(w["B"], dtype=float)
    u = (B - A) / np.linalg.norm(B - A)
    s = {n: (X[n][:2] - A) @ u for n in w["nudos"]}
    orden = sorted(s, key=s.get)
    vs = sorted((np.array(v) - A) @ u for v in w["pieza"])
    lim = [vs[0]] + [(s[a] + s[b]) / 2 for a, b in zip(orden, orden[1:])] + [vs[-1]]
    r = []
    for j, n in enumerate(orden):
        cortes = sorted({lim[j], lim[j + 1], *[v for v in vs if lim[j] < v < lim[j + 1]]})
        for a, b in zip(cortes, cortes[1:]):
            if b - a < 1e-9:
                continue
            for g in (-1 / math.sqrt(3), 1 / math.sqrt(3)):
                x = (a + b) / 2 + g * (b - a) / 2
                c = corte(w["pieza"], A, u, x)
                if c is None:
                    continue
                y0, y1 = c
                for h, wh in ((-math.sqrt(0.6), 5 / 9), (0.0, 8 / 9), (math.sqrt(0.6), 5 / 9)):
                    y = (y0 + y1) / 2 + h * (y1 - y0) / 2
                    r.append((A + x * u + y * np.array([u[1], -u[0]]), wh * (y1 - y0) / 2 * (b - a) / 2, n))
    return r


def calcular(entrada, k):
    modelo = entrada["modelo"]
    ops.wipe()
    ops.model("basic", "-ndm", 3, "-ndf", 6)
    nudos = modelo["nudos"]
    X = [np.array([n["x"], n["y"], n["z"]], dtype=float) for n in nudos]
    for i, p in enumerate(X):
        ops.node(i + 1, *p)
    siguiente = [len(nudos)]

    def nudo_nuevo(p):
        siguiente[0] += 1
        ops.node(siguiente[0], *p)
        return siguiente[0]

    for a in modelo.get("apoyos", []):
        ops.fix(a["nudo"] + 1, *[1 if c else 0 for c in a["coartados"]])
    ele = 0
    secciones = {}
    for l in modelo.get("laminas", []):
        m = l["material"]
        assert not l.get("multiplicadores")
        clave = (m["E"], m["nu"], m["t"])
        if clave not in secciones:
            secciones[clave] = len(secciones) + 1
            ops.section("ElasticMembranePlateSection", secciones[clave], m["E"], m["nu"], m["t"], 0.0)
        ele += 1
        ops.element("ASDShellQ4", ele, *[v + 1 for v in l["nudos"]], secciones[clave])
    for barra in modelo.get("barras", []):
        assert not barra.get("liberaciones") and not barra.get("empotramiento"), "barras con liberaciones o empotramiento parcial"
        i, j = barra["nudos"]
        off = barra.get("offsets") or {}
        s = barra["seccion"]
        assert "Avy" not in s, "el oráculo va con barras de Euler–Bernoulli"
        md = barra.get("modificadores") or {}
        a, z = i + 1, j + 1
        if off.get("i"):
            a = nudo_nuevo(X[i] + np.array(off["i"], dtype=float))
            ops.rigidLink("beam", i + 1, a)
        if off.get("j"):
            z = nudo_nuevo(X[j] + np.array(off["j"], dtype=float))
            ops.rigidLink("beam", j + 1, z)
        ele += 1
        ops.geomTransf("Linear", ele, *barra["vz"])
        ops.element("elasticBeamColumn", ele, a, z, s["A"] * md.get("A", 1), s["E"], s["G"], s["J"] * md.get("J", 1), s["Iy"] * md.get("Iy", 1), s["Iz"] * md.get("Iz", 1), ele)
    mat = 0
    puntos = []
    for w in entrada["muros"]:
        for P, dA, n in puntos_terreno(w, X):
            t = nudo_nuevo(np.array([P[0], P[1], X[n][2]]))
            ops.rigidLink("beam", n + 1, t)
            f = nudo_nuevo(np.array([P[0], P[1], X[n][2]]))
            ops.fix(f, 1, 1, 1, 1, 1, 1)
            mat += 1
            ops.uniaxialMaterial("Elastic", mat, entrada["balasto"] * dA)
            ele += 1
            ops.element("zeroLength", ele, f, t, "-mat", mat, "-dir", 3)
            puntos.append((t, dA))
    for r in modelo.get("restricciones", []):
        assert r["tipo"] == "enlace-rigido", "el oráculo va sin diafragmas"
        for v in r["esclavos"]:
            ops.rigidLink("beam", r["maestro"] + 1, v + 1)
    ops.constraints("Lagrange")
    ops.numberer("RCM")
    ops.system("UmfPack")
    ops.algorithm("Linear")
    ops.integrator("LoadControl", 1.0)
    ops.analysis("Static")
    ops.timeSeries("Constant", 1)
    ops.pattern("Plain", 1, 1)
    caso = modelo["casos"][k]
    assert not caso.get("laminas") and not caso.get("barras"), "el oráculo sólo lleva cargas nodales"
    for c in caso.get("nodales", []):
        ops.load(c["nudo"] + 1, *c["f"])
    with contextlib.redirect_stdout(io.StringIO()):
        if ops.analyze(1) != 0:
            raise RuntimeError("OpenSees no converge")
    k0 = entrada["balasto"]
    p = [-k0 * ops.nodeDisp(t, 3) for t, _ in puntos]
    return {
        "muros": {w["id"]: [[ops.nodeDisp(n + 1, d) for d in (3, 4, 5)] for n in w["nudos"]] for w in entrada["muros"]},
        "presion": [max(p), min(p)],
        "fz": sum(q * dA for q, (_, dA) in zip(p, puntos)),
    }


def main():
    entrada = json.load(open(os.path.join(AQUI, "opensees-zt2.json"), encoding="utf-8"))
    r = {c["id"]: calcular(entrada, k) for k, c in enumerate(entrada["modelo"]["casos"])}
    ruta = os.path.join(RAIZ, "src", "compilador", "__fixtures__", "opensees-zt2.json")
    json.dump(r, open(ruta, "w", encoding="utf-8", newline=""), indent=1)
    for k, v in r.items():
        print(k, f"presión de {v['presion'][1]:.3f} a {v['presion'][0]:.3f} kPa", f"suma de Fz de los muelles {v['fz']:.6f}")
    print("escrito", ruta)


if __name__ == "__main__":
    main()
