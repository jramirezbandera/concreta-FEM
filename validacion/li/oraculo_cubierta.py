"""Fase LI, criterio 4 (docs/fem3d/losas-inclinadas.md §6): la cubierta a dos aguas de
validacion/li/opensees-li.json (bun validacion/li/oraculo.ts) en OpenSeesPy 3.8.

El modelo es el analítico del motor, con los nudos ya en el plano de cada faldón (láminas, barras con sus
offsets y modificadores, apoyos y enlaces rígidos) y sus cargas nodales. Aquí se monta con los elementos
de OpenSees:

- láminas: ASDShellQ4 con ElasticMembranePlateSection (no es la DKMQ24 con drilling del motor);
- barras: elasticBeamColumn (Euler–Bernoulli; el modelo va sin cortante) con geomTransf Linear y
  vecxz = vz, los modificadores en la sección y los offsets con nudos auxiliares y rigidLink('beam');
- apoyos: fix; enlaces rígidos (las huellas de los pilares y las caras de las vigas): rigidLink('beam'),
  con Lagrange.

Escribe src/compilador/__fixtures__/opensees-li.json: por modelo y caso, los desplazamientos de todos
los nudos (6 por nudo) y las reacciones de los apoyos (6 por apoyo, en su orden).

Uso: .venv312/Scripts/python.exe validacion/li/oraculo_cubierta.py
"""
import contextlib
import io
import json
import os

import numpy as np
import openseespy.opensees as ops

AQUI = os.path.dirname(os.path.abspath(__file__))
RAIZ = os.path.dirname(os.path.dirname(AQUI))


def calcular(modelo, k):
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
    for m in modelo.get("muelles", []):
        assert len(m["nudos"]) == 1 and not m.get("ejes") and len(m["k"]) == 6
        n = m["nudos"][0]
        t = nudo_nuevo(X[n])
        ops.fix(t, 1, 1, 1, 1, 1, 1)
        mats, dirs = [], []
        for d, kd in enumerate(m["k"]):
            if kd > 0:
                mat += 1
                ops.uniaxialMaterial("Elastic", mat, kd)
                mats.append(mat)
                dirs.append(d + 1)
        ele += 1
        ops.element("zeroLength", ele, t, n + 1, "-mat", *mats, "-dir", *dirs)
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
    ops.reactions()
    u = [ops.nodeDisp(i + 1, d) for i in range(len(nudos)) for d in range(1, 7)]
    r = [ops.nodeReaction(a["nudo"] + 1, d) for a in modelo.get("apoyos", []) for d in range(1, 7)]
    return {"u": u, "reacciones": r}


def main():
    entrada = json.load(open(os.path.join(AQUI, "opensees-li.json"), encoding="utf-8"))
    r = {}
    for nombre, modelo in entrada.items():
        r[nombre] = {c["id"]: calcular(modelo, k) for k, c in enumerate(modelo["casos"])}
        for k, v in r[nombre].items():
            print(nombre, k, f"|u| max {max(abs(x) for x in v['u']):.6e}", f"suma Fz {sum(v['reacciones'][2::6]):.6f}")
    ruta = os.path.join(RAIZ, "src", "compilador", "__fixtures__", "opensees-li.json")
    json.dump(r, open(ruta, "w", encoding="utf-8", newline=""))
    print("escrito", ruta)


if __name__ == "__main__":
    main()
