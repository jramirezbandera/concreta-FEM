"""
Fase PA (docs/fem3d/comprobaciones.md §8.51): la placa de un pilar de acero como área cargada del
punzonamiento, frente a cuentas que no son del programa.

    python validacion/co/oraculo_placa.py     escribe validacion/co/oraculo-placa.json

Sin dependencias. El punzonamiento, con las fórmulas de `oraculo_punzonamiento.py` y la placa como área.
Lo de la placa, por fuerza bruta:
  - c, la mayor distancia de un punto de la placa a la chapa del perfil, con una retícula de puntos de la
    placa y los rectángulos (o el anillo) del perfil; en un perfil rectangular, sin las esquinas de la
    placa (los puntos con la x y la y fuera de la caja), como la T equivalente del CE Anejo 26 §6.2.5;
  - p, la presión lineal α + β·x + γ·y en equilibrio con V y con la parte k de sus momentos, con las
    integrales hechas en una retícula, en lo que queda de la placa dentro de la losa;
  - t, de la flexión elástica de una banda de 1 mm en voladizo c: p·c²/2 = t²/6·fy/1,05, por bisección.
"""

import io
import json
import math
import os

from oraculo_punzonamiento import BASE, calcular, k_tabla

GAMMA_M0 = 1.05

# Medidas de catálogo (mm): h, b, tw, tf
PERFILES = {
    "HEB200": ("I", 200, 200, 9, 15),
    "HEB300": ("I", 300, 300, 11, 19),
    "IPE300": ("I", 300, 150, 7.1, 10.7),
    "SHS200x8": ("tubo", 200, 200, 8, 8),
    "CHS219.1x8": ("redondo", 219.1, 219.1, 8, 8),
}


def fy(grado, t):
    return {"S275": 275, "S355": 355}[grado] - (30 if t > 63 else 20 if t > 40 else 10 if t > 16 else 0)


def distancia_maxima(perfil, a, b, paso=1.0):
    forma, h, bf, tw, tf = PERFILES[perfil]
    if forma == "I":
        rs = [(h / 2 - tf, h / 2, -bf / 2, bf / 2), (-h / 2, -h / 2 + tf, -bf / 2, bf / 2), (-h / 2, h / 2, -tw / 2, tw / 2)]
    elif forma == "tubo":
        rs = [(h / 2 - tf, h / 2, -bf / 2, bf / 2), (-h / 2, -h / 2 + tf, -bf / 2, bf / 2), (-h / 2, h / 2, bf / 2 - tw, bf / 2), (-h / 2, h / 2, -bf / 2, -bf / 2 + tw)]
    mayor = 0.0
    for i in range(int(a / 2 / paso) + 1):
        x = min(i * paso, a / 2)
        for j in range(int(b / 2 / paso) + 1):
            y = min(j * paso, b / 2)
            if forma == "redondo":
                r = math.hypot(x, y)
                d = max(0, r - h / 2, h / 2 - tw - r)
            else:
                if x > h / 2 and y > bf / 2:
                    continue
                d = min(math.hypot(max(0, x0 - x, x - x1), max(0, y0 - y, y - y1)) for x0, x1, y0, y1 in rs)
            mayor = max(mayor, d)
    return mayor


def presion(V, ex, ey, x0, x1, y0, y1, n=400):
    """N, mm: el mayor valor de α + β·(x − xc) + γ·(y − yc) en el rectángulo."""
    k1, k2 = k_tabla((x1 - x0) / (y1 - y0)), k_tabla((y1 - y0) / (x1 - x0))
    xs = [x0 + (i + 0.5) * (x1 - x0) / n for i in range(n)]
    ys = [y0 + (i + 0.5) * (y1 - y0) / n for i in range(n)]
    xc, yc = sum(xs) / n, sum(ys) / n
    dA = (x1 - x0) * (y1 - y0) / n / n
    A = n * n * dA
    Ix = n * dA * sum((x - xc) ** 2 for x in xs)
    Iy = n * dA * sum((y - yc) ** 2 for y in ys)
    N = 1000 * V
    bx, gy = k1 * N * (ex - xc) / Ix, k2 * N * (ey - yc) / Iy
    return max(N / A + bx * (x - xc) + gy * (y - yc) for x in (x0, x1) for y in (y0, y1))


def espesor(p, c, grado, t):
    lo, hi = 0.0, 1000.0
    f = fy(grado, t) / GAMMA_M0
    for _ in range(100):
        m = (lo + hi) / 2
        if m * m / 6 * f < p * c * c / 2:
            lo = m
        else:
            hi = m
    return hi


CASOS = [
    {"id": "heb200-centrada", "perfil": "HEB200", "placa": [400, 400, 25]},
    {"id": "heb300-excentrica", "perfil": "HEB300", "placa": [450, 400, 30], "e1": 90, "e2": 40, "V": 500},
    {"id": "ipe300-s355", "perfil": "IPE300", "grado": "S355", "placa": [500, 350, 45], "V": 450, "e1": 60},
    {"id": "tubo-cuadrado", "perfil": "SHS200x8", "placa": [350, 350, 20], "h": 300},
    {"id": "tubo-redondo", "perfil": "CHS219.1x8", "placa": [350, 350, 40], "h": 300, "V": 500},
    {"id": "heb200-cercos", "perfil": "HEB200", "placa": [350, 350, 30], "V": 600, "cercos": [10, 3, 125]},
    {"id": "heb200-borde-cortada", "perfil": "HEB200", "placa": [400, 400, 25], "posicion": "borde", "borde": 120, "V": 150},
]


def main():
    casos = []
    for c in CASOS:
        c = {**BASE, "posicion": "interior", "grado": "S275", **c}
        a, b, t = c["placa"]
        x1 = a / 2
        if c["posicion"] == "borde":
            # El borde de la losa, a `borde` mm del eje en +x: la placa se corta en él (sin momentos)
            x1 = min(x1, c["borde"])
            r = calcular({**c, "c1": a / 2 + x1, "c2": b})
        else:
            r = calcular({**c, "c1": a, "c2": b})
        p = presion(c["V"], c.get("e1", 0), c.get("e2", 0), -a / 2, x1, -b / 2, b / 2)
        cc = distancia_maxima(c["perfil"], a, b)
        casos.append({**c, **{k: r[k] for k in ("u1", "beta", "vEd", "vRdc", "vEd0")}, **({"vRdcs": r["vRdcs"]} if "vRdcs" in r else {}), "p": p, "c": cc, "t": espesor(p, cc, c["grado"], t)})
    ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "oraculo-placa.json")
    with io.open(ruta, "w", encoding="utf-8", newline="") as f:
        f.write(json.dumps({"casos": casos}, indent=1, ensure_ascii=False) + "\n")
    for c in casos:
        print(c["id"], round(c["p"], 3), round(c["c"], 1), round(c["t"], 1), round(c["vEd"] / c["vRdc"], 3))


if __name__ == "__main__":
    main()
