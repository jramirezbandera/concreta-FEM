"""
CO1-b (docs/fem3d/comprobaciones.md §8.42): el cortante de un pilar circular con las definiciones del
CE (Anejo 19 §6.2) aplicadas al círculo, escrito aparte de `seccionesCortanteCircular`.

    python3 validacion/co/oraculo_cortante_circular.py     escribe validacion/co/oraculo-cortante-circular.json

Sin dependencias (sólo `math`). Lo que hace, por fuerza bruta y no con el razonamiento del programa (que
la peor orientación está en un giro en que una barra cruza el diámetro neutro):
  - gira el anillo en 20 000 pasos de un periodo (2π/n), más dos giros a 1e-9 rad de cada cruce, y en
    cada giro toma las barras por debajo del centro (y > 0) como armadura de tracción (§6.2.2(1));
  - d, de la fibra comprimida a su centro de gravedad; z = 0,9·d (§6.2.3(1));
  - bw, la menor anchura del círculo entre los cordones (a d − z y a d), barriendo 2 000 cuerdas;
  - VRd,c (§6.2.2(1), ec. 6.2.a y 6.2.b, con la constante de vmín del módulo, 0,051/γc, CO3-4), VRd,s y
    VRd,máx (§6.2.3(3)) con cot θ = 2, σcp = NEd/Ac con el área del círculo y el tope de 0,2·fcd, y el
    cerco circular por π/2 el área de su barra (el CE no lo trata);
  - de todos los giros, el menor VRd = máx(VRd,c, mín(VRd,s, VRd,máx)) y el menor VRd,máx;
  - las áreas de barra, π·Ø²/4 (el módulo, las tabuladas a la décima de mm²), y fcd = fck/1,5 sin
    redondear (el módulo, 16,7 con fck = 25): la comparación lleva esos redondeos.
"""

import io
import json
import math
import os

GC = 1.5
GS = 1.15
COT = 2.0


def area(d):
    return math.pi * d * d / 4


def resistencias(D, fck, fyk, cerco, sep, diam, N, d, bw, m):
    z = 0.9 * d
    fcd = fck / GC
    fyd = fyk / GS
    As = m * area(diam)
    k = min(1 + math.sqrt(200 / d), 2)
    rho = min(As / (bw * d), 0.02)
    scp = min(-N * 1000 / (math.pi * D * D / 4), 0.2 * fcd)
    v1 = 0.18 / GC * k * (100 * rho * fck) ** (1 / 3)
    v2 = 0.051 / GC * k ** 1.5 * math.sqrt(fck)
    VRdc = max((max(v1, v2) + 0.15 * scp) * bw * d, 0) / 1000
    Asw = math.pi / 2 * area(cerco) / sep if sep > 0 else 0
    VRds = Asw * z * fyd * COT / 1000
    nu1 = 0.6 * (1 - fck / 250)
    acw = min(1 + scp / fcd, 1.25) if scp > 0 else 1
    VRdmax = acw * nu1 * fcd * bw * z / (COT + 1 / COT) / 1000
    VRd = max(VRdc, min(VRds, VRdmax)) if sep > 0 else VRdc
    return VRd, VRdmax


def giros(n, pasos):
    paso = 2 * math.pi / n
    for i in range(1, pasos):
        yield paso * i / pasos
    # Junto a cada cruce de una barra por el diámetro neutro (cos = 0)
    for k in range(n):
        base = math.pi / 2 - 2 * math.pi * k / n
        for s in (-1e-9, 1e-9):
            yield base + s
            yield -base + s


def cortante(D, fck, fyk, rec, cerco, sep, n, diam, N):
    rs = D / 2 - (rec + cerco + diam / 2)
    peor = (math.inf, math.inf)
    manda = None
    dmin = math.inf
    for a0 in giros(n, 20000):
        t = [rs * math.cos(a0 + 2 * math.pi * k / n) for k in range(n)]
        t = [y for y in t if y > 0]
        d = D / 2 + sum(t) / len(t)
        dmin = min(dmin, d)
        z = 0.9 * d
        bw = min(2 * math.sqrt(max(s * (D - s), 0)) for s in (d - z + z * j / 2000 for j in range(2001)))
        VRd, VRdmax = resistencias(D, fck, fyk, cerco, sep, diam, N, d, bw, len(t))
        if VRd < peor[0]:
            manda = {"d": d, "bw": bw, "nTraccion": len(t)}
        peor = (min(peor[0], VRd), min(peor[1], VRdmax))
    return {"rs": rs, "dMinimo": dmin, "manda": manda, "VRd": peor[0], "VRdmax": peor[1]}


CASOS = [
    # id, D, fck, fyk, recubrimiento, Ø cerco, separación, n, Ø, N (kN, tracción +)
    ("D600-10x16-comp", 600, 25, 500, 30, 6, 150, 10, 16, -1000),
    ("D600-10x16-trac", 600, 25, 500, 30, 6, 150, 10, 16, 200),
    ("D600-10x16-sin", 600, 25, 500, 30, 6, 0, 10, 16, -500),
    ("D400-6x16", 400, 25, 500, 30, 6, 100, 6, 16, -900),
    ("D400-7x16", 400, 30, 500, 30, 8, 150, 7, 16, -400),
    ("D300-6x12", 300, 25, 500, 25, 6, 150, 6, 12, -300),
    ("D500-8x20", 500, 30, 500, 35, 8, 100, 8, 20, -1500),
    ("D800-16x25", 800, 35, 500, 40, 10, 200, 16, 25, -3000),
    ("D350-4x16", 350, 25, 500, 30, 6, 120, 4, 16, 0),
    ("D450-5x20", 450, 25, 400, 30, 8, 0, 5, 20, 50),
    ("D450-5x20-comp", 450, 25, 500, 30, 8, 0, 5, 20, -800),
    ("D500-9x16", 500, 30, 500, 30, 8, 0, 9, 16, -200),
]


def main():
    casos = []
    for c in CASOS:
        cid, D, fck, fyk, rec, cerco, sep, n, diam, N = c
        r = cortante(D, fck, fyk, rec, cerco, sep, n, diam, N)
        casos.append({"id": cid, "D": D, "fck": fck, "fyk": fyk, "recubrimiento": rec, "cerco": cerco, "separacion": sep, "anillo": [n, diam], "N": N, **r})
    ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "oraculo-cortante-circular.json")
    with io.open(ruta, "w", encoding="utf-8", newline="") as f:
        json.dump({"casos": casos}, f, ensure_ascii=False, indent=1)
        f.write("\n")
    for c in casos:
        m = c["manda"]
        print("%-18s dmin=%7.2f  manda: d=%7.2f bw=%7.2f m=%d  VRd=%7.2f VRdmax=%7.2f" % (c["id"], c["dMinimo"], m["d"], m["bw"], m["nTraccion"], c["VRd"], c["VRdmax"]))


if __name__ == "__main__":
    main()
