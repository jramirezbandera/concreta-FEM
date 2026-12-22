"""SM-1: oráculo independiente de la flexión esviada de un pilar rectangular (`flexionEsviada.ts`).

Otro método que el del programa: fibras cuadradas (no se integra por cuerdas) y, para cada axil y cada
dirección del momento, se buscan la inclinación y la profundidad de la fibra neutra que dan ese axil y esa
dirección (allí, una superficie tabulada). Las hipótesis, las mismas: parábola-rectángulo, pivotes B y C,
acero con rama horizontal y el hormigón que ocupan las barras comprimidas, descontado.

    .venv/Scripts/python.exe validacion/co/oraculo_esviada.py     escribe src/comprobaciones/__fixtures__/oraculo-esviada.json
"""
import json
import math
import os

import numpy as np
from scipy.optimize import brentq

AQUI = os.path.dirname(os.path.abspath(__file__))
N_FIBRAS = 200


def estado(c, th, x):
    b, h, fck, gc, gs = c["b"], c["h"], c["fck"], c["gc"], c["gs"]
    fcd, fyd, e2, eu = fck / gc, 500 / gs, 0.002, 0.0035
    nv, nw = math.cos(th), math.sin(th)
    H = h * nv + b * nw
    v = (np.arange(N_FIBRAS) + 0.5) / N_FIBRAS * h - h / 2
    w = (np.arange(N_FIBRAS) + 0.5) / N_FIBRAS * b - b / 2
    V, W = np.meshgrid(v, w)
    dA = b * h / N_FIBRAS**2

    def eps(y):
        return eu * (x - y) / x if x <= H else e2 * (x - y) / (x - 3 * H / 7)

    def sig(e):
        return np.where(e <= 0, 0, np.where(e >= e2, fcd, fcd * (1 - (1 - np.clip(e, 0, e2) / e2) ** 2)))

    s = sig(eps(H / 2 - (V * nv + W * nw))) * dA
    bv, bw, ar = (np.array(z) for z in zip(*barras(c)))
    e = eps(H / 2 - (bv * nv + bw * nw))
    f = ar * (np.clip(200000 * e, -fyd, fyd) - sig(e))
    return (s.sum() + f.sum()) / 1e3, ((s * V).sum() + (f * bv).sum()) / 1e6, ((s * W).sum() + (f * bw).sum()) / 1e6


def barras(c):
    a = lambda o: math.pi * o * o / 4
    d = c["rec"] + c["cerco"] + c["esq"] / 2
    v, w = c["h"] / 2 - d, c["b"] / 2 - d
    B = [(i * v, j * w, a(c["esq"])) for i in (-1, 1) for j in (-1, 1)]
    for i in (-1, 1):
        B += [(i * v, -w + 2 * w * k / (c["nB"] + 1), a(c["oB"])) for k in range(1, c["nB"] + 1)]
        B += [(-v + 2 * v * k / (c["nH"] + 1), i * w, a(c["oH"])) for k in range(1, c["nH"] + 1)]
    return B


def resistente(c, N, beta):
    """MRd con el axil N (compresión +) y el momento a `beta` grados de My (hacia Mz)."""
    H = c["h"] + c["b"]
    def en(th):
        x = brentq(lambda x: estado(c, th, x)[0] - N, 1e-3, 60 * H, xtol=1e-3)
        return estado(c, th, x)
    t = math.radians(beta)
    g = lambda th: math.atan2(*reversed(en(th)[1:])) - t
    th = 0 if beta == 0 else math.pi / 2 if beta == 90 else brentq(g, 0, math.pi / 2, xtol=1e-4)
    return math.hypot(*en(th)[1:])


SECC = [
    dict(b=300, h=300, fck=30, rec=30, cerco=6, esq=16, nB=0, oB=0, nH=0, oH=0),
    dict(b=300, h=300, fck=30, rec=30, cerco=6, esq=16, nB=1, oB=16, nH=1, oH=16),
    dict(b=250, h=600, fck=25, rec=35, cerco=8, esq=20, nB=0, oB=0, nH=3, oH=16),
]
casos = []
for s in SECC:
    for gc, gs in ((1.5, 1.15), (1.3, 1.0)):
        c = dict(s, gc=gc, gs=gs)
        NRd = c["b"] * c["h"] * c["fck"] / gc / 1e3
        for n in (-0.08, 0.05, 0.3, 0.7):
            for beta in (0, 20, 45, 75, 90):
                casos.append(dict(c, N=round(n * NRd, 1), beta=beta, MRd=round(float(resistente(c, round(n * NRd, 1), beta)), 4)))
with open(os.path.join(AQUI, "..", "..", "src", "comprobaciones", "__fixtures__", "oraculo-esviada.json"), "w", encoding="utf-8", newline="\n") as f:
    f.write("[\n" + ",\n".join(json.dumps(c) for c in casos) + "\n]\n")
print(len(casos), "casos")
