"""
CO2-o: oráculo de la flexión esviada de una viga (armadura distinta arriba y abajo), por fibras y sin
nada del código: para cada giro de la fibra neutra se busca la profundidad que equilibra N y se corta la
curva (My, Mz) con la dirección del momento. Parábola-rectángulo de fck <= 50 con sus pivotes en el
hormigón (3,5 por mil y, comprimida entera, 2 por mil a 3/7), acero con rama horizontal, y el hormigón
que ocupan las barras comprimidas, descontado.

    .venv/Scripts/python.exe validacion/co/oraculo_viga_esviada.py > src/comprobaciones/__fixtures__/oraculo-viga-esviada.json
"""
import json
import numpy as np

ES = 200000.0


def barras(b, c, cerco, grupos, h, lado):
    r = []
    for k, (n, d) in enumerate(grupos):
        e = c + cerco + d / 2
        w = b / 2 - e
        t = n - 1 if k == 0 else n + 1
        for i in range(n):
            j = i if k == 0 else i + 1
            r.append((lado * (h / 2 - e), -w + 2 * w * j / t if t else 0.0, np.pi * d * d / 4))
    return r


def resistencia(x, N, My, Mz, m=120):
    b, h, fcd, fyd = x["b"], x["h"], x["fck"] / 1.5, 500 / 1.15
    v, w = np.meshgrid((np.arange(m) + 0.5) / m * h - h / 2, (np.arange(m) + 0.5) / m * b - b / 2, indexing="ij")
    v, w, dA = v.ravel(), w.ravel(), b * h / m / m
    B = np.array(barras(b, x["c"], x["cerco"], x["inf"], h, -1) + barras(b, x["c"], x["cerco"], x["sup"], h, 1))

    def hormigon(e):
        e = np.clip(e, 0, 0.002)
        return fcd * (1 - (1 - e / 0.002) ** 2)

    def esfuerzos(t, p):
        n = np.array([np.cos(t), np.sin(t)])
        H = abs(h * n[0]) + abs(b * n[1])
        eps = lambda a, q: (0.0035 * (p - (H / 2 - a * n[0] - q * n[1])) / p) if p <= H else 0.002 * (p - (H / 2 - a * n[0] - q * n[1])) / (p - 3 * H / 7)
        s = hormigon(eps(v, w)) * dA
        eb = eps(B[:, 0], B[:, 1])
        f = B[:, 2] * (np.clip(ES * eb, -fyd, fyd) - hormigon(eb))
        return np.array([s.sum() + f.sum(), (s * v).sum() + (f * B[:, 0]).sum(), (s * w).sum() + (f * B[:, 1]).sum()]) / np.array([1e3, 1e6, 1e6])

    puntos = []
    for t in np.linspace(0, np.pi, 91):
        a, z = 1e-3, 50 * h
        for _ in range(60):
            p = np.sqrt(a * z)
            if esfuerzos(t, p)[0] < N:
                a = p
            else:
                z = p
        puntos.append(esfuerzos(t, z)[1:])
    P = np.array(puntos)
    g = My * P[:, 1] - Mz * P[:, 0]
    i = int(np.argmax(g >= 0))
    if i == 0:
        q = P[0]
    else:
        q = P[i - 1] + (P[i] - P[i - 1]) * (-g[i - 1] / (g[i] - g[i - 1]))
    return float((q[0] * My + q[1] * Mz) / np.hypot(My, Mz))


base = {"b": 300, "h": 300, "fck": 30, "c": 30, "cerco": 6}
casos = [
    ({**base, "inf": [[2, 12]], "sup": [[4, 12]]}, 0, -42.1, 11.6),
    ({**base, "inf": [[2, 12]], "sup": [[4, 12]]}, 0, 20, 12),
    ({**base, "inf": [[2, 16]], "sup": [[2, 12], [2, 16]]}, -30, -30, 25),
    ({**base, "inf": [[2, 12]], "sup": [[4, 12]]}, 0, 0, 15),
    ({"b": 300, "h": 500, "fck": 25, "c": 35, "cerco": 8, "inf": [[4, 20]], "sup": [[2, 12]]}, 0, 150, 40),
    ({"b": 300, "h": 500, "fck": 25, "c": 35, "cerco": 8, "inf": [[4, 20]], "sup": [[2, 12]]}, -100, -40, 60),
    ({"b": 600, "h": 300, "fck": 30, "c": 30, "cerco": 8, "inf": [[6, 16]], "sup": [[4, 12], [3, 16]]}, 0, 80, 90),
]
print(json.dumps([{"seccion": s, "N": n, "My": my, "Mz": mz, "MRd": round(resistencia(s, n, my, mz), 4)} for s, n, my, mz in casos], indent=1))
