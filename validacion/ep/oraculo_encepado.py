"""
Fase EP (docs/fem3d/encepados.md §7): el encepado de un pilar y su micropilote, frente a cuentas que no son
del programa.

    python validacion/ep/oraculo_encepado.py     escribe validacion/ep/oraculo-encepado.json

Sin dependencias.
  - Las reacciones: el encepado, un sólido rígido sobre n muelles iguales. Se resuelve su equilibrio (axil y
    los dos momentos: un sistema de 3 × 3, o de 2 × 2 con dos micropilotes), combinación a combinación, y no
    con la fórmula de Navier.
  - El área del encepado de tres, por el polígono de recortar un triángulo por sus vértices.
  - Los tirantes, por el momento de las reacciones en la sección a un cuarto del pilar desde su eje, entre el
    brazo z = 0,85 d; con tres, equilibrando en planta la horizontal de la biela con dos tirantes a 60 grados.
  - El micropilote: el fuste, integrado cada centímetro; el tope y la tracción, con las fórmulas de la Guía
    de Fomento de 2005 escritas aparte; y su peso, también cada centímetro.
"""

import json
import math
import os

FACTORES = [("ELU-PT", (1.35, 1.5, 0.0)), ("ELU-PT", (1.35, 0.0, 1.5)), ("ELU-PT", (0.8, 0.0, 1.5)), ("ELU-PT", (1.35, 1.05, 1.5)), ("ELU-ACC", (1.0, 0.5, 1.0))]


def resolver(A, b):
    n = len(b)
    M = [list(f) + [b[i]] for i, f in enumerate(A)]
    for i in range(n):
        p = max(range(i, n), key=lambda k: abs(M[k][i]))
        M[i], M[p] = M[p], M[i]
        for k in range(n):
            if k != i:
                f = M[k][i] / M[i][i]
                M[k] = [x - f * y for x, y in zip(M[k], M[i])]
    return [M[i][n] / M[i][i] for i in range(n)]


def posiciones(n, s, sx, giro):
    if n == 2:
        p = [(-s / 2, 0), (s / 2, 0)]
    elif n == 3:
        r = s / math.sqrt(3)
        p = [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a))) for a in (90, 210, 330)]
    elif n == 4:
        p = [(-s / 2, -s / 2), (s / 2, -s / 2), (-s / 2, s / 2), (s / 2, s / 2)]
    else:
        p = [(x, y) for y in (-s, 0, s) for x in (-sx / 2, sx / 2)]
    return [(-y, x) for x, y in p] if giro == 90 else p


def reacciones(p, N, Mx, My):
    """R = a + b·x + c·y (la cabeza plana) con ΣR = N, Σ R·x = My y Σ R·y = −Mx (la fuerza hacia abajo en y da Mx = −N·y)."""
    usa = [lambda q: 1.0]
    dcha = [N]
    if max(abs(q[0]) for q in p) > 1e-9:
        usa.append(lambda q: q[0])
        dcha.append(My)
    if max(abs(q[1]) for q in p) > 1e-9:
        usa.append(lambda q: q[1])
        dcha.append(-Mx)
    A = [[sum(f(q) * g(q) for q in p) for g in usa] for f in usa]
    c = resolver(A, dcha)
    return [sum(k * f(q) for k, f in zip(c, usa)) for q in p]


def area(P):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1]))) / 2


def recortar(P, nx, ny, d):
    r = []
    for a, b in zip(P, P[1:] + P[:1]):
        da, db = nx * a[0] + ny * a[1] - d, nx * b[0] + ny * b[1] - d
        if da <= 0:
            r.append(a)
        if da * db < 0:
            t = da / (da - db)
            r.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
    return r


def planta(n, s, sx, dp, b, c):
    """El área del encepado, m²: el borde a max(D/2 + 25 cm, ...) del eje, redondeado a 5 cm."""
    e = E_MIN(dp)
    r5 = lambda x: math.ceil(x / 0.05 - 1e-9) * 0.05
    if n == 3:
        e = r5(e)
        P = [(-99, -99), (99, -99), (99, 99), (-99, 99)]
        for a in (270, 30, 150):
            P = recortar(P, math.cos(math.radians(a)), math.sin(math.radians(a)), s / (2 * math.sqrt(3)) + e)
        for a in (90, 210, 330):
            P = recortar(P, math.cos(math.radians(a)), math.sin(math.radians(a)), s / math.sqrt(3) + e)
        return area(P)
    ex, ey = {2: (s, 0), 4: (s, s), 6: (sx, 2 * s)}[n]
    return r5(ex + 2 * e) * (r5(max(b, c, dp) + 2 * e) if n == 2 else r5(ey + 2 * e))


def E_MIN(dp):
    """La distancia del eje al borde de la práctica (EHE 58.8.2): 25 cm libres, y no menos de 1,5 D ni de 30 cm."""
    return max(0.25 + dp / 2, 1.5 * dp, 0.3)


CASOS = [
    dict(nombre="dos", n=2, s=0.8, giro=0, h=0.7, b=0.35, c=0.35, placa=250, cargas=[(420, 0, 9, 4, 0), (130, 0, 3, 1, 0), (5, 14, 0, 2, 11)]),
    dict(nombre="dos-girado", n=2, s=0.9, giro=90, h=0.8, b=0.4, c=0.3, placa=300, cargas=[(500, 2, 5, 4, 3), (160, 1, 2, 2, 1), (-20, 6, 18, 25, 2)]),
    dict(nombre="tres", n=3, s=0.75, giro=0, h=0.6, b=0.3, c=0.3, placa=250, cargas=[(600, 4, 6, 8, 5), (200, 1, 2, 3, 2), (-40, 20, 10, 30, 45)]),
    dict(nombre="tres-girado", n=3, s=1.0, giro=90, h=0.75, b=0.4, c=0.4, placa=300, cargas=[(900, 4, 6, 8, 5), (300, 1, 2, 3, 2), (60, 30, 12, 40, 70)]),
    dict(nombre="cuatro", n=4, s=0.9, giro=0, h=0.8, b=0.45, c=0.35, placa=300, cargas=[(1100, 10, 4, 12, 20), (400, 3, 1, 4, 6), (30, 45, 25, 60, 90)]),
    dict(nombre="seis", n=6, s=0.8, sx=1.2, giro=0, h=1.1, b=0.5, c=0.5, placa=350, cargas=[(1900, 12, 9, 15, 25), (650, 4, 3, 5, 8), (-80, 60, 70, 120, 140)]),
    dict(nombre="seis-girado", n=6, s=0.75, sx=0.75, giro=90, h=1.0, b=0.5, c=0.4, placa=300, cargas=[(1500, 12, 9, 15, 25), (500, 4, 3, 5, 8), (0, 50, 40, 90, 70)]),
]
PERFORACION = 0.18
FCK, FYK, REC, TIERRAS, GAMMA_T, PHI = 30, 500, 50, 0.5, 18, 16


def encepado(k):
    n, s, sx, giro, h = k["n"], k["s"], k.get("sx", k["s"]), k["giro"], k["h"]
    # b y c, los lados del pilar según x e y de su sección; en los ejes del encepado, girados
    bx, by = (k["c"], k["b"]) if giro == 90 else (k["b"], k["c"])
    A = planta(n, s, sx, PERFORACION, bx, by)
    P = 25 * A * h + GAMMA_T * A * TIERRAS
    p = posiciones(n, s, sx, giro)
    maxima = [-1e9] * n
    minima = [1e9] * n
    axil = -1e9
    lado = 0.0
    for sit, f in FACTORES:
        N, Hx, Hy, Mx, My = (sum(g * c[i] for g, c in zip(f, k["cargas"])) for i in range(5))
        # A la cara de abajo: el momento de H a la altura h (r × F, con r hacia arriba)
        mx, my = Mx - h * Hy, My + h * Hx
        R = reacciones(p, N, mx, my)
        for i in range(n):
            maxima[i] = max(maxima[i], R[i] + (1.35 if sit == "ELU-PT" else 1) * P / n)
            minima[i] = min(minima[i], R[i] + (0.8 if sit == "ELU-PT" else 1) * P / n)
        axil = max(axil, N)
        t = max(0.05, 0.15 * PERFORACION)
        lado = max(lado, abs(my if giro == 90 else mx) + t * abs(N)) if n == 2 else 0.0
    R = max(maxima)
    d = h - REC / 1000 - PHI / 2000
    z = 0.85 * d
    q = posiciones(n, s, sx, 0)
    r = max(math.hypot(*x) for x in q)
    col = bx if n == 2 else min(bx, by)
    a = r - col / 4
    F = R / math.sin(math.atan2(z, a))
    sigma = F / (k["placa"] ** 2) * 1000
    # 0,60 ν' fcd
    limite = 0.6 * (1 - FCK / 250) * FCK / 1.5
    if n == 3:
        # La horizontal de la biela, con dos tirantes a 30 grados de ella
        H = R * a / z
        T = [resolver([[math.cos(math.radians(30)), math.cos(math.radians(30))], [math.sin(math.radians(30)), -math.sin(math.radians(30))]], [H, 0])[0]]
    else:
        T = [R * (max(x[0] for x in q) - bx / 4) / z]
        if n > 2:
            T.append(R * (max(x[1] for x in q) - by / 4) / z)
    As = [t * 1000 / 400 for t in T]
    return dict(peso=P, maxima=maxima, minima=minima, axil=axil, lado=lado, sigma=sigma, limite=limite, As=As)


# ─── El micropilote ─────────────────────────────────────────────────────────────────────────────
CAPAS = [
    [dict(espesor=2, rflim=0, nspt=20), dict(espesor=6, rflim=0.08, nspt=25), dict(espesor=20, rflim=0.15, nspt=40)],
    [dict(espesor=4.35, rflim=0.045, nspt=18), dict(espesor=30, rflim=0.095, nspt=30)],
]
MICROS = [
    dict(capas=0, de=88.9, e=9, L=12, cabeza=0.8, nf=5, fe=1.5),
    dict(capas=0, de=60.3, e=5.5, L=7.5, cabeza=0.6, nf=3, fe=1.5),
    dict(capas=1, de=114.3, e=9, L=15, cabeza=3.2, nf=6, fe=1.5),
    dict(capas=1, de=101.6, e=7, L=9, cabeza=0.9, nf=40, fe=1.3),
]


def micropilote(m):
    D = PERFORACION
    paso = 0.001
    k = int(round(m["L"] / paso))
    fuste = peso = 0.0
    for i in range(k):
        x = m["cabeza"] + (i + 0.5) * paso
        fondo = 0
        for c in CAPAS[m["capas"]]:
            fondo += c["espesor"]
            if x < fondo:
                fuste += math.pi * D * paso * c["rflim"] * 1000 / 1.65
                break
        peso += math.pi * D * D / 4 * paso * (25 if x < m["nf"] else 15)
    de, di = m["de"], m["de"] - 2 * m["e"]
    tubo = math.pi * (de**2 - di**2) / 4
    neto = math.pi * ((de - 1.2) ** 2 - di**2) / 4
    fy = 551
    # Sin pandeo (terreno firme): el tope por 1,2 Fe; Fe, 1,5 con el nivel freático por encima del pie y 1,3 si no (sin revestir ni lodos)
    bruto = 0.85 * (math.pi * (1000 * D) ** 2 / 4 - tubo) * 30 / 1.5 / 1000 + neto * min(fy / 1.1, 400) / 1000
    return dict(fuste=fuste, bruto=bruto, tubo=neto * fy / 1.1 / 1.1 / 1000, arranque=0.6 * fuste + peso / 1.2)


if __name__ == "__main__":
    salida = dict(
        datos=dict(perforacion=1000 * PERFORACION, fck=FCK, fyk=FYK, recubrimiento=REC, tierras=TIERRAS, pesoEspecifico=GAMMA_T, phi=PHI, factores=[dict(situacion=s, f=f) for s, f in FACTORES]),
        encepados=[dict(k, resultado=encepado(k)) for k in CASOS],
        capas=CAPAS,
        micropilotes=[dict(m, resultado=micropilote(m)) for m in MICROS],
    )
    ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "oraculo-encepado.json")
    with open(ruta, "w", encoding="utf8", newline="\n") as f:
        json.dump(salida, f, indent=1, ensure_ascii=False)
        f.write("\n")
    for k in salida["encepados"]:
        print(k["nombre"], {a: (round(b, 2) if isinstance(b, float) else [round(x, 1) for x in b]) for a, b in k["resultado"].items()})
    for m in salida["micropilotes"]:
        print(m["de"], m["L"], {a: round(b, 1) for a, b in m["resultado"].items()})
