"""
Fase ZC (docs/fem3d/comprobaciones.md §8.38): la zapata combinada frente a cuentas propias.

    python3 validacion/co/oraculo_combinada.py     escribe validacion/co/oraculo-combinada.json

Sin dependencias. Cada caso es una zapata rectangular en sus ejes (x a lo largo, del primer pilar al
último; y a 90°) con sus pilares (s, t, lados ax y ay) y una carga de cálculo por pilar en su base
[Hx, Hy, N, Mx, My] (N > 0 comprime; los momentos, vectores). El modelo es el de la decisión ZC-d:

  - la presión del terreno, lineal bajo la zapata rígida y sin su peso: p(x) = a + b·x tal que
    ∫p = ΣN y ∫p·x = Σ(N·x_i + My_i + h·Hx_i) (momentos respecto a la cara inferior), que aquí se
    resuelven como un sistema 2 × 2 con las integrales numéricas de 1 y de x, no con la fórmula;
  - a lo largo, una viga cargada por la presión y por los pilares (N y My + h·Hx en su eje):
    M(x) = ∫ p(ξ)·(x − ξ) dξ − Σ N_i·(x − x_i) + Σ (My_i + h·Hx_i), con la integral por Simpson y
    los pilares de la izquierda de x; V(x) = ∫ p − Σ N_i. M > 0 tracciona la cara inferior;
  - a lo ancho, bajo cada pilar, una banda que vuela desde sus caras con q(y) = a' + b'·y tal que
    ∫q = N y ∫q·y = N·t − (Mx − h·Hy), resuelto igual; Mt = ∫ q·(w − cara) del lado de cada borde,
    Td = (∫_{eje}^{borde} q·(w − eje) − 0,25·ay·∫_{eje}^{borde} q) / (0,85·d) y Vt = ∫ q a dy de la cara;
  - la flexión resistente con el diagrama parábola-rectángulo (`oraculo_seccion.momento`), VRd,c del
    CE A19 §6.2.2 (6.2), el punzonamiento en los perímetros a a ≤ 2d (CE A19 §6.4.4(2), vRd = vRd,c·2d/a,
    ρ = √(ρx·ρy), β = 1 + 1,8·√[(ex/(ay + 2a))² + (ey/(ax + 2a))²], el área del contorno restada con la
    presión media bajo el pilar), buscando el peor a en 2 000 puntos, y la rigidez frente al terreno de
    ACI 336.2R: λ = (k·B/(4·E·I))^¼, luces ≤ 1,75/λ y vuelos ≤ 0,88/λ.
"""

import io
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from oraculo_seccion import area, momento  # noqa: E402


def simpson(f, a, b, n=2000):
    if b <= a:
        return 0.0
    h = (b - a) / n
    s = f(a) + f(b)
    for i in range(1, n):
        s += (4 if i % 2 else 2) * f(a + i * h)
    return s * h / 3


def lineal(F, Mm, a, b):
    """p(x) = c0 + c1·x en [a, b] con ∫p = F y ∫p·x = Mm, resolviendo con integrales numéricas."""
    i0 = simpson(lambda _x: 1.0, a, b)
    i1 = simpson(lambda x: x, a, b)
    i2 = simpson(lambda x: x * x, a, b)
    det = i0 * i2 - i1 * i1
    return (F * i2 - Mm * i1) / det, (i0 * Mm - i1 * F) / det


def contorno(xc, yc, ax, ay, a, L, B, n=4000):
    """El perímetro a la distancia a del pilar (rectángulo ax × ay en (xc, yc)) y el área que encierra,
    recortados por la zapata [−L/2, L/2] × [−B/2, B/2]: el contorno muestreado, sus tramos dentro y el
    polígono recortado por Sutherland–Hodgman."""
    pts = []
    for k in range(n):
        th = 2 * math.pi * k / n
        cx, cy = math.cos(th), math.sin(th)
        # El punto de la curva paralela con normal (cx, cy): la esquina del rectángulo más a·n
        px = xc + math.copysign(ax / 2, cx) + a * cx if abs(cx) > 1e-15 else None
        py = yc + math.copysign(ay / 2, cy) + a * cy if abs(cy) > 1e-15 else None
        if px is None:
            pts.append((xc - ax / 2, py)); pts.append((xc + ax / 2, py))
            continue
        if py is None:
            pts.append((px, yc - ay / 2)); pts.append((px, yc + ay / 2))
            continue
        pts.append((px, py))
    # Ordenar por ángulo desde el centro (la curva es convexa)
    pts.sort(key=lambda q: math.atan2(q[1] - yc, q[0] - xc))
    # Insertar los vértices de los lados rectos (la curva paralela pasa por (±ax/2 ± a, ...))
    ext = [(xc + ax / 2 + a, yc - ay / 2), (xc + ax / 2 + a, yc + ay / 2), (xc - ax / 2 - a, yc - ay / 2), (xc - ax / 2 - a, yc + ay / 2),
           (xc - ax / 2, yc + ay / 2 + a), (xc + ax / 2, yc + ay / 2 + a), (xc - ax / 2, yc - ay / 2 - a), (xc + ax / 2, yc - ay / 2 - a)]
    pts = sorted(set(pts + ext), key=lambda q: math.atan2(q[1] - yc, q[0] - xc))
    dentro = lambda q: -L / 2 - 1e-9 <= q[0] <= L / 2 + 1e-9 and -B / 2 - 1e-9 <= q[1] <= B / 2 + 1e-9  # noqa: E731
    per = 0.0
    for k in range(len(pts)):
        q0, q1 = pts[k], pts[(k + 1) % len(pts)]
        if dentro(q0) and dentro(q1):
            per += math.hypot(q1[0] - q0[0], q1[1] - q0[1])
    poli = pts
    for eje, lim, signo in ((0, -L / 2, 1), (0, L / 2, -1), (1, -B / 2, 1), (1, B / 2, -1)):
        nuevo = []
        for k in range(len(poli)):
            q0, q1 = poli[k], poli[(k + 1) % len(poli)]
            d0, d1 = signo * (q0[eje] - lim), signo * (q1[eje] - lim)
            if d0 >= 0:
                nuevo.append(q0)
            if (d0 >= 0) != (d1 >= 0):
                t = d0 / (d0 - d1)
                nuevo.append((q0[0] + t * (q1[0] - q0[0]), q0[1] + t * (q1[1] - q0[1])))
        poli = nuevo
    ar = 0.0
    for k in range(len(poli)):
        q0, q1 = poli[k], poli[(k + 1) % len(poli)]
        ar += q0[0] * q1[1] - q1[0] * q0[1]
    return per, abs(ar) / 2


def ecm(fck):
    return round(22000 * ((fck + 8) / 10) ** 0.3)  # MPa, redondeado al MPa (CY-a)


def fctm(fck):
    return 0.3 * fck ** (2 / 3) if fck <= 50 else 2.12 * math.log(1 + (fck + 8) / 10)


def vrdc(b, d, rho, fck):
    k = min(1 + math.sqrt(200 / d), 2.0)
    v = max(0.18 / 1.5 * k * (100 * min(rho, 0.02) * fck) ** (1 / 3), 0.035 * k ** 1.5 * math.sqrt(fck))
    return v * b * d / 1000


def caso(c):
    L, B, h, fck, fyk, rec = c["L"], c["B"], c["h"], c["fck"], c["fyk"], c["recubrimiento"]
    ps, cargas, centro = c["pilares"], c["cargas"], c["centro"]
    fx, fy = c["inferior"]["x"]["diametro"], c["inferior"]["y"]["diametro"]
    dx = h * 1000 - rec - fx / 2
    dy = h * 1000 - rec - fx - fy / 2
    xs = [p["s"] - centro for p in ps]
    N = [q[2] for q in cargas]
    my = [q[4] + h * q[0] for q in cargas]
    mx = [q[3] - h * q[1] for q in cargas]
    R = sum(N)
    Mres = sum(N[i] * xs[i] + my[i] for i in range(len(ps)))
    c0, c1 = lineal(R, Mres, -L / 2, L / 2)
    p = lambda x: c0 + c1 * x  # noqa: E731

    def MV(x):
        M = simpson(lambda xi: p(xi) * (x - xi), -L / 2, x)
        V = simpson(p, -L / 2, x)
        for i in range(len(ps)):
            if xs[i] < x:
                M += -N[i] * (x - xs[i]) + my[i]
                V -= N[i]
        return M, V

    secciones = []
    for x in c["puntos"]:
        M, V = MV(x)
        secciones.append({"x": x, "M": M, "V": V})
    pilares = []
    dym = dy / 1000
    for i, pp in enumerate(ps):
        a0, a1 = lineal(N[i], N[i] * pp["t"] - mx[i], -B / 2, B / 2)
        lados = []
        for s in (1, -1):
            q = lambda w, s=s: a0 + a1 * s * w  # noqa: E731  (w hacia el borde de ese lado)
            w0 = s * pp["t"]
            cara = w0 + pp["ay"] / 2
            borde = B / 2
            Mt = simpson(lambda w: q(w) * (w - cara), cara, borde)
            R1 = simpson(q, w0, borde)
            Td = (simpson(lambda w: q(w) * (w - w0), w0, borde) - 0.25 * pp["ay"] * R1) / (0.85 * dym)
            Vt = simpson(q, cara + dym, borde)
            lados.append({"signo": s, "vuelo": borde - cara, "Mt": Mt, "Td": Td, "Vt": Vt, "q": q(borde)})
        pilares.append({"pilar": pp["pilar"], "sigma": p(xs[i]) / B, "lados": lados})
    # Resistencias
    Asx = area(fx) / c["inferior"]["x"]["separacion"] * 1000 * B  # mm²
    Asy = area(fy) / c["inferior"]["y"]["separacion"] * 1000  # mm²/m
    ancho = lambda _y: B * 1000  # noqa: E731
    MRd_inf = momento(0.0, h * 1000, ancho, [(dx, Asx)], fck, fyk)
    sup = c.get("superior")
    MRd_sup = None
    if sup:
        dsup = h * 1000 - rec - sup["diametro"] / 2
        Ass = area(sup["diametro"]) / sup["separacion"] * 1000 * B
        MRd_sup = momento(0.0, h * 1000, ancho, [(dsup, Ass)], fck, fyk)
    rho_x = Asx / (B * 1000 * dx)
    VRd_x = vrdc(B * 1000, dx, rho_x, fck)
    # Punzonamiento de cada pilar
    dm = (dx + dy) / 2
    rho_p = math.sqrt(rho_x * Asy / (1000 * dy))
    vrd_c = vrdc(1, dm, rho_p, fck) / dm * 1000
    punz = []
    for i, pp in enumerate(ps):
        Nmax = N[i]
        ex = abs(cargas[i][4]) / Nmax
        ey = abs(cargas[i][3]) / Nmax
        xi, ti = xs[i], pp["t"]
        libres = [xi - pp["ax"] / 2 + L / 2, L / 2 - xi - pp["ax"] / 2, B / 2 + ti - pp["ay"] / 2, B / 2 - ti - pp["ay"] / 2]
        dmm = dm / 1000
        vecinos = [(abs(qq["s"] - pp["s"]) - (qq["ax"] + pp["ax"]) / 2) / 2 for j, qq in enumerate(ps) if j != i]
        sigma = max(p(xi) / B, 0)
        peor, abierto = 0.0, False
        # El perímetro cerrado y, con una cara a menos de 2d de un extremo de la zapata, el abierto hacia
        # él (CE A19 §6.4.2(4), fig. 6.15: recto hasta el borde). El abierto se construye alargando el
        # pilar hasta ese extremo y recortando su contorno con la zapata, no con una fórmula
        for hacia in (None, 0, 1):
            borde = [l < 0.01 for l in libres]
            xc, axx = xi, pp["ax"]
            if hacia is not None:
                if borde[hacia] or not libres[hacia] < 2 * dmm:
                    continue
                borde[hacia] = True
                axx = pp["ax"] + libres[hacia]
                xc = xi + (libres[hacia] / 2) * (-1 if hacia == 0 else 1)
            if borde[0] and borde[1]:
                continue
            lim = [l for l, bb in zip(libres, borde) if not bb] + vecinos
            amax = min(2 * dmm, *lim)
            if not amax > 0.05 * dmm:
                continue
            abiertos = sum(borde)
            minimo = 1.0 if abiertos == 0 else 1.4 if abiertos == 1 else 1.5
            for k in range(1, 401):
                a = amax * k / 400
                per, ar = contorno(xc, ti, axx, pp["ay"], a, L, B)
                beta = max(minimo, 1 + 1.8 * math.hypot(ex / (pp["ay"] + 2 * a), ey / (pp["ax"] + 2 * a)))
                red = max(0, Nmax - sigma * ar)
                vef = red + (beta - 1) * Nmax if abiertos == 0 else beta * red
                ved = vef / (per * dmm) / 1000
                vrd = vrd_c * 2 * dmm / a
                if ved / vrd > peor:
                    peor, abierto = ved / vrd, abiertos > 0
        punz.append({"pilar": pp["pilar"], "u": peor, "abiertos": 1 if abierto else 0})
    # Rigidez frente al terreno
    E = ecm(fck) * 1e3  # kN/m²
    I = B * h ** 3 / 12
    lam = (c["k"] * B / (4 * E * I)) ** 0.25
    ss = sorted(pp["s"] for pp in ps)
    luces = [ss[j + 1] - ss[j] for j in range(len(ss) - 1)]
    vuelos = [ss[0] - (centro - L / 2), centro + L / 2 - ss[-1]]
    u_rig = max([l * lam / 1.75 for l in luces] + [v * lam / 0.88 for v in vuelos])
    return {
        "resultante": [sum(q[0] for q in cargas), sum(q[1] for q in cargas), R],
        "p": [p(-L / 2), p(L / 2)],
        "secciones": secciones,
        "pilares": pilares,
        "MRdInf": MRd_inf,
        "MRdSup": MRd_sup,
        "VRdX": VRd_x,
        "punzonamiento": punz,
        "lambda": lam,
        "rigidez": u_rig,
    }


def pilar(nombre, s, t, ax, ay):
    return {"pilar": nombre, "s": s, "t": t, "ax": ax, "ay": ay}


CASOS = [
    {
        "nombre": "dos-iguales",
        "pilares": [pilar("A", 0, 0, 0.4, 0.4), pilar("B", 5, 0, 0.4, 0.4)],
        "cargas": [[0, 0, 900, 0, 0], [0, 0, 900, 0, 0]],
        "L": 6.4, "B": 2.0, "h": 0.8, "centro": 2.5,
        "inferior": {"x": {"diametro": 16, "separacion": 150}, "y": {"diametro": 16, "separacion": 200}},
        "superior": {"diametro": 20, "separacion": 150},
    },
    {
        "nombre": "desiguales-con-momentos",
        "pilares": [pilar("A", 0, 0, 0.3, 0.5), pilar("B", 4.2, 0, 0.5, 0.5)],
        "cargas": [[12, -8, 650, 35, -40], [-20, 15, 1250, -60, 90]],
        "L": 5.6, "B": 2.3, "h": 0.9, "centro": 2.35,
        "inferior": {"x": {"diametro": 20, "separacion": 200}, "y": {"diametro": 16, "separacion": 175}},
        "superior": {"diametro": 16, "separacion": 150},
    },
    {
        "nombre": "tres-con-lindero",
        "pilares": [pilar("A", 0, 0, 0.4, 0.4), pilar("B", 3.5, 0.1, 0.4, 0.4), pilar("C", 7.0, 0, 0.3, 0.3)],
        "cargas": [[5, 3, 700, 20, 15], [0, -6, 1100, -25, 10], [-4, 2, 500, 8, -12]],
        "L": 7.6, "B": 2.1, "h": 0.85, "centro": 3.6,
        "inferior": {"x": {"diametro": 16, "separacion": 175}, "y": {"diametro": 16, "separacion": 200}},
        "superior": {"diametro": 20, "separacion": 175},
    },
]

COMUN = {"fck": 25, "fyk": 500, "recubrimiento": 50, "k": 30000}


def main():
    salida = []
    for c in CASOS:
        c = {**COMUN, **c}
        L, centro = c["L"], c["centro"]
        # Los puntos de la rejilla del adaptador (k·L/160) fuera de las huellas, y las caras
        xs = [p["s"] - centro for p in c["pilares"]]
        dentro = lambda x: any(abs(x - xs[i]) < p["ax"] / 2 - 1e-9 for i, p in enumerate(c["pilares"]))  # noqa: E731
        puntos = [-L / 2 + L * k / 160 for k in range(161)]
        puntos += [xs[i] + s * p["ax"] / 2 for i, p in enumerate(c["pilares"]) for s in (-1, 1)]
        c["puntos"] = sorted(x for x in set(puntos) if not dentro(x) and -L / 2 <= x <= L / 2)
        salida.append({"entrada": c, "salida": caso(c)})
    ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "oraculo-combinada.json")
    with io.open(ruta, "w", encoding="utf-8", newline="") as f:
        json.dump({"casos": salida}, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("escrito", ruta)


if __name__ == "__main__":
    main()
