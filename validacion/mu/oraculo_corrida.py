"""
Fase MU4, criterios 4 y 5 (docs/fem3d/muros.md §6 y §11): un oráculo de la zapata corrida por metro,
escrito aparte del programa.

    python3 validacion/mu/oraculo_corrida.py     escribe validacion/mu/oraculo-corrida.json

Sin dependencias. De cada caso (espesor del muro, vuelo a cada lado, canto, cargas por metro en la cara
inferior y cómo se equilibra):
  - el terreno: el peso de la zapata y de las tierras de cada vuelo, la excentricidad de la resultante
    respecto al centro, la presión sobre el ancho equivalente B − 2e (o la uniforme), el vuelco (FS 2
    como 4e/B) y el deslizamiento (FS 1,5);
  - la presión neta de cálculo: lineal sin tracciones (se busca la que equilibra N y M, y se comprueba
    por integración numérica) o uniforme;
  - cada vuelo, integrando la presión en rebanadas: rígido (v ≤ 2h), el tirante Td = R·(x − 0,25·t)/
    (0,85·d) con R y x los de la presión desde el eje del muro; flexible, el momento en la sección a
    0,15·t dentro de la cara y el cortante a un canto útil de ella;
  - las resistencias: As·fyd (en un tirante, con fyd ≤ 400 N/mm², EHE-08 40.2), MRd con el bloque rectangular y VRd,c (CE Anejo 19 §6.2.2);
  - la centradora: Q = (N·yc − M)/(l − yc);
  - el muro que tira (MU4-g): 1,8·T frente a 0,9 del peso de la zapata y de sus tierras, la presión
    con N + W y los vuelos colgando del muro; y el tramo entero como sólido rígido: su levantamiento, su
    vuelco a lo largo (4·eL/L) y la presión sobre el área equivalente (L − 2·eL)·(B − 2·eB);
  - la esquina como una pieza (§14), en un quiebro a 90°: la zapata de verdad es la unión de dos
    rectángulos (el de cada tramo, hasta el borde de fuera del otro); su área, su peso y el de sus
    tierras, la resultante de los dos brazos y el área equivalente (la parte simétrica respecto al punto
    de la carga), por inclusión-exclusión de rectángulos;
  - la junta en T de dos muros (§15): el que llega acaba en el borde de la zapata del que pasa; el
    bloque, el trozo del que pasa frente al que llega y el del que llega hasta sus ventanas que alcanzan
    esa zapata, dos rectángulos que no se solapan.
Las áreas de barra son π·Ø²/4 y fcd = fck/1,5 sin redondear.
"""

import io
import json
import math
import os

GAMMA_H = 25.0
REBANADAS = 200000


def presion(B, y0, N, M, yc, uniforme):
    """La función σ(y) de la presión neta, kN/m² por metro de muro, y lo que despega (m)."""
    if uniforme:
        return (lambda y: N / B), 0.0
    e = M / N - yc
    if abs(e) <= B / 6:
        k = 12 * N * e / B**3
        return (lambda y: N / B + k * (y - yc)), 0.0
    c = 3 * (B / 2 - abs(e))
    smax = 2 * N / c
    y1 = y0 + B
    if e > 0:
        return (lambda y: max(0.0, smax * (y - (y1 - c)) / c)), B - c
    return (lambda y: max(0.0, smax * ((y0 + c) - y) / c)), B - c


def integrar(s, a, b):
    """∫σ y ∫σ·y entre a y b, por el punto medio."""
    if b <= a:
        return 0.0, 0.0
    n = REBANADAS
    dy = (b - a) / n
    F = S = 0.0
    for i in range(n):
        y = a + (i + 0.5) * dy
        v = s(y)
        F += v
        S += v * y
    return F * dy, S * dy


def caso(id, t, vi, vd, h, N, M, H, modo, fck=25, fyk=500, rec=50, phi=12, sep=200, tension=200, gamma=18, mu=0.5, tierras=(0.0, 0.0), Hs=None, luz=None):
    B = t + vi + vd
    yc = (vd - vi) / 2
    y0, y1 = -t / 2 - vi, t / 2 + vd
    uniforme = modo != "lineal"
    # El terreno, con las acciones características (aquí, las mismas N, M, H)
    W = GAMMA_H * B * h + gamma * (tierras[0] * vi + tierras[1] * vd)
    momW = GAMMA_H * B * h * yc + gamma * (tierras[0] * vi * (y0 + vi / 2) + tierras[1] * vd * (y1 - vd / 2))
    Nt = N + W
    r = {"id": id, "t": t, "vi": vi, "vd": vd, "h": h, "N": N, "M": M, "H": H, "modo": modo, "fck": fck, "fyk": fyk, "rec": rec, "phi": phi, "sep": sep, "tension": tension, "gamma": gamma, "mu": mu, "tierras": list(tierras)}
    Hd = abs(H)
    if uniforme:
        qb = Nt / B
        if modo == "uniforme":
            r["Hs"] = Hs
            Hd += abs(Nt * yc - (M + momW)) / (Hs + h)
    else:
        e = (M + momW) / Nt - yc
        qb = Nt / (B - 2 * abs(e))
        r["vuelco"] = 4 * abs(e) / B
    r["qb"] = qb
    r["deslizamiento"] = 1.5 * Hd / (mu * Nt)
    if N <= 0:
        # MU4-g: el muro tira. Vale la tracción que tapa el peso (DB SE-C tabla 2.1: 1,8·T ≤ 0,9·W), y
        # cada vuelo cuelga del muro con su peso y sus tierras, con el hormigón en masa arriba
        r["levantamiento"] = 1.8 * (-N) / (0.9 * W)
        fctd = 0.7 * 0.3 * fck ** (2 / 3) / 1.5
        mcr = fctd * 1000 * h * h / 6
        r["cuelga"] = max(1.35 * (GAMMA_H * h + gamma * tr) * v * v / 2 / mcr for tr, v in ((tierras[0], vi), (tierras[1], vd)))
        return r
    # El hormigón, con las de cálculo (las mismas)
    s, despega = presion(B, y0, N, M, yc, uniforme)
    F, S = integrar(s, y0, y1)
    assert abs(F - N) < 1e-6 * N, (id, F, N)
    if not uniforme:
        assert abs(S - M) < 1e-5 * max(abs(M), N * B), (id, S, M)
    As = math.pi * phi**2 / 4 * 1000 / sep
    fcd, fyd = fck / 1.5, fyk / 1.15
    d = h * 1000 - rec - phi / 2
    r["despega"] = despega
    for lado, v, sg, borde in (("izquierda", vi, -1, y0), ("derecha", vd, 1, y1)):
        if v <= 1e-9:
            continue
        if v <= 2 * h + 1e-9:
            F, S = integrar(s, min(0, borde), max(0, borde))
            x1 = abs(S / F) if F > 0 else 0
            Td = max(0.0, F * (x1 - 0.25 * t) / (0.85 * d / 1000))
            r["tirante-" + lado] = {"Td": Td, "u": Td * 1000 / (As * min(fyd, 400.0))}
        else:
            ref = sg * 0.35 * t
            F, S = integrar(s, min(ref, borde), max(ref, borde))
            Md = abs(S - ref * F)
            x = As * fyd / (0.8 * 1000 * fcd)
            MRd = As * fyd * (d - 0.4 * x) / 1e6
            r["flexion-" + lado] = {"Md": Md, "u": Md / MRd}
            if v > d / 1000:
                a = sg * (t / 2 + d / 1000)
                Vd, _ = integrar(s, min(a, borde), max(a, borde))
                k = min(1 + math.sqrt(200 / d), 2)
                rho = min(As / (1000 * d), 0.02)
                vr = max(0.18 / 1.5 * k * (100 * rho * fck) ** (1 / 3), 0.035 * k**1.5 * math.sqrt(fck))
                r["cortante-" + lado] = {"Vd": Vd, "u": Vd / (vr * 1000 * d / 1000)}
    if modo == "uniforme":
        r["arranque"] = N * yc - H * h
        r["tirante"] = abs(N * yc - M) / (Hs + h)
    if luz is not None:
        r["luz"] = luz
        r["Q"] = (N * abs(yc) - math.copysign(1, luz) * M) / (abs(luz) - abs(yc))
    return r


CASOS = [
    # Centrada, la resultante en el núcleo central: trapecial; vuelos rígidos
    caso("centrada-trapecial", 0.3, 0.4, 0.4, 0.5, 250, 20, 8, "lineal"),
    # Centrada, con despegue: triangular hacia la derecha
    caso("centrada-triangular", 0.3, 0.5, 0.5, 0.5, 150, 45, 12, "lineal"),
    # Y hacia la izquierda
    caso("centrada-triangular-izquierda", 0.3, 0.5, 0.5, 0.5, 150, -45, -12, "lineal"),
    # Vuelos flexibles (v > 2h), con cortante
    caso("flexible", 0.3, 1.2, 1.2, 0.5, 600, 60, 20, "lineal", phi=16, sep=150),
    # Puntera y talón distintos, con tierras sólo a la derecha
    caso("puntera-talon", 0.3, 0.3, 1.5, 0.5, 300, 90, 25, "lineal", phi=16, sep=150, tierras=(0.0, 2.5)),
    # Medianería, el lindero a la izquierda: reparto lineal
    caso("medianera-lineal", 0.3, 0.0, 1.0, 0.5, 200, 5, 3, "lineal"),
    # Medianería con reparto uniforme: el par, al muro y al forjado a 3 m
    caso("medianera-uniforme", 0.3, 0.0, 0.8, 0.5, 200, 5, 3, "uniforme", Hs=3.0),
    # Medianería a la derecha
    caso("medianera-uniforme-derecha", 0.25, 0.7, 0.0, 0.4, 180, -4, -2, "uniforme", Hs=2.8),
    # Con centradora al pilar interior a 5 m (a la derecha) y a 4 m (a la izquierda)
    caso("centradora-derecha", 0.3, 0.0, 0.9, 0.5, 220, 6, 2, "centradoras", luz=5.0),
    # MU4-g: el muro tira de su zapata; el peso de la zapata y de las tierras lo tapa (o no)
    caso("tira-poco", 0.3, 0.6, 0.6, 0.6, -8, 2, 1, "lineal", tierras=(1.0, 1.0)),
    caso("tira-mucho", 0.3, 0.6, 0.6, 0.6, -30, 2, 1, "lineal"),
    caso("centradora-izquierda", 0.3, 0.9, 0.0, 0.5, 220, -6, -2, "centradoras", luz=-4.0),
]

def solido(id, t, v, h, L, N, ML, MT, sismo=False, tension=200, gamma=18, tierras=0.0):
    """MU4-g: un tramo de largo L que tira en alguna ventana, como sólido rígido. N, ML (a lo largo) y MT (a
    través, en la cara inferior), los del tramo entero; zapata centrada de vuelo v a cada lado."""
    B = t + 2 * v
    W = (GAMMA_H * B * h + gamma * tierras * 2 * v) * L
    r = {"id": id, "t": t, "v": v, "h": h, "L": L, "N": N, "ML": ML, "MT": MT, "sismo": sismo, "tension": tension, "gamma": gamma, "tierras": tierras}
    if N <= 0:
        r["levantamiento"] = (1.2 if sismo else 1.8) * (-N) / (0.9 * W)
    Nt = N + W
    if Nt > 0:
        eL, eB = ML / Nt, MT / Nt
        r["vuelco"] = 4 * abs(eL) / L
        Le, Be = L - 2 * abs(eL), B - 2 * abs(eB)
        r["q"] = Nt / (Le * Be) if Le > 0 and Be > 0 else None
    return r


SOLIDOS = [
    # Comprimido en conjunto, con el momento a lo largo que hace tirar a un extremo
    solido("comprimido", 0.3, 0.5, 0.5, 6.0, 300, 500, 20),
    # Lo mismo con sismo y tierras
    solido("comprimido-sismo", 0.3, 0.5, 0.5, 6.0, 300, -500, -20, sismo=True, tierras=1.0),
    # El tramo entero tira: lo tapa el peso
    solido("tira-tapado", 0.3, 0.8, 0.8, 5.0, -40, 30, 5),
    solido("tira-tapado-sismo", 0.3, 0.8, 0.8, 5.0, -100, 30, 5, sismo=True),
    # Y no lo tapa
    solido("tira-de-mas", 0.3, 0.5, 0.5, 5.0, -200, 30, 5),
]

def _corte(r, q):
    if r is None or q is None:
        return None
    x0, x1, y0, y1 = max(r[0], q[0]), min(r[1], q[1]), max(r[2], q[2]), min(r[3], q[3])
    return (x0, x1, y0, y1) if x1 > x0 and y1 > y0 else None


def _am(r):
    """Área y primer momento de un rectángulo (x0, x1, y0, y1)."""
    if r is None:
        return 0.0, 0.0, 0.0
    A = (r[1] - r[0]) * (r[3] - r[2])
    return A, A * (r[0] + r[1]) / 2, A * (r[2] + r[3]) / 2


def _union(r1, r2):
    """Área y primer momento de la unión de dos rectángulos."""
    a, b, c = _am(r1), _am(r2), _am(_corte(r1, r2))
    return tuple(a[i] + b[i] - c[i] for i in range(3))


def _con_union(x, q1, q2):
    """Área de x ∩ (q1 ∪ q2)."""
    return _am(_corte(x, q1))[0] + _am(_corte(x, q2))[0] - _am(_corte(_corte(x, q1), q2))[0]


def esquina(id, t, vi, vd, h, qa, qc, ma=0.0, mc=0.0, ha=0.0, hc=0.0, modo="lineal", tension=200, gamma=18, tierras=(0.0, 0.0), giro=1, La=6.0, Lc=6.0):
    """La esquina de una zapata corrida bajo un muro en L a 90° (§14): el tramo a, de (−La, 0) a (0, 0) según
    +x; el c, de (0, 0) a (0, giro·Lc). Por metro y en la base del muro: q (N), m (M a través, > 0 hacia la
    derecha) y h (H, > 0 hacia la derecha), uniformes en cada tramo. Ventanas de 1 m cada 0,25 m."""
    # Un giro a la derecha es la imagen del giro a la izquierda (y → −y): se cambian los lados y los signos
    s = 1 if giro == 1 else -1
    li, ld = (vi, vd) if s == 1 else (vd, vi)
    ti, td = (tierras[0], tierras[1]) if s == 1 else (tierras[1], tierras[0])
    ma_, mc_, ha_, hc_ = s * ma, s * mc, s * ha, s * hc
    dL, dR = t / 2 + li, t / 2 + ld
    # La junta del quiebro llega a max(dL, dR) del vértice en los dos tramos; los brazos, las ventanas que alcanza
    junta = max(dL, dR)
    desdes = [k * 0.25 for k in range(int(round((La - 1) / 0.25)) + 1)]
    la = La - min(d for d in desdes if d + 1 > La - junta + 1e-9)
    desdes_c = [k * 0.25 for k in range(int(round((Lc - 1) / 0.25)) + 1)]
    lc = max(d + 1 for d in desdes_c if d < junta - 1e-9)
    # La zapata del bloque (el tramo a hacia dentro es +y, el c hacia dentro es −x), y sin cada vuelo
    def pieza(dl, dr):
        return (-la, dr, -dr, dl), (-dl, dr, -dr, lc)
    P = pieza(dL, dR)
    A, SxA, SyA = _union(*P)
    Ai, Sxi, Syi = _union(*pieza(t / 2, dR))
    Ad, Sxd, Syd = _union(*pieza(dL, t / 2))
    # El peso de la zapata y de las tierras de cada lado (dentro: la izquierda del giro a la izquierda)
    W = GAMMA_H * h * A + gamma * (ti * (A - Ai) + td * (A - Ad))
    SWx = GAMMA_H * h * SxA + gamma * (ti * (SxA - Sxi) + td * (SxA - Sxd))
    SWy = GAMMA_H * h * SyA + gamma * (ti * (SyA - Syi) + td * (SyA - Syd))
    # Los dos brazos: N en su centro, y el momento a través (con H en la cara inferior) hacia su derecha
    N = qa * la + qc * lc
    Sx = qa * la * (-la / 2) + (mc_ + h * hc_) * lc
    Sy = qc * lc * (lc / 2) - (ma_ + h * ha_) * la
    Nt = N + W
    px, py = (Sx + SWx) / Nt, (Sy + SWy) / Nt
    if modo == "lineal":
        Q = tuple((2 * px - r[1], 2 * px - r[0], 2 * py - r[3], 2 * py - r[2]) for r in P)
        Ae = _con_union(P[0], *Q) + _con_union(P[1], *Q) - _con_union(_corte(P[0], P[1]), *Q)
        qb = Nt / Ae
    else:
        qb = Nt / A
    return {"id": id, "t": t, "vi": vi, "vd": vd, "h": h, "qa": qa, "qc": qc, "ma": ma, "mc": mc, "ha": ha, "hc": hc, "modo": modo, "tension": tension, "gamma": gamma, "tierras": list(tierras), "giro": giro, "La": La, "Lc": Lc,
            "la": la, "lc": lc, "A": A, "W": W, "qb": qb, "ventana": (qa + GAMMA_H * h * (t + vi + vd) + gamma * (tierras[0] * vi + tierras[1] * vd)) / (t + vi + vd)}


ESQUINAS = [
    # La esquina de dos medianeras: vuelo sólo hacia dentro, reparto uniforme, con tierras dentro
    esquina("medianera-uniforme", 0.3, 1.0, 0.0, 0.5, 100, 100, modo="uniforme", tierras=(0.5, 0.0)),
    # Lo mismo girando a la derecha (el vuelo, a la derecha de los dos tramos)
    esquina("medianera-uniforme-derecha", 0.3, 0.0, 1.0, 0.5, 100, 100, modo="uniforme", tierras=(0.0, 0.5), giro=-1),
    # Sin lindero, con momentos y fuerzas horizontales distintos en cada brazo: el área equivalente
    esquina("centrada-lineal", 0.3, 0.6, 0.6, 0.5, 150, 80, ma=10, mc=-5, ha=5, hc=-3),
    # La puntera distinta del talón, con tierras a los dos lados, girando a la derecha
    esquina("asimetrica-lineal-derecha", 0.25, 0.9, 0.2, 0.4, 120, 60, ma=-8, mc=12, ha=-4, hc=6, tierras=(0.6, 0.3), giro=-1),
]


def te(id, tA, viA, vdA, tB, viB, vdB, h, qa, qb, ma=0.0, mb=0.0, ha=0.0, hb=0.0, modo="lineal", tension=200, gamma=18, tierrasA=(0.0, 0.0), tierrasB=(0.0, 0.0), LA1=5.0, LA2=5.0, LB=6.0):
    """La junta en T (§15): A de (−LA1, 0) a (LA2, 0) según +x (pasa); B de (0, 0) a (0, LB) según +y (llega por su
    inicio, desde la izquierda de A). Por metro y en la base de cada muro: q, m (> 0 hacia su derecha), h."""
    dAl, dAr = tA / 2 + viA, tA / 2 + vdA
    # B según +y: su derecha es +x
    dBl, dBr = tB / 2 + viB, tB / 2 + vdB
    # Ventanas de 1 m cada 0,25 m. De A, las que están frente a la zapata de B; de B, las que llegan a la de A
    desA = [k * 0.25 for k in range(int(round((LA1 + LA2 - 1) / 0.25)) + 1)]
    frente = [d for d in desA if d < LA1 + dBr - 1e-9 and d + 1 > LA1 - dBl + 1e-9]
    a0, a1 = min(frente) - LA1, max(frente) + 1 - LA1
    desB = [k * 0.25 for k in range(int(round((LB - 1) / 0.25)) + 1)]
    b1 = max(d + 1 for d in desB if d < dAl - 1e-9)
    RA = (a0, a1, -dAr, dAl)
    RB = (-dBl, dBr, dAl, b1)
    def area(dal, dar, dbl, dbr):
        return _union((a0, a1, -dar, dal), (-dbl, dbr, dal, b1))
    AA, SxA, SyA = _am(RA)
    AB, SxB, SyB = _am(RB)
    # Sin cada vuelo (con el corte de B donde está, en el borde de la zapata de A)
    Ai_A, Sxi_A, Syi_A = _am((a0, a1, -dAr, tA / 2))
    Ad_A, Sxd_A, Syd_A = _am((a0, a1, -tA / 2, dAl))
    Ai_B, Sxi_B, Syi_B = _am((-tB / 2, dBr, dAl, b1))
    Ad_B, Sxd_B, Syd_B = _am((-dBl, tB / 2, dAl, b1))
    def peso(A, Sx, Sy, Ai, Sxi, Syi, Ad, Sxd, Syd, tierras):
        W = GAMMA_H * h * A + gamma * (tierras[0] * (A - Ai) + tierras[1] * (A - Ad))
        Wx = GAMMA_H * h * Sx + gamma * (tierras[0] * (Sx - Sxi) + tierras[1] * (Sx - Sxd))
        Wy = GAMMA_H * h * Sy + gamma * (tierras[0] * (Sy - Syi) + tierras[1] * (Sy - Syd))
        return W, Wx, Wy
    WA = peso(AA, SxA, SyA, Ai_A, Sxi_A, Syi_A, Ad_A, Sxd_A, Syd_A, tierrasA)
    WB = peso(AB, SxB, SyB, Ai_B, Sxi_B, Syi_B, Ad_B, Sxd_B, Syd_B, tierrasB)
    W, Wx, Wy = WA[0] + WB[0], WA[1] + WB[1], WA[2] + WB[2]
    A = AA + AB
    la, lb = a1 - a0, b1
    # A: su derecha es −y; B: su derecha es +x
    N = qa * la + qb * lb
    Sx = qa * la * (a0 + a1) / 2 + (mb + h * hb) * lb
    Sy = qb * lb * (lb / 2) - (ma + h * ha) * la
    Nt = N + W
    px, py = (Sx + Wx) / Nt, (Sy + Wy) / Nt
    if modo == "lineal":
        Q = tuple((2 * px - r[1], 2 * px - r[0], 2 * py - r[3], 2 * py - r[2]) for r in (RA, RB))
        Ae = _con_union(RA, *Q) + _con_union(RB, *Q)
        qq = Nt / Ae
    else:
        qq = Nt / A
    return {"id": id, "tA": tA, "viA": viA, "vdA": vdA, "tB": tB, "viB": viB, "vdB": vdB, "h": h, "qa": qa, "qb": qb, "ma": ma, "mb": mb, "ha": ha, "hb": hb, "modo": modo, "tension": tension, "gamma": gamma,
            "tierrasA": list(tierrasA), "tierrasB": list(tierrasB), "LA1": LA1, "LA2": LA2, "LB": LB, "brazoA": [a0 + LA1, a1 + LA1], "brazoB": [0.0, b1], "A": A, "qb_bloque": qq}


TES = [
    te("te-centrada", 0.3, 0.5, 0.5, 0.25, 0.4, 0.4, 0.5, 150, 90),
    te("te-cargas", 0.3, 0.8, 0.3, 0.25, 0.3, 0.6, 0.45, 120, 200, ma=12, mb=-8, ha=4, hb=-6, tierrasA=(0.5, 0.2), tierrasB=(0.3, 0.6)),
    te("te-uniforme", 0.3, 0.9, 0.0, 0.3, 0.5, 0.5, 0.5, 100, 140, modo="uniforme", tierrasA=(0.6, 0.0)),
]


def comun(id, t, vuelo, h, tramos, sismo=False, tension=200, gamma=18, mu=0.5, fck=25, fyk=500, rec=50, phi=16, sep=200, phis=None, seps=200):
    """La zapata común de un muro (docs/fem3d/muros.md §11.13). Cada tramo: (Ax, Ay, ux, uy, L, N, M, H, ML,
    HL), con N en su centro, M a través (hacia su derecha), ML a lo largo, H a través y HL a lo largo. Los
    ejes de la losa, los del primer tramo; todo, reducido a su centro, en la cara inferior."""
    u = (tramos[0][2], tramos[0][3])
    n = (u[1], -u[0])
    o = (tramos[0][0], tramos[0][1])

    def en(v):
        return (v[0] * u[0] + v[1] * u[1], v[0] * n[0] + v[1] * n[1])

    pts = []
    for (ax, ay, ux, uy, L, *_r) in tramos:
        pts += [en((ax - o[0], ay - o[1])), en((ax + ux * L - o[0], ay + uy * L - o[1]))]
    a0, a1 = min(p[0] for p in pts), max(p[0] for p in pts)
    b0, b1 = min(p[1] for p in pts), max(p[1] for p in pts)
    Lu, Ln = a1 - a0 + t + 2 * vuelo, b1 - b0 + t + 2 * vuelo
    c = ((a0 + a1) / 2, (b0 + b1) / 2)
    N = Qu = Qn = Hu = Hn = 0.0
    for (ax, ay, ux, uy, L, Ni, M, H, ML, HL) in tramos:
        P = en((ax + ux * L / 2 - o[0], ay + uy * L / 2 - o[1]))
        P = (P[0] - c[0], P[1] - c[1])
        ut, nt = en((ux, uy)), en((uy, -ux))
        N += Ni
        Hu += HL * ut[0] + H * nt[0]
        Hn += HL * ut[1] + H * nt[1]
        Qu += Ni * P[0] + ML * ut[0] + M * nt[0]
        Qn += Ni * P[1] + ML * ut[1] + M * nt[1]
    Qu += h * Hu
    Qn += h * Hn
    A = Lu * Ln
    W = GAMMA_H * A * h
    r = {"id": id, "t": t, "vuelo": vuelo, "h": h, "tramos": [list(x) for x in tramos], "sismo": sismo, "tension": tension, "mu": mu, "fck": fck, "fyk": fyk, "rec": rec, "phi": phi, "sep": sep, "phis": phis, "seps": seps,
         "Lu": Lu, "Ln": Ln, "luz": min(a1 - a0, b1 - b0) - t, "N": N, "Qu": Qu, "Qn": Qn}
    if N <= 0:
        r["levantamiento"] = (1.2 if sismo else 1.8) * (-N) / (0.9 * W)
    Nt = N + W
    if Nt > 0:
        eu, en_ = abs(Qu) / Nt, abs(Qn) / Nt
        r["vuelco_u"], r["vuelco_n"] = 4 * eu / Lu, 4 * en_ / Ln
        r["qb"] = Nt / ((Lu - 2 * eu) * (Ln - 2 * en_))
        # R5 (F14): DB SE-C tabla 2.1, γR = 1,1 con sismo
        r["deslizamiento"] = (1.1 if sismo else 1.5) * math.hypot(Hu, Hn) / (mu * Nt)
    if N > 0:
        # El hormigón, con la presión neta uniforme sobre el área equivalente
        q = N / ((Lu - 2 * abs(Qu) / N) * (Ln - 2 * abs(Qn) / N))
        As = math.pi * phi**2 / 4 * 1000 / sep
        fcd, fyd = fck / 1.5, fyk / 1.15
        d = h * 1000 - rec - phi - phi / 2
        r["q"] = q
        if vuelo <= 2 * h + 1e-9:
            r["tirante"] = q * vuelo * (vuelo / 2 + 0.25 * t) / (0.85 * d / 1000) * 1000 / (As * min(fyd, 400.0))
        else:
            x = As * fyd / (0.8 * 1000 * fcd)
            r["flexion"] = q * (vuelo + 0.15 * t) ** 2 / 2 / (As * fyd * (d - 0.4 * x) / 1e6)
        Md = q * r["luz"] ** 2 / 8
        if phis:
            Ass = math.pi * phis**2 / 4 * 1000 / seps
            ds = h * 1000 - rec - phis - phis / 2
            x = Ass * fyd / (0.8 * 1000 * fcd)
            r["interior"] = Md / (Ass * fyd * (ds - 0.4 * x) / 1e6)
        else:
            r["interior_masa"] = Md / (0.7 * 0.3 * fck ** (2 / 3) / 1.5 * 1000 * h * h / 6)
    return r


def nucleo(L, N, viento=0.0, alto=9.0):
    """Un núcleo en U de lado L (tres tramos, abierto hacia −y... por su cuarto lado): N kN/m en cada tramo y un
    viento según +x que da, en los dos tramos paralelos a x, cortante en su plano y momento a lo largo."""
    v = viento * alto
    return [
        (0, 0, 1, 0, L, N * L, 0, 0, v * alto / 2, v),
        (L, 0, 0, 1, L, N * L, 3.0, 1.0, 0, 0),
        (L, L, -1, 0, L, N * L, 0, 0, -v * alto / 2, -v),
    ]


COMUNES = [
    comun("gravedad", 0.25, 0.5, 0.6, nucleo(3, 150)),
    comun("viento", 0.25, 0.8, 0.6, nucleo(3, 150, viento=8), phis=12),
    comun("sismo", 0.25, 1.2, 0.8, nucleo(3, 100, viento=10), sismo=True, phis=16),
    comun("flexible", 0.25, 1.6, 0.6, nucleo(4, 200, viento=5), phi=20, sep=150, phis=16, seps=150),
    comun("tira", 0.25, 1.0, 0.8, nucleo(3, -20, viento=2)),
]

if __name__ == "__main__":
    ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "oraculo-corrida.json")
    with io.open(ruta, "w", encoding="utf-8", newline="") as f:
        f.write(json.dumps({"casos": CASOS, "solidos": SOLIDOS, "comunes": COMUNES, "esquinas": ESQUINAS, "tes": TES}, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(CASOS)} casos, {len(SOLIDOS)} sólidos, {len(COMUNES)} comunes, {len(ESQUINAS)} esquinas y {len(TES)} tes en {ruta}")
