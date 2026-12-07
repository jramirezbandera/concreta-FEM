"""
Fase MU3, criterio 4 (docs/fem3d/muros.md §6 y §10): un oráculo de las comprobaciones del muro que no
es de Concreta.

    python3 validacion/mu/oraculo_muro.py     escribe validacion/mu/oraculo-muro.json

Sin dependencias. Lo que hace, escrito aparte de los módulos copiados:
  - la sección de una franja de 1 m × t con las barras de las dos caras como dos capas continuas (el
    área por metro), con el integrador de validacion/co/oraculo_seccion.py (parábola-rectángulo por
    Simpson, acero elastoplástico, pivotes B y C);
  - la horizontal por fuera (MU3-a): la vertical, a r + Øh + Øv/2 de la cara; la horizontal, a r + Øh/2;
  - el pandeo por la curvatura nominal del CE (Anejo 19 §5.8.8.3, expresiones 5.13N, 5.34 y 5.37):
    e1 = máx(M/N, máx(t/30, 20 mm)), ei = Lk/400, e2 = Kφ·εyd/(0,45·d)·Lk²/10 si λ > λlím;
  - VRd,c sin cercos (§6.2.2, expresión 6.2 con σcp; vmín con la constante 0,051/γc del módulo, CO3-4) y VRd del machón con la regla de los pilares
    (§6.2.1(4) y §6.2.3, cot θ = 2), con bw = t y d = 0,8·L.
Las áreas de barra son π·Ø²/4 y fcd sin redondear.
"""

import io
import json
import math
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "co"))
from oraculo_seccion import ES, hormigon, momento  # noqa: E402


def area_m(d, s):
    """mm² por metro de barras de Ø d cada s mm."""
    return math.pi * d * d / 4 * 1000 / s


def capas(c, direccion, traccion):
    """Las dos capas (profundidad desde la cara comprimida, área por metro) de la flexión con la cara `traccion` traccionada."""
    t, r = c["t"], c["r"]
    comp = "derecha" if traccion == "izquierda" else "izquierda"

    def prof(cara):
        d, s = c[direccion][cara]
        fuera = c["horizontal"][cara][0] if direccion == "vertical" else 0
        return r + fuera + d / 2, area_m(d, s)

    yc, ac = prof(comp)
    yt, at = prof(traccion)
    return [(yc, ac), (t - yt, at)], t - yt


def mrd(c, direccion, traccion, N):
    barras, _ = capas(c, direccion, traccion)
    return momento(N, c["t"], lambda _: 1000.0, barras, c["fck"], c["fyk"])


def pandeo(c, traccion, N, M, Lk):
    """Md (kN·m/m) de la franja vertical con N (kN/m, compresión) y M (kN·m/m) entre forjados de Lk (mm)."""
    t = c["t"]
    fcd = c["fck"] / 1.5
    fyd = c["fyk"] / 1.15
    _, d = capas(c, "vertical", traccion)
    lam = Lk * math.sqrt(12) / t
    n = N * 1e3 / (1000 * t * fcd)
    lim = min(20 * 0.7 * 1.1 * 0.7 / math.sqrt(n), 25)
    kphi = max(1.0, 1 + (0.35 + c["fck"] / 200 - lam / 150) * c.get("phiEf", 2.0))
    e2 = kphi * fyd / (ES * 0.45 * d) * Lk * Lk / 10 if lam > lim else 0.0
    e1 = max(M * 1e3 / N, max(t / 30, 20))
    return N * (e1 + Lk / 400 + e2) / 1e3, lam, e2


def vrdc(fck, b, d, As, sigma_cp):
    """VRd,c (kN), §6.2.2: máx(C·k·(100ρ·fck)^(1/3), vmín)·b·d + 0,15·σcp·b·d, con ρ ≤ 0,02 y σcp ≤ 0,2·fcd."""
    k = min(1 + math.sqrt(200 / d), 2.0)
    rho = min(As / (b * d), 0.02)
    # vmín con la constante del módulo de vigas, 0,051/γc (la del EC2 es 0,035; CO3-4, sin contrastar con el Anejo 19)
    v = max(0.18 / 1.5 * k * (100 * rho * fck) ** (1 / 3), 0.051 / 1.5 * k ** 1.5 * math.sqrt(fck))
    s = min(sigma_cp, 0.2 * fck / 1.5)
    return max(v * b * d + 0.15 * s * b * d, 0) / 1e3


def vrd_machon(c, L, N):
    """VRd (kN) del machón de largo L (mm) con N (kN, > 0 tracción)."""
    t = c["t"]
    fck = c["fck"]
    fcd = fck / 1.5
    fyd = c["fyk"] / 1.15
    d = 0.8 * L
    av = sum(area_m(*c["vertical"][x]) for x in ("izquierda", "derecha"))
    asw = sum(area_m(*c["horizontal"][x]) for x in ("izquierda", "derecha")) / 1000
    As = av / (1000 * t) * t * d
    sigma = -N * 1e3 / (t * L)
    vc = vrdc(fck, t, d, As, sigma)
    z = 0.9 * d
    vs = asw * z * fyd * 2.0 / 1e3
    s = min(sigma, 0.2 * fcd)
    acw = min(1 + s / fcd, 1.25) if s > 0 else 1.0
    vmax = acw * 0.6 * (1 - fck / 250) * fcd * t * z / (2.0 + 0.5) / 1e3
    return max(vc, min(vs, vmax)), vc, vs, vmax


def barras_machon(c, L):
    """A3-14: las barras verticales de las dos caras a lo largo del machón de largo L (mm): (posición, área, cara)."""
    r = c["r"]
    out = []
    for cara in ("izquierda", "derecha"):
        d, s = c["vertical"][cara]
        cv = r + c["horizontal"][cara][0] + d / 2
        n = max(2, math.ceil((L - 2 * cv) / s - 1e-9) + 1)
        paso = (L - 2 * cv) / (n - 1)
        for i in range(n):
            w = paso / 2 + cv if i in (0, n - 1) else paso
            out.append((cv + i * paso, area_m(d, s) * w / 1000, cara))
    return out


def mrd_machon(c, L, N):
    """MRd (kN·m) en el plano del machón: el menor de los dos sentidos."""
    bs = barras_machon(c, L)
    uno = momento(N, L, lambda _: float(c["t"]), [(y, a) for y, a, _ in bs], c["fck"], c["fyk"])
    otro = momento(N, L, lambda _: float(c["t"]), [(L - y, a) for y, a, _ in bs], c["fck"], c["fyk"])
    return min(uno, otro)


def pilar_machon(c, L, N, Mz, My, Lk):
    """El machón corto como pilar (§5.8.9(4)): (aprovechamiento, MEdy, MRdz, MRdy, a)."""
    t, r = c["t"], c["r"]
    fcd = c["fck"] / 1.5
    fyd = c["fyk"] / 1.15
    bs = barras_machon(c, L)
    capa = {x: (r + c["horizontal"][x][0] + c["vertical"][x][0] / 2, sum(a for _, a, k in bs if k == x)) for x in ("izquierda", "derecha")}
    fuera = [(capa["izquierda"][0], capa["izquierda"][1]), (t - capa["derecha"][0], capa["derecha"][1])]
    mrdy = min(momento(N, t, lambda _: float(L), fuera, c["fck"], c["fyk"]), momento(N, t, lambda _: float(L), [(t - y, a) for y, a in fuera], c["fck"], c["fyk"]))
    mrdz = mrd_machon(c, L, N)
    d = t - max(capa["izquierda"][0], capa["derecha"][0])
    lam = Lk * math.sqrt(12) / t
    n = N * 1e3 / (L * t * fcd)
    lim = min(20 * 0.7 * 1.1 * 0.7 / math.sqrt(n), 25)
    kphi = max(1.0, 1 + (0.35 + c["fck"] / 200 - lam / 150) * c.get("phiEf", 2.0))
    e2 = kphi * fyd / (ES * 0.45 * d) * Lk * Lk / 10 if lam > lim else 0.0
    e1 = max(My * 1e3 / N, max(t / 30, 20))
    medy = N * (e1 + Lk / 400 + e2) / 1e3
    As = sum(a for _, a, _ in bs)
    ratio = N / ((L * t * fcd + As * fyd) / 1e3)
    a = 1.0 if ratio <= 0.1 else 2.0 if ratio >= 1 else 1 + (ratio - 0.1) / 0.6 * 0.5 if ratio <= 0.7 else 1.5 + (ratio - 0.7) / 0.3 * 0.5
    return ((Mz / mrdz) ** a + (medy / mrdy) ** a) ** (1 / a), medy, mrdz, mrdy, a


def bielas_tirantes(c, luz, canto, M, V, inf, sup, cercos):
    """El dintel de gran canto por bielas y tirantes (CE A19 §6.5): celosía de cordones paralelos a z.

    z = 0,2·(l + 1,5h) (o 0,5·l si l < h), ≤ 0,9·d; T = M/z + 0,5·V; biela a 45° con 0,6·ν'·fcd; cercos
    Asw/s·z·fyd. inf y sup: (n, Ø); cercos: (Ø, s, ramas). Devuelve z (mm), T (kN), TRd inferior (kN),
    VRd de la biela (kN) y VRd de los cercos (kN).
    """
    fck, fyd, t, r = c["fck"], c["fyk"] / 1.15, c["t"], c["r"]
    fcd = fck / 1.5
    d = canto - r - cercos[0] - max(inf[1], sup[1]) / 2
    z = min(0.5 * luz if luz < canto else 0.2 * (luz + 1.5 * canto), 0.9 * d)
    T = M * 1e3 / z + 0.5 * V
    trd = inf[0] * math.pi * inf[1] ** 2 / 4 * fyd / 1e3
    nu = 1 - fck / 250
    vbiela = t * z * 0.6 * nu * fcd / 2 / 1e3
    vcercos = cercos[2] * math.pi * cercos[0] ** 2 / 4 / cercos[1] * z * fyd / 1e3
    return z, T, trd, vbiela, vcercos


CASOS = [
    {"id": "sotano-30", "t": 300, "fck": 25, "fyk": 500, "r": 30, "vertical": {"izquierda": [12, 200], "derecha": [16, 150]}, "horizontal": {"izquierda": [10, 200], "derecha": [12, 200]}},
    {"id": "nucleo-25", "t": 250, "fck": 30, "fyk": 500, "r": 30, "vertical": {"izquierda": [10, 250], "derecha": [10, 250]}, "horizontal": {"izquierda": [10, 200], "derecha": [10, 200]}},
    {"id": "carga-20-b400", "t": 200, "fck": 25, "fyk": 400, "r": 25, "vertical": {"izquierda": [10, 300], "derecha": [12, 300]}, "horizontal": {"izquierda": [8, 250], "derecha": [8, 250]}},
]
AXILES = [-200, -50, 0.5, 300, 1200, 2500]

if __name__ == "__main__":
    salida = []
    for c in CASOS:
        r = {**c, "flexion": [], "pandeo": [], "cortante": [], "machon": []}
        for direccion in ("vertical", "horizontal"):
            for traccion in ("izquierda", "derecha"):
                for N in AXILES:
                    r["flexion"].append({"direccion": direccion, "traccion": traccion, "N": N, "MRd": mrd(c, direccion, traccion, N)})
        for Lk, N, M in [(3000, 400, 10), (3500, 900, 5), (6000, 300, 2), (2800, 150, 25)]:
            for traccion in ("izquierda", "derecha"):
                Md, lam, e2 = pandeo(c, traccion, N, M, Lk)
                r["pandeo"].append({"traccion": traccion, "Lk": Lk, "N": N, "M": M, "Md": Md, "lambda": lam, "e2": e2, "MRd": mrd(c, "vertical", traccion, N)})
        for direccion in ("vertical", "horizontal"):
            for traccion in ("izquierda", "derecha"):
                for n_traccion in (0.0, 40.0):
                    barras, d = capas(c, direccion, traccion)
                    r["cortante"].append({"direccion": direccion, "traccion": traccion, "nTraccion": n_traccion, "VRdc": vrdc(c["fck"], 1000, d, barras[1][1], -n_traccion / c["t"])})
        for L, N in [(3000, -300), (1000, -50), (2000, 100)]:
            v, vc, vs, vmax = vrd_machon(c, L, N)
            r["machon"].append({"L": L, "N": N, "VRd": v, "VRdc": vc, "VRds": vs, "VRdmax": vmax})
        r["machonFlexion"] = []
        for L, N, Mz in [(3000, 600, 900), (1500, 300, 150), (1000, -50, 20)]:
            r["machonFlexion"].append({"L": L, "N": N, "Mz": Mz, "MRd": mrd_machon(c, L, N)})
        r["machonPilar"] = []
        for L, N, Mz, My, Lk in [(800, 600, 60, 5, 3000), (1000, 900, 120, 15, 2800)]:
            u, medy, mrdz, mrdy, a = pilar_machon(c, L, N, Mz, My, Lk)
            r["machonPilar"].append({"L": L, "N": N, "Mz": Mz, "My": My, "Lk": Lk, "util": u, "MEdy": medy, "MRdz": mrdz, "MRdy": mrdy, "a": a})
        r["granCanto"] = []
        for luz, canto, M, V in [(1000, 1400, 10, 40), (1000, 900, 5, 20), (2000, 1000, 50, 120), (2500, 900, 40, 90)]:
            inf, sup, cercos = (2, 16), (2, 16), (8, 150, 2)
            z, T, trd, vb, vc = bielas_tirantes(c, luz, canto, M, V, inf, sup, cercos)
            r["granCanto"].append({"luz": luz, "canto": canto, "M": M, "V": V, "z": z, "T": T, "TRd": trd, "VRdBiela": vb, "VRdCercos": vc})
        salida.append(r)
        print(c["id"], [round(x["MRd"], 2) for x in r["flexion"][:6]], [round(x["Md"], 2) for x in r["pandeo"][:4]])
    ruta = os.path.join(os.path.dirname(os.path.abspath(__file__)), "oraculo-muro.json")
    with io.open(ruta, "w", encoding="utf-8", newline="") as f:
        f.write(json.dumps({"descripcion": "Oráculo independiente de las comprobaciones del muro (validacion/mu/oraculo_muro.py)", "casos": salida}, indent=1, ensure_ascii=False) + "\n")
