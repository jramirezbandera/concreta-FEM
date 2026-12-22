"""Los pilares del 02A con el armado de CYPECAD en la situación sísmica: ¿qué γc y γs usa?

Aprovechamiento sobre el rayo (N, Mx, My) desde el origen con un modelo de fibras propio
(parábola-rectángulo y acero con rama horizontal), para los esfuerzos pésimos del listado y para los
que da el motor en el mismo pilar. Con 1,5/1,15 y con 1,3/1,0.

    .venv/Scripts/python.exe validacion/sombra/encargo/seccion_sismo.py > validacion/sombra/encargo/out_seccion.txt
"""
import sys
from math import cos, pi, sin

import numpy as np
from scipy.spatial import ConvexHull

sys.stdout.reconfigure(encoding="utf-8")


def aprov(b, barras, N, Mx, My, gc, gs, fck=30.0, fy=500.0, n=50):
    s = (np.arange(n) + 0.5) / n * b - b / 2
    X, Y = np.meshgrid(s, s)
    dA, fc, fyd = (b / n) ** 2, fck / gc, fy / gs
    bx, by, As = np.array(barras).T
    pts = []
    for th in np.linspace(0, 2 * pi, 145):
        c, q = cos(th), sin(th)
        U, ub, h = X * c + Y * q, bx * c + by * q, b / 2 * (abs(c) + abs(q))
        H, d = 2 * h, h - ub.min()
        for x in np.concatenate([np.linspace(0.02, 1, 60) * H, np.linspace(1.02, 4, 40) * H]):
            k = min(0.0035 / x, 0.01 / (d - x) if x < d else 9) if x <= H else 0.002 / (x - 3 / 7 * H)
            e, eb = k * (U - (h - x)), k * (ub - (h - x))
            sc = np.where(e > 0, fc * (1 - (1 - np.clip(e, 0, 0.002) / 0.002) ** 2), 0)
            F = (np.clip(eb * 200000, -fyd, fyd) - np.where(eb > 0, fc, 0)) * As
            pts.append(((sc.sum() * dA + F.sum()) / 1e3, ((sc * Y).sum() * dA + (F * by).sum()) / 1e6, ((sc * X).sum() * dA + (F * bx).sum()) / 1e6))
    esc = np.array([1 / 500, 1 / 60, 1 / 60])
    p = np.array([N, abs(Mx), abs(My)]) * esc
    L = np.linalg.norm(p)
    ec = ConvexHull(np.array(pts) * esc).equations
    nu = ec[:, :3] @ (p / L)
    return L / (-ec[nu > 1e-9, 3] / nu[nu > 1e-9]).min()


def seccion(b, c, esq, medio):
    r, A = b / 2 - c - 6 - esq / 2, pi * esq**2 / 4
    B = [(sx * r, sy * r, A) for sx in (-1, 1) for sy in (-1, 1)]
    if medio:
        a, r = pi * medio**2 / 4, b / 2 - c - 6 - medio / 2
        B += [(0, r, a), (0, -r, a), (r, 0, a), (-r, 0, a)]
    return B


CASOS = [  # pilar, lado, esquinas, intermedias, pésimos del listado (N, Mxx, Myy), su aprovechamiento; el del motor y el suyo
    ("P5 cubierta, pie", 300, 16, 0, (123.2, 8.6, 47.5), 72.7, (118.3, 37.3, 29.6), 132),
    ("P1 cubierta, pie", 300, 16, 0, (63.0, 3.3, 40.7), 70.8, None, None),
    ("P1 planta 4, cabeza", 300, 16, 0, (163.9, 1.4, 53.6), 75.7, None, None),
    ("P5 planta 4, cabeza", 300, 16, 16, (256.4, 60.1, 28.4), 66.9, (254.6, 58.6, 37.7), 108),
    ("P5 planta 3, cabeza", 300, 16, 16, (483.3, 28.9, 84.4), 84.9, (393.1, 70.5, 37.3), 116),
]
print("Pilar | CYPECAD % | con sus esfuerzos: 1,5/1,15 y 1,3/1,0 | motor % (fórmula de §5.8.9(4)) | con los nuestros: 1,5/1,15 y 1,3/1,0")
for nom, b, e, m, E, cy, M, mo in CASOS:
    B = seccion(b, 30, e, m)
    f = lambda T: "—" if T is None else f"{100 * aprov(b, B, *T, 1.5, 1.15):.1f} y {100 * aprov(b, B, *T, 1.3, 1.0):.1f}"
    print(f"{nom} | {cy} | {f(E)} | {mo or '—'} | {f(M)}")
